import { TUNE_ABOUT } from '../../core/trackPanel';
import React, { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { prettyAccidentals } from '../../core/chords';
import {
  AMOUNT_LABELS,
  SPEED_LABELS,
  STRENGTH_LABELS,
  TUNE_KEYS,
  TUNE_SCALES,
  TUNE_SCALE_LABEL,
  notesHint,
  strengthHint,
  tuneOf,
  tuneStart,
  withDetailed,
  withStrength,
} from '../../core/tune';
import type { Song, Track, TrackTune, TuneSettings } from '../../core/types';
import type { Storage } from '../../state/storage';
import type { Change } from '../../state/useSong';
import { tuneUnavailable } from '../../state/tune';
import { useTuneStatus } from '../../state/useTune';
import { Body, Button, Chips, Segmented } from '../kit';
import { space, useColors } from '../theme';
import { Effect, StepLevel, SubLabel, Toggle } from './EffectParts';

/** Where Strength, Speed and Amount start. Only the key and scale depend on the song. */
const TUNE_START = tuneStart('');
import { NotesEditor } from './NotesEditor';
import type { PluginPlayback } from './Plugins';

/**
 * Pitch correction's settings (src/core/tune.ts): the notes to pull to, as a key and a scale, and how
 * hard, as one Strength slider or as Speed and Amount. On a track's effects (`TrackPitchCorrection`)
 * and for a tuned version of a take (SynthVersion.tsx).
 */
export function TuneControls({ settings: s, songKey, onChange }: { settings: TuneSettings; songKey: string; onChange: (s: TuneSettings) => void }) {
  return (
    <View style={{ gap: space.md }}>
      <View style={{ gap: space.xs }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <SubLabel>Notes</SubLabel>
          {songKey.trim() ? <SubLabel>{`The song is in ${songKey.trim()}`}</SubLabel> : null}
        </View>
        <Chips
          options={TUNE_KEYS.map((k, i) => ({ value: i, title: prettyAccidentals(k) }))}
          value={s.tonic}
          onPick={(tonic) => onChange({ ...s, tonic })}
          label={(k) => `Key of ${k}`}
          // All twelve notes are the same in every key.
          disabled={s.scale === 'chromatic'}
        />
        <Chips options={TUNE_SCALES.map((v) => ({ value: v, title: TUNE_SCALE_LABEL[v] }))} value={s.scale} onPick={(scale) => onChange({ ...s, scale })} label={(l) => l} />
        <Body soft>{prettyAccidentals(notesHint(s))}</Body>
      </View>
      <View style={{ gap: space.sm }}>
        <Segmented
          options={[
            { value: 'simple', label: 'Simple' },
            { value: 'detailed', label: 'Detailed' },
          ]}
          value={s.detailed ? 'detailed' : 'simple'}
          onChange={(v) => onChange(withDetailed(s, v === 'detailed'))}
        />
        {s.detailed ? (
          <>
            <StepLevel label="Speed" names={SPEED_LABELS} value={s.speed} low="Slow" high="Instant" resetTo={TUNE_START.speed} onPick={(speed) => onChange({ ...s, speed })} />
            <StepLevel label="Amount" names={AMOUNT_LABELS} value={s.amount} low="A little" high="All the way" resetTo={TUNE_START.amount} onPick={(amount) => onChange({ ...s, amount })} />
          </>
        ) : (
          <StepLevel label="Strength" names={STRENGTH_LABELS} value={s.strength} low="Natural" high="Robot" resetTo={TUNE_START.strength} onPick={(strength) => onChange(withStrength(s, strength))} />
        )}
        <Body soft>{strengthHint(s.detailed)}</Body>
      </View>
    </View>
  );
}

/** Pitch correction as the first of a track's effects: its switch, its settings while on, its notes, and how the tuning is going. */
export function TrackPitchCorrection({
  song,
  track,
  storage,
  change,
  playback,
  playing,
  onChange,
}: {
  song: Song;
  track: Track;
  storage: Storage | null;
  change: Change;
  playback: PluginPlayback;
  playing: boolean;
  onChange: (tune: TrackTune) => void;
}) {
  const c = useColors();
  const tune = tuneOf(track, song.key);
  const status = useTuneStatus(track.id);
  const unavailable = tuneUnavailable();
  const [editing, setEditing] = useState(false);
  return (
    <Effect title="Pitch correction" about={TUNE_ABOUT} on={tune.on} onToggle={(on) => onChange({ ...tune, on })}>
      <TuneControls settings={tune} songKey={song.key} onChange={(s) => onChange({ ...tune, ...s, on: tune.on })} />
      <Body soft>
        Everything on {track.name} is tuned, new recordings too. It's made again in the background when you change these. Turn it off to hear it as sung.
      </Body>
      <View style={{ gap: space.sm }}>
        <Button title="Edit notes" icon="pianokeys" onPress={() => setEditing(true)} style={{ alignSelf: 'flex-start' }} />
        <Body soft>Move a note to another, take out its drift or change its vibrato, one note at a time.</Body>
      </View>
      <View style={{ marginLeft: space.sm, paddingLeft: space.md, borderLeftWidth: 2, borderLeftColor: c.border }}>
        <Toggle title="Show notes on the Tracks tab" about="A row of notes under the track. Tap a note to edit it." on={tune.showNotes === true} onToggle={(showNotes) => onChange({ ...tune, showNotes })} />
      </View>
      {unavailable ? (
        <Body soft>{unavailable}</Body>
      ) : status?.making ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <ActivityIndicator size="small" color={c.inkSoft} />
          <Body soft>Tuning {track.name}</Body>
        </View>
      ) : status && !status.making ? (
        <Body soft>
          Couldn't tune {track.name}. {status.failed}
        </Body>
      ) : null}
      <NotesEditor open={editing} onClose={() => setEditing(false)} song={song} track={track} storage={storage} change={change} playback={playback} playing={playing} />
    </Effect>
  );
}
