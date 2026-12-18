import React from 'react';
import { Text, View } from 'react-native';
import { takeDbOf } from '../../core/boost';
import { clipDbOf, mostClipDb, setClipDb } from '../../core/timeline';
import type { Clip, Take } from '../../core/types';
import { MOST_VOLUME_DB, dbChangeLabel } from '../../core/volume';
import { Body, NudgeRow } from '../kit';
import { radius, size, space, useColors, weight } from '../theme';

const STEPS = [-3, -1, 1, 3];

/**
 * One clip louder or quieter than as recorded, in 1 and 3 dB steps, before the track's effects. Never
 * disabled: it is heard while the song plays (`setClipGains`, src/state/playback.ts), like the track's Volume.
 */
export function ClipVolume({ clip, take, set }: { clip: Clip; take: Pick<Take, 'db'> | undefined; set: (next: Clip) => void }) {
  const db = clipDbOf(clip);
  // A turned-up take leaves less room above it (`clipGain`): a step past it goes as far as there is.
  const most = mostClipDb(take);
  return (
    <View style={{ gap: space.xsm }}>
      <NudgeRow
        label="Clip volume"
        value={dbChangeLabel(db)}
        buttons={STEPS.map((by) => ({
          title: `${by > 0 ? '+' : '−'}${Math.abs(by)} dB`,
          label: `${by > 0 ? 'Louder' : 'Quieter'} by ${Math.abs(by)} dB`,
          onPress: () => set(setClipDb(clip, Math.min(Math.max(most, db), db + by))),
        }))}
      />
      <Body soft style={{ fontSize: size.small, lineHeight: size.small * 1.4 }}>
        {clipVolumeNote(takeDbOf(take), most)}
      </Body>
    </View>
  );
}

/** A clip's own volume on its block in the timeline, when it isn't as recorded. */
export function ClipVolumeBadge({ clip }: { clip: Clip }) {
  const c = useColors();
  const db = clipDbOf(clip);
  if (db === 0) return null;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', right: 3, bottom: 3, backgroundColor: c.ink, borderRadius: radius.xs, paddingHorizontal: space.xs }}>
      <Text numberOfLines={1} style={{ color: c.bg, fontSize: size.tiny, fontWeight: weight.semibold }}>
        {dbChangeLabel(db)}
      </Text>
    </View>
  );
}

/** What 0 dB is for this clip, and how far up it can go when that's less than usual. */
function clipVolumeNote(takeDb: number, most: number): string {
  const zero = takeDb > 0 ? `0 dB is the take as it plays, turned up ${Math.round(takeDb)} dB after it was recorded.` : '0 dB is as recorded.';
  const room = most < MOST_VOLUME_DB ? ` This clip can go up ${Math.round(most)} dB at most.` : '';
  return `${zero}${room} The track's Volume is applied after this, under Whole track. To change one line, split at the playhead first.`;
}
