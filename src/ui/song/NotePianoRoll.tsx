import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, PanResponder, Platform, Pressable, Text, View, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollViewInstance } from 'react-native';
import { barSeconds } from '../../core/drums';
import { edgeScrollStep } from '../../core/edgeScroll';
import { barIndexAt, barOneOf } from '../../core/grid';
import { applyDrag, draggedNotes, DRAG_SLOP, hitTest, isBlackKey, noteRect, pitchToY, rollBars, rollGeometry, rollPps, rollScrollY, snapTime, type Drag, type RollGeometry } from '../../core/noteEntry';
import { boxRect, withBoxed, type Box } from '../../core/notePicking';
import { clampVelocity } from '../../core/noteTrack';
import { barStrip, LOUDNESS_W, loudnessAt, loudnessBarAt, loudnessBars, noteOpacity } from '../../core/noteView';
import { gridLines } from '../../core/timeline';
import type { Note, Song } from '../../core/types';
import { useTextScale } from '../AppFont';
import { pressDim, pressPosition, tap } from '../kit';
import { pointerOnly } from '../pointer';
import { radius, selectionWash, size, space, stroke, useColors, weight } from '../theme';
import { HeldAnimatedScrollView, HeldScrollView, useHoldFlag } from './ScrollHold';
import { useSongAccent } from './TrackAccent';
import { turnedWith, type NoteEntry } from './useNoteEntry';

/**
 * The piano roll (src/core/noteEntry.ts): a keyboard down the left and the notes as bars across it in the track's
 * color, each with its name. It scrolls sideways through the song and up and down through the keys, under a strip with
 * the bars' numbers and the song's chords, and over a row with each note's loudness where there's room for one. Tap an
 * empty square to add a note (Draw), drag a note to move it, drag its right end to change its length, and in Erase tap
 * a note to delete it. In Select a tap on a note adds it to the picked ones or takes it out, a finger held on empty space
 * and dragged draws a box around more, and dragging a picked note moves them all. Where a touch lands is `hitTest`, what a
 * drag does is `draggedNotes` and `applyDrag`, and what a box takes is `withBoxed`; this only draws and passes the finger's
 * position on.
 *
 * Drags are a PanResponder that takes a touch when it starts on a note (as EqGraph's dots do), and holds both
 * scrolls still while one is held, since iOS hands a touch along the scroll's direction to the scroll view whatever is
 * under the finger. In Select it takes one on empty space too, and gives it up to the scrolls unless the finger holds
 * still first; a mouse needs no hold, since its wheel scrolls. Otherwise a touch on empty space is the Pressable's tap, or
 * scrolls. What doesn't change as the song plays
 * (the rows, the bar lines, the notes) is drawn apart from what does, so the playhead is all that's drawn again.
 */

/** Where the playhead sits from the left edge of the roll when it is brought back into view. */
const FOLLOW_LEAD = 40;
/** How long after a note was touched a tap on empty space is ignored, in milliseconds. */
const TAP_AFTER_DRAG = 300;
/** How long a finger holds still on empty space in Select before it draws a box, and how far it can stray before then (as useLift.ts). */
const BOX_HOLD_MS = 250;
const HOLD_SLOP = 10;
/** How near the roll's edge a box scrolls it, how often, and how far each time at the edge itself. */
const EDGE = 26;
const EDGE_MS = 16;
const EDGE_STEP = 7;
/** How far in from the left a note is put when the roll goes to it. */
const NOTE_LEAD = 20;
/** How long the roll rests after being scrolled before its loop moves to the bars it shows. */
const REST_MS = 400;
/** How wide "Loudness" is, in the size of its text: larger text would run past the keyboard over it. */
const LOUDNESS_WIDTH = 4.8;
/** A bar at the left edge with less of it than this in view isn't one the roll is on. */
const BAR_END = 0.25;
/** The strip of bar numbers over the roll, and the loudness row under it. */
const STRIP_H = 22;
const LOUDNESS_H = 52;
/** A note narrower than this has no room for its name. */
const NAMED_FROM = 28;
/** About how wide a letter of the strip is, as a share of its text's size. */
const LETTER = 0.64;
/** The web preview has no native driver. */
const NATIVE = Platform.OS !== 'web';

