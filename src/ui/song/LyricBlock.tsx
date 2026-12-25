import React, { useContext, useEffect, useSyncExternalStore } from 'react';
import { Pressable, Text, View, type HostInstance } from 'react-native';
import { Icon, IconButton } from '../kit';
import { headText, HeadSlot, TEXT_CURSOR, type SheetTyping } from './LineField';
import { GAP, useReorderable, type LineReorder } from './LineReorder';
import { paleAccent, paleBlock, paleWash, radius, rhymeColors, sectionColors, size, SongColorContext, space, useColors, useIsDark, weight } from '../theme';

/** The colors lyrics are drawn in, which follow from what they're on: the page, a section's pale block, or the bright one of the section playing. */
export interface LyricLook {
  back: string;
  ink: string;
  soft: string;
  faint: string;
  /** Chords, and the line a key change draws. */
  chord: string;
  /** Behind the note at a line's end, and a word a chord is held over. */
  wash: string;
  onWash: string;
  /** A rhyme letter and the square it's in, for its group's number. */
  rhyme: (group: number) => { back: string; ink: string };
  /** A block's Play, which stands out on it: the song's color, turned over on the bright block. */
  play: { back: string; ink: string };
}

/** The three looks, in the song's color (`SongColorContext`): pale and bright as a take's block is (TakeBlock.tsx). */
export function useLyricLooks(): Record<'page' | 'pale' | 'bright', LyricLook> {
  const c = useColors();
  const dark = useIsDark();
  const song = useContext(SongColorContext)?.dark ?? c.accent;
  const hues = rhymeColors[dark ? 'dark' : 'light'];
  return {
    page: { back: c.bg, ink: c.ink, soft: c.inkSoft, faint: c.inkFaint, chord: c.chord, wash: c.accentSoft, onWash: c.accent, rhyme: (n) => ({ back: `${hues[n]}33`, ink: hues[n] }), play: { back: c.accent, ink: c.onAccent } },
    pale: { back: paleBlock(song, c, dark), ink: c.ink, soft: c.inkSoft, faint: c.inkSoft, chord: paleAccent(c, dark), wash: paleWash(song, c, dark), onWash: c.ink, rhyme: (n) => ({ back: c.bg, ink: hues[n] }), play: { back: song, ink: c.onTrack } },
    bright: { back: song, ink: c.onTrack, soft: c.onTrack, faint: c.onTrack, chord: c.onTrack, wash: c.onTrackSoft, onWash: c.onTrack, rhyme: (n) => ({ back: c.onTrack, ink: rhymeColors.dark[n] }), play: { back: c.onTrack, ink: song } },
  };
}

/**
 * One section of the lyrics on the Lyrics tab, as a block in the song's color: pale, or bright while it plays. Touching and
 * holding its heading carries the whole block (LineReorder.tsx).
 */
export function LyricBlock({ look, lines, heading, current, reorder, children }: { look: LyricLook; /** Its lines, from the first to the one after the last. */ lines: { from: number; to: number }; /** Its heading's line, or null for lines before the first heading. */ heading: number | null; /** Told where the block is while it's the one playing. */ current: React.RefObject<HostInstance | null> | null; reorder?: LineReorder; children: React.ReactNode }) {
  const { ref, style } = useReorderable(reorder, 'section', heading ?? -1, radius.lg);
  // Over the other blocks while one of its lines is carried out of it.
  const raised = useSyncExternalStore(reorder?.subscribe ?? noSubscribe, () => !!reorder && reorder.liftedFrom() >= lines.from && reorder.liftedFrom() < lines.to);
  useEffect(() => {
    if (!current) return;
    current.current = ref.current;
    return () => {
      current.current = null;
    };
  }, [current, ref]);
  return (
    <View
      ref={ref}
      collapsable={false}
      style={[
        // A `LyricBlockHead` has room of its own over the name.
        { gap: GAP.line, backgroundColor: look.back, borderRadius: radius.lg, paddingHorizontal: space.md + space.xxs, paddingTop: heading === null ? space.md : space.smd, paddingBottom: space.md + space.xxs },
        style,
        raised ? { zIndex: 10 } : null,
      ]}
    >
      {children}
    </View>
  );
}

const noSubscribe = () => () => undefined;

/** Said where the first line goes, in a song with no words yet. */
export const FIRST_LINE = 'Write the first line';

/** How tall a block's first row is, with or without Play, so a heading with no section to play sits as the others do. */
export const HEAD = 40;
/** Its Play button. */
export const HEAD_PLAY = 36;

/**
 * A block's first row: the section's name in its color over the timeline (`color`, src/core/sectionColor.ts), whether it
 * repeats one written elsewhere, and Play, which plays from its section and is Stop while that's what's playing.
 */
export function LyricBlockHead({ name, color, look, repeat, onName, typing, play }: { name: string; color: number; look: LyricLook; repeat: boolean; /** Tapping the name puts the cursor in it. */ onName?: () => void; /** Set while the name is being typed, with what it is so far. */ typing: SheetTyping | null; /** Left out for a heading with no section on the timeline. */ play: { from: string; playing: boolean; starting: boolean; onPress: (() => void) | null } | null }) {
  const c = useColors();
  const mark = repeat ? <RepeatMark color={look.soft} /> : null;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: HEAD }}>
      {typing ? (
        <HeadSlot slot={typing.slot} name={typing.text} color={sectionColors[color]} after={mark} />
      ) : (
        <View style={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: space.sm, rowGap: space.xs }}>
          <Pressable disabled={!onName} accessibilityRole="header" accessibilityHint={onName ? 'Puts the cursor in the name' : undefined} hitSlop={space.sm} onPress={onName} style={[{ backgroundColor: sectionColors[color], borderRadius: radius.xs, paddingHorizontal: space.sm, paddingVertical: space.xxs }, onName ? TEXT_CURSOR : null]}>
            <Text style={headText(c)}>{name}</Text>
          </Pressable>
          {mark}
        </View>
      )}
      {play ? (
        <IconButton
          icon={play.playing ? 'stop.fill' : 'play.fill'}
          label={play.playing ? `Stop ${play.from}` : `Play from ${play.from}`}
          disabled={!play.onPress}
          busy={play.starting && !play.playing}
          onPress={() => play.onPress?.()}
          diameter={HEAD_PLAY}
          background={look.play.back}
          color={look.play.ink}
          fallback={play.playing ? '■' : '▶'}
        />
      ) : null}
    </View>
  );
}

/** Beside a heading with no lines of its own: the lines under it are another section's (src/core/repeats.ts). */
export function RepeatMark({ color, scale = 1 }: { color: string; scale?: number }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xxs * scale }}>
      <Icon name="repeat" size={11 * scale} color={color} fallback="↻" />
      <Text style={{ color, fontSize: size.tiny * scale, fontWeight: weight.semibold }}>Repeat</Text>
    </View>
  );
}
