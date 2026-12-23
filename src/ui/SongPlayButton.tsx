import React from 'react';
import type { SongSummary } from '../core/types';
import { IconButton } from './kit';
import { useColors } from './theme';

/** The button's width and height, for a row that leaves a gap for it. */
export const PLAY_BUTTON = 36;

/** A song's play button in a list of songs: its mix, or its latest take while it has no mix (src/state/songPlay.ts). */
export function SongPlayButton({ song, playing, onPlay, onPause }: { song: SongSummary; playing: boolean; onPlay: () => void; onPause: () => void }) {
  const c = useColors();
  return (
    <IconButton
      icon={playing ? 'pause.fill' : 'play.fill'}
      fallback={playing ? '❚❚' : '▶'}
      label={playing ? `Pause ${song.title}` : `Play ${song.title}`}
      diameter={PLAY_BUTTON}
      color={playing ? c.bg : c.ink}
      background={playing ? c.ink : c.fill}
      onPress={() => {
        if (playing) onPause();
        else onPlay();
      }}
    />
  );
}
