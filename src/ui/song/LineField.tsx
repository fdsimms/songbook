import React, { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Platform, Text, TextInput, View, useWindowDimensions, type HostInstance, type TextInputProps, type TextStyle } from 'react-native';
import { lineRows, rowAt } from '../../core/lineRows';
import type { PlacedChord } from '../../core/lineTyping';
import { soundPieces, type SoundMark } from '../../core/soundMarks';
import { LyricsFont, useTextScale } from '../AppFont';
import { rectOf } from '../rectOf';
import { radius, size, space, trackColors, useColors, useIsDark, weight, type Colors } from '../theme';
import { RowsText } from './RowsText';

/**
 * Typing on the lyrics page itself. The line with the caret (or a section's name) is drawn by a slot in the sheet: its words
 * unseen, holding its place and saying how it wraps, with its chords over them. The one text box that's typed in floats over that slot
 * (`TypedArea`) with the words in the same font, size and width. It's the same box for every line, moved from one to the next, since iOS puts the
 * keyboard away when the box being typed in goes. What typing does to the lyrics is src/core/lineTyping.ts, through useLineTyping.ts.
 */

/** Where the box goes. */
interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The box as it's drawn: in its place, with its text as the slot's is. */
interface Drawn extends Box {
  text: TextStyle;
  heading: boolean;
}

/** What the slot tells the area over it. */
export class SlotStore {
  /** The unseen words, and what they can be as wide as. */
  words: HostInstance | null = null;
  room: HostInstance | null = null;
  text: TextStyle = {};
  /** A section's name, which is in the app's font. */
  heading = false;
  measure: () => void = () => undefined;
}

const sameBox = (a: Drawn, b: Drawn) =>
  (['x', 'y', 'width', 'height'] as const).every((k) => Math.abs(a[k] - b[k]) < 0.25) && a.heading === b.heading && a.text.color === b.text.color && a.text.lineHeight === b.text.lineHeight && a.text.fontSize === b.text.fontSize;

/** The sheet, with the box that's typed in over its slot while `field` is set. */
export function TypedArea({ slot, field, inputRef, children }: { slot: SlotStore; field: TextInputProps | null; inputRef: React.Ref<React.ComponentRef<typeof TextInput>>; children: ReactNode }) {
  const c = useColors();
  const area = useRef<HostInstance>(null);
  const [box, setBox] = useState<Drawn | null>(null);
  slot.measure = () => {
    if (!field || !area.current || !slot.words || !slot.room) return setBox(null);
    const [a, w, r] = [area.current, slot.words, slot.room].map(rectOf);
    const next = { x: w.x - a.x, y: w.y - a.y, width: r.x + r.width - w.x, height: w.height, text: slot.text, heading: slot.heading };
    setBox((was) => (was && sameBox(was, next) ? was : next));
  };
  // After every render, since anything on the sheet can move the slot, and before the screen is drawn.
  useLayoutEffect(() => slot.measure());
  return (
    <View ref={area} collapsable={false} onLayout={() => slot.measure()}>
      {children}
      {field && box ? (
        <LyricsFont off={box.heading}>
          <TextInput
            {...field}
            ref={inputRef}
            multiline
            scrollEnabled={false}
            // A drag that starts on the line scrolls the lyrics.
            rejectResponderTermination={false}
            autoFocus
            autoCapitalize="sentences"
            // The system's gray prediction after the caret would be under the next chord, and a corrected word would lose the chord inside it.
            autoCorrect={false}
            placeholderTextColor={c.inkFaint}
            selectionColor={c.accent}
            accessibilityLabel={box.heading ? 'Section name' : 'Lyrics'}
            style={[
              { position: 'absolute', left: box.x, top: box.y, width: box.width, padding: 0, paddingTop: 0, margin: 0, borderWidth: 0, backgroundColor: 'transparent', textAlignVertical: 'top' },
              // The browser's box doesn't grow with its text; the phone's does, a moment before the slot is measured again.
              Platform.OS === 'web' ? ({ height: box.height, outlineStyle: 'none', overflow: 'hidden', resize: 'none' } as object) : { minHeight: box.height },
              box.text,
            ]}
          />
        </LyricsFont>
      ) : null}
    </View>
  );
}

/** The line of the sheet that's being typed on. */
export interface SheetTyping {
  slot: SlotStore;
  line: number;
  /** What the box holds: the line's words, or a section's name. */
  text: string;
  /** Every other line fades (Spotlight). */
  spotlight: boolean;
}

/** The pointer over what's typed in when tapped, in a browser; the phone's styles have no such cursor. */
export const TEXT_CURSOR = Platform.OS === 'web' ? ({ cursor: 'text' } as object) : null;

/** How a line looks while Spotlight is on another. */
export const FADED = 0.35;

export interface LineSlotProps {
  slot: SlotStore;
  words: string;
  chords: readonly PlacedChord[];
  /** Draws a chord, given its place in `chords`. */
  chord: (n: number) => ReactNode;
  ink: string;
  fontSize: number;
  lineHeight: number;
  /** How tall a chord over a word is. */
  chordHeight: number;
  /** Only as wide as its words, for a line with something after them. */
  hug: boolean;
  /** The sounds marked in the words (Sounds), which are shown in place of the box's own text. */
  sounds: WordSounds | null;
}

/** The sounds marked in a line's words, and the one that's shown alone. */
export interface WordSounds {
  marks: readonly SoundMark[];
  only: string | null;
}

