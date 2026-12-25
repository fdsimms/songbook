import React, { useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, Pressable, View } from 'react-native';
import { steppedOn } from '../../core/detents';
import type { SnapGrid } from '../../core/grid';
import { isMadeTrack, playedOf } from '../../core/madeClips';
import type { Stretch } from '../../core/stretch';
import { barBeatLabel, fadesOf, formatTenths, setFade, slipClip, snapBy, snapMove, trimEnd, trimStart } from '../../core/timeline';
import type { Clip, Song } from '../../core/types';
import type { Storage } from '../../state/storage';
import { tap, pressTime } from '../kit';
import { SelectionDot } from '../RowSelection';
import { radius, stroke, useColors } from '../theme';
import { ClipBadge } from './ClipBadge';
import { CLIP_CORNER, CLIP_RING, ClipFace } from './ClipFace';
import { useLifted, type ClipLift } from './ClipLift';
import { useClipStretch } from './ClipStretch';
import { CutSurface } from './DrawCut';
import { fingerAt } from './fingerAt';
import { RestOfRecording } from './RestOfRecording';
import { useScrollHold } from './ScrollHold';
import { DOUBLE_TAP_MS } from './useFaderTouch';

/**
 * When a clip or one of its edges was last let go of. In a browser, letting go after a drag also
 * clicks whatever is under the pointer, the timeline, which would move the playhead and close the clip
 * panel; a timeline tap this soon after is that click, not a tap.
 */
let dragEndedAt = 0;
const dragEnded = () => void (dragEndedAt = Date.now());
export const justDragged = () => Date.now() - dragEndedAt < 300;

/**
 * What dragging an open clip does while a button in its panel is on: Slide the sound moves the recording inside the
 * clip, whose edges stay, and Stretch makes its edges play it slower or faster (ClipStretch.tsx).
 */
export type ClipMode = 'slide' | 'stretch';

/** Two taps on a clip closer together than this open its panel. */

