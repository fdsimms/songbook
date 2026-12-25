import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { quotedLyrics, UNTITLED } from '../core/song';
import type { SongSummary } from '../core/types';
import { BusyMark } from './kit';
import { MatchText } from './MatchText';
import { SongPlayButton } from './SongPlayButton';
import { CoverBadge, StatusBadge } from './StatusBadge';
import { dim, radius, size, space, useColors, weight } from './theme';

/**
 * A song to pick as the one something goes into (Merge into a song, Add to a song): its title, the start of
 * its lyrics or the line that matched the search, its stage, and a button to hear it first.
 */
export function SongChoiceRow({
  song,
  line,
  query,
  label,
  disabled,
  busy,
  playable,
  playing,
  starting,
  onPlay,
  onPause,
  onPick,
}: {
  song: SongSummary;
  /** The lyric line the search found (`SongMatch.line`). */
  line: string | null;
  /** What was searched, for bolding its words in the lyric line. */
  query: string;
  /** What picking does, for VoiceOver. */
  label: string;
  disabled: boolean;
  /** It's the one picked, and what was picked for it is still being done: a spinner over its title. */
  busy: boolean;
  /** Whether the song has something to play, and somewhere to play it. */
  playable: boolean;
  playing: boolean;
  /** Play was tapped and nothing is heard yet. */
  starting: boolean;
  onPlay: () => void;
  onPause: () => void;
  onPick: () => void;
}) {
  const c = useColors();
  const lyrics = quotedLyrics(song.lyricLines, line);
  const title = (
    <Text numberOfLines={1} style={{ color: c.ink, fontSize: size.body, fontWeight: weight.semibold }}>
      {song.title.trim() || UNTITLED}
    </Text>
  );
  return (
    // The play button is beside what picks, not inside it, so VoiceOver reaches both.
    <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: c.surface, borderRadius: radius.md, borderWidth: 1, borderColor: c.border }}>
      <Pressable
        onPress={onPick}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={[label, song.artist, lyrics].filter(Boolean).join(', ')}
        accessibilityState={{ disabled, busy }}
        style={({ pressed }) => ({ flex: 1, padding: space.lg, gap: space.xs, opacity: pressed || (disabled && !busy) ? dim.pressed : 1, cursor: 'pointer' })}
      >
        {/* As wide as the title, so the spinner sits over the words and they stay at the left until it shows. */}
        <View style={{ flexDirection: 'row' }}>
          <View style={{ flexShrink: 1 }}>{busy ? <BusyMark>{title}</BusyMark> : title}</View>
        </View>
        {song.artist ? (
          <Text numberOfLines={1} style={{ color: c.inkSoft, fontSize: size.callout, fontWeight: weight.medium }}>
            {song.artist}
          </Text>
        ) : null}
        {song.instrumental ? <Text style={{ color: c.inkSoft, fontSize: size.callout, fontWeight: weight.medium }}>Instrumental</Text> : null}
        {lyrics ? (
          <Text numberOfLines={2} style={{ color: c.inkSoft, fontSize: size.callout }}>
            <MatchText text={lyrics} query={query} wash={c.fill} />
          </Text>
        ) : null}
        <View style={{ flexDirection: 'row', gap: space.xs }}>
          <StatusBadge status={song.status} />
          {song.kind === 'cover' ? <CoverBadge /> : null}
        </View>
      </Pressable>
      {playable ? (
        <View style={{ paddingRight: space.lg }}>
          <SongPlayButton song={song} playing={playing} starting={starting} onPlay={onPlay} onPause={onPause} />
        </View>
      ) : null}
    </View>
  );
}