export function NotePianoRoll({ entry: e, rowH, keysW, loudness }: { entry: NoteEntry; rowH: number; /** The keyboard's width. */ keysW: number; /** Whether each note's loudness has a row under the roll. */ loudness: boolean }) {
  const c = useColors();
  const scale = useTextScale();
  const { gridSong: song, notes, snap, mode, running, color, transport } = e;
  const position = transport.position;
  const [view, setView] = useState({ w: 0, h: 0 });
  const pps = rollPps(song, view.w);
  const g = useMemo(() => rollGeometry(notes, pps, rowH), [notes, pps, rowH]);
  const bar = barSeconds(song);
  const width = Math.max(view.w, (barOneOf(song) + e.bars * bar) * pps);
  const height = g.rows * rowH;
  const [drag, setDrag] = useState<Drag | null>(null);
  // Both scrolls are held from the moment a note is touched, outside React state, so a quick drag isn't scrolled away first (ScrollHold.tsx).
  const sideways = useHoldFlag();
  const upDown = useHoldFlag();
  const hold = useCallback(
    (held: boolean) => {
      sideways.set(held);
      upDown.set(held);
    },
    [sideways, upDown],
  );
  const across = useRef<ScrollViewInstance>(null);
  const down = useRef<ScrollViewInstance>(null);
  const scrolled = useRef({ x: 0, y: 0 });
  const scrollX = useRef(new Animated.Value(0)).current;
  const shift = useMemo(() => ({ transform: [{ translateX: scrollX.interpolate({ inputRange: [0, 1], outputRange: [0, -1] }) }] }), [scrollX]);
  // Which screenful it's scrolled to: only the notes on it and either side of it are drawn.
  const [screen, setScreen] = useState(0);

  const latest = useRef({ entry: e, g, viewW: view.w, viewH: view.h, width, height });
  latest.current = { entry: e, g, viewW: view.w, viewH: view.h, width, height };

  // ==== Dragging a note, and a box around several ====
  const held = useRef<NoteHeld | BoxHeld | null>(null);
  const [box, setBox] = useState<Box | null>(null);
  // What the box takes while it's drawn, which becomes what's picked when it's let go.
  const [boxed, setBoxed] = useState<readonly string[] | null>(null);
  // When a touch the roll took last ended. The web sends a click after the mouse is let go, and that tap on empty space must not add a note under a note that was just picked or dragged.
  const tookAt = useRef(0);
  const responder = useMemo(() => {
    const letGo = () => {
      const h = held.current;
      if (h?.kind === 'box') {
        if (h.timer) clearTimeout(h.timer);
        if (h.scroll) clearInterval(h.scroll);
        if (h.ids) {
          setBox(null);
          setBoxed(null);
        }
      }
      held.current = null;
      tookAt.current = Date.now();
      hold(false);
      setDrag(null);
    };
    /** The box from where it was started to where the finger is now, over the roll as it's scrolled now. */
    const grow = (h: BoxHeld) => {
      const { entry: now, g: geo } = latest.current;
      const to: Box = { x0: h.x, y0: h.y, x1: h.x + h.dx + scrolled.current.x - h.from.x, y1: h.y + h.dy + scrolled.current.y - h.from.y };
      const ids = withBoxed(h.had, now.notes, geo, to);
      // A tick each time it takes another note, or lets one go.
      if (ids.length !== h.ids?.length) tap();
      h.ids = ids;
      setBox(to);
      setBoxed(ids);
    };
    /** Scrolls the roll while the finger is near its edge, and the box with it. */
    const scrollAtEdge = (h: BoxHeld) => {
      // Not under a finger that has only been put down there.
      if (Math.hypot(h.dx, h.dy) < HOLD_SLOP) return;
      const { viewW, viewH, width: w, height: ht } = latest.current;
      const at = scrolled.current;
      const x = clampTo(at.x + edgeScrollStep(h.x - h.from.x + h.dx, 0, viewW, EDGE, EDGE_STEP), w - viewW);
      const y = clampTo(at.y + edgeScrollStep(h.y - h.from.y + h.dy, 0, viewH, EDGE, EDGE_STEP), ht - viewH);
      if (x === at.x && y === at.y) return;
      if (x !== at.x) across.current?.scrollTo({ x, animated: false });
      if (y !== at.y) down.current?.scrollTo({ y, animated: false });
      scrolled.current = { x, y };
      grow(h);
    };
    const startBox = (h: BoxHeld) => {
      if (h.timer) clearTimeout(h.timer);
      h.timer = null;
      hold(true);
      following.current = false;
      h.scroll = setInterval(() => scrollAtEdge(h), EDGE_MS);
      grow(h);
    };
    return PanResponder.create({
      // A touch that starts on a note is the roll's, and in Select one on empty space; anything else is the Pressable's tap or scrolls.
      onStartShouldSetPanResponderCapture: (ev) => {
        const { entry: now, g: geo } = latest.current;
        // Erase takes no drags: a tap on a note is the Pressable's.
        if (now.mode === 'erase') return false;
        const { locationX: x, locationY: y } = ev.nativeEvent;
        const hit = hitTest(now.notes, geo, x, y);
        if (hit.kind === 'empty') {
          held.current = now.mode === 'select' ? { kind: 'box', x, y, from: { ...scrolled.current }, dx: 0, dy: 0, had: now.picked, ids: null, timer: null, scroll: null, scrolling: false } : null;
          if (held.current && pointerOnly()) hold(true);
          return !!held.current;
        }
        const was = now.mode === 'select' && now.picked.includes(hit.id);
        const ids = now.mode !== 'select' ? [hit.id] : was ? now.picks.map((n) => n.id) : [...now.picks.map((n) => n.id), hit.id];
        // Several are only ever moved: a length is one note's.
        held.current = { kind: ids.length > 1 ? 'move' : hit.kind, id: hit.id, ids, was, moved: false };
        hold(true);
        return true;
      },
      // The scrolls can have a finger on empty space until it has held still long enough for a box.
      onPanResponderTerminationRequest: () => held.current?.kind === 'box' && !held.current.ids,
      onPanResponderGrant: () => {
        const h = held.current;
        if (!h) return;
        const { entry: now } = latest.current;
        if (h.kind === 'box') {
          if (!pointerOnly()) h.timer = setTimeout(() => startBox(h), BOX_HOLD_MS);
        } else if (now.mode !== 'select') now.pickOnly(h.id);
        else if (!h.was) {
          now.setPicked(h.ids);
          const n = now.notes.find((x) => x.id === h.id);
          if (n) now.hear(n.pitch, n.velocity);
        }
      },
      onPanResponderMove: (_ev, s) => {
        const h = held.current;
        if (!h) return;
        if (h.kind === 'box') {
          h.dx = s.dx;
          h.dy = s.dy;
          if (h.ids) return grow(h);
          const far = Math.hypot(s.dx, s.dy);
          if (pointerOnly()) {
            if (far >= DRAG_SLOP) startBox(h);
          } else if (far > HOLD_SLOP) {
            if (h.timer) clearTimeout(h.timer);
            h.timer = null;
            h.scrolling = true;
          }
          return;
        }
        if (!h.moved && Math.hypot(s.dx, s.dy) < DRAG_SLOP) return;
        h.moved = true;
        // A tick each time the note lands on another pitch or step.
        const { entry: now, g: geo } = latest.current;
        const d: Drag = { kind: h.kind, id: h.id, ids: h.ids, dx: s.dx, dy: s.dy };
        const to = draggedNotes(now.notes, d, geo, now.gridSong, now.snap).get(h.id);
        const at = to ? `${to.pitch}:${to.start}:${to.length}` : '';
        if (h.last === at) return;
        if (h.last !== undefined) tap();
        h.last = at;
        setDrag(d);
      },
      onPanResponderRelease: (_ev, s) => {
        const h = held.current;
        const { entry: now, g: geo } = latest.current;
        letGo();
        if (!h) return;
        if (h.kind === 'box') {
          if (h.ids) now.setPicked(h.ids);
          else if (!h.scrolling) now.setPicked([]);
          return;
        }
        if (!h.moved) {
          if (h.was) now.setPicked(now.picked.filter((id) => id !== h.id));
          return;
        }
        const d: Drag = { kind: h.kind, id: h.id, ids: h.ids, dx: s.dx, dy: s.dy };
        const to = draggedNotes(now.notes, d, geo, now.gridSong, now.snap).get(h.id);
        if (!to) return;
        now.edit((ns) => applyDrag(ns, d, geo, now.gridSong, now.snap));
        now.hear(to.pitch, to.velocity);
      },
      onPanResponderTerminate: letGo,
    });
  }, [hold]);
  useEffect(
    () => () => {
      const h = held.current;
      if (h?.kind !== 'box') return;
      if (h.timer) clearTimeout(h.timer);
      if (h.scroll) clearInterval(h.scroll);
    },
    [],
  );
  const dragged = useMemo(() => (drag ? draggedNotes(notes, drag, g, song, snap) : null), [notes, drag, g, song, snap]);
  const shownPicked = boxed ?? e.picked;
  const picked = useMemo(() => new Set(shownPicked), [shownPicked]);

  // ==== Scrolling ====
  const resting = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (resting.current && clearTimeout(resting.current)), []);
  const rest = useCallback(() => {
    if (resting.current) clearTimeout(resting.current);
    resting.current = setTimeout(() => {
      const { entry: now, g: geo, viewW } = latest.current;
      now.setRest({ first: barIndexAt(now.gridSong, scrolled.current.x / geo.pps + barSeconds(now.gridSong) * BAR_END), count: rollBars(viewW) });
    }, REST_MS);
  }, []);
  const onScrollX = useMemo(
    () =>
      Animated.event([{ nativeEvent: { contentOffset: { x: scrollX } } }], {
        useNativeDriver: NATIVE,
        listener: (ev: NativeSyntheticEvent<NativeScrollEvent>) => {
          scrolled.current.x = ev.nativeEvent.contentOffset.x;
          setScreen(Math.floor(scrolled.current.x / Math.max(1, latest.current.viewW)));
          rest();
        },
      }),
    [scrollX, rest],
  );
  // It opens on the bar the playhead is in, with that bar's notes in the middle.
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current || view.w === 0 || view.h === 0) return;
    opened.current = true;
    const from = Math.max(0, barOneOf(song) + barIndexAt(song, position) * bar);
    const to = { x: Math.min(from * pps, Math.max(0, width - view.w)), y: rollScrollY(g, notes, from, view.w / pps, view.h) };
    scrolled.current = to;
    across.current?.scrollTo({ x: to.x, animated: false });
    down.current?.scrollTo({ y: to.y, animated: false });
    rest();
    // Once, when its size is known.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);
  // The playhead is brought back into view as it moves, until the person scrolls away while the song plays; the next Play follows again.
  const following = useRef(true);
  useEffect(() => {
    if (running) following.current = true;
  }, [running]);
  useEffect(() => {
    if (!opened.current || !following.current) return;
    const x = position * pps;
    if (x < scrolled.current.x - 1 || x > scrolled.current.x + view.w - (running ? FOLLOW_LEAD : 0)) across.current?.scrollTo({ x: Math.max(0, x - FOLLOW_LEAD), animated: false });
  }, [running, position, pps, view.w]);
  // Notes moved out of view by an octave, or copied somewhere else, are followed there.
  const moved = e.moved;
  useEffect(() => {
    if (!moved || !opened.current) return;
    const { x, y } = scrolled.current;
    const first = moved.notes[0]!;
    const top = pitchToY(latest.current.g, Math.max(...moved.notes.map((n) => n.pitch)));
    const bottom = pitchToY(latest.current.g, Math.min(...moved.notes.map((n) => n.pitch))) + rowH;
    // The ones that are out of view, or the first of them where they don't all fit.
    if (top < y || bottom > y + view.h) {
      const at = bottom - top > view.h ? pitchToY(latest.current.g, first.pitch) - (view.h - rowH) / 2 : (top + bottom - view.h) / 2;
      down.current?.scrollTo({ y: Math.max(0, at), animated: true });
    }
    const left = Math.min(...moved.notes.map((n) => n.start)) * pps;
    if (left < x || left > x + view.w - FOLLOW_LEAD) across.current?.scrollTo({ x: Math.max(0, left - NOTE_LEAD), animated: true });
    // Only when an edit asks for it, not whenever the notes change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moved?.n]);

  const { hear } = e;
  const heard = useRef(hear);
  heard.current = hear;
  const hearKey = useCallback((pitch: number) => heard.current(pitch), []);
  const loop = e.loopShown;
  return (
    <View style={{ flex: 1 }}>
      <View style={{ marginLeft: keysW, overflow: 'hidden' }}>
        <Animated.View style={[{ width }, shift]}>
          <Strip entry={e} pps={pps} width={width} />
        </Animated.View>
      </View>
      <HeldScrollView
        ref={down}
        flag={upDown}
        nestedScrollEnabled
        scrollEventThrottle={32}
        onScroll={(ev) => {
          scrolled.current.y = ev.nativeEvent.contentOffset.y;
        }}
        onLayout={(ev) => {
          const h = ev.nativeEvent.layout.height;
          setView((v) => (v.h === h ? v : { ...v, h }));
        }}
        style={{ flex: 1, borderRadius: radius.md, backgroundColor: c.surface }}
      >
        <View style={{ flexDirection: 'row', height }}>
          <Keyboard g={g} width={keysW} nameOf={e.nameOf} lit={e.sounding.join()} color={color} onKey={hearKey} />
          <HeldAnimatedScrollView
            ref={across}
            flag={sideways}
            horizontal
            showsHorizontalScrollIndicator={false}
            scrollEventThrottle={16}
            onScroll={onScrollX}
            onScrollBeginDrag={() => {
              if (running) following.current = false;
            }}
            onLayout={(ev) => {
              const w = ev.nativeEvent.layout.width;
              setView((v) => (v.w === w ? v : { ...v, w }));
            }}
            style={{ flex: 1 }}
          >
            <View {...responder.panHandlers} style={{ width, height }}>
              <Pressable
                accessibilityLabel={mode === 'draw' ? 'Piano roll. Tap an empty square to add a note.' : mode === 'erase' ? 'Piano roll. Tap a note to delete it.' : 'Piano roll. Tap notes to pick them.'}
                onPress={(ev) => {
                  if (held.current || Date.now() - tookAt.current < TAP_AFTER_DRAG) return;
                  const p = pressPosition(ev);
                  if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) return;
                  if (mode === 'erase') {
                    const hit = hitTest(notes, g, p.x, p.y);
                    if (hit.kind !== 'empty') e.erase(hit.id);
                    return;
                  }
                  e.addAt(p.x, p.y, g);
                }}
                style={{ width, height }}
              >
                {view.w > 0 ? (
                  <>
                    <Rows g={g} song={song} width={width} />
                    {loop ? <View pointerEvents="none" style={{ position: 'absolute', left: loop.start * pps, width: (loop.end - loop.start) * pps, top: 0, height, backgroundColor: selectionWash(c), borderLeftWidth: stroke.ring, borderRightWidth: stroke.ring, borderColor: c.accent }} /> : null}
                    {box ? <BoxShown box={box} /> : null}
                    <Notes notes={notes} g={g} from={(screen - 1) * view.w} to={(screen + 2) * view.w} dragged={dragged} picked={picked} color={color} nameOf={e.nameOf} />
                    {position * pps <= width ? <View pointerEvents="none" style={{ position: 'absolute', left: position * pps - 1.5, top: 0, width: 3, height, backgroundColor: c.playhead }} /> : null}
                  </>
                ) : null}
              </Pressable>
            </View>
          </HeldAnimatedScrollView>
        </View>
      </HeldScrollView>
      {loudness ? (
        <View style={{ flexDirection: 'row', height: LOUDNESS_H, marginTop: space.sm }}>
          <View style={{ width: keysW, justifyContent: 'center' }}>
            <Text numberOfLines={1} style={{ color: c.inkSoft, fontSize: Math.min(size.tiny, keysW / LOUDNESS_WIDTH / scale), fontWeight: weight.medium }}>Loudness</Text>
          </View>
          <View style={{ flex: 1, borderRadius: radius.sm, backgroundColor: c.surface, overflow: 'hidden' }}>
            <Animated.View style={[{ width, height: LOUDNESS_H }, shift]}>
              <LoudnessRow entry={e} pps={pps} picked={picked} />
            </Animated.View>
          </View>
        </View>
      ) : null}
    </View>
  );
}

