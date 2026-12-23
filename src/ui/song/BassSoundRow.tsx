import React, { useState } from 'react';
import { View } from 'react-native';
import { BASS_SLIDE_LABEL, BASS_SLIDES, type BassSound } from '../../core/drums';
import { clampTyped } from '../../core/typedValue';
import { Label, Segmented, Slider } from '../kit';
import { TypedValue } from '../TypedValue';
import { space } from '../theme';

/** The 808's sound under its grid (`BassLane`), one for the whole Drums track: how hard it's driven, and how long a slide takes to reach the next note. */
export function BassSoundRow({ sound, disabled, onChange }: { sound: BassSound; disabled: boolean; onChange: (patch: Partial<BassSound>) => void }) {
  const [dragged, setDragged] = useState<number | null>(null);
  const drive = dragged ?? sound.drive;
  return (
    <View style={{ gap: space.md }}>
      <View style={{ gap: space.xs }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Label>Drive</Label>
          <TypedValue label="808 drive" unit="%" shown={drive < 0.005 ? 'None' : `${Math.round(drive * 100)}%`} initial={String(Math.round(drive * 100))} disabled={disabled} onCommit={(percent) => onChange({ drive: clampTyped(percent, 0, 100) / 100 })} />
        </View>
        <Slider
          label="808 drive"
          value={drive}
          resetTo={0}
          disabled={disabled}
          onChange={setDragged}
          onDone={(v) => {
            setDragged(null);
            onChange({ drive: Math.round(v * 20) / 20 });
          }}
        />
      </View>
      <View style={{ gap: space.xs }}>
        <Label>Slide</Label>
        <Segmented options={BASS_SLIDES.map((value) => ({ value, label: BASS_SLIDE_LABEL[value] }))} value={sound.slide} disabled={disabled} onChange={(slide) => onChange({ slide })} />
      </View>
    </View>
  );
}
