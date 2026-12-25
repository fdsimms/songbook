import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { quotedLyrics, UNTITLED } from '../core/song';
import type { SongSummary } from '../core/types';
import { IconButton } from './kit';
import { MatchText } from './MatchText';
import { SongPlayButton } from './SongPlayButton';
import { initialOf, SongTile } from './SongTile';
import { size, space, useColors } from './theme';
import { useHover } from './useHover';

/**
 * A song in an "Add songs" list (an album's, a setlist's): the row adds it, not only the plus at its end, and it
 * can be played first. `note` says where the song already is; `disabled` (a song that can only be added once)
 * greys the plus and ignores taps to add.
 */
export function PickSongRow({
  song,
  line,
  query,
  note,
  disabled,
  playable,
  playing,
  starting,
  onPlay,
  onPause,
  onAdd,
}: {
  song: SongSummary;
  /** The lyric line the search found (`SongMatch.line`). */
  line: string | null;
  /** What was searched, for bolding its words in the lyric line. */
  query: string;
  note?: string;
  disabled?: boolean;
  /** Whether the song has something to play, and somewhere to play it. */
  playable: boolean;
  playing: boolean;
  /** Play was tapped and nothing is heard yet. */
  starting: boolean;
  onPlay: () => void;
  onPause: () => void;
  onAdd: () => void;
}) {
  const c = useColors();
  const hover = useHover();
  const title = song.title.trim() || UNTITLED;
  const lyrics = quotedLyrics(song.lyricLines, line);
  return (
    // The buttons are beside what adds, not inside it, so VoiceOver reaches each.
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
      <Pressable
        {...hover.props}
        accessibilityRole="button"
        accessibilityLabel={[`Add ${title}`, note, lyrics].filter(Boolean).join(', ')}
        accessibilityState={{ disabled: !!disabled }}
        disabled={disabled}
        onPress={() => {
          onAdd();
        }}
        style={({ pressed }) => ({
          flex: 1,
          flexDirection: 'row',
          alignItems: 'center',
          gap: space.md,
          minHeight: 44,
          backgroundColor: pressed ? c.border : hover.hovered && !disabled ? c.hover : 'transparent',
          cursor: 'pointer',
        })}
      >
        <SongTile color={song.color} text={initialOf(title)} side={32} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: c.ink, fontSize: size.body }}>{title}</Text>
          {lyrics ? (
            <Text numberOfLines={2} style={{ color: c.inkSoft, fontSize: size.small }}>
              <MatchText text={lyrics} query={query} wash={c.fill} />
            </Text>
          ) : null}
          {note ? <Text style={{ color: c.inkSoft, fontSize: size.small }}>{note}</Text> : null}
        </View>
      </Pressable>
      {playable ? <SongPlayButton song={song} playing={playing} starting={starting} onPlay={onPlay} onPause={onPause} /> : null}
      <IconButton icon="plus.circle.fill" fallback="+" label={`Add ${title}`} color={c.accent} disabled={disabled} onPress={onAdd} />
    </View>
  );
}