/** A note held by a finger: the notes that go with it, whether it was picked already, and where it last was. */
interface NoteHeld {
  kind: 'move' | 'resize';
  id: string;
  ids: readonly string[];
  was: boolean;
  moved: boolean;
  last?: string;
}

/** A finger on empty space in Select: where it landed on the roll and where the roll was scrolled to then, how far it has gone, and what was picked. */
interface BoxHeld {
  kind: 'box';
  x: number;
  y: number;
  from: { x: number; y: number };
  dx: number;
  dy: number;
  had: readonly string[];
  /** What the box has picked, null until there is one. */
  ids: readonly string[] | null;
  timer: ReturnType<typeof setTimeout> | null;
  scroll: ReturnType<typeof setInterval> | null;
  /** It moved before it had held still, so it's a scroll and picks nothing. */
  scrolling: boolean;
}

const clampTo = (at: number, most: number) => Math.max(0, Math.min(at, most));

function BoxShown({ box }: { box: Box }) {
  const c = useColors();
  const r = boxRect(box);
  return <View pointerEvents="none" style={{ position: 'absolute', left: r.x, top: r.y, width: r.w, height: r.h, borderRadius: radius.xxs, borderWidth: stroke.ring, borderColor: c.accent, backgroundColor: selectionWash(c) }} />;
}

