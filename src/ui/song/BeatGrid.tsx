import React, { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { GROUP_GAP, STEP_GAP, gridFit, gridPage, pageOfStep, swipeTarget, type GridRoom } from '../../core/drumPaging';
import { HIT_VELOCITY, hitSize, rowHeard, soundLabel } from '../../core/drumRows';
import { cycleStep, levelOf, rollsOf, rowValues, stepGroups, velocityOf } from '../../core/drums';
import type { DrumRow, DrumSound, DrumSteps } from '../../core/types';
import { useTextScale } from '../AppFont';
import { DropZone } from '../DropZone';
import { pressDim, tap } from '../kit';
import { dim, radius, size, space, stroke, useColors, weight } from '../theme';
import type { GridLayout } from './BassLane';
import { RowToggles } from './DrumRowPanel';
import { useStepShades } from './stepShades';
import { SwipePages } from './SwipePages';
import type { Beat } from './useBeat';
import { useDrumDrop, type DropOn } from './useDrumDrop';

/** The sound names' column at the default text size; it grows with the text (`useTextScale`). */
const LABEL_W = 80;
/** A mute and a solo beside each name, where the whole bar still fits with them. */
const TOGGLES_W = 58;
/** Between two rows. */
const ROW_GAP = STEP_GAP + 1;
/** The tallest a square is, where the grid is wide enough for bigger ones. */
const TALLEST = 40;
const PAGE_H = 38;

/**
 * A beat's steps as squares, a row for each sound: a loud hit fills its square and a softer one is smaller
 * (`hitSize`), the beats are shaded in turn, and the column the song is on is lit. A tap on a square puts a hit in,
 * makes it soft, then takes it out (`cycleStep`); touching and holding one opens its loudness and roll, and a tap on
 * a row's name plays it and opens its settings (BeatParts.tsx `BeatSettings`). Where the whole bar doesn't fit it
 * shows half of it, with a small picture of each half over the squares to switch by, or a sideways swipe. `rowH` is
 * how tall the rows are; without it the squares are square. `under` goes below in the same columns (the 808).
 */
export function BeatGrid({ beat: b, rowH, toggles, under }: { beat: Beat; rowH?: number; /** Whether rows may have a mute and a solo beside the name. */ toggles?: boolean; under?: (layout: GridLayout) => React.ReactNode }) {
  const c = useColors();
  const nameW = Math.round(LABEL_W * useTextScale());
  const [width, setWidth] = useState(0);
  const [picked, setPicked] = useState(0);
  const drop = useDrumDrop(b);
  const { steps, n, starts, marker, disabled, color } = b;
  const groups = stepGroups(b.song);
  const room: GridRoom = { width, name: nameW, toggles: toggles ? TOGGLES_W : 0, groups };
  const fit = gridFit(room);
  const { page, first, last, from, shown, cellW } = gridPage(room, picked);
  const cellH = rowH ?? Math.min(TALLEST, Math.floor(cellW));

  // The grid turns to the page the playhead is on, until the person picks one themselves.
  const playingPage = b.playingAt === null || width === 0 ? null : pageOfStep(room, b.playingAt);
  const { isFollowing } = b;
  useEffect(() => {
    if (playingPage !== null && isFollowing()) setPicked(playingPage);
    // Only the playhead's page turns it, not a new render's callback.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playingPage]);

  // A swipe turns the page, and past a bar's last page goes on to the next bar (the fill is one bar).
  const barCount = b.part === 'beat' ? b.bars.length : 1;
  const spot = { bar: b.part === 'beat' ? b.bar : 0, page };
  const swipe = (direction: 'next' | 'previous') => {
    const to = swipeTarget(spot, fit.pages, barCount, direction);
    if (!to) return;
    b.stay();
    setPicked(to.page);
    if (to.bar !== spot.bar) b.pickBar(to.bar);
  };

  return (
    <DropZone onFiles={drop(null)}>
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ gap: space.sm }}>
      {width > 0 && fit.pages > 1 ? (
        <View style={{ flexDirection: 'row', gap: GROUP_GAP, paddingLeft: fit.labelW }}>
          {Array.from({ length: fit.pages }, (_, p) => {
            const at = gridPage(room, p);
            return (
              <PagePicture
                key={p}
                first={at.first}
                last={at.last}
                starts={starts}
                steps={steps}
                rows={b.rows}
                on={p === page}
                color={color}
                onPress={() => {
                  b.stay();
                  setPicked(p);
                }}
              />
            );
          })}
        </View>
      ) : null}
      {width > 0 ? (
        <SwipePages canSwipe={(d) => swipeTarget(spot, fit.pages, barCount, d) !== null} onSwipe={swipe}>
          <View style={{ gap: space.lg }}>
            <View style={{ gap: ROW_GAP }}>
              {b.rows.map((sound) => (
                <StepRow
                  key={sound}
                  sound={sound}
                  label={soundLabel(b.drums, sound)}
                  labelW={fit.labelW}
                  row={rowValues(steps, sound, n)}
                  rolls={rollsOf(steps, sound, n)}
                  heard={rowHeard(b.drums, sound)}
                  open={b.row === sound}
                  held={b.hit?.sound === sound ? b.hit.step : null}
                  settings={b.drums.rows?.[sound]}
                  onSet={fit.toggles ? (patch) => b.setRow(sound, patch) : null}
                  from={from}
                  shown={shown}
                  starts={starts}
                  cellW={cellW}
                  cellH={cellH}
                  color={color}
                  disabled={disabled}
                  marker={marker}
                  onTap={(s) => b.editSteps((st) => cycleStep(st, sound, s, n))}
                  onHold={(s) => b.openHit(sound, s)}
                  onName={() => b.openRow(sound)}
                  onFiles={drop(sound)}
                />
              ))}
            </View>
            {under?.({ labelW: fit.labelW, cellW, from, shown, starts, gap: STEP_GAP, beatGap: GROUP_GAP })}
          </View>
        </SwipePages>
      ) : null}
    </View>
    </DropZone>
  );
}

/** "beat 2, and": where a step falls, by the grid's groups, with the usual counting inside a group of four steps. */
export function beatName(step: number, starts: number[]): string {
  const g = starts.findIndex((s, i) => step >= s && step < starts[i + 1]);
  const at = step - starts[g];
  const inGroup = starts[g + 1] - starts[g];
  return at === 0 ? `beat ${g + 1}` : inGroup === 4 ? `beat ${g + 1}, ${['', 'e', 'and', 'a'][at]}` : `beat ${g + 1}, step ${at + 1}`;
}

function StepRow({ sound, label, labelW, row, rolls, heard, open, held, settings, onSet, from, shown, starts, cellW, cellH, color, disabled, marker, onTap, onHold, onName, onFiles }: {
  sound: DrumSound;
  label: string;
  labelW: number;
  /** Each step as stored (`hitValue`). */
  row: number[];
  /** How many hits each step makes (1 unless it rolls). */
  rolls: number[];
  /** Whether the row plays: false when it's muted, or another is soloed. */
  heard: boolean;
  /** Whether its settings are open. */
  open: boolean;
  /** The step whose loudness and roll are being set, or null. */
  held: number | null;
  settings: DrumRow | undefined;
  /** Mute and solo beside the name, where there's room for them; null where there isn't. */
  onSet: ((patch: DrumRow) => void) | null;
  from: number;
  shown: number;
  /** Where each group of steps starts, then the bar's length (`stepGroups`). */
  starts: number[];
  cellW: number;
  cellH: number;
  color: string;
  disabled: boolean;
  /** The step the playhead is on, or null. */
  marker: number | null;
  onTap: (step: number) => void;
  onHold: (step: number) => void;
  onName: () => void;
  /** Audio files dropped on the name, or null where none are taken. */
  onFiles: ReturnType<DropOn>;
}) {
  const c = useColors();
  const shades = useStepShades();
  const plays = row.some((v) => v > 0);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      <DropZone onFiles={onFiles}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Hear ${label} and open its settings`}
          accessibilityState={{ expanded: open }}
          hitSlop={{ top: 2, bottom: 2 }}
          onPress={() => {
            tap();
            onName();
          }}
          style={pressDim({ width: onSet ? labelW - TOGGLES_W : labelW, justifyContent: 'center', height: cellH, paddingRight: space.xs })}
        >
          <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={{ color: plays || open ? c.ink : c.inkSoft, fontSize: size.small, fontWeight: plays || open ? weight.semibold : weight.medium, textDecorationLine: open ? 'underline' : 'none', opacity: heard ? 1 : dim.disabled }}>
            {label}
          </Text>
        </Pressable>
      </DropZone>
      {onSet ? (
        <View style={{ width: TOGGLES_W }}>
          <RowToggles name={label} row={settings} disabled={disabled} onSet={onSet} small />
        </View>
      ) : null}
      {Array.from({ length: shown }, (_, i) => {
        const s = from + i;
        const v = levelOf(row[s]);
        const velocity = velocityOf(row[s]);
        const own = v > 0 && velocity !== HIT_VELOCITY[v as 1 | 2];
        const group = starts.findIndex((st, g) => s >= st && s < starts[g + 1]);
        const share = hitSize(velocity);
        return (
          <Pressable
            key={s}
            accessibilityRole="button"
            accessibilityLabel={`${label}, ${beatName(s, starts)}`}
            accessibilityValue={{ text: `${own ? `Hit, loudness ${velocity}` : v === 2 ? 'Loud hit' : v === 1 ? 'Soft hit' : 'Off'}${v > 0 && rolls[s] > 1 ? `, rolled ${rolls[s]} times` : ''}` }}
            accessibilityHint={v > 0 ? 'Touch and hold to set its loudness or roll it' : undefined}
            disabled={disabled}
            // Up to the squares around it, so a touch between two is never lost.
            hitSlop={{ top: 2, bottom: 2, left: 2, right: 1 }}
            onPress={() => {
              tap();
              onTap(s);
            }}
            onLongPress={v > 0 ? () => {
              tap();
              onHold(s);
            } : undefined}
            style={{
              width: cellW,
              height: cellH,
              marginLeft: i === 0 ? 0 : starts.includes(s) ? GROUP_GAP : STEP_GAP,
              borderRadius: cellW > 20 ? radius.sm : radius.xs,
              backgroundColor: s === marker ? shades.now : shades.group(group),
              opacity: heard ? 1 : dim.disabled,
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
            }}
          >
            {v > 0 ? (
              <View
                style={{
                  width: cellW * share,
                  height: cellH * share,
                  borderRadius: share === 1 && cellW > 20 ? radius.sm : radius.xs,
                  backgroundColor: color,
                  borderWidth: s === held ? stroke.ring : 0,
                  borderColor: c.ink,
                  alignItems: 'center',
                  justifyContent: 'center',
                  // The hit being heard, a little bigger. Drawn over its square, so nothing around it moves.
                  transform: [{ scale: s === marker ? 1.1 : 1 }],
                }}
              />
            ) : null}
            {v > 0 && rolls[s] > 1 ? <Text style={{ position: 'absolute', color: c.onTrack, fontSize: size.tiny, fontWeight: weight.bold }}>{rolls[s]}</Text> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

/** One half of the bar as a small picture over the squares, a dot for each hit in the rows that have any: a tap shows that half. */
function PagePicture({ first, last, starts, steps, rows, on, color, onPress }: { first: number; last: number; starts: number[]; steps: DrumSteps; rows: readonly DrumSound[]; on: boolean; color: string; onPress: () => void }) {
  const c = useColors();
  const [width, setWidth] = useState(0);
  const from = starts[first];
  const shown = starts[last] - from;
  // `first` counts groups from 0 and `last` is past the end; the person counts from 1.
  const title = last === first + 1 ? `Beat ${last}` : last === first + 2 ? `Beats ${first + 1} and ${last}` : `Beats ${first + 1} to ${last}`;
  // The rows with a hit anywhere in the bar, so both halves' dots are on the same lines.
  const played = rows.filter((r) => (steps[r] ?? []).some((v) => v > 0));
  const y = (i: number) => (played.length === 1 ? PAGE_H / 2 : 8 + (i * (PAGE_H - 16)) / (played.length - 1));
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected: on }}
      accessibilityLabel={title}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      onPress={() => {
        if (!on) tap();
        onPress();
      }}
      style={pressDim({ flex: 1, height: PAGE_H, borderRadius: radius.sm, backgroundColor: on ? c.hover : c.surface, borderWidth: stroke.line, borderColor: on ? color : 'transparent' })}
    >
      {width > 0 ? (
        <Svg width={width - 2 * stroke.line} height={PAGE_H - 2 * stroke.line} pointerEvents="none">
          {played.flatMap((r, i) => Array.from({ length: shown }, (_, k) => ((steps[r]?.[from + k] ?? 0) > 0 ? <Circle key={`${r}${k}`} cx={((k + 0.5) * width) / shown} cy={y(i)} r={2.5} fill={color} /> : null)))}
        </Svg>
      ) : null}
    </Pressable>
  );
}
