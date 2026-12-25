import React, { useMemo, useRef, useState } from 'react';
import { PanResponder, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { steppedOn } from '../../core/detents';
import type { SnapGrid } from '../../core/grid';
import { choiceOf, recordedPart, speedLabel, stretchBadge, stretchChoices, stretchEdge, stretchRefusal, stretchTo, type Stretch } from '../../core/stretch';
import { clampTyped } from '../../core/typedValue';
import { FIT_SPEED_MAX, FIT_SPEED_MIN } from '../../core/fit';
import { barBeatLabel, snapBy } from '../../core/timeline';
import type { Clip, Song } from '../../core/types';
import type { Storage } from '../../state/storage';
import { setStretchStatus, stretchClip, stretchMaking, useStretchStatus } from '../../state/stretch';
import type { Change } from '../../state/useSong';
import { Button, Label, Notice, Segmented, tap } from '../kit';
import { radius, size, space, tabular, useColors } from '../theme';
import { TypedValue } from '../TypedValue';
import type { ClipBadgeText } from './ClipBadge';

/**
 * Stretching a clip on the Tracks tab (src/core/stretch.ts): with Stretch on in its panel, the grips on its
 * edges turn into arrows that play it slower or faster, and the panel says how fast and how long it is.
 */

/** With no grid to land on, an edge within this many points of the recording's own length lands on it. */
const NEAR_RECORDED = 4;

/** What a clip's block draws while one of its edges is stretched, and until the sound it's stretched to is made. */
export interface ClipStretch {
  /** The clip where the drag, or the sound being made, puts it. Null when neither is going on. */
  shown: Clip | null;
  /** Pixels a second for what's drawn on the clip, so its sound fills `shown`. */
  pps: number;
  making: boolean;
  /** On the clip's edges while Stretch is on. */
  grips: React.ReactNode;
  /** Where the edge being dragged is and how fast that plays the clip. */
  badge: ClipBadgeText | null;
}

export function useClipStretch({ song, clip, pps, snap, on, onEdge, onLetGo, onStretch }: { song: Song; clip: Clip; pps: number; snap: SnapGrid | null; on: boolean; /** Set while a grip has the touch, so the clip's own drag doesn't take it over. */ onEdge: React.RefObject<boolean>; onLetGo: () => void; onStretch: (to: Stretch) => void }): ClipStretch {
  const status = useStretchStatus(clip.id);
  const making = stretchMaking(status, clip);
  const [drag, setDrag] = useState<{ side: 'start' | 'end'; dx: number } | null>(null);
  // Where the clip is now: as it'll be once the sound being made is in, for a drag that goes on from there.
  const now = making ? { start: Math.max(0, clip.start + making.to.start - making.source.start), length: making.to.length } : clip;
  const part = recordedPart(song, clip);
  const works = on && !!part && stretchRefusal(part) === null;
  const at = (side: 'start' | 'end', dx: number): Stretch | null => {
    if (!part) return null;
    const by = snapBy(side === 'start' ? now.start : now.start + now.length, dx / pps, snap);
    return stretchEdge(part, now, side, by, snap ? 0 : NEAR_RECORDED / pps);
  };
  const lastStep = useRef(0);
  // What the status was before the drag: a sound still being made, which goes on when the drag is called off.
  const before = useRef<typeof status>(null);
  const live = { at, status, snapping: !!snap, onLetGo, onStretch };
  const latest = useRef(live);
  latest.current = live;
  const responder = (side: 'start' | 'end') => {
    const done = () => {
      onEdge.current = false;
      setDrag(null);
      setStretchStatus(clip.id, before.current);
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        onEdge.current = true;
        lastStep.current = 0;
        before.current = latest.current.status?.kind === 'making' ? latest.current.status : null;
      },
      onPanResponderMove: (_e, g) => {
        const l = latest.current;
        const to = l.at(side, g.dx);
        if (!to) return;
        if (l.snapping && steppedOn(lastStep.current, to.length)) tap();
        lastStep.current = to.length;
        setDrag({ side, dx: g.dx });
        setStretchStatus(clip.id, { kind: 'dragging', to });
      },
      onPanResponderRelease: (_e, g) => {
        latest.current.onLetGo();
        const to = g.dx !== 0 ? latest.current.at(side, g.dx) : null;
        done();
        if (to) latest.current.onStretch(to);
      },
      onPanResponderTerminate: done,
    });
  };
  const start = useMemo(() => responder('start'), [clip.id]);
  const end = useMemo(() => responder('end'), [clip.id]);
  const to = drag ? at(drag.side, drag.dx) : null;
  const placed = to ?? (making ? now : null);
  const grips = works ? (
    <>
      <Grip side="start" handlers={start.panHandlers} />
      <Grip side="end" handlers={end.panHandlers} />
    </>
  ) : null;
  const badge: ClipBadgeText | null = drag && to ? { side: drag.side, inset: 34, lines: [barBeatLabel(drag.side === 'start' ? to.start : to.start + to.length, song), stretchBadge(to.speed)] } : null;
  return { shown: placed ? { ...clip, start: placed.start, length: placed.length } : null, pps: placed ? (pps * placed.length) / clip.length : pps, making: !!making && !drag, grips, badge };
}

