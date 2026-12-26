import React, { createContext, useContext, useEffect, useMemo, useRef, useSyncExternalStore, type ReactNode } from 'react';
import { PanResponder, Text, View, type HostInstance, type ScrollViewInstance, type ScrollViewProps, type NativeSyntheticEvent, type NativeScrollEvent } from 'react-native';
import { offeredChords } from '../../core/chords';
import { liftsChord, placeChordAt } from '../../core/chordDrop';
import { edgeScrollStep } from '../../core/edgeScroll';
import type { WordBox } from '../../core/lineRows';
import { editSong } from '../../core/song';
import type { Song } from '../../core/types';
import type { Change } from '../../state/useSong';
import { tap } from '../kit';
import { rectOf } from '../rectOf';
import { SettledScrollView } from '../SettledScrollView';
import { radius, size, space, useColors, weight } from '../theme';

/**
 * Dragging a chord onto a word in the lyrics. The chord strip (`ChordDrawer`) sits under the lyrics, outside
 * the scrolling part, so the lyrics can't take a drag from a chord as a scroll. Swiping the strip sideways scrolls it
 * (it is only there while View's Chord tray is on); a chord dragged up comes off it. Each word on the sheet (`ChordTarget`) tells the store where it is; while a chord
 * is dragged the store works out which word is under the finger, and on letting go the chord goes in front of it
 * (src/core/chordDrop.ts). Tapping the line and then a chord in the bar (WritingBar.tsx) is the way to place one without dragging.
 */

interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface Drag {
  chord: string;
  x: number;
  y: number;
}

/** How near the top or bottom of the lyrics a chord has to be held to scroll them, and how far they go each tick at the edge. */
const EDGE = 72;
const MAX_STEP = 14;

/** What the words and the strip share: where each word is, the chord being dragged and the word it is over. */
export class DragStore {
  private nodes = new Map<string, { line: number; offset: number; node: HostInstance }>();
  private rects = new Map<string, Rect>();
  private listeners = new Set<() => void>();
  drag: Drag | null = null;
  hover: string | null = null;
  /** Where the area the ghost is drawn in sits in the window. */
  origin = { x: 0, y: 0 };
  root: HostInstance | null = null;
  onDrop: (chord: string, line: number, offset: number) => void = () => undefined;
  /** The lyrics' scroll view (`DragScrollView`): where it is in the window, how far it has scrolled and how far it can. */
  scroller: ScrollViewInstance | null = null;
  scrollerRect: Rect | null = null;
  scrollY = 0;
  scrollMax = 0;
  scrollMin = 0;
  private timer: ReturnType<typeof setInterval> | null = null;

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  };
  private emit() {
    this.listeners.forEach((fn) => fn());
  }
  static key(line: number, offset: number) {
    return `${line}:${offset}`;
  }
  /** How many words are on the sheet: none while the lyrics are being edited or learned, so the strip is only there to drop on. */
  count = () => this.nodes.size;
  register(line: number, offset: number, node: HostInstance | null) {
    const key = DragStore.key(line, offset);
    if (node) this.nodes.set(key, { line, offset, node });
    else this.nodes.delete(key);
    this.emit();
  }
  /** Where each word of a line is on the page, for where a tap on the line puts the cursor (src/core/lineRows.ts). */
  wordsOf(line: number): WordBox[] {
    return [...this.nodes.values()]
      .filter((n) => n.line === line)
      .map(({ offset, node }) => {
        const { x, y, width, height } = rectOf(node);
        return { offset, x, y, width, height };
      });
  }
  /** The scroll view reports where it is. While a chord is held the words move with it, so their places move too. */
  scrolled(y: number, max: number) {
    const moved = y - this.scrollY;
    this.scrollY = y;
    this.scrollMax = max;
    this.scrollMin = Math.min(this.scrollMin, y);
    if (moved !== 0) this.watchers.forEach((fn) => fn(moved));
    if (!this.drag || moved === 0) return;
    this.rects.forEach((r, key) => this.rects.set(key, { ...r, y: r.y - moved }));
    this.hover = this.under(this.drag.x, this.drag.y);
    this.emit();
  }
  private under(x: number, y: number): string | null {
    let over: string | null = null;
    this.rects.forEach((r, key) => {
      if (x >= r.x && x <= r.x + r.width && y >= r.y && y <= r.y + r.height) over = key;
    });
    return over;
  }
  private stopTimer() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
  /** Scrolls the lyrics while `fingerY()` (a place in the window) is near the top or bottom of them; the other drags here (a line lifted to move it) use it too. */
  startEdgeScroll(fingerY: () => number | null) {
    this.scroller?.measureInWindow?.((sx, sy, width, height) => (this.scrollerRect = { x: sx, y: sy, width, height }));
    this.stopTimer();
    this.timer = setInterval(() => {
      const y = fingerY();
      const r = this.scrollerRect;
      if (y === null || !r || !this.scroller) return;
      const step = edgeScrollStep(y, r.y, r.y + r.height, EDGE, MAX_STEP);
      if (step === 0) return;
      const to = Math.max(this.scrollMin, Math.min(this.scrollMax, this.scrollY + step));
      if (to !== this.scrollY) this.scroller.scrollTo({ y: to, animated: false });
    }, 16);
  }
  stopEdgeScroll() {
    this.stopTimer();
  }
  /** Told how far the lyrics scrolled (in points, down is positive) each time they do. */
  private watchers = new Set<(by: number) => void>();
  watchScroll(fn: (by: number) => void) {
    this.watchers.add(fn);
    return () => void this.watchers.delete(fn);
  }
  /** Holds the lyrics still by touch while a drag that began on them goes on (a line lifted), so the finger can't scroll them. */
  held = false;
  hold(held: boolean) {
    if (this.held === held) return;
    this.held = held;
    this.emit();
  }
  begin(chord: string, x: number, y: number) {
    this.rects.clear();
    this.startEdgeScroll(() => this.drag?.y ?? null);
    this.root?.measureInWindow((ox, oy) => (this.origin = { x: ox, y: oy }));
    this.nodes.forEach(({ node }, key) => node.measureInWindow((rx, ry, width, height) => this.rects.set(key, { x: rx, y: ry, width, height })));
    this.drag = { chord, x, y };
    this.hover = null;
    tap();
    this.emit();
  }
  move(x: number, y: number) {
    if (!this.drag) return;
    const over = this.under(x, y);
    if (over !== this.hover) tap();
    this.hover = over;
    this.drag = { ...this.drag, x, y };
    this.emit();
  }
  end() {
    this.stopTimer();
    const d = this.drag;
    const target = this.hover ? this.nodes.get(this.hover) : undefined;
    this.drag = null;
    this.hover = null;
    this.emit();
    if (d && target) {
      tap();
      this.onDrop(d.chord, target.line, target.offset);
    }
  }
}

