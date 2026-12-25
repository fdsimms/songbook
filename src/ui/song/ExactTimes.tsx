import React, { useState } from 'react';
import { View } from 'react-native';
import { clipTimeLabel, clipTimeStepped, timeSteps, type ClipTime } from '../../core/clipTimes';
import { formatMillis } from '../../core/timeline';
import type { Clip, Song } from '../../core/types';
import { NudgeRow, Segmented } from '../kit';
import { space } from '../theme';
import { Disclosure } from './PanelDock';

/** The step last picked, for the next clip opened too. */
let lastStep = '10ms';

/** Each time with what VoiceOver says − and + do to it. */
const ROWS: { time: ClipTime; label: string; less: string; more: string }[] = [
  { time: 'front', label: 'Front edge', less: 'earlier', more: 'later' },
  { time: 'back', label: 'Back edge', less: 'earlier', more: 'later' },
  { time: 'inside', label: 'Sound inside', less: 'from earlier in the recording', more: 'from later in the recording' },
  { time: 'fadeIn', label: 'Fade in', less: 'shorter', more: 'longer' },
  { time: 'fadeOut', label: 'Fade out', less: 'shorter', more: 'longer' },
];

/**
 * A clip's times to a millisecond, each with − and + that go by the one step picked at the top, and keep going while
 * held. `duration` is how far its recording goes, or a Drums or Keys clip's sound, which has nothing to slide (`made`).
 */
export function ExactTimes({ song, clip, duration, made, onMove, onEdge, set, disabled }: { song: Pick<Song, 'bpm'>; clip: Clip; duration: number; made: boolean; onMove: (by: number) => void; /** An edge moved, which can cover the clip beside it. */ onEdge: (next: Clip) => void; set: (next: Clip) => void; disabled: boolean }) {
  const steps = timeSteps(song);
  const [picked, setPicked] = useState(lastStep);
  // A beat picked in a song with a tempo isn't there in one without.
  const step = steps.find((s) => s.value === picked) ?? steps[1];
  const row = (label: string, value: string, less: string, more: string, go: (by: number) => void) => (
    <NudgeRow
      key={label}
      inline
      disabled={disabled}
      label={label}
      value={value}
      buttons={[
        { title: '−', label: `${label} ${step.label} ${less}`, repeat: true, onPress: () => go(-step.seconds) },
        { title: '+', label: `${label} ${step.label} ${more}`, repeat: true, onPress: () => go(step.seconds) },
      ]}
    />
  );
  return (
    <Disclosure title="Exact times">
      <View style={{ gap: space.xs }}>
        <View style={{ paddingBottom: space.xs }}>
          <Segmented
            options={steps}
            value={step.value}
            onChange={(value) => {
              lastStep = value;
              setPicked(value);
            }}
          />
        </View>
        {row('Starts at', formatMillis(clip.start), 'earlier', 'later', onMove)}
        {ROWS.filter((r) => !made || r.time !== 'inside').map((r) =>
          row(r.label, clipTimeLabel(clip, duration, r.time), r.less, r.more, (by) => (r.time === 'front' || r.time === 'back' ? onEdge : set)(clipTimeStepped(clip, duration, r.time, by))),
        )}
      </View>
    </Disclosure>
  );
}
