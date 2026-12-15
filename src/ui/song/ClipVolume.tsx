import React from 'react';
import { Text, View } from 'react-native';
import { clipDbOf, setClipDb } from '../../core/timeline';
import type { Clip } from '../../core/types';
import { dbChangeLabel } from '../../core/volume';
import { Body, NudgeRow } from '../kit';
import { size, space, useColors, weight } from '../theme';

const STEPS = [-3, -1, 1, 3];

/**
 * One clip louder or quieter than as recorded, in 1 and 3 dB steps, before the track's effects. Never
 * disabled: it is heard while the song plays (`setClipGains`, src/state/playback.ts), like the track's Volume.
 */
export function ClipVolume({ clip, set }: { clip: Clip; set: (next: Clip) => void }) {
  const db = clipDbOf(clip);
  return (
    <View style={{ gap: space.xs + 2 }}>
      <NudgeRow
        label="Clip volume"
        value={dbChangeLabel(db)}
        buttons={STEPS.map((by) => ({
          title: `${by > 0 ? '+' : '−'}${Math.abs(by)} dB`,
          label: `${by > 0 ? 'Louder' : 'Quieter'} by ${Math.abs(by)} dB`,
          onPress: () => set(setClipDb(clip, db + by)),
        }))}
      />
      <Body soft style={{ fontSize: size.small, lineHeight: size.small * 1.4 }}>
        0 dB is as recorded. The track's Volume is applied after this, under Whole track. To change one line, split at the playhead first.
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
    <View pointerEvents="none" style={{ position: 'absolute', right: 3, bottom: 3, backgroundColor: c.ink, borderRadius: 4, paddingHorizontal: 4 }}>
      <Text numberOfLines={1} style={{ color: c.bg, fontSize: size.tiny, fontWeight: weight.semibold }}>
        {dbChangeLabel(db)}
      </Text>
    </View>
  );
}
