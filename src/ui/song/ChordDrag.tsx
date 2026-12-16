import React, { createContext, useContext, useEffect, useMemo, useRef, useSyncExternalStore, type ReactNode } from 'react';
import { PanResponder, ScrollView, Text, View, type HostInstance } from 'react-native';
import { offeredChords } from '../../core/chords';
import { placeChordAt } from '../../core/chordDrop';
import { editSong } from '../../core/song';
import type { Song } from '../../core/types';
import type { Change } from '../../state/useSong';
import { tap } from '../kit';
import { radius, size, space, useColors, weight } from '../theme';

/**
 * Dragging a chord onto a word in the lyrics. The chord strip (`ChordDrawer`) sits under the lyrics, outside
 * the scrolling part, so a drag that starts on a chord belongs to the strip from the first touch and the lyrics
 * can't take it as a scroll. Each word on the sheet (`ChordTarget`) tells the store where it is; while a chord
 * is dragged the store works out which word is under the finger, and on letting go the chord goes in front of it
 * (src/core/chordDrop.ts). Typing the chord in Edit stays the way to place one without dragging.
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

/** What the words and the strip share: where each word is, the chord being dragged and the word it is over. */
class DragStore {
  private nodes = new Map<string, { line: number; offset: number; node: HostInstance }>();
  private rects = new Map<string, Rect>();
  private listeners = new Set<() => void>();
  drag: Drag | null = null;
  hover: string | null = null;
  /** Where the area the ghost is drawn in sits in the window. */
  origin = { x: 0, y: 0 };
  root: HostInstance | null = null;
  onDrop: (chord: string, line: number, offset: number) => void = () => undefined;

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
  /** How many words are on the sheet: none while Edit or Learn is open, so the strip is only there to drop on. */
  count = () => this.nodes.size;
  register(line: number, offset: number, node: HostInstance | null) {
    const key = DragStore.key(line, offset);
    if (node) this.nodes.set(key, { line, offset, node });
    else this.nodes.delete(key);
    this.emit();
  }
  begin(chord: string, x: number, y: number) {
    this.rects.clear();
    this.root?.measureInWindow((ox, oy) => (this.origin = { x: ox, y: oy }));
    this.nodes.forEach(({ node }, key) => node.measureInWindow((rx, ry, width, height) => this.rects.set(key, { x: rx, y: ry, width, height })));
    this.drag = { chord, x, y };
    this.hover = null;
    tap();
    this.emit();
  }
  move(x: number, y: number) {
    if (!this.drag) return;
    let over: string | null = null;
    this.rects.forEach((r, key) => {
      if (x >= r.x && x <= r.x + r.width && y >= r.y && y <= r.y + r.height) over = key;
    });
    if (over !== this.hover) tap();
    this.hover = over;
    this.drag = { ...this.drag, x, y };
    this.emit();
  }
  end() {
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

/** One word on the sheet, which a chord can be dropped on. `offset` is where it starts in the line's words (chords left out). Outside a `ChordDragProvider` it is a plain view. */
export function ChordTarget({ line, offset, enabled, children }: { line: number; offset: number; enabled: boolean; children: ReactNode }) {
  const store = useContext(StoreContext);
  const c = useColors();
  const ref = useRef<HostInstance>(null);
  const key = DragStore.key(line, offset);
  const over = useSyncExternalStore(store ? store.subscribe : noSubscribe, () => store?.hover === key);
  useEffect(() => {
    if (!store || !enabled) return;
    store.register(line, offset, ref.current);
    return () => store.register(line, offset, null);
  }, [store, enabled, line, offset]);
  return (
    <View ref={ref} collapsable={false} style={over ? { backgroundColor: c.accentSoft, borderRadius: radius.sm } : undefined}>
      {children}
    </View>
  );
}

const noSubscribe = () => () => undefined;

/** The song's chords as a strip under the lyrics, to drag onto a word. Nothing shows while the sheet isn't on screen (Edit, Learn). */
export function ChordDrawer({ song }: { song: Song }) {
  const store = useContext(StoreContext);
  const c = useColors();
  const words = useSyncExternalStore(store ? store.subscribe : noSubscribe, () => store?.count() ?? 0);
  if (!store || words === 0) return null;
  const { inKey, others } = offeredChords(song.key, song.lyrics);
  return (
    <View style={{ backgroundColor: c.surface, borderTopColor: c.border, borderTopWidth: 1, paddingVertical: space.sm, gap: space.xs }}>
      <Text style={{ color: c.inkSoft, fontSize: size.tiny, paddingHorizontal: space.lg }}>Drag a chord onto a word</Text>
      <ScrollView horizontal scrollEnabled={false} showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm, paddingHorizontal: space.lg }}>
        {[...inKey, ...others].map((chord) => (
          <Chip key={chord} chord={chord} store={store} />
        ))}
      </ScrollView>
    </View>
  );
}

function Chip({ chord, store }: { chord: string; store: DragStore }) {
  const c = useColors();
  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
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
      accessibilityHint="Drag onto a word to put it there. In Edit, tap a chord in the bar instead."
      style={{ minWidth: 52, height: 44, paddingHorizontal: space.md, borderRadius: radius.md, backgroundColor: c.fill, alignItems: 'center', justifyContent: 'center' }}
    >
      <Text style={{ color: c.ink, fontSize: size.body, fontWeight: weight.bold }}>{chord}</Text>
    </View>
  );
}
