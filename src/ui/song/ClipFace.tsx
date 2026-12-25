import React from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { isMadeTrack } from '../../core/madeClips';
import { clipGain, fadesOf } from '../../core/timeline';
import type { Clip, Song, Track } from '../../core/types';
import { PEAK_BUCKET, usePeaks } from '../../state/peaks';
import type { Storage } from '../../state/storage';
import { radius, size, space, useColors, weight } from '../theme';
import { Waveform } from '../Waveform';
import { ClipVolumeBadge } from './ClipVolume';
import { ClipWords } from './ClipWords';
import { FadeLines } from './FadeCurve';
import { MadeClip } from './MadeClip';

/** A clip's rounded corners, and the ring around the one that's open: ink, which shows on every track's color. */
export const CLIP_CORNER = radius.md;
export const CLIP_RING = 3;

const noDownload = async () => undefined;

/** The levels of a clip's recording, for its waveform. */
export function useClipPeaks(song: Song, clip: Clip, storage: Storage | null): number[] | null {
  const take = song.takes.find((t) => t.id === clip.takeId);
  return usePeaks(storage && take ? storage.library.path(song.id, take.file) : null, storage?.ensureDownloaded ?? noDownload);
}

/**
 * What's drawn on a clip: its take's name, its waveform (or a Drums or Keys clip's beats and notes), its fades, the
 * words heard in it and its volume. On its track (ClipBlock.tsx) and carried over the timeline (ClipLift.tsx) alike.
 */
export const ClipFace = React.memo(function ClipFace({ song, track, clip, pps, rowH, storage, label }: { song: Song; track: Track | undefined; clip: Clip; pps: number; rowH: number; storage: Storage | null; /** What's being done to the clip, with a spinner, in place of its take's name. */ label?: string }) {
  const c = useColors();
  const take = song.takes.find((t) => t.id === clip.takeId);
  const peaks = useClipPeaks(song, clip, storage);
  const { fadeIn, fadeOut } = fadesOf(clip);
  const width = Math.max(4, clip.length * pps) - 4;
  const height = rowH - 32;
  return (
    // The padding is the open clip's outline's width.
    <View pointerEvents="none" style={{ flex: 1, padding: space.xxs, borderRadius: CLIP_CORNER, overflow: 'hidden' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xxs, paddingHorizontal: space.sm, paddingTop: space.xxs, flexShrink: 0 }}>
        {/* As tall as the name, so the waveform under it doesn't move as it comes and goes. */}
        {label ? <ActivityIndicator size="small" color={c.onTrack} style={{ width: size.tiny, height: size.tiny, transform: [{ scale: 0.6 }] }} /> : null}
        <Text numberOfLines={1} style={{ flexShrink: 1, color: c.onTrack, fontSize: size.tiny, fontWeight: weight.semibold }}>
          {label ?? take?.name ?? ''}
        </Text>
      </View>
      <View>
        {track && isMadeTrack(track) ? (
          <MadeClip song={song} track={track} clip={clip} pps={pps} height={height} color={c.onTrack} />
        ) : (
          <Waveform
            peaks={peaks}
            bucket={PEAK_BUCKET}
            offset={clip.offset}
            length={clip.length}
            width={width}
            height={height}
            color={c.onTrack}
            fadeIn={fadeIn}
            fadeOut={fadeOut}
            fadeInShape={clip.fadeInShape}
            fadeOutShape={clip.fadeOutShape}
            gain={clipGain(clip, take)}
            marks={take?.marks?.map((m) => m.at)}
            markColor={c.onTrack}
            clipColor={c.onTrackHot}
          />
        )}
        <FadeLines clip={clip} width={width} height={height} color={c.onTrack} />
      </View>
      <ClipWords take={take} clip={clip} pps={pps} />
      <ClipVolumeBadge clip={clip} />
    </View>
  );
});
