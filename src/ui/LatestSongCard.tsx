import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { editedLabel } from '../core/dates';
import { lyricPreview } from '../core/song';
import { formatTime } from '../core/timeline';
import type { SongSummary } from '../core/types';
import { useSongPeaks, PEAK_BUCKET } from '../state/peaks';
import type { Storage } from '../state/storage';
import { BusyMark, Icon } from './kit';
import { MatchText } from './MatchText';
import { SelectionDot } from './RowSelection';
import { songTileColor } from './SongTile';
import { isSampleSong, SAMPLE_BADGE, sampleLine } from '../core/sampleSong';
import { useApp } from '../state/AppState';
import { Badge, CoverBadge, STATUS_LABEL } from './StatusBadge';
import { dim, radius, size, space, tabular, tracking, useColors, useRoomy, weight } from './theme';
import { WaveformScrub } from './WaveformScrub';

/** The card's corner radius; its swipe panel (`SwipeToSelect`) takes the same one. */
export const LATEST_RADIUS = 24;

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/**
 * The song at the top of the list, large, in its color: where it's at, when it was changed, its title
 * and first line, and its mix to play from here with the mix's waveform (its latest take and that take's
 * waveform while no track has a clip). Tapping the card opens the song. Only shown for a song with
 * something to play (`mix` or `latestTake`).
 */