/** The bars' numbers and the song's chords over the roll. A tap moves the playhead to the beat tapped. */
function Strip({ entry: e, pps, width }: { entry: NoteEntry; pps: number; width: number }) {
  const c = useColors();
  const songAccent = useSongAccent();
  const scale = useTextScale();
  const { gridSong: song, chords, first, bars } = e;
  const strip = useMemo(() => barStrip(song, first, bars - first, chords, pps, (t) => t.length * size.caption * LETTER * scale), [song, first, bars, chords, pps, scale]);
  const text = { position: 'absolute', top: 2, fontSize: size.caption } as const;
  return (
    <Pressable accessibilityLabel="Bars and chords. Tap to move the playhead." onPress={(ev) => e.onSeek(snapTime(song, pressPosition(ev).x / pps, 1))} style={{ width, height: Math.round(STRIP_H * scale), cursor: 'pointer' }}>
      {strip.bars.map((b) => (
        <Text key={b.text} style={[text, { left: b.x + 2, color: c.inkSoft, fontWeight: weight.semibold }]}>{b.text}</Text>
      ))}
      {strip.chords.map((ch, i) => (
        <Text key={i} numberOfLines={1} style={[text, { left: ch.x + 2, color: songAccent, fontWeight: weight.bold }]}>{ch.text}</Text>
      ))}
    </Pressable>
  );
}

