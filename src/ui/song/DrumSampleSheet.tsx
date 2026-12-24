import React, { useMemo, useState } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { HIT_VELOCITY, LEAST_ROW_DB, MOST_FADE, MOST_ROW_DB, MOST_TUNE, rowDb, soundLabel } from '../../core/drumRows';
import { chokersFor, secondsLabel, tuneLabel } from '../../core/drumSamples';
import { editRow, editSample, rowsShown } from '../../core/drumTracks';
import { COLUMN } from '../../core/layout';
import type { DrumSample, DrumSound, Song, Track } from '../../core/types';
import { dbChangeLabel } from '../../core/volume';
import type { Storage } from '../../state/storage';
import type { DrumPlaying } from '../../state/useDrumPlaying';
import type { Change } from '../../state/useSong';
import { Body, Button, Chips, Label, Notice, Slider } from '../kit';
import { SheetHeader } from '../SheetHeader';
import { size, space, useColors, useContentMax } from '../theme';
import { HeldScrollView, ScrollHoldContext, useHoldFlag } from './ScrollHold';
import { TrimWave } from './TrimWave';

/** How a row's own sound is played: where it starts and ends, its tune and fade out, what cuts it off and how loud it is. Every change is kept at once. */
export function DrumSampleSheet({ song, storage, track, sound, change, playing, disabled, onClose }: { song: Song; storage: Storage; track: Track; sound: DrumSound; change: Change; playing: DrumPlaying; disabled: boolean; onClose: () => void }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const contentWidth = useContentMax(COLUMN.list);
  // A handle or a slider being dragged holds the sheet still.
  const flag = useHoldFlag();
  const holds = useMemo(() => ({ down: flag.set, across: () => undefined }), [flag]);
  const drums = track.drums;
  const sample = drums?.rows?.[sound]?.sample;
  const name = drums ? soundLabel(drums, sound) : '';
  const set = (patch: Partial<DrumSample>) => change((s) => editSample(s, track.id, sound, patch, new Date()), { now: true });
  const chokers = drums ? chokersFor(sound, rowsShown(drums)) : [];
  const chokedBy = sample?.chokedBy && chokers.includes(sample.chokedBy) ? sample.chokedBy : null;
  return (
    <ScrollHoldContext.Provider value={holds}>
      <SheetHeader title={name} onDone={onClose} />
      <HeldScrollView flag={flag} style={{ flex: 1, backgroundColor: c.bg }} contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxl + insets.bottom, gap: space.lg, maxWidth: contentWidth, width: '100%', alignSelf: 'center' }}>
        {drums && sample ? (
          <>
            {playing.failed ? <Notice text={playing.failed} /> : null}
            <TrimWave sample={sample} path={storage.library.path(song.id, sample.file)} ensureDownloaded={storage.ensureDownloaded} color={c.accent} disabled={disabled} onTrim={set} />
            <Button title="Play" icon="play.fill" kind="primary" onPress={() => playing.hear(sound, HIT_VELOCITY[2])} />
            <Amount label="Tune" value={sample.tune ?? 0} min={-MOST_TUNE} max={MOST_TUNE} step={1} shown={tuneLabel} disabled={disabled} onDone={(tune) => set({ tune })} />
            <Amount label="Fade out" value={sample.fade ?? 0} min={0} max={MOST_FADE} step={0.01} shown={(v) => (v > 0 ? secondsLabel(v) : 'Off')} disabled={disabled} onDone={(fade) => set({ fade })} />
            {chokers.length > 0 ? (
              <View style={{ gap: space.sm }}>
                <Label>Stopped by</Label>
                <Chips
                  wrap
                  options={[{ value: '', title: 'Nothing' }, ...chokers.map((s) => ({ value: s as string, title: soundLabel(drums, s) }))]}
                  value={chokedBy ?? ''}
                  onPick={(v) => set({ chokedBy: v ? (v as DrumSound) : undefined })}
                  label={(title) => `Stopped by ${title}`}
                  disabled={disabled}
                />
                <Body soft style={{ fontSize: size.small }}>The next hit of the sound picked here cuts this one off, as a closed hat does an open one.</Body>
              </View>
            ) : null}
            <Amount label="Loudness" value={rowDb(drums, sound)} min={LEAST_ROW_DB} max={MOST_ROW_DB} step={0.5} shown={dbChangeLabel} disabled={disabled} onDone={(db) => change((s) => editRow(s, track.id, sound, { db }, new Date()), { now: true })} />
          </>
        ) : (
          <Body soft>This row has no sound of its own now.</Body>
        )}
      </HeldScrollView>
    </ScrollHoldContext.Provider>
  );
}

/** A slider with its name and what it reads over it, kept as the finger lifts. */
export function Amount({ label, value, min, max, step, shown, disabled, onDone }: { label: string; value: number; min: number; max: number; step: number; shown: (v: number) => string; disabled: boolean; onDone: (v: number) => void }) {
  const [dragged, setDragged] = useState<number | null>(null);
  const snap = (v: number) => Math.round(Math.round(v / step) * step * 1000) / 1000;
  const now = dragged ?? value;
  return (
    <View style={{ gap: space.xs }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Label>{label}</Label>
        <Label>{shown(now)}</Label>
      </View>
      <Slider
        label={label}
        value={now}
        min={min}
        max={max}
        resetTo={0}
        disabled={disabled}
        onChange={(v) => setDragged(snap(v))}
        onDone={(v) => {
          setDragged(null);
          onDone(snap(v));
        }}
      />
    </View>
  );
}