export function LatestSongCard({
  song,
  line,
  query,
  storage,
  playing,
  starting,
  paused,
  position,
  onPlay,
  onPause,
  onSeek,
  onPress,
  selecting,
  picked,
  onStartSelecting,
  onLongPress,
}: {
  song: SongSummary;
  line: string | null;
  /** What was searched, for bolding its words in the lyric line. */
  query: string;
  storage: Storage | null;
  playing: boolean;
  /** Play was tapped and nothing is heard yet: its file may be coming from iCloud. */
  starting: boolean;
  /** Paused partway through: the playhead stays where it was, and Play goes on from there. */
  paused: boolean;
  position: number;
  onPlay: () => void;
  onPause: () => void;
  /** The playhead was dragged (or the waveform tapped) to this many seconds in; playing goes on from there, or Play does while paused. */
  onSeek: (to: number) => Promise<void> | void;
  /** Opens the song, or while picking songs to delete (`selecting`) picks or drops it. */
  onPress: () => void;
  selecting?: boolean;
  picked?: boolean;
  /** The VoiceOver action that starts picking, with this song picked; absent when picking isn't offered. */
  onStartSelecting?: () => void;
  /** Starts picking from a long press, where there is no swipe to do it. */
  onLongPress?: () => void;
}) {
  // The mix when there is one, else the latest take: the same choice the play button makes.
  const take = song.mix ? null : song.latestTake;
  const length = song.mix?.length ?? take?.duration ?? 0;
  const peaks = useSongPeaks(song, storage);
  const roomy = useRoomy();
  const [width, setWidth] = useState(0);
  // Where the play row sits in the card, for the play button laid over its gap.
  const [playTop, setPlayTop] = useState<number | null>(null);
  const edited = editedLabel(song.updatedAt, new Date());
  const { settings } = useApp();
  const first = line !== null ? `"${line}"` : sampleLine(song, settings.hintsSeen) ?? lyricPreview(song.lyricLines);
  const label = isSampleSong(song) ? SAMPLE_BADGE : STATUS_LABEL[song.status];
  const c = useColors();
  const ink = c.onTrack;
  const waiting = starting && !playing;
  const mark = <Icon name={playing ? 'pause.fill' : 'play.fill'} color={songTileColor(song.color)} size={15} fallback={playing ? '❚❚' : '▶'} />;
  return (
    // The play button is laid over the card rather than inside it: a button inside the card's would be a
    // button in a button on the web, and VoiceOver reads an accessible card as one element, so it couldn't
    // reach a play button inside it.
    <View>
      <Pressable
        onPress={onPress}
        onLongPress={selecting ? undefined : onLongPress}
        accessibilityRole={selecting ? 'checkbox' : 'button'}
        accessibilityState={selecting ? { checked: !!picked } : undefined}
        accessibilityLabel={`${song.title}, ${label}`}
        accessibilityActions={!selecting && onStartSelecting ? [{ name: 'select', label: 'Select to delete' }] : undefined}
        onAccessibilityAction={(e) => e.nativeEvent.actionName === 'select' && onStartSelecting?.()}
        style={({ pressed }) => ({ backgroundColor: songTileColor(song.color), borderRadius: LATEST_RADIUS, paddingHorizontal: CARD_SIDE_PADDING, paddingVertical: space.lg, gap: space.xs, transform: [{ scale: pressed ? dim.squeeze : 1 }], cursor: 'pointer' })}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <Badge text={label} onColor />
          {song.kind === 'cover' ? <CoverBadge onColor /> : null}
          <View style={{ flex: 1 }} />
          {selecting ? <SelectionDot picked={!!picked} onColor /> : edited ? <Text style={{ color: ink, fontSize: size.caption }}>{edited}</Text> : null}
        </View>
        <Text numberOfLines={2} style={[CARD_TITLE, { color: ink, paddingTop: space.xsm }]}>
          {song.title}
        </Text>
        {song.artist ? (
          <Text numberOfLines={1} style={{ color: ink, fontSize: size.body, fontWeight: weight.semibold }}>
            {song.artist}
          </Text>
        ) : null}
        {song.instrumental ? (
          <Text numberOfLines={1} style={{ color: ink, fontSize: size.body, fontWeight: weight.semibold }}>
            Instrumental
          </Text>
        ) : null}
        {first ? (
          <Text numberOfLines={2} style={{ color: ink, fontSize: size.body }}>
            <MatchText text={first} query={query} wash="rgba(255, 255, 255, 0.3)" />
          </Text>
        ) : null}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingTop: PLAY_ROW_GAP }} onLayout={(e) => setPlayTop(e.nativeEvent.layout.y + PLAY_ROW_GAP)}>
          <View style={{ width: PLAY_SIDE, height: PLAY_SIDE }} />
          {/* In a roomy window the card is wide, so the waveform stops at a scrubber's width and the time sits after it. */}
          <View style={{ flex: 1, maxWidth: roomy ? SCRUB_MAX : undefined, height: SCRUB_H }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
            <WaveformScrub peaks={peaks} bucket={PEAK_BUCKET} length={length} width={width} height={SCRUB_H} waveColor={`${ink}99`} color={ink} at={playing || paused ? position : null} onSeek={onSeek} label={`Position in ${song.title}`} />
          </View>
          {roomy && length > 0 ? <Text style={{ color: ink, fontSize: size.small, ...tabular }}>{`${formatTime(playing || paused ? position : 0)} / ${formatTime(length)}`}</Text> : null}
        </View>
        {song.takeCount > 0 || song.trackCount > 0 ? (
          <View style={{ flexDirection: 'row', gap: space.md, paddingTop: space.xs }}>
            {song.takeCount > 0 ? <Text style={{ color: ink, fontSize: size.small }}>{plural(song.takeCount, 'take', 'takes')}</Text> : null}
            {song.trackCount > 0 ? <Text style={{ color: ink, fontSize: size.small }}>{plural(song.trackCount, 'track', 'tracks')}</Text> : null}
          </View>
        ) : null}
      </Pressable>
      {playTop !== null ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={playing ? `Pause ${song.title}` : `Play ${song.title}`}
          accessibilityState={{ disabled: !storage || !!selecting || waiting, busy: waiting }}
          disabled={!storage || selecting || waiting}
          hitSlop={6}
          onPress={() => (playing ? onPause() : onPlay())}
          style={({ pressed }) => ({ position: 'absolute', left: CARD_SIDE_PADDING, top: playTop, width: PLAY_SIDE, height: PLAY_SIDE, borderRadius: PLAY_SIDE / 2, backgroundColor: ink, alignItems: 'center', justifyContent: 'center', cursor: 'pointer', opacity: !storage || selecting ? 0.5 : pressed ? dim.pressed : 1 })}
        >
          {waiting ? <BusyMark color={songTileColor(song.color)}>{mark}</BusyMark> : mark}
        </Pressable>
      ) : null}
    </View>
  );
}

/** The card's measures, which its loading shape takes too (src/ui/skeletons/Songs.tsx). */
export const CARD_SIDE_PADDING = space.lg;
export const PLAY_SIDE = 40;
export const PLAY_ROW_GAP = space.smd;
export const SCRUB_H = 34;

/** The longest the card's waveform grows, in a roomy window. */
export const SCRUB_MAX = 480;

/** The card's title, whatever its color. */
export const CARD_TITLE = { fontSize: size.title, lineHeight: 34, fontWeight: weight.bold, letterSpacing: tracking.title } as const;
