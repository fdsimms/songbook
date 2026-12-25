import React from 'react';
import { View } from 'react-native';
import type { Clip, Song } from '../../core/types';
import { PEAK_BUCKET } from '../../state/peaks';
import type { Storage } from '../../state/storage';
import { stroke } from '../theme';
import { Waveform } from '../Waveform';
import { CLIP_CORNER, useClipPeaks } from './ClipFace';

/** How much of the recording is drawn past each edge at most, in points: a long one zoomed in would be a drawing thousands of points wide. */
const MOST = 700;

/**
 * The recording past both edges of a clip, faint and in a dashed outline, while Slide the sound is on: what
 * dragging brings into the clip. Drawn behind the clip, in the clip's own box.
 */
export function RestOfRecording({ song, clip, pps, height, color, storage }: { song: Song; clip: Clip; pps: number; height: number; color: string; storage: Storage | null }) {
  const peaks = useClipPeaks(song, clip, storage);
  const take = song.takes.find((t) => t.id === clip.takeId);
  if (!take) return null;
  const before = Math.min(clip.offset, MOST / pps);
  const after = Math.min(Math.max(0, take.duration - clip.offset - clip.length), MOST / pps);
  const wave = { peaks, bucket: PEAK_BUCKET, height: height - 23, color };
  // Level with the clip's own waveform, under where its name is.
  const at = { position: 'absolute', top: 19 } as const;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 0, height, left: -before * pps, width: (before + clip.length + after) * pps, borderRadius: CLIP_CORNER, borderWidth: stroke.ring, borderStyle: 'dashed', borderColor: color, opacity: 0.6 }}>
      <View style={{ ...at, left: 0 }}>
        <Waveform {...wave} offset={clip.offset - before} length={before} width={before * pps} />
      </View>
      <View style={{ ...at, right: 0 }}>
        <Waveform {...wave} offset={clip.offset + clip.length} length={after} width={after * pps} />
      </View>
    </View>
  );
}
