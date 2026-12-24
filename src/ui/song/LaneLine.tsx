import React, { useId } from 'react';
import { ClipPath, Defs, G, Path, Rect } from 'react-native-svg';
import { clearOfClips } from '../../core/laneLine';
import type { Clip, Song, Track } from '../../core/types';
import { useTextScale } from '../AppFont';
import { size, space, useColors } from '../theme';

/** Whether a moment of a track's lane has a clip under it. */
export function onAClip(track: Pick<Track, 'clips'>, at: number): boolean {
  return track.clips.some((c) => at >= c.start && at <= c.start + c.length);
}

/** Where a clip's name is, from the top of the lane, and about how wide a letter of it is, as a share of the text's size. */
const NAME_BOTTOM = 23;
const LETTER = 0.58;

/**
 * A line along a track's lane, inside an `Svg`: in `color` where the lane is empty and in dark ink over its clips,
 * which are the track's own color, so a line in that color would vanish on them. It goes behind a clip's name, so
 * the name can still be read.
 */
export function LaneLine({ d, song, clips, pps, width, height, color, strokeWidth, opacity = 1 }: { d: string; song: Pick<Song, 'takes'>; clips: readonly Pick<Clip, 'start' | 'length' | 'takeId'>[]; pps: number; width: number; height: number; color: string; strokeWidth: number; opacity?: number }) {
  const c = useColors();
  const scale = useTextScale();
  // Without the colons React puts in it, which a url(#...) can't have.
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const line = { d, strokeWidth, strokeLinejoin: 'round', fill: 'none' } as const;
  const named = clips.map((k) => ({ start: k.start, length: k.length, name: (song.takes.find((t) => t.id === k.takeId)?.name.length ?? 0) * size.tiny * scale * LETTER + 2 * space.sm }));
  const { off, on } = clearOfClips(named, pps, width, height, NAME_BOTTOM * scale);
  return (
    <>
      <Defs>
        {[off, on].map((boxes, i) => (
          <ClipPath key={i} id={`${i === 0 ? 'off' : 'on'}${id}`}>
            {boxes.map((b, k) => (
              <Rect key={k} {...b} />
            ))}
          </ClipPath>
        ))}
      </Defs>
      <G clipPath={`url(#off${id})`}>
        <Path {...line} stroke={color} strokeOpacity={opacity} />
      </G>
      {on.length > 0 ? (
        <G clipPath={`url(#on${id})`}>
          <Path {...line} stroke={c.onTrack} strokeOpacity={Math.min(1, opacity + 0.15)} />
        </G>
      ) : null}
    </>
  );
}
