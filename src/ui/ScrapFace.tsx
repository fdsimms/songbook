import React, { useState } from 'react';
import { Pressable, Text, View, type PressableProps } from 'react-native';
import type { SFSymbol } from 'sf-symbols-typescript';
import { dayAndTime } from '../core/dates';
import { playFacts } from '../core/scrapPlay';
import { scrapColor, type Scrap } from '../core/scraps';
import { clipGain, formatTime } from '../core/timeline';
import { useApp } from '../state/AppState';
import { PEAK_BUCKET, usePeaks } from '../state/peaks';
import { BusyMark, Icon, IconButton } from './kit';
import { SongWaveTile, songTileColor } from './SongTile';
import { dim, paleBlock, paleWash, radius, size, space, tabular, useColors, useIsDark, useWideScale, weight } from './theme';
import { PlayedWaveform } from './Waveform';

/** The block's corner, for what slides under it (`SwipeToSelect`). */
export const SCRAP_CORNER = radius.lg;
/** How many songs a scrap lists as used in before the rest are counted. */
const USES_SHOWN = 2;
export const WAVE_H = 36;
/** The used song's tile beside its name. */
const USED_TILE = 20;

/** The colors on a scrap's block: a recording's is bright with dark ink, and words' is the pale version of theirs. */
export interface ScrapLook {
  bright: boolean;
  back: string;
  ink: string;
  soft: string;
  /** Behind a pill or a round button on the block. */
  wash: string;
}

export function useScrapLook(scrap: Scrap): ScrapLook {
  const c = useColors();
  const dark = useIsDark();
  const color = songTileColor(scrapColor(scrap));
  if (scrap.audio) return { bright: true, back: color, ink: c.onTrack, soft: c.onTrack, wash: c.onTrackSoft };
  return { bright: false, back: paleBlock(color, c, dark), ink: c.ink, soft: c.inkSoft, wash: paleWash(color, c, dark) };
}

/**
 * What a scrap holds, as a block in its own color (`scrapColor`), on Scraps and in the panel beside the lyrics. A
 * recording is bright, with Play and its waveform; words are pale and set larger. Under them how it's played, a fact a
 * pill, then its tags and the songs it went into. `right` is what the list puts at the end of the first row, and
 * `children` what goes under it all, still on the color. The words are a button when `onPress` is given.
 * `ScrapsSkeleton` (src/ui/skeletons/Scraps.tsx) is laid out as this is.
 */
