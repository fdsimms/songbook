import React, { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import {
  addLinePoint,
  LINE_NAME,
  lineHeight,
  lineIsOn,
  lineKindsOf,
  lineOf,
  lineRest,
  lineValueLabel,
  nudgeLinePoint,
  panLabel,
  removeLinePoint,
  sendLabel,
  shownLineKind,
  snapPan,
  switchValueLine,
  valueAtHeight,
  withLine,
  type LineKind,
} from '../../core/lines';
import { formatTenths } from '../../core/timeline';
import type { Track, ValueLine } from '../../core/types';
import { clampTyped } from '../../core/typedValue';
import { toDb } from '../../core/loudness';
import { faderOf, lineHeightOf, LEAST_VOLUME_DB, MOST_VOLUME_DB, volumeLabel, volumeOfFader } from '../../core/volume';
import { editTrack } from '../../core/song';
import { Body, Button, Chips, NudgeRow, pressPosition, Slider, Switch } from '../kit';
import type { TermId } from '../../core/termHelp';
import { useTermHelp } from '../TermHelp';
import { radius, size, space, tabular, useColors, weight } from '../theme';
import { TypedValue } from '../TypedValue';

/**
 * A track's Volume, Left and right, Song reverb send and Song echo send, and the lines that change them and its
 * effects' settings over the song (src/core/lines.ts): the sliders, the Over the song section that picks
 * which line to edit, and the lines drawn over the track's lane.
 */

type Edit = (changes: Parameters<typeof editTrack>[2]) => void;

/** Room above and below a line in a lane, so a point at the top or bottom can still be seen and tapped. */
const PAD = 6;

/** Where a value `height` up (0 to 1) is drawn in a lane `laneHeight` tall. */
function laneY(height: number, laneHeight: number): number {
  return PAD + (1 - height) * (laneHeight - 2 * PAD);
}

/** Where `db` is drawn in a lane `height` tall: the volume line and a track's dips (Duck.tsx) alike. */
export function lineY(db: number, height: number): number {
  return laneY(lineHeightOf(db), height);
}

/** "a volume point", "a left and right point", "a reverb send point". */
const pointName = (kind: LineKind) => `${LINE_NAME[kind].toLowerCase()} point`;

/**
 * A track's lines drawn over its lane. While its track's panel is open (`editing`) the line picked
 * under Over the song (`kind`) takes taps: one on a point picks it, one anywhere else adds a point
 * there. Its other lines are drawn faintly behind it.
 */
export function LineLanes({
  track,
  kind,
  pps,
  width,
  height,
  color,
  editing,
  picked,
  onPick,
  onAdd,
}: {
  track: Track;
  kind: LineKind;
  pps: number;
  width: number;
  height: number;
  color: string;
  editing: boolean;
  picked: number | null;
  onPick: (index: number) => void;
  onAdd: (at: number, value: number) => void;
}) {
  const c = useColors();
  const shown = lineKindsOf(track).filter((k) => lineIsOn(track, k));
  if (shown.length === 0) return null;
  const edited = editing && shown.includes(kind) ? kind : null;
  const yOf = (k: LineKind, v: number) => laneY(lineHeight(k, v), height);
  const pathOf = (k: LineKind) => {
    const points = lineOf(track, k)!.points;
    const ends = [[0, yOf(k, points[0].value)], ...points.map((p) => [p.at * pps, yOf(k, p.value)]), [width, yOf(k, points[points.length - 1].value)]];
    return 'M' + ends.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join(' L');
  };
  const rest = edited ? lineRest(edited) : null;
  // Not editing, the volume line is drawn as it always was, and the others fainter.
  const behind = shown.filter((k) => k !== edited);
  const points = edited ? lineOf(track, edited)!.points : lineIsOn(track, 'volume') ? lineOf(track, 'volume')!.points : [];
  const dotsKind: LineKind = edited ?? 'volume';
  return (
    <View pointerEvents={edited ? 'auto' : 'none'} style={{ position: 'absolute', left: 0, top: 0, width, height }}>
      {edited ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Add a ${pointName(edited)}`}
          onPress={(e) => {
            const { x, y } = pressPosition(e);
            onAdd(x / pps, valueAtHeight(edited, 1 - (y - PAD) / (height - 2 * PAD)));
          }}
          style={{ position: 'absolute', left: 0, top: 0, width, height }}
        />
      ) : null}
      <Svg width={width} height={height} pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0 }}>
        {behind.map((k) => (
          <Path key={k} d={pathOf(k)} stroke={color} strokeOpacity={edited || k !== 'volume' ? 0.45 : 1} strokeWidth={edited ? 1.5 : 2} strokeLinejoin="round" fill="none" />
        ))}
        {rest !== null ? <Path d={`M0 ${yOf(edited!, rest)} L${width} ${yOf(edited!, rest)}`} stroke={c.inkFaint} strokeWidth={1} strokeDasharray="3 3" /> : null}
        {edited ? <Path d={pathOf(edited)} stroke={c.ink} strokeWidth={2} strokeLinejoin="round" fill="none" /> : null}
      </Svg>
      {edited ? (
        <View pointerEvents="none" style={{ position: 'absolute', left: space.xs, top: 2, backgroundColor: c.bg, borderRadius: 4, paddingHorizontal: 4 }}>
          <Text style={{ color: c.inkSoft, fontSize: size.tiny, fontWeight: weight.medium }}>{edited === 'pan' ? 'Left and right: up is left' : LINE_NAME[edited]}</Text>
        </View>
      ) : null}
      {points.map((p, i) => {
        const on = edited !== null && i === picked;
        const dot = on ? 14 : edited ? 10 : 6;
        return (
          <Pressable
            key={`${i}-${p.at}`}
            disabled={!edited}
            accessibilityRole="button"
            accessibilityLabel={`${LINE_NAME[dotsKind]} point at ${formatTenths(p.at)}, ${lineValueLabel(dotsKind, p.value)}`}
            accessibilityState={{ selected: on }}
            onPress={() => onPick(i)}
            hitSlop={6}
            style={{ position: 'absolute', left: p.at * pps - 16, top: yOf(dotsKind, p.value) - 16, width: 32, height: 32, alignItems: 'center', justifyContent: 'center' }}
          >
            <View
              style={{
                width: dot,
                height: dot,
                borderRadius: dot / 2,
                backgroundColor: on ? c.accent : edited ? c.bg : color,
                borderWidth: edited ? 2 : 0,
                borderColor: on ? c.bg : c.ink,
              }}
            />
          </Pressable>
        );
      })}
    </View>
  );
}

/** Adds a point to a track's line where the lane was tapped: the change to make and the new point's place, or null for none. */
export function withPointAdded(track: Track, kind: LineKind, at: number, value: number): { changes: ReturnType<typeof withLine>; index: number } | null {
  const line = lineOf(track, kind);
  if (!line) return null;
  const added = addLinePoint(kind, line.points, { at, value });
  return added.index < 0 ? null : { changes: withLine(track, kind, { ...line, points: added.points }), index: added.index };
}

/** A slider's label and value above it. `typed` is the value as a field that can be typed into (src/ui/TypedValue.tsx), in place of the plain text. */
function SliderRow({ label, value, typed, help, children }: { label: string; value: string; typed?: React.ReactNode; /** Marks the label as having an explanation (src/core/termHelp.ts). */ help?: TermId; children: React.ReactNode }) {
  const c = useColors();
  const note = useTermHelp(help);
  return (
    <View style={{ gap: space.xs }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
          <Text style={{ color: c.inkSoft, fontSize: size.small, fontWeight: weight.medium }}>{label}</Text>
          {note.button}
        </View>
        {typed ?? <Text style={{ color: c.ink, fontSize: size.small, ...tabular }}>{value}</Text>}
      </View>
      {note.panel}
      {children}
    </View>
  );
}

/** What 0 dB means on this kind of track: nothing is recorded onto a group or a Drums track. */
function volumeHint(track: Track): string {
  const asIs = track.isGroup ? '0 dB leaves its tracks as loud as they are.' : track.drums ? '0 dB is the drums as they were made.' : track.notes ? '0 dB is the notes as they were made.' : '0 dB is as recorded.';
  if (lineIsOn(track, 'volume')) return `Moves the whole line. ${asIs}`;
  if (track.isGroup) return `${asIs} Above it, they all play louder together.`;
  return track.drums || track.notes ? `${asIs} Above it, they play louder.` : `${asIs} Above it, the track plays louder than it was recorded.`;
}

/** A track's Volume, in dB up to +12. With a volume line on, the slider moves the whole line. */
export function VolumeSlider({ track, edit }: { track: Track; edit: Edit }) {
  const c = useColors();
  const [fader, setFader] = useState(faderOf(track.volume));
  useEffect(() => setFader(faderOf(track.volume)), [track.volume]);
  return (
    <SliderRow
      label="Volume"
      value={volumeLabel(volumeOfFader(fader))}
      typed={
        <TypedValue
          label="Volume"
          unit="dB"
          shown={volumeLabel(volumeOfFader(fader))}
          initial={track.volume > 0 ? String(Math.round(toDb(track.volume) * 10) / 10) : ''}
          onCommit={(db) => {
            // Held to the slider's ends, and the bottom of it is silent.
            const position = (clampTyped(db, LEAST_VOLUME_DB, MOST_VOLUME_DB) - LEAST_VOLUME_DB) / (MOST_VOLUME_DB - LEAST_VOLUME_DB);
            setFader(position);
            edit({ volume: volumeOfFader(position) });
          }}
        />
      }
    >
      <Slider label="Volume" value={fader} resetTo={faderOf(1)} onChange={setFader} onDone={(v) => edit({ volume: volumeOfFader(v) })} />
      <View style={{ height: 16 }}>
        <Text style={{ position: 'absolute', left: 0, color: c.inkFaint, fontSize: size.tiny }}>Silent</Text>
        <Text style={{ position: 'absolute', left: '75%', width: 40, marginLeft: -20, textAlign: 'center', color: c.inkFaint, fontSize: size.tiny }}>0 dB</Text>
        <Text style={{ position: 'absolute', right: 0, color: c.inkFaint, fontSize: size.tiny }}>+12 dB</Text>
      </View>
      <Body soft style={{ fontSize: size.small }}>
        {volumeHint(track)}
      </Body>
    </SliderRow>
  );
}

/** Where a track sits between left and right. While its line is on, the line sets it and the slider waits. */
export function PanSlider({ track, edit }: { track: Track; edit: Edit }) {
  const [pan, setPan] = useState(track.pan);
  useEffect(() => setPan(track.pan), [track.pan]);
  const follows = lineIsOn(track, 'pan');
  return (
    <SliderRow
      label="Left and right"
      value={follows ? 'Follows the line' : panLabel(pan)}
      typed={
        <TypedValue
          label="Left and right"
          unit="%"
          shown={follows ? 'Follows the line' : panLabel(pan)}
          initial={Math.abs(pan) < 0.05 ? '0' : String(Math.round(pan * 100))}
          disabled={follows}
          hint="Minus is left, plus is right. 0 is the center."
          onCommit={(percent) => {
            // Held to the slider's ends, and close to the middle is the middle.
            const snapped = snapPan(Math.round(clampTyped(percent, -100, 100)) / 100);
            setPan(snapped);
            edit({ pan: snapped });
          }}
        />
      }
    >
      <Slider label="Left and right" value={pan} min={-1} max={1} resetTo={0} disabled={follows} onChange={setPan}
        onDone={(v) => {
          // Close to the middle is the middle, on the slider too.
          const snapped = snapPan(v);
          setPan(snapped);
          edit({ pan: snapped });
        }}
      />
    </SliderRow>
  );
}

/**
 * How much of a track goes to the song reverb (src/core/songReverb.ts) or the song echo
 * (src/core/songEcho.ts). While its line is on, the line sets it. While the song reverb or echo is
 * turned off, the send is kept and can still be set, and says it isn't heard.
 */
export function SendSlider({ track, edit, to, room, busOn }: { track: Track; edit: Edit; to: 'reverb' | 'echo'; /** In the Simple panel the reverb send says what it does as room sound. */ room?: boolean; /** Whether the song reverb or echo it sends to is on (`SongReverb.on`, `SongEcho.on`). */ busOn: boolean }) {
  const kind = to === 'reverb' ? 'send' : 'echoSend';
  const saved = (to === 'reverb' ? track.songReverbSend : track.songEchoSend) ?? 0;
  const [send, setSend] = useState(saved);
  useEffect(() => setSend(saved), [saved]);
  const follows = lineIsOn(track, kind);
  const label = LINE_NAME[kind];
  return (
    <SliderRow
      label={label}
      help={to === 'reverb' ? 'reverbSend' : 'echoSend'}
      value={follows ? 'Follows the line' : sendLabel(send)}
      typed={
        <TypedValue
          label={label}
          unit="%"
          shown={follows ? 'Follows the line' : sendLabel(send)}
          initial={String(Math.round(send * 100))}
          disabled={follows}
          onCommit={(percent) => {
            const value = Math.round(clampTyped(percent, 0, 100)) / 100;
            setSend(value);
            edit(to === 'reverb' ? { songReverbSend: value } : { songEchoSend: value });
          }}
        />
      }
    >
      <Slider
        label={label}
        value={send}
        resetTo={0}
        disabled={follows}
        onChange={setSend}
        onDone={(v) => {
          const value = v < 0.005 ? 0 : Math.round(v * 100) / 100;
          edit(to === 'reverb' ? { songReverbSend: value } : { songEchoSend: value });
        }}
      />
      <Body soft style={{ fontSize: size.small }}>
        {!busOn
          ? `${to === 'reverb' ? 'Song reverb' : 'Song echo'} is off, so this isn't heard. Its switch is in the ${to === 'reverb' ? 'Song reverb' : 'Song echo'} panel.`
          : room
          ? 'How much room sound this track has. A higher setting sounds farther away.'
          : to === 'reverb'
            ? 'How much of this track goes to Song reverb, the one room the tracks share.'
            : 'How much of this track goes to Song echo, the one echo the tracks share.'}
      </Body>
    </SliderRow>
  );
}

const AMOUNT_NUDGES = [
  { title: '−5%', label: 'Turn the amount down 5% at the point', by: -0.05 },
  { title: '+5%', label: 'Turn the amount up 5% at the point', by: 0.05 },
];

/** The buttons that move a picked point up or down, for each kind of line. */
const NUDGES: Record<LineKind, { title: string; label: string; by: number }[]> = {
  volume: [
    { title: '−3 dB', label: 'Turn the point down 3 dB', by: -3 },
    { title: '−0.5', label: 'Turn the point down half a dB', by: -0.5 },
    { title: '+0.5', label: 'Turn the point up half a dB', by: 0.5 },
    { title: '+3 dB', label: 'Turn the point up 3 dB', by: 3 },
  ],
  pan: [
    { title: 'Left', label: 'Move the point 5% further left', by: -0.05 },
    { title: 'Right', label: 'Move the point 5% further right', by: 0.05 },
  ],
  send: [
    { title: '−5%', label: 'Send 5% less at the point', by: -0.05 },
    { title: '+5%', label: 'Send 5% more at the point', by: 0.05 },
  ],
  echoSend: [
    { title: '−5%', label: 'Send 5% less at the point', by: -0.05 },
    { title: '+5%', label: 'Send 5% more at the point', by: 0.05 },
  ],
  reverb: AMOUNT_NUDGES,
  echo: AMOUNT_NUDGES,
  distortion: AMOUNT_NUDGES,
  saturation: AMOUNT_NUDGES,
  chorus: AMOUNT_NUDGES,
  doubler: AMOUNT_NUDGES,
  tremolo: AMOUNT_NUDGES,
  phaser: AMOUNT_NUDGES,
  filter: [
    { title: 'Darker', label: 'Make the filter 5% darker at the point', by: -0.05 },
    { title: 'Brighter', label: 'Make the filter 5% brighter at the point', by: 0.05 },
  ],
};

/**
 * Over the song: which line the lane shows and edits (`kind`), the switch that turns it on, and the
 * picked point's time and value. `picked` is the point picked on the lane (`LineLanes`).
 */
export function OverTheSong({
  track,
  kind,
  onKind,
  position,
  picked,
  onPick,
  edit,
  disabled,
}: {
  track: Track;
  kind: LineKind;
  onKind: (kind: LineKind) => void;
  position: number;
  picked: number | null;
  onPick: (index: number | null) => void;
  edit: Edit;
  disabled: boolean;
}) {
  const c = useColors();
  const kinds = lineKindsOf(track);
  const shown = shownLineKind(track, kind);
  const line = lineOf(track, shown);
  const on = !!line?.on;
  const point = on && picked !== null ? line!.points[picked] ?? null : null;
  const name = LINE_NAME[shown];

  function setLine(next: ValueLine, index: number | null) {
    edit(withLine(track, shown, next));
    onPick(index);
  }
  const nudge = (by: { at?: number; value?: number }) => {
    if (!line || picked === null) return;
    const moved = nudgeLinePoint(shown, line.points, picked, by);
    setLine({ ...line, points: moved.points }, moved.index);
  };

  return (
    <View style={{ gap: space.sm, borderTopWidth: 1, borderTopColor: c.border, paddingTop: space.md }}>
      <Text style={{ color: c.inkSoft, fontSize: size.small, fontWeight: weight.medium }}>Over the song</Text>
      <Chips
        options={kinds.map((k) => ({ value: k, title: LINE_NAME[k], marked: lineIsOn(track, k) }))}
        value={shown}
        label={(title) => `Show the ${title.toLowerCase()} line`}
        onPick={(k) => {
          if (k === shown) return;
          onKind(k);
          onPick(null);
        }}
      />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <Text style={{ flex: 1, color: c.ink, fontSize: size.body }}>{`Change ${name.toLowerCase()} over the song`}</Text>
        <Switch
          accessibilityLabel={`Change ${name.toLowerCase()} over the song`}
          value={on}
          onValueChange={(v) => {
            const next = switchValueLine(track, shown, v, position);
            setLine(next, v && !line?.points.length ? 0 : null);
          }}
        />
      </View>
      {on ? (
        <Body soft style={{ fontSize: size.small }}>
          {`Tap the ${track.name} lane to add a point. Tap a point to change it.`}
        </Body>
      ) : null}
      {point ? (
        <View style={{ gap: space.md, borderWidth: 1, borderColor: c.border, backgroundColor: c.bg, borderRadius: radius.md, padding: space.md }}>
          <NudgeRow
            label="Point at"
            value={formatTenths(point.at)}
            buttons={[
              { title: '−1 s', label: 'Move the point a second earlier', onPress: () => nudge({ at: -1 }) },
              { title: '−0.1 s', label: 'Move the point a tenth of a second earlier', onPress: () => nudge({ at: -0.1 }) },
              { title: '+0.1 s', label: 'Move the point a tenth of a second later', onPress: () => nudge({ at: 0.1 }) },
              { title: '+1 s', label: 'Move the point a second later', onPress: () => nudge({ at: 1 }) },
            ]}
          />
          <NudgeRow
            label={`${name} there`}
            value={lineValueLabel(shown, point.value)}
            buttons={NUDGES[shown].map((b) => ({ title: b.title, label: b.label, onPress: () => nudge({ value: b.by }) }))}
          />
          <View style={{ flexDirection: 'row' }}>
            <Button
              title="Delete point"
              icon="trash"
              kind="danger"
              small
              disabled={disabled}
              onPress={() => {
                if (!line || picked === null) return;
                const points = removeLinePoint(line.points, picked);
                // A line with no points left has nothing to follow, so it goes off with its last point.
                setLine({ ...line, on: line.on && points.length > 0, points }, null);
              }}
            />
          </View>
        </View>
      ) : null}
    </View>
  );
}
