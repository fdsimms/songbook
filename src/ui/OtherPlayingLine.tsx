import { useRouter, type Href } from 'expo-router';
import React, { createContext, useContext } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { errorDetail } from '../core/failure';
import { formatTime } from '../core/timeline';
import { pauseOriginal, resumeOriginal, stopOriginal, useOriginalPlayback } from '../state/appleMusic';
import { nowPlayingControls, useNowPlaying } from '../state/nowPlaying';
import { openRoute } from '../state/openRoute';
import { GuitarLine } from './GuitarLine';
import { IconButton } from './kit';
import { appear } from './motion';
import { OriginalArt } from './OriginalArt';
import { initialOf, SongTile, songTileColor } from './SongTile';
import { dim, size, space, tabular, useColors, useSongLayout, useWideScale, weight } from './theme';

/**
 * What else is playing while a song is open: another song, a take or a scrap playing on from a screen that was closed
 * (src/state/carried.ts), or another cover's original from Apple Music. One line on top of the open song's own player,
 * so the two never read as a pair of players: its tile, its name, how far in it is, Pause or Play, and Stop, none of
 * them filled, since the filled buttons under it are this song's. Tapping the name opens it. Playing this song takes
 * over and the line goes; being on top, it comes and goes without moving a button under it.
 *
 * `NowPlayingDock` (NowPlayingBar.tsx) says which shows (`playingOnPlace`), and shows the whole bar on every other screen.
 */

export interface OtherPlaying {
  /** A song, a take or a scrap playing on from a closed screen. */
  carried: boolean;
  /** Another cover's original. */
  original: boolean;
  /** The guitar (GuitarLine.tsx), which nothing here takes over from: it's played along with whatever plays. */
  guitar: boolean;
}

export const NO_OTHER_PLAYING: OtherPlaying = { carried: false, original: false, guitar: false };
/** Which lines the open song shows. */
export const OtherPlayingContext = createContext<OtherPlaying>(NO_OTHER_PLAYING);

/** A line's height on a phone, and on one turned sideways, where the timeline needs the room. */
const LINE_H = 44;
const SLIM_LINE_H = 36;
/** Pause's and Stop's: no taller than the line, sideways too. */
const BUTTON = 40;
const TILE = 24;
const PROGRESS_H = 2;

function useLineHeight(): number {
  const slim = useSongLayout().slimBand;
  return Math.round((slim ? SLIM_LINE_H : LINE_H) * useWideScale());
}

/** How much higher the lines push what floats over the song's player (a toast). */
export function useOtherPlayingLift({ carried, original, guitar }: OtherPlaying): number {
  return useLineHeight() * (Number(carried) + Number(original) + Number(guitar));
}

/** The lines, straight above the open song's player. `background` is the player's own, so they read as part of it. */
export function OtherPlayingLine({ background }: { background: string }) {
  const { carried, original, guitar } = useContext(OtherPlayingContext);
  const height = useLineHeight();
  const slim = useSongLayout().slimBand;
  return (
    <>
      {original ? <OriginalLine background={background} /> : null}
      {carried ? <CarriedLine background={background} /> : null}
      {guitar ? <GuitarLine background={background} height={height} slim={slim} /> : null}
    </>
  );
}

function CarriedLine({ background }: { background: string }) {
  const now = useNowPlaying();
  if (!now) return null;
  const { info } = now;
  return (
    <Line
      background={background}
      tile={<SongTile color={now.color} text={initialOf(info.title)} side={TILE} />}
      title={info.title}
      open={now.open}
      at={info.at}
      length={info.length}
      color={songTileColor(now.color)}
      playing={info.playing}
      onPlay={() => void nowPlayingControls()?.play()}
      onPause={() => void nowPlayingControls()?.pause()}
      onStop={() => void nowPlayingControls()?.stop()}
    />
  );
}

function OriginalLine({ background }: { background: string }) {
  const c = useColors();
  const playback = useOriginalPlayback();
  if (!playback) return null;
  const { original, playing, position, duration } = playback;
  return (
    <Line
      background={background}
      tile={<OriginalArt artwork={original.artwork} side={TILE} />}
      title={original.title}
      open={{ pathname: '/song/[id]', params: { id: playback.songId } }}
      at={position}
      length={duration}
      color={c.inkSoft}
      playing={playing}
      onPlay={() => void resumeOriginal().catch((e) => Alert.alert("Couldn't play the song", errorDetail(e)))}
      onPause={pauseOriginal}
      onStop={stopOriginal}
    />
  );
}

function Line({
  background,
  tile,
  title,
  open,
  at,
  length,
  color,
  playing,
  onPlay,
  onPause,
  onStop,
}: {
  background: string;
  tile: React.ReactNode;
  title: string;
  open: Href;
  /** Seconds in, and how long it is: 0 for a section on a loop, which has no end to show. */
  at: number;
  length: number;
  /** How far in it is, as a line along the bottom. */
  color: string;
  playing: boolean;
  onPlay: () => void;
  onPause: () => void;
  onStop: () => void;
}) {
  const c = useColors();
  const router = useRouter();
  const height = useLineHeight();
  const button = useSongLayout().slimBand ? SLIM_LINE_H : BUTTON;
  const done = length > 0 ? Math.min(1, at / length) : 0;
  return (
    <Animated.View entering={appear} style={{ height, flexDirection: 'row', alignItems: 'center', gap: space.xs, paddingLeft: space.lg, paddingRight: space.sm, borderTopWidth: 1, borderTopColor: c.border, backgroundColor: background }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Open ${title}`}
        accessibilityValue={{ text: `${playing ? 'Playing' : 'Paused at'} ${formatTime(at)}` }}
        onPress={() => openRoute(router, open)}
        style={({ pressed }) => ({ flex: 1, height: '100%', flexDirection: 'row', alignItems: 'center', gap: space.sm, opacity: pressed ? dim.pressed : 1 })}
      >
        {tile}
        <Text numberOfLines={1} style={{ flex: 1, color: c.ink, fontSize: size.callout, fontWeight: weight.semibold }}>
          {title}
        </Text>
        <Text style={{ color: c.inkSoft, fontSize: size.small, ...tabular }}>{formatTime(at)}</Text>
      </Pressable>
      {/* Named for what they act on: the player under them has a Play and a Stop of its own. */}
      <IconButton icon={playing ? 'pause.fill' : 'play.fill'} label={`${playing ? 'Pause' : 'Play'} ${title}`} diameter={button} hitSlop={2} onPress={playing ? onPause : onPlay} fallback={playing ? '❚❚' : '▶'} />
      <IconButton icon="stop.fill" label={`Stop ${title}`} color={c.inkSoft} diameter={button} hitSlop={2} onPress={onStop} fallback="■" />
      {length > 0 ? (
        <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: PROGRESS_H, backgroundColor: c.fill }}>
          <View style={{ width: `${done * 100}%`, height: PROGRESS_H, backgroundColor: color }} />
        </View>
      ) : null}
    </Animated.View>
  );
}