/** A name written on a row `h` tall, which larger text can't make taller: as large as `micro`, or as fits. The app's text is drawn at `scale`. */
const rowText = (h: number, scale: number) => ({ fontSize: Math.min(size.micro, ((h - 2) * 0.85) / scale), lineHeight: h / scale });

/** The keyboard down the left: each key plays its note, and lights up while the song plays it. */
const Keyboard = memo(function Keyboard({ g, width, nameOf, lit, color, onKey }: { g: RollGeometry; width: number; nameOf: (pitch: number) => string; /** The pitches sounding, joined, so it's only drawn again when they change. */ lit: string; color: string; onKey: (pitch: number) => void }) {
  const c = useColors();
  const scale = useTextScale();
  const sounding = new Set(lit.split(',').filter(Boolean).map(Number));
  return (
    <View style={{ width, height: g.rows * g.rowH, backgroundColor: c.keyWhite }}>
      {Array.from({ length: g.rows }, (_, i) => g.top - i).map((pitch) => {
        const black = isBlackKey(pitch);
        const on = sounding.has(pitch);
        // Two white keys meet halfway across the black one between them, and at the row's edge where there's none (B and C, E and F).
        const edge = black ? g.rowH / 2 : isBlackKey(pitch - 1) ? null : g.rowH - 1;
        return (
          <Pressable
            key={pitch}
            accessibilityRole="button"
            accessibilityLabel={`Hear ${nameOf(pitch)}`}
            onPress={() => onKey(pitch)}
            style={pressDim({ position: 'absolute', top: pitchToY(g, pitch), height: g.rowH, left: 0, width, justifyContent: 'center', backgroundColor: on && !black ? color : 'transparent' })}
          >
            {edge === null ? null : <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: edge, height: 1, backgroundColor: c.controlEdge, opacity: 0.4 }} />}
            {black ? (
              <View pointerEvents="none" style={{ width: Math.round(width * 0.62), height: g.rowH - 1, borderTopRightRadius: radius.xs, borderBottomRightRadius: radius.xs, backgroundColor: on ? color : c.keyBlack }} />
            ) : (
              <Text selectable={false} style={{ textAlign: 'right', paddingRight: space.xsm, color: on ? c.onTrack : c.keyLabel, ...rowText(g.rowH, scale), fontWeight: weight.semibold }}>{nameOf(pitch)}</Text>
            )}
          </Pressable>
        );
      })}
    </View>
  );
});

