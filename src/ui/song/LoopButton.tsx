import React from 'react';
import { Pressable, Text } from 'react-native';
import { caretPlace, musicFor } from '../../core/caretPlace';
import { takeForEmptySong } from '../../core/takeGroups';
import { songLength } from '../../core/timeline';
import type { Song } from '../../core/types';
import type { Transport } from '../../state/useTransport';
import { BusyMark, Icon } from '../kit';
import { useHover } from '../useHover';
import { dim, radius, size, space, useColors, weight } from '../theme';

/**
 * In Tools, over the keyboard: plays the music of the section being written, round and round, so words can be tried
 * over it without leaving the page. Which music that is, is `musicFor` (src/core/caretPlace.ts); where there's none it
 * plays the song. Not there while the song has nothing to play.
 */
export function LoopButton({ song, cursor, transport }: { song: Song; cursor: number; transport: Transport }) {
  const c = useColors();
  const hover = useHover();
  if (songLength(song) <= 0 && !takeForEmptySong(song)) return null;
  const music = musicFor(song, caretPlace(song.lyrics, cursor).block);
  const playing = transport.mode === 'playing' || transport.stream.playing;
  const title = playing ? 'Stop' : music ? `Loop ${music.name}` : 'Play';
  // Recording, or still saving one: Stop for that is on the song's own bar.
  const disabled = transport.busy && !playing;
  const starting = !playing && transport.starting === 'song';
  const mark = <Icon name={playing ? 'stop.fill' : 'play.fill'} color={c.onPlay} size={14} fallback={playing ? '■' : '▶'} />;
  return (
    <Pressable
      {...hover.props}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: disabled || starting, busy: starting }}
      disabled={disabled || starting}
      onPress={() => void (playing ? transport.stop() : music ? transport.playSong(music.start, music) : transport.playSong())}
      style={({ pressed }) => ({
        flexShrink: 1,
        minHeight: 36,
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.xsm,
        paddingHorizontal: space.md,
        borderRadius: radius.pill,
        backgroundColor: c.play,
        cursor: 'pointer',
        opacity: disabled ? dim.disabled : pressed ? dim.pressed : hover.hovered ? 0.88 : 1,
      })}
    >
      {starting ? <BusyMark color={c.onPlay}>{mark}</BusyMark> : mark}
      <Text numberOfLines={1} style={{ flexShrink: 1, color: c.onPlay, fontSize: size.small, fontWeight: weight.semibold }}>
        {title}
      </Text>
    </Pressable>
  );
}