/** A clip on its track: tap it to open it, hold it to lift it (ClipLift.tsx), and once it's open drag it along, its edges to trim it and its top corners' dots to fade it. */
export function ClipBlock({
  rowH,
  song,
  clip,
  pps,
  color,
  dim,
  selected,
  picking,
  shift,
  storage,
  onPress,
  onSettings,
  onDrag,
  onMove,
  onTrim,
  onCut,
  locked,
  snap,
  lift,
  lifts,
  mode,
  onStretch,
}: {
  rowH: number;
  song: Song;
  clip: Clip;
  pps: number;
  color: string;
  dim: boolean;
  /** Open, or one of the clips picked while `picking`. */
  selected: boolean;
  /** Several clips are being picked and this one can be: it shows its dot, and has no trim or fade handles. */
  picking: boolean;
  /** Seconds it's drawn along by while another picked clip is dragged (`groupShift`). */
  shift: number;
  storage: Storage | null;
  onPress: () => void;
  /** A second tap on the clip within `DOUBLE_TAP_MS` of the first (not while picking). */
  onSettings?: () => void;
  /** While picking: how far a drag has gone, in seconds, and null once it's let go of, so the other picked clips follow it. */
  onDrag?: (by: number | null) => void;
  /** A selected clip dragged sideways, by this many seconds. */
  onMove: (by: number) => void;
  /** The clip trimmed by dragging one of its edges. */
  onTrim: (next: Clip) => void;
  /** The clip cut in two at this time, by a line drawn down through it. */
  onCut: (at: number) => void;
  locked: boolean;
  /** What a drag lands on while Snap is on (`snapGridFor`); null otherwise. */
  snap: SnapGrid | null;
  lift: ClipLift;
  /** The clips a hold on this one lifts: this one, or with it all the picked ones. None for one that can't be picked while others are. */
  lifts: readonly string[];
  /** What dragging does while a button in its panel is on. */
  mode: ClipMode | null;
  /** An edge let go of while `mode` is stretch. */
  onStretch: (to: Stretch) => void;
}) {
  const sliding = mode === 'slide';
  const c = useColors();
  const take = song.takes.find((t) => t.id === clip.takeId);
  const [drag, setDrag] = useState(0);
  // iOS gives a sideways drag to the timeline before the clip's responder can ask for it, so a touch on a
  // draggable clip (its body, edges and fade dots) holds the timeline still for as long as the finger is down.
  // A swipe anywhere else, selected clip or not, still scrolls.
  const holdTimeline = useScrollHold('across');
  // The same for the page, for a cut drawn down through a clip a long press has just opened (DrawCut.tsx).
  const holdPage = useScrollHold('down');
  // How far the sound has been slid inside the clip, in pixels, until it's let go.
  const [slid, setSlid] = useState(0);
  // An edge being dragged, and by how far: the clip is drawn trimmed until it's let go.
  const [edge, setEdge] = useState<{ side: 'start' | 'end'; dx: number } | null>(null);
  // A fade dot being dragged, and the fade it's at: the clip is drawn with it until it's let go.
  const [fade, setFade_] = useState<{ side: 'in' | 'out'; seconds: number } | null>(null);
  // An edge at `edgeAt` dragged by `dx` pixels, in seconds, moved on to the nearest beat when snapping.
  const seconds = (edgeAt: number, dx: number) => snapBy(edgeAt, dx / pps, snap);
  // The whole clip dragged by `dx` pixels, which keeps how far off the beat it was (`snapMove`).
  const movedBy = (dx: number) => snapMove(clip.start, dx / pps, snap);
  // A Drums or note track's clip reaches no further than its sound's played part (`playedOf`).
  const owner = song.tracks.find((t) => t.clips.some((c) => c.id === clip.id));
  const reach = owner && isMadeTrack(owner) ? playedOf(song, owner) : null;
  const trimmed = (side: 'start' | 'end', dx: number): Clip =>
    side === 'start' ? trimStart(clip, seconds(clip.start, dx)) : take ? trimEnd(clip, reach === null ? take : { duration: reach }, seconds(clip.start + clip.length, dx)) : clip;
  const slidBy = (dx: number) => (take ? slipClip(clip, take, dx / pps) : clip);
  // Set while an edge handle has the touch, so the clip's own drag doesn't take it over.
  const onEdge = useRef(false);
  const lifted = useLifted(lift, clip.id);
  const stretch = useClipStretch({ song, clip, pps, snap, on: mode === 'stretch' && selected && !locked && !lifted, onEdge, onLetGo: dragEnded, onStretch });
  const shown = stretch.shown ? stretch.shown : edge ? trimmed(edge.side, edge.dx) : fade ? setFade(clip, fade.side, fade.seconds) : slid ? slidBy(slid) : clip;
  const w = Math.max(4, shown.length * pps);
  const lastTap = useRef(0);
  // How far the snapped clip was moved at the last drag event, so a tick is given when it lands on another beat.
  const lastStep = useRef(0);
  const now = { selected: selected && !locked, pps, onDrag, onMove, onTrim, trimmed, seconds, movedBy, slidBy, sliding, clip, snapping: !!snap };
  const latest = useRef(now);
  latest.current = now;
  // Where the finger is, for the lift to carry on from; null for a pointer that isn't one (a mouse in the web preview), which can't carry a clip to another track.
  const finger = useRef<{ x: number; y: number } | null>(null);
  // Gone from the song mid-lift (the other device): nothing is left to carry it.
  useEffect(() => () => void lift.end(clip.id, false), [lift, clip.id]);
  // Only a selected clip drags, so a swipe over the timeline still scrolls it.
  const responder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponderCapture: (_e, g) => !onEdge.current && !lift.get() && latest.current.selected && Math.abs(g.dx) > 3 && Math.abs(g.dx) > Math.abs(g.dy),
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => {
          lastStep.current = 0;
        },
        onPanResponderMove: (_e, g) => {
          if (latest.current.sliding) return setSlid(g.dx);
          setDrag(g.dx);
          const by = latest.current.movedBy(g.dx);
          if (latest.current.snapping && steppedOn(lastStep.current, by)) tap();
          lastStep.current = by;
          latest.current.onDrag?.(by);
        },
        onPanResponderRelease: (_e, g) => {
          dragEnded();
          setDrag(0);
          setSlid(0);
          if (latest.current.sliding) return void (g.dx !== 0 && latest.current.onTrim(latest.current.slidBy(g.dx)));
          latest.current.onDrag?.(null);
          const by = latest.current.movedBy(g.dx);
          if (Math.abs(g.dx) > 0 && by !== 0) latest.current.onMove(by);
        },
        onPanResponderTerminate: () => {
          setDrag(0);
          setSlid(0);
          latest.current.onDrag?.(null);
        },
      }),
    [],
  );
  const edgeResponder = (side: 'start' | 'end') =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => latest.current.selected,
      onMoveShouldSetPanResponder: () => latest.current.selected,
      onPanResponderGrant: () => {
        onEdge.current = true;
        lastStep.current = 0;
        setEdge({ side, dx: 0 });
      },
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_e, g) => {
        const l = latest.current;
        const by = l.seconds(side === 'start' ? l.clip.start : l.clip.start + l.clip.length, g.dx);
        if (l.snapping && steppedOn(lastStep.current, by)) tap();
        lastStep.current = by;
        setEdge({ side, dx: g.dx });
      },
      onPanResponderRelease: (_e, g) => {
        dragEnded();
        onEdge.current = false;
        setEdge(null);
        if (Math.abs(g.dx) > 0) latest.current.onTrim(latest.current.trimmed(side, g.dx));
      },
      onPanResponderTerminate: () => {
        onEdge.current = false;
        setEdge(null);
      },
    });
  // A dot in a top corner: drag it along to set how long the clip fades in or out.
  const fadeResponder = (side: 'in' | 'out') => {
    let from = 0;
    const at = (dx: number) => from + (side === 'in' ? dx : -dx) / latest.current.pps;
    return PanResponder.create({
      onStartShouldSetPanResponder: () => latest.current.selected,
      onMoveShouldSetPanResponder: () => latest.current.selected,
      onPanResponderGrant: () => {
        onEdge.current = true;
        const fades = fadesOf(latest.current.clip);
        from = side === 'in' ? fades.fadeIn : fades.fadeOut;
        setFade_({ side, seconds: from });
      },
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_e, g) => setFade_({ side, seconds: at(g.dx) }),
      onPanResponderRelease: (_e, g) => {
        dragEnded();
        onEdge.current = false;
        setFade_(null);
        latest.current.onTrim(setFade(latest.current.clip, side, at(g.dx)));
      },
      onPanResponderTerminate: () => {
        onEdge.current = false;
        setFade_(null);
      },
    });
  };
  const fadeInHandle = useMemo(() => fadeResponder('in'), []);
  const fadeOutHandle = useMemo(() => fadeResponder('out'), []);
  const startHandle = useMemo(() => edgeResponder('start'), []);
  const endHandle = useMemo(() => edgeResponder('end'), []);
  const { fadeIn, fadeOut } = fadesOf(shown);
  const letGo = (drop: boolean) => {
    finger.current = null;
    holdTimeline(false);
    holdPage(false);
    if (lift.end(clip.id, drop)) dragEnded();
  };
  const at = { position: 'absolute', top: 4, bottom: 4, left: Math.max(0, shown.start * pps + (drag ? movedBy(drag) * pps : shift * pps)), width: w } as const;
  // Over the lines along the lane, which are drawn after its clips and would run through the words.
  const badge = drag ? { side: 'end' as const, inset: 4, lines: [barBeatLabel(Math.max(0, clip.start + movedBy(drag)), song)] } : stretch.badge;
  const block = (
    <View
      {...responder.panHandlers}
      onTouchStart={(e) => {
        finger.current = fingerAt(e);
        if (selected && !locked) holdTimeline(true);
      }}
      onTouchMove={(e) => {
        finger.current = fingerAt(e);
        lift.move(clip.id, finger.current, e.nativeEvent.touches.length);
      }}
      onTouchEnd={(e) => e.nativeEvent.touches.length === 0 && letGo(true)}
      onTouchCancel={() => letGo(false)}
      style={at}
    >
      {sliding ? <RestOfRecording song={song} clip={shown} pps={pps} height={rowH - 9} color={color} storage={storage} /> : null}
      <CutSurface
        clip={clip}
        pps={pps}
        snap={snap}
        grid={song}
        enabled={selected && !locked && !picking && !mode && !lifted}
        onCut={onCut}
        onLetGo={dragEnded}
      >
        <Pressable
          onPress={(e) => {
            tap();
            const now = pressTime(e);
            const double = Math.abs(now - lastTap.current) < DOUBLE_TAP_MS;
            lastTap.current = double ? 0 : now;
            // Sliding or stretching, a tap that didn't quite drag would put the clip away. A browser also sends a click after a drag.
            if (mode || justDragged()) return;
            if (double && onSettings && !picking) return onSettings();
            onPress();
          }}
          // Holding a clip opens it (or, while picking, adds it) and lifts it, so the same touch can go on to carry it anywhere.
          // The touch began before the clip was selected, so `onTouchStart` didn't hold the timeline: hold it now, while
          // the finger is still, or the drag that follows scrolls the timeline under the clip. Lifting the finger lets go.
          onLongPress={() => {
            if (locked) return;
            holdTimeline(true);
            holdPage(true);
            if (sliding) return;
            // Holding the open clip keeps it open: a tap is what puts it away.
            if (!selected) onPress();
            if (finger.current) lift.start(lifts, clip.id, finger.current);
            else if (!selected) tap();
          }}
          delayLongPress={350}
          accessibilityRole="button"
          accessibilityLabel={`${take?.name ?? 'Clip'} at ${formatTenths(clip.start)}`}
          accessibilityState={picking ? { selected } : undefined}
          accessibilityHint={
            picking
              ? selected ? 'Tap to leave it out, or drag to move the picked clips' : 'Tap to pick it'
              : selected ? `Drag to move it, or drag an edge to ${mode === 'stretch' ? 'stretch' : 'trim'} it. Hold it to carry it to another track. Double tap for its settings.` : 'Selects it. Hold to pick it up and move it.'
          }
          style={{
            flex: 1,
            borderRadius: CLIP_CORNER,
            // The outline is drawn over the clip (below), not as a border, so selecting a clip
            // can't change the room its contents have.
            backgroundColor: color,
            overflow: 'hidden',
            opacity: lifted ? 0.25 : dim ? 0.4 : drag ? 0.8 : 1,
          }}
        >
          <ClipFace song={song} track={owner} clip={stretch.shown ? clip : shown} pps={stretch.pps} rowH={rowH} storage={storage} label={stretch.making ? 'Stretching…' : undefined} />
          <View
            pointerEvents="none"
            style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, borderRadius: CLIP_CORNER, borderWidth: selected && !lifted ? CLIP_RING : 0, borderColor: c.ink }}
          />
        </Pressable>
      </CutSurface>
      {picking ? (
        <View pointerEvents="none" style={{ position: 'absolute', top: 4, right: 4 }}>
          <View style={{ borderRadius: radius.pill, backgroundColor: c.bg }}>
            <SelectionDot picked={selected} />
          </View>
        </View>
      ) : null}
      {stretch.grips}
      {selected && !picking && !mode && !stretch.making && !lifted ? (
        <>
          <EdgeHandle side="start" handlers={startHandle.panHandlers} />
          <EdgeHandle side="end" handlers={endHandle.panHandlers} />
          <FadeDot side="in" at={fadeIn * pps} width={w} handlers={fadeInHandle.panHandlers} />
          <FadeDot side="out" at={fadeOut * pps} width={w} handlers={fadeOutHandle.panHandlers} />
        </>
      ) : null}
    </View>
  );
  return (
    <>
      {block}
      {badge ? <View pointerEvents="none" style={{ ...at, zIndex: 1 }}><ClipBadge {...badge} clip={at} view={lift.props().across.get()} /></View> : null}
    </>
  );
}