/** The rows, darker for a black key, and a line at every beat, stronger at a bar (src/core/grid.ts). */
const Rows = memo(function Rows({ g, song, width }: { g: RollGeometry; song: Song; width: number }) {
  const c = useColors();
  const height = g.rows * g.rowH;
  return (
    <>
      {Array.from({ length: g.rows }, (_, i) => g.top - i).map((pitch) =>
        isBlackKey(pitch) ? (
          <View key={pitch} pointerEvents="none" style={{ position: 'absolute', left: 0, width, top: pitchToY(g, pitch), height: g.rowH, backgroundColor: c.fill }} />
        ) : isBlackKey(pitch - 1) ? null : (
          <View key={pitch} pointerEvents="none" style={{ position: 'absolute', left: 0, width, top: pitchToY(g, pitch) + g.rowH - 1, height: 1, backgroundColor: c.border }} />
        ),
      )}
      {gridLines(g.pps, song, width, 0).map((l) => (
        <View key={l.at} pointerEvents="none" style={{ position: 'absolute', left: l.at * g.pps, top: 0, width: 1, height, backgroundColor: l.bar ? c.inkFaint : c.border }} />
      ))}
    </>
  );
});

/** The notes from `from` to `to` points across: a bar in the track's color with its name and a grip at the end that stretches it, and the picked ones outlined. */
const Notes = memo(function Notes({ notes, g, from, to, dragged, picked, color, nameOf }: { notes: readonly Note[]; g: RollGeometry; from: number; to: number; /** The notes being dragged, where they are now. */ dragged: ReadonlyMap<string, Note> | null; picked: ReadonlySet<string>; color: string; nameOf: (pitch: number) => string }) {
  const c = useColors();
  const scale = useTextScale();
  return (
    <>
      {notes.map((saved) => {
        const n = dragged?.get(saved.id) ?? saved;
        const r = noteRect(g, n);
        if (r.x + r.w < from || r.x > to) return null;
        const on = picked.has(saved.id);
        return (
          <View
            key={saved.id}
            pointerEvents="none"
            accessibilityLabel={`${nameOf(n.pitch)} note${on ? ', picked' : ''}`}
            style={{ position: 'absolute', left: r.x, top: r.y + 1, width: Math.max(4, r.w - 2), height: r.h - 2, borderRadius: radius.xs, backgroundColor: color, opacity: on ? 1 : noteOpacity(n.velocity), overflow: 'visible' }}
          >
            {r.w >= NAMED_FROM ? <Text selectable={false} numberOfLines={1} style={{ position: 'absolute', left: space.xsm, right: space.sm, top: 0, color: c.onTrack, ...rowText(r.h - 2, scale), fontWeight: weight.bold }}>{nameOf(n.pitch)}</Text> : null}
            <View style={{ position: 'absolute', right: 3, top: (r.h - 2) * 0.25, height: (r.h - 2) * 0.5, width: 3, borderRadius: radius.xxs, backgroundColor: c.onTrack }} />
            {on ? <View style={{ position: 'absolute', left: -stroke.ring, right: -stroke.ring, top: -stroke.ring, bottom: -stroke.ring, borderRadius: radius.xs + stroke.ring, borderWidth: stroke.ring, borderColor: c.ink }} /> : null}
          </View>
        );
      })}
    </>
  );
});