/** The line being typed, in its place on the sheet: its chords, over words that are only seen when their sounds are marked. */
export function LineSlot({ slot, words, chords, chord, ink, fontSize, lineHeight, chordHeight, hug, sounds }: LineSlotProps) {
  const scale = useTextScale() * useWindowDimensions().fontScale;
  const [drawn, setDrawn] = useState<{ length: number; y: number }[]>([]);
  const rows = lineRows(drawn, words.length);
  // A chord on a row further down needs every row to be as tall as one with a chord: a text box has one line height.
  const tall = chords.some((ch) => rowAt(rows, ch.at) > 0);
  // Words are in the middle of their row, and belong at the bottom of one with a chord over it.
  const shift = tall ? (chordHeight * scale) / 2 : 0;
  const text = { fontSize, lineHeight: tall ? lineHeight + chordHeight : lineHeight };
  slot.text = { ...text, color: sounds ? 'transparent' : ink };
  slot.heading = false;
  const over = (from: number, to: number, last: boolean) => {
    const mine = chords.flatMap((ch, n) => (ch.at >= from && (ch.at < to || last) ? [{ ...ch, n }] : []));
    if (mine.length === 0) return null;
    return (
      <View pointerEvents="none" style={{ flexDirection: 'row', alignItems: 'flex-end' }}>
        <Unseen text={words.slice(from, mine[0].at)} fontSize={fontSize} />
        {mine.map((ch, i) => (
          // As wide as the words up to the next chord, or as the chord when that's wider, so two close together stay apart.
          <View key={ch.n} style={{ flexShrink: 0 }}>
            {chord(ch.n)}
            {mine[i + 1] ? <Unseen text={words.slice(ch.at, mine[i + 1].at)} fontSize={fontSize} /> : null}
          </View>
        ))}
      </View>
    );
  };
  return (
    <View ref={(node) => void (hug || (slot.room = node))} collapsable={false} style={hug ? { flexShrink: 1 } : { flex: 1 }}>
      {tall ? null : over(0, words.length, true)}
      <View style={tall ? { paddingTop: shift, marginBottom: -shift } : null}>
        <View ref={(node) => void (slot.words = node)} collapsable={false} onLayout={() => slot.measure()} style={{ alignSelf: hug ? 'flex-start' : 'stretch', opacity: sounds ? 1 : 0 }}>
          <RowsText style={[text, { color: ink }]} onRows={(next) => setDrawn((was) => (was.length === next.length && was.every((r, i) => r.length === next[i].length && Math.abs(r.y - next[i].y) < 0.5) ? was : next))}>
            {sounds ? <SoundText text={words} from={0} sounds={sounds} /> : words || ' '}
          </RowsText>
        </View>
      </View>
      {tall ? rows.map((r, i) => <View key={i} pointerEvents="none" style={{ position: 'absolute', top: r.y, left: 0, right: 0 }}>{over(r.from, r.to, i === rows.length - 1)}</View>) : null}
    </View>
  );
}

/** As wide as `text` and no height, to put a chord over where the words after it start. */
function Unseen({ text, fontSize }: { text: string; fontSize: number }) {
  return text ? <Text numberOfLines={1} style={{ height: 0, opacity: 0, flexShrink: 0, fontSize }}>{text.replace(/ /g, '\u00A0')}</Text> : null;
}

/** A section's name on its tag. */
export const headText = (c: Colors) => ({ color: c.onTrack, fontSize: size.small, fontWeight: weight.bold, lineHeight: Math.round(size.small * 1.3) }) as const;

/** A section's name being typed, in place of `LyricBlockHead`'s: the tag grows with it, and `after` is what follows the tag. */
export function HeadSlot({ slot, name, color, after }: { slot: SlotStore; name: string; color: string; after: ReactNode }) {
  const c = useColors();
  const text = headText(c);
  slot.text = text;
  slot.heading = true;
  return (
    <View ref={(node) => void (slot.room = node)} collapsable={false} style={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: space.sm, rowGap: space.xs }}>
      <View style={{ backgroundColor: color, borderRadius: radius.xs, paddingHorizontal: space.sm, paddingVertical: space.xxs }}>
        <View ref={(node) => void (slot.words = node)} collapsable={false} onLayout={() => slot.measure()} style={{ minWidth: space.xl }}>
          <Text style={[text, { opacity: 0 }]}>{name || ' '}</Text>
        </View>
      </View>
      {after}
    </View>
  );
}

/** Words of a line, from the character `from`, with their sounds marked. */
export function SoundText({ text, from, sounds }: { text: string; from: number; sounds: WordSounds }) {
  const c = useColors();
  const isDark = useIsDark();
  const within = (n: number) => Math.max(0, Math.min(n - from, text.length));
  const marks = sounds.marks.map((m) => ({ ...m, pieces: m.pieces.map((p) => ({ from: within(p.from), to: within(p.to) })).filter((p) => p.to > p.from) }));
  return soundPieces(text, marks, sounds.only).map((p, i) => (p.mark ? <Text key={i} style={soundStyle(p.mark, c, isDark)}>{p.text}</Text> : p.text));
}

/** How a word that sounds like another is drawn: on a solid color where it rhymes, underlined where it shares only the vowel. Neither changes how wide it is. */
function soundStyle(mark: SoundMark, c: Colors, isDark: boolean): TextStyle {
  if (mark.rhymes) return { backgroundColor: trackColors.block[mark.color], color: c.onTrack };
  return { textDecorationLine: 'underline', textDecorationColor: trackColors.line[isDark ? 'dark' : 'light'][mark.color] };
}

export function useSlot(): SlotStore {
  return useMemo(() => new SlotStore(), []);
}