const StoreContext = createContext<DragStore | null>(null);

/** The drag store of the lyrics screen: what a line lifted to move it uses to scroll the lyrics at their edge and hold them still. Null outside a `ChordDragProvider`. */
export function useLyricsDrag(): DragStore | null {
  return useContext(StoreContext);
}

/** Wraps the lyrics and its strip: draws the chord under the finger over both, and writes a dropped chord into the song. */
export function ChordDragProvider({ change, children }: { change: Change; children: ReactNode }) {
  const store = useMemo(() => new DragStore(), []);
  const latest = useRef(change);
  latest.current = change;
  store.onDrop = (chord, line, offset) => latest.current((s) => editSong(s, { lyrics: placeChordAt(s.lyrics, line, offset, chord) }, new Date()), { now: true });
  const root = useRef<HostInstance>(null);
  useEffect(() => {
    store.root = root.current;
    return () => {
      store.root = null;
    };
  }, [store]);
  return (
    <StoreContext.Provider value={store}>
      <View ref={root} collapsable={false} style={{ flex: 1 }}>
        {children}
        <Ghost store={store} />
      </View>
    </StoreContext.Provider>
  );
}

function Ghost({ store }: { store: DragStore }) {
  const c = useColors();
  const drag = useSyncExternalStore(store.subscribe, () => store.drag);
  if (!drag) return null;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: drag.x - store.origin.x - 28, top: drag.y - store.origin.y - 76, minWidth: 56, alignItems: 'center', paddingVertical: space.sm, paddingHorizontal: space.md, borderRadius: radius.md, backgroundColor: c.accent }}>
      <Text style={{ color: c.bg, fontSize: size.title, fontWeight: weight.bold }}>{drag.chord}</Text>
    </View>
  );
}

/**
 * The lyrics' scroll view: the same one, which also tells the drag where it is, so a chord held near its top or
 * bottom edge scrolls it (the lyrics are otherwise held still while a chord is dragged from the strip).
 */
