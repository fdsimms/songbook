import React, { createContext, useContext, useMemo } from 'react';
import type { Song, Track } from '../../core/types';
import { SongColorContext, useColors } from '../theme';
import { useTrackColor } from './trackColor';

const BlockContext = createContext<string | null>(null);
/** The accent around the track's settings: the song's own. */
const SongAccentContext = createContext<string | null>(null);

/**
 * Colors a track's settings by the track and not the song: its sliders, switches and buttons take the track's color, and
 * its effects are blocks of it while they're on (EffectParts.tsx), so they go with its clips and its strip. A group is
 * gray, which doesn't show what can be done, so its buttons keep the song's color, as everything does with no track.
 */
export function TrackAccent({ song, track, children }: { song: Song; track: Track | null; children: React.ReactNode }) {
  const around = useContext(SongColorContext);
  const songAccent = useSongAccent();
  const color = useTrackColor()(song, track);
  const { block, accent } = track ? color : { block: null, accent: null };
  const own = useMemo(() => (accent ? { key: `track ${accent.dark}`, ...accent } : around), [accent?.light, accent?.dark, around]);
  return (
    <SongColorContext.Provider value={own}>
      <SongAccentContext.Provider value={songAccent}>
        <BlockContext.Provider value={block}>{children}</BlockContext.Provider>
      </SongAccentContext.Provider>
    </SongColorContext.Provider>
  );
}

/** The solid color of the track these settings are for (`onTrack` ink goes on it), or null outside `TrackAccent`. */
export function useBlockColor(): string | null {
  return useContext(BlockContext);
}

/** The song's accent inside a track's settings too, for what belongs to the song and not the track (its chords over the notes). */
export function useSongAccent(): string {
  const { accent } = useColors();
  return useContext(SongAccentContext) ?? accent;
}