/** Each note's loudness as a bar under it: drag one up or down, and the other picked notes go with it when it's one of them. The same as the knob, so VoiceOver passes it by. */
function LoudnessRow({ entry: e, pps, picked }: { entry: NoteEntry; pps: number; picked: ReadonlySet<string> }) {
  const c = useColors();
  const { notes, color } = e;
  const bars = useMemo(() => loudnessBars(notes, pps), [notes, pps]);
  const [turning, setTurning] = useState<{ id: string; velocity: number } | null>(null);
  const latest = useRef({ entry: e, bars });
  latest.current = { entry: e, bars };
  const held = useRef<{ id: string; y: number } | null>(null);
  const responder = useMemo(() => {
    const at = (dy: number) => loudnessAt((held.current?.y ?? 0) + dy, LOUDNESS_H);
    return PanResponder.create({
      onStartShouldSetPanResponder: (ev) => {
        const id = loudnessBarAt(latest.current.bars, ev.nativeEvent.locationX);
        held.current = id ? { id, y: ev.nativeEvent.locationY } : null;
        return !!id;
      },
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => held.current && setTurning({ id: held.current.id, velocity: at(0) }),
      onPanResponderMove: (_ev, s) => held.current && setTurning({ id: held.current.id, velocity: at(s.dy) }),
      onPanResponderRelease: (_ev, s) => {
        if (held.current) latest.current.entry.setLoudness(held.current.id, at(s.dy));
        setTurning(null);
      },
      onPanResponderTerminate: () => setTurning(null),
    });
  }, []);
  const turned = new Set(turning ? turnedWith(e.picked, turning.id) : []);
  const by = turning ? turning.velocity - (bars.find((b) => b.id === turning.id)?.velocity ?? turning.velocity) : 0;
  return (
    <View {...responder.panHandlers} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ flex: 1, cursor: 'ns-resize' as never }}>
      {bars.map((b) => {
        const velocity = turned.has(b.id) ? clampVelocity(b.velocity + by) : b.velocity;
        return <View key={b.id} pointerEvents="none" style={{ position: 'absolute', left: b.x + 2, bottom: 0, width: LOUDNESS_W, height: Math.max(3, (velocity / 127) * LOUDNESS_H), borderTopLeftRadius: radius.xxs, borderTopRightRadius: radius.xxs, backgroundColor: picked.has(b.id) ? c.ink : color }} />;
      })}
    </View>
  );
}