export function DragScrollView({ ref, onScroll, ...props }: ScrollViewProps & { ref?: React.Ref<ScrollViewInstance> }) {
  const store = useContext(StoreContext);
  const set = (node: ScrollViewInstance | null) => {
    if (store) store.scroller = node;
    if (typeof ref === 'function') ref(node);
    else if (ref) (ref as { current: ScrollViewInstance | null }).current = node;
  };
  const report = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    onScroll?.(e);
    const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
    store?.scrolled(contentOffset.y, Math.max(0, contentSize.height - layoutMeasurement.height));
  };
  const held = useSyncExternalStore(store ? store.subscribe : noSubscribe, () => store?.held ?? false);
  return <SettledScrollView ref={set} {...props} scrollEnabled={!held} onScroll={report} scrollEventThrottle={16} />;
}

/** One word on the sheet, which a chord can be dropped on. `offset` is where it starts in the line's words (chords left out). Outside a `ChordDragProvider` it is a plain view. */
export function ChordTarget({ line, offset, enabled, wash, children }: { line: number; offset: number; enabled: boolean; /** Behind the word while a chord is held over it. */ wash: string; children: ReactNode }) {
  const store = useContext(StoreContext);
  const ref = useRef<HostInstance>(null);
  const key = DragStore.key(line, offset);
  const over = useSyncExternalStore(store ? store.subscribe : noSubscribe, () => store?.hover === key);
  useEffect(() => {
    if (!store || !enabled) return;
    store.register(line, offset, ref.current);
    return () => store.register(line, offset, null);
  }, [store, enabled, line, offset]);
  return (
    // As tall as its row with its word at the bottom, so a chord can be let go over a word that has none yet.
    <View ref={ref} collapsable={false} style={[{ alignSelf: 'stretch', justifyContent: 'flex-end' }, over ? { backgroundColor: wash, borderRadius: radius.sm } : null]}>
      {children}
    </View>
  );
}

const noSubscribe = () => () => undefined;

/** The song's chords as a strip under the lyrics, to drag onto a word, when `shown` (View's Chord tray). Nothing shows while the sheet isn't on screen (editing in place, Learn). */
export function ChordDrawer({ song, shown }: { song: Song; shown: boolean }) {
  const store = useContext(StoreContext);
  const c = useColors();
  const words = useSyncExternalStore(store ? store.subscribe : noSubscribe, () => store?.count() ?? 0);
  const dragging = useSyncExternalStore(store ? store.subscribe : noSubscribe, () => !!store?.drag);
  if (!shown || !store || words === 0) return null;
  const { inKey, others } = offeredChords(song.key, song.lyrics);
  return (
    <View style={{ backgroundColor: c.surface, borderTopColor: c.border, borderTopWidth: 1, paddingVertical: space.sm, gap: space.xs }}>
      <Text style={{ color: c.inkSoft, fontSize: size.tiny, paddingHorizontal: space.lg }}>Drag a chord up onto a word</Text>
      <SettledScrollView horizontal scrollEnabled={!dragging} showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm, paddingHorizontal: space.lg }}>
        {[...inKey, ...others].map((chord) => (
          <Chip key={chord} chord={chord} store={store} />
        ))}
      </SettledScrollView>
    </View>
  );
}

function Chip({ chord, store }: { chord: string; store: DragStore }) {
  const c = useColors();
  const responder = useMemo(
    () =>
      PanResponder.create({
        // A sideways swipe scrolls the strip; the chord comes off it once the finger goes up (`liftsChord`).
        onMoveShouldSetPanResponder: (_e, g) => liftsChord(g.dx, g.dy),
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (e) => store.begin(chord, e.nativeEvent.pageX, e.nativeEvent.pageY),
        onPanResponderMove: (_e, g) => store.move(g.moveX, g.moveY),
        onPanResponderRelease: () => store.end(),
        onPanResponderTerminate: () => store.end(),
      }),
    [store, chord],
  );
  return (
    <View
      {...responder.panHandlers}
      accessible
      accessibilityRole="button"
      accessibilityLabel={`${chord} chord`}
      accessibilityHint="Drag up onto a word to put it there. Or tap a line, then a chord in the bar."
      style={{ minWidth: 52, height: 44, paddingHorizontal: space.md, borderRadius: radius.md, backgroundColor: c.fill, alignItems: 'center', justifyContent: 'center' }}
    >
      <Text style={{ color: c.ink, fontSize: size.body, fontWeight: weight.bold }}>{chord}</Text>
    </View>
  );
}