export function ScrapFace({
  scrap,
  look,
  now,
  lines,
  playing,
  playhead,
  starting,
  canPlay,
  onPlay,
  playLabel,
  onPress,
  onPressing,
  accessibility,
  chevron,
  right,
  children,
}: {
  scrap: Scrap;
  look: ScrapLook;
  now: Date;
  /** The most lines of words shown; all of them without it. */
  lines?: number;
  playing: boolean;
  /** Seconds into the recording while it plays, null otherwise. */
  playhead: number | null;
  /** Play was tapped and nothing is heard yet: its file may be coming from iCloud. */
  starting: boolean;
  canPlay: boolean;
  onPlay: () => void;
  playLabel: { play: string; playing: string; icon: SFSymbol; fallback: string };
  onPress?: () => void;
  onPressing?: (pressing: boolean) => void;
  /** What VoiceOver is told of the words when they're a button. */
  accessibility?: Pick<PressableProps, 'accessibilityRole' | 'accessibilityState' | 'accessibilityHint' | 'accessibilityActions' | 'onAccessibilityAction'>;
  /** Which way the arrow after the words points; left out, there's none. */
  chevron?: 'up' | 'down';
  right?: React.ReactNode;
  children?: React.ReactNode;
}) {
  const c = useColors();
  const { storage, songs } = useApp();
  const [width, setWidth] = useState(0);
  const peaks = usePeaks(scrap.audio && storage ? storage.library.scrapPath(scrap.audio) : null, storage?.ensureDownloaded ?? noDownload);
  // As tall as Play beside it, so the first line, the length and the arrow sit level with it.
  const rowH = Math.round(44 * useWideScale());
  const facts = playFacts(scrap);
  const chords = scrap.chords ?? [];
  const more = scrap.usedIn.length - USES_SHOWN;
  const { ink, soft, wash } = look;
  const note = { color: soft, fontSize: size.small };
  const words = (
    <>
      <View style={{ flex: 1, minHeight: rowH, justifyContent: 'center', gap: space.xxs }}>
        {/* A recording's words name it; a scrap that's only words is read, so it's set larger. */}
        <Text numberOfLines={lines} style={{ color: ink, fontSize: scrap.audio ? size.body : size.heading, lineHeight: scrap.audio ? 21 : 25, fontWeight: weight.semibold }}>
          {scrap.text || 'Recording'}
        </Text>
        <Text style={note}>{dayAndTime(scrap.createdAt, now)}</Text>
      </View>
      <View style={{ height: rowH, flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        {scrap.audio ? <Text style={{ color: soft, fontSize: size.small, fontWeight: weight.medium, ...tabular }}>{formatTime(scrap.duration)}</Text> : null}
        {chevron ? <Icon name={chevron === 'up' ? 'chevron.up' : 'chevron.down'} color={soft} size={12} fallback={chevron === 'up' ? '⌃' : '⌄'} /> : null}
      </View>
    </>
  );
  const row = { flex: 1, flexDirection: 'row' as const, alignItems: 'flex-start' as const, gap: space.sm };

  return (
    <View style={{ backgroundColor: look.back, paddingVertical: space.md, paddingHorizontal: space.md, gap: space.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space.sm }}>
        {scrap.audio ? (
          <IconButton icon={playing ? playLabel.icon : 'play.fill'} label={playing ? playLabel.playing : playLabel.play} onPress={onPlay} disabled={!canPlay} busy={starting} color={look.back} background={ink} fallback={playing ? playLabel.fallback : '▶'} />
        ) : null}
        {onPress ? (
          <Pressable onPress={onPress} onPressIn={() => onPressing?.(true)} onPressOut={() => onPressing?.(false)} accessibilityRole="button" {...accessibility} style={{ ...row, cursor: 'pointer' }}>
            {words}
          </Pressable>
        ) : (
          <View style={row}>{words}</View>
        )}
        {right}
      </View>
      {scrap.audio ? (
        <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
          <PlayedWaveform peaks={peaks} bucket={PEAK_BUCKET} duration={scrap.duration} width={width} height={WAVE_H} color={ink} gain={clipGain({}, scrap)} clipColor={c.onTrackHot} playhead={playhead} />
        </View>
      ) : null}
      {facts.length + chords.length > 0 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
          {facts.map((f) => (
            <Pill key={f} text={f} look={look} />
          ))}
          {chords.map((ch, i) => (
            <Pill key={`chord${i}`} text={ch.name} look={look} bold />
          ))}
        </View>
      ) : null}
      {scrap.howTo ? (
        <Text numberOfLines={lines} style={note}>
          {scrap.howTo}
        </Text>
      ) : null}
      {scrap.tags.length > 0 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: space.md, rowGap: space.xxs }}>
          {scrap.tags.map((t) => (
            <Text key={t} style={{ color: ink, fontSize: size.small, fontWeight: weight.bold }}>#{t}</Text>
          ))}
        </View>
      ) : null}
      {scrap.usedIn.slice(0, USES_SHOWN).map((u) => {
        const song = songs.find((s) => s.id === u.songId);
        return (
          <View key={u.songId} style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            {/* Ringed in the ink, since a song started from the scrap has the scrap's own color. */}
            {song ? (
              <View style={{ borderWidth: 1, borderColor: c.onTrack, borderRadius: radius.xs, overflow: 'hidden' }}>
                <SongWaveTile song={song} storage={storage} side={USED_TILE} />
              </View>
            ) : null}
            <Text numberOfLines={1} style={{ flexShrink: 1, color: ink, fontSize: size.small, fontWeight: weight.semibold }}>
              Used in {u.title || 'a song'}
            </Text>
          </View>
        );
      })}
      {more > 0 ? <Text style={note}>{more === 1 ? 'and 1 more song' : `and ${more} more songs`}</Text> : null}
      {children}
    </View>
  );
}

const noDownload = async () => undefined;

function Pill({ text, look, bold }: { text: string; look: ScrapLook; bold?: boolean }) {
  return (
    <View style={{ backgroundColor: look.wash, borderRadius: radius.sm, paddingHorizontal: space.sm, paddingVertical: space.xxs }}>
      <Text style={{ color: look.ink, fontSize: size.small, fontWeight: bold ? weight.bold : weight.medium }}>{text}</Text>
    </View>
  );
}

/** A button on a scrap's block, in its colors, where the app's own gray or accent wouldn't show. */
export function FaceButton({ title, icon, look, onPress, disabled, busy }: { title: string; icon: SFSymbol; look: ScrapLook; onPress: () => void; disabled?: boolean; /** What it started is still going on: a spinner in its icon's place. */ busy?: boolean }) {
  const mark = <Icon name={icon} color={look.ink} size={14} />;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!(disabled || busy), busy }}
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => ({ minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: space.xsm, paddingHorizontal: space.md, borderRadius: radius.pill, backgroundColor: look.wash, cursor: 'pointer', opacity: disabled ? dim.disabled : pressed ? dim.pressed : 1 })}
    >
      {busy ? <BusyMark color={look.ink}>{mark}</BusyMark> : mark}
      <Text style={{ color: look.ink, fontSize: size.small, fontWeight: weight.semibold }}>{title}</Text>
    </Pressable>
  );
}
