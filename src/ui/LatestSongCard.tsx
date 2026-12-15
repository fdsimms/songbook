import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { editedLabel } from '../core/dates';
import { lyricPreview } from '../core/song';
import type { SongSummary } from '../core/types';
import { usePeaks, useMixPeaks, PEAK_BUCKET } from '../state/peaks';
import type { Storage } from '../state/storage';
import { Icon } from './kit';
import { SelectionDot } from './RowSelection';
import { songTileColor } from './SongTile';
import { CoverBadge, STATUS_LABEL } from './StatusBadge';
import { radius, size, space, weight } from './theme';
import { Waveform } from './Waveform';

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
  storage,
  playing,
  position,
  onPlay,
  onStop,
  onPress,
  selecting,
  picked,
  onStartSelecting,
  onLongPress,
}: {
  song: SongSummary;
  line: string | null;
  storage: Storage | null;
  playing: boolean;
  position: number;
  onPlay: () => void;
  onStop: () => void;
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
  const path = storage && take ? storage.library.path(song.id, take.file) : null;
  const takePeaks = usePeaks(path, storage?.ensureDownloaded ?? noDownload);
  const mixPeaks = useMixPeaks(song, storage);
  const peaks = song.mix ? mixPeaks : takePeaks;
  const [width, setWidth] = useState(0);
  const edited = editedLabel(song.updatedAt, new Date());
  const first = line ?? lyricPreview(song.lyricLines);
  const white = '#FFFFFF';
  return (
    <Pressable
      onPress={onPress}
      onLongPress={selecting ? undefined : onLongPress}
      accessibilityRole={selecting ? 'checkbox' : 'button'}
      accessibilityState={selecting ? { checked: !!picked } : undefined}
      accessibilityLabel={`${song.title}, ${STATUS_LABEL[song.status]}`}
      accessibilityActions={!selecting && onStartSelecting ? [{ name: 'select', label: 'Select to delete' }] : undefined}
      onAccessibilityAction={(e) => e.nativeEvent.actionName === 'select' && onStartSelecting?.()}
      style={({ pressed }) => ({ backgroundColor: songTileColor(song.color), borderRadius: LATEST_RADIUS, paddingHorizontal: space.lg + 2, paddingVertical: space.lg, gap: space.xs, transform: [{ scale: pressed ? 0.99 : 1 }], cursor: 'pointer' })}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <View style={{ backgroundColor: 'rgba(255, 255, 255, 0.22)', borderRadius: radius.pill, paddingHorizontal: space.sm + 2, paddingVertical: 3 }}>
          <Text style={{ color: white, fontSize: size.tiny + 1, fontWeight: weight.bold }}>{STATUS_LABEL[song.status]}</Text>
        </View>
        {song.kind === 'cover' ? <CoverBadge onColor /> : null}
        <View style={{ flex: 1 }} />
        {selecting ? <SelectionDot picked={!!picked} onColor /> : edited ? <Text style={{ color: white, fontSize: size.tiny + 1 }}>{edited}</Text> : null}
      </View>
      <Text numberOfLines={2} style={{ color: white, fontSize: 32, lineHeight: 34, fontWeight: weight.bold, letterSpacing: -0.5, paddingTop: space.xs + 2 }}>
        {song.title}
      </Text>
      {song.artist ? (
        <Text numberOfLines={1} style={{ color: white, fontSize: size.body, fontWeight: weight.semibold }}>
          {song.artist}
        </Text>
      ) : null}
      {song.instrumental ? (
        <Text numberOfLines={1} style={{ color: white, fontSize: size.body, fontWeight: weight.semibold }}>
          Instrumental
        </Text>
      ) : null}
      {first ? (
        <Text numberOfLines={2} style={{ color: white, fontSize: size.body }}>
          {first}
        </Text>
      ) : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingTop: space.sm + 2 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={playing ? `Stop ${song.title}` : `Play ${song.title}`}
          disabled={!storage || selecting}
          hitSlop={6}
          onPress={() => (playing ? onStop() : onPlay())}
          style={({ pressed }) => ({ width: 40, height: 40, borderRadius: 20, backgroundColor: white, alignItems: 'center', justifyContent: 'center', cursor: 'pointer', opacity: !storage || selecting ? 0.5 : pressed ? 0.7 : 1 })}
        >
          <Icon name={playing ? 'stop.fill' : 'play.fill'} color={songTileColor(song.color)} size={15} fallback={playing ? '■' : '▶'} />
        </Pressable>
        <View style={{ flex: 1, height: 34 }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
          <Waveform peaks={peaks} bucket={PEAK_BUCKET} offset={0} length={length} width={width} height={34} color="rgba(255, 255, 255, 0.75)" markColor={white} playhead={playing ? position : null} />
        </View>
      </View>
      {song.takeCount > 0 || song.trackCount > 0 ? (
        <View style={{ flexDirection: 'row', gap: space.md + 2, paddingTop: space.xs }}>
          {song.takeCount > 0 ? <Text style={{ color: white, fontSize: size.small }}>{plural(song.takeCount, 'take', 'takes')}</Text> : null}
          {song.trackCount > 0 ? <Text style={{ color: white, fontSize: size.small }}>{plural(song.trackCount, 'track', 'tracks')}</Text> : null}
        </View>
      ) : null}
    </Pressable>
  );
}

const noDownload = async () => undefined;