/** The grip on an edge that stretches the clip: arrows both ways, where the edge's own grip was. */
function Grip({ side, handlers }: { side: 'start' | 'end'; handlers: object }) {
  const c = useColors();
  return (
    <View
      {...handlers}
      accessible={false}
      style={{ position: 'absolute', top: 0, bottom: 0, width: 44, [side === 'start' ? 'left' : 'right']: -14, alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
    >
      <View style={{ width: 28, height: 28, borderRadius: radius.pill, backgroundColor: c.bg, borderWidth: 1, borderColor: c.ink, alignItems: 'center', justifyContent: 'center' }}>
        <Svg width={16} height={10} viewBox="0 0 16 10">
          <Path d="M4.5 1.5 1.5 5l3 3.5M11.5 1.5l3 3.5-3 3.5M2 5h12" stroke={c.ink} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
        </Svg>
      </View>
    </View>
  );
}

/** The clip's speed and length, whole bars to make it, and the way back to the recording, in its panel while Stretch is on. */
export function StretchSection({ song, clip, storage, change, disabled }: { song: Song; clip: Clip; storage: Storage | null; change: Change; disabled: boolean }) {
  const c = useColors();
  const status = useStretchStatus(clip.id);
  const part = recordedPart(song, clip);
  if (!part || stretchRefusal(part)) return null;
  const making = stretchMaking(status, clip);
  const now = status?.kind === 'dragging' ? status.to : { start: clip.start, length: making?.to.length ?? clip.length, speed: making?.to.speed ?? part.speed };
  const stretch = (to: Stretch) => void stretchClip({ song, clip, to, storage, change });
  const choices = stretchChoices(song, part);
  return (
    <View style={{ gap: space.md }}>
      <View style={{ gap: space.sm }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Label>Speed</Label>
          <TypedValue
            label="Speed"
            unit="%"
            shown={speedLabel(now.speed)}
            initial={String(Math.round(now.speed * 1000) / 10)}
            disabled={disabled}
            onCommit={(percent) => stretch(stretchTo(part, now, part.length / (clampTyped(percent, FIT_SPEED_MIN * 100, FIT_SPEED_MAX * 100) / 100)))}
          />
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Label>Length</Label>
          <Text style={{ color: c.ink, fontSize: size.small, ...tabular }}>{`${now.length.toFixed(2)} s`}</Text>
        </View>
      </View>
      {choices.length > 0 ? (
        <View style={{ gap: space.xsm }}>
          <Label>Make it exactly</Label>
          <Segmented
            options={choices.map((x) => ({ value: x.label, label: x.label }))}
            value={choiceOf(choices, now.length) ?? ''}
            disabled={disabled}
            onChange={(label) => stretch(stretchTo(part, now, choices.find((x) => x.label === label)!.length))}
          />
        </View>
      ) : null}
      <View style={{ flexDirection: 'row' }}>
        <Button title="Back to the recorded speed" icon="arrow.uturn.backward" small disabled={disabled || now.speed === 1} onPress={() => stretch(stretchTo(part, now, part.length))} />
      </View>
      {status?.kind === 'failed' ? <Notice text={status.reason} onDismiss={() => setStretchStatus(clip.id, null)} /> : null}
    </View>
  );
}

/** What the line under the clip's buttons says about its speed while Stretch is off, or null for one at the recorded speed. */
export function stretchedNote(song: Pick<Song, 'takes'>, clip: Clip): string | null {
  const part = recordedPart(song, clip);
  return part && part.speed !== 1 ? `Stretched to play at ${speedLabel(part.speed)} speed.` : null;
}
