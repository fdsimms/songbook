import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { DISTORTION_GROUPS, DISTORTION_LABEL, distortionGroupOf, type DistortionGroup } from '../../core/effects';
import type { DistortionKind } from '../../core/types';
import { Pills, Segmented } from '../kit';
import { space } from '../theme';

/**
 * Distortion's sound: a kind (Drums, Broken, Lo-fi, Fuzz, Echo, Voice), then one of its sounds. Picking a
 * kind only shows its sounds; the sound in use changes when one is tapped, and stays marked when its
 * kind is shown again.
 */
export function DistortionSound({ kind, onChange }: { kind: DistortionKind; onChange: (kind: DistortionKind) => void }) {
  const [group, setGroup] = useState<DistortionGroup>(() => distortionGroupOf(kind));
  // The sound changed from elsewhere (Undo, a starting sound): show its kind.
  useEffect(() => setGroup(distortionGroupOf(kind)), [kind]);
  const shown = DISTORTION_GROUPS.find((g) => g.group === group) ?? DISTORTION_GROUPS[0];
  return (
    <View style={{ gap: space.sm }}>
      <Segmented fit options={DISTORTION_GROUPS.map((g) => ({ value: g.group, label: g.title }))} value={group} onChange={setGroup} />
      <Pills options={shown.kinds.map((k) => ({ value: k, label: DISTORTION_LABEL[k] }))} value={kind} onChange={onChange} />
    </View>
  );
}