/** The dot in a selected clip's top corner: drag it along the clip to set the fade in (left) or out (right). `at` is how long the fade is, in pixels. */
function FadeDot({ side, at, width, handlers }: { side: 'in' | 'out'; at: number; width: number; handlers: object }) {
  const c = useColors();
  // Clear of the edge grip, so a touch near the corner trims instead of fading.
  const x = Math.min(width - 34, Math.max(34, at));
  return (
    <View
      {...handlers}
      accessible={false}
      style={{ position: 'absolute', top: -4, width: 44, height: 44, [side === 'in' ? 'left' : 'right']: x - 22, alignItems: 'center', justifyContent: 'center' }}
    >
      <View style={{ width: 14, height: 14, borderRadius: radius.pill, backgroundColor: c.bg, borderWidth: stroke.ring, borderColor: c.ink }} />
    </View>
  );
}

/** The grip on a selected clip's edge: drag it to trim the clip from that side. */
function EdgeHandle({ side, handlers }: { side: 'start' | 'end'; handlers: object }) {
  const c = useColors();
  return (
    <View
      {...handlers}
      accessible={false}
      style={{ position: 'absolute', top: 0, bottom: 0, width: 36, [side === 'start' ? 'left' : 'right']: -12, alignItems: 'center', justifyContent: 'center' }}
    >
      <View style={{ width: 5, height: 22, borderRadius: radius.pill, backgroundColor: c.bg, borderWidth: 1, borderColor: c.ink }} />
    </View>
  );
}
