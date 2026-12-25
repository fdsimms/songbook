import { LyricsFont } from '../AppFont';
import React, { useEffect, useRef } from 'react';
import { Pressable, Text, View, type AccessibilityActionEvent, type GestureResponderEvent, type HostInstance } from 'react-native';
import { isChord, letteredSections, parseLine } from '../../core/chords';
import { lineParts, marksInWords } from '../../core/lineTyping';
import type { SoundMark } from '../../core/soundMarks';
import { chordUnder, lineKeys, sectionKey } from '../../core/keyChanges';
import { blockSections, lyricBlocks, lyricsAt } from '../../core/follow';
import { headingColorIndexes } from '../../core/sectionColor';
import type { RhymeOverride, Section } from '../../core/types';
import { repeatsIn, sheetLines } from '../../core/repeats';
import { rhymeScheme } from '../../core/rhymeScheme';
import { spokenChord, spokenLine } from '../../core/spoken';
import { lineStresses, lineSyllables } from '../../core/words';
import { ChordTarget } from './ChordDrag';
import { FADED, LineSlot, SoundText, TEXT_CURSOR, type SheetTyping } from './LineField';
import { GAP, ReorderRow, type LineReorder } from './LineReorder';
import { LyricBlock, LyricBlockHead, RepeatMark, useLyricLooks, type LyricLook } from './LyricBlock';
import { pressDim } from '../kit';
import { lyricSize, radius, sectionColors, size, space, useColors, weight } from '../theme';
import { StressDots } from './StressDots';

/** What the chord sheet follows: the timeline time playing (null while stopped) and the song's sections. */
export interface Follow {
  at: number | null;
  sections: Section[];
  canPlay: boolean;
  /** The id of the section whose Play was tapped and isn't heard yet. */
  starting: string | null;
  onPlay: (section: Section) => void;
  /** Stops what's playing; null while that isn't the song (a recording, a take on its own). */
  onStop: (() => void) | null;
  reveal?: (node: HostInstance) => void;
}

/**
 * The lyrics with each chord printed over the word it falls on, and sections as headings. With
 * `syllables`, each line's syllable count sits at its right; with `stresses`, its stressed syllables
 * show under it (src/core/words.ts); with `scheme`, each line starts with its letter in the rhyme scheme
 * (src/core/rhymeScheme.ts), corrected by `overrides`, and tapping a letter calls `onScheme`. `onChord` makes each
 * chord's name tappable (as written, with the line it's on). With `follow` (the Lyrics tab), each section is a block in the
 * song's color (LyricBlock.tsx), the one playing is the bright one and is scrolled into view, and one linked to a section of the
 * timeline plays from it.
 *
 * `chordText` turns a chord into what's shown (capo shapes or numbers, src/core/chords.ts `showChord`), given the
 * key the line is in (`songKey`, then each key change above it, src/core/keyChanges.ts);
 * `scale` makes everything larger (the performance view). With `fit`, a line is only as wide as its words
 * rather than the whole width, so the sheet is as wide as its longest line and can be centered as a block
 * (the performance view). `onLine` makes each line tappable, sections' names and blank lines too, to type on it: `typing` is the
 * line that is (LineField.tsx draws it). `lineNote` and `after` put something at a line's end and under it (other versions of the line).
 *
 * A heading with no lines under it that repeats a section (src/core/repeats.ts) is marked Repeat, and the
 * section's lines are written out under it a shade softer. Those copies are only read: tapping a line, a
 * chord or a rhyme letter is done where the section is written, so what opens under it opens once.
 */
export function ChordSheet({
  lyrics,
  syllables = false,
  stresses = false,
  scheme = false,
  overrides = [],
  onScheme,
  onChord,
  chordText = (chord: string, _key: string) => chord,
  songKey = '',
  chordPill,
  follow,
  scale = 1,
  fit = false,
  onLine,
  empty,
  typing,
  sounds,
  lineNote,
  onNote,
  after,
  droppable = false,
  reorder,
}: {
  lyrics: string;
  syllables?: boolean;
  stresses?: boolean;
  scheme?: boolean;
  overrides?: RhymeOverride[];
  onScheme?: (index: number) => void;
  onChord?: (chord: string, index: number) => void;
  chordText?: (chord: string, key: string) => string;
  /** The song's key, before any key change in the lyrics; the key each line's chords are shown in. */
  songKey?: string;
  /** The colors of a chord shown as a filled pill (ear training's numbers), given what `chordText` made of it; null for one left as text. */
  chordPill?: (shown: string) => { back: string; ink: string } | null;
  follow?: Follow;
  scale?: number;
  fit?: boolean;
  /** Told which line was tapped, and where when it was a finger or a pointer. */
  onLine?: (index: number, e?: GestureResponderEvent) => void;
  /** Said where the first line goes while there are no lyrics, with `onLine`. */
  empty?: string;
  typing?: SheetTyping | null;
  /** The words that sound alike, in color (Sounds), by line. `only` shows one sound alone. */
  sounds?: { lines: ReadonlyMap<number, readonly SoundMark[]>; only: string | null } | null;
  lineNote?: (raw: string, index: number) => string | null;
  onNote?: (index: number) => void;
  after?: (index: number) => React.ReactNode;
  /** Each word can be dropped on by a chord dragged from the strip under the lyrics (`ChordDrawer`). Only the song's own lyrics are, not a copy of them. */
  droppable?: boolean;
  /** A line or a section heading can be touched and held to lift it and move it (LineReorder.tsx). Only the song's own lyrics. */
  reorder?: LineReorder;
}) {
  const c = useColors();
  const looks = useLyricLooks();
  const current = useRef<HostInstance>(null);
  const blocks = lyricBlocks(lyrics);
  const playing = follow && follow.at !== null ? lyricsAt({ lyrics, sections: follow.sections }, follow.at) : null;
  const linked = follow ? blockSections({ lyrics, sections: follow.sections }, blocks) : [];
  const playingHeading = playing?.heading ?? null;
  const reveal = follow?.reveal;
  const wordSize = lyricSize * scale;
  /** The column a rhyme letter takes up beside its line. */
  const letterWidth = 22 * scale;
  const chordSize = size.small * scale;

  useEffect(() => {
    if (playingHeading !== null && current.current && reveal) reveal(current.current);
  }, [playingHeading, reveal]);

  const blank = !lyrics.trim();
  if (blank && !onLine) return <Text style={{ color: c.inkFaint, fontSize: size.body }}>No lyrics yet.</Text>;

  const lines = lyrics.split('\n');
  const sheet = sheetLines(lyrics);
  const repeats = repeatsIn(lyrics);
  const lettered = letteredSections(lyrics);
  const keys = lineKeys(lyrics, songKey);
  const letters = scheme ? rhymeScheme(lyrics, overrides) : null;
  const colors = follow ? headingColorIndexes(follow.sections, blocks.map((b) => b.name), sectionColors.length) : [];
  // The lines in groups: what comes before the first heading, then each heading with its lines.
  const groups: { from: number; to: number; block: number | null }[] = [];
  const firstHeading = blocks.length > 0 ? blocks[0].heading : lines.length;
  if (firstHeading > 0) groups.push({ from: 0, to: firstHeading, block: null });
  blocks.forEach((b, n) => groups.push({ from: b.heading, to: b.end, block: n }));

  return (
    <View style={{ gap: follow ? GAP.section : space.xs * scale }}>
      {groups.map((g) => {
        const heading = g.block !== null ? blocks[g.block].heading : null;
        const isPlaying = heading !== null && heading === playingHeading;
        const look = !follow ? looks.page : isPlaying ? looks.bright : looks.pale;
        const rows = sheet.filter((l) => (l.under ?? l.index) >= g.from && (l.under ?? l.index) < g.to);
        // The blank lines between two sections are the gap between their blocks.
        const kept = blank ? 0 : (typing?.line ?? -1);
        if (follow) while (rows.length > 0 && !rows[rows.length - 1].raw.trim() && rows[rows.length - 1].index !== kept) rows.pop();
        if (rows.length === 0) return null;
        const drawn = rows.map((l) => (
          <React.Fragment key={l.under === null ? l.index : `${l.under}:${l.index}`}>
            {/* The lines in the lyrics' font; what opens under a line (its other versions) stays in the app's. */}
            {reorder && l.under === null ? (
              <ReorderRow reorder={reorder} line={l.index} back={look.back}>
                <View style={typing?.spotlight && l.index !== typing.line ? { opacity: FADED } : null}>
                  {l.index === heading ? blockHead(g.block!, isPlaying, look) : <LyricsFont>{sheetLine(l.raw, l.index, look)}</LyricsFont>}
                </View>
              </ReorderRow>
            ) : (
              <View style={typing?.spotlight ? { opacity: FADED } : null}>
                <LyricsFont>{sheetLine(l.raw, l.index, look, l.under)}</LyricsFont>
              </View>
            )}
            {l.under === null ? after?.(l.index) : null}
          </React.Fragment>
        ));
        if (!follow) {
          return (
            <View key={g.from} style={{ gap: space.xs * scale, paddingRight: space.xs }}>
              {drawn}
            </View>
          );
        }
        return (
          <LyricBlock key={g.from} look={look} lines={g} heading={heading} current={isPlaying ? current : null} reorder={reorder}>
            {drawn}
          </LyricBlock>
        );
      })}
    </View>
  );

  /** A block's first row, on the Lyrics tab: the section's name, and playing from it. */
  function blockHead(n: number, isPlaying: boolean, look: LyricLook) {
    const section = linked[n];
    const stop = isPlaying ? follow?.onStop : null;
    return (
      <LyricBlockHead
        name={blocks[n].name}
        color={colors[n]}
        look={look}
        repeat={repeats.has(blocks[n].heading)}
        onName={onLine ? () => onLine(blocks[n].heading) : undefined}
        typing={typing?.line === blocks[n].heading ? typing : null}
        play={section ? { from: section.name, playing: !!stop, starting: follow?.starting === section.id, onPress: stop ?? (follow?.canPlay ? () => follow.onPlay(section) : null) } : null}
      />
    );
  }

  /** A line's letter in the scheme in its group's color, or a faint dash when it rhymes with nothing in its section. */
  function schemeMark(letter: string | null, i: number, copy: boolean, look: LyricLook) {
    const hue = letter ? look.rhyme((letter.charCodeAt(0) - 65) % 5) : null;
    const Mark = onScheme && !copy ? Pressable : View;
    return (
      <Mark
        // Tapped, but not a button of its own to VoiceOver: the line says its letter and has this as an action (`lineActions`).
        accessible={false}
        {...(onScheme && !copy ? { onPress: () => onScheme(i) } : {})}
        style={{ width: letterWidth, height: wordSize * 1.4, alignItems: 'center', justifyContent: 'center' }}
      >
        {hue ? (
          <View style={{ width: 20 * scale, height: 20 * scale, borderRadius: radius.xs, alignItems: 'center', justifyContent: 'center', backgroundColor: hue.back }}>
            <Text style={{ color: hue.ink, fontSize: size.tiny * scale, fontWeight: weight.bold }}>{letter}</Text>
          </View>
        ) : (
          <Text style={{ color: look.faint, fontSize: size.tiny * scale }}>–</Text>
        )}
      </Mark>
    );
  }

  /** `under`: the bare heading a repeated section's line is written out under, shown softer and only read. */
  function sheetLine(raw: string, i: number, look: LyricLook, under: number | null = null) {
    const copy = under !== null;
    const line = parseLine(raw, lettered);
    const typed = !copy && typing?.line === i ? typing : null;
    if (line.kind === 'blank' && !typed) {
      if (!onLine || copy) return <View style={{ height: space.md * scale }} />;
      return (
        <Pressable accessibilityRole="button" accessibilityLabel={blank ? empty : 'Empty line'} accessibilityHint={TYPE_HINT} hitSlop={blank ? undefined : { top: space.sm, bottom: space.sm }} onPress={(e) => onLine(i, e)} style={[{ height: blank ? undefined : space.md * scale }, TEXT_CURSOR]}>
          {blank ? <Text style={{ color: c.inkFaint, fontSize: wordSize, lineHeight: wordSize * 1.4 }}>{empty}</Text> : null}
        </Pressable>
      );
    }
    if (line.kind === 'key') {
      // A key change as a rule across the sheet with the key in the chords' color, so it can't be taken for a lyric or a chord.
      return (
        <View accessible accessibilityLabel={`Key of ${line.key}`} style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.sm }}>
          <View style={{ flex: 1, height: 1, backgroundColor: look.chord, opacity: 0.5 }} />
          <Text style={{ color: look.chord, fontSize: size.small * scale, fontWeight: weight.bold, paddingHorizontal: space.sm, paddingVertical: 1, borderWidth: 1, borderColor: look.chord, borderRadius: radius.pill }}>{`Key of ${line.key}`}</Text>
          <View style={{ flex: 1, height: 1, backgroundColor: look.chord, opacity: 0.5 }} />
        </View>
      );
    }
    if (line.kind === 'section') {
      // A section's name as a small heading in the soft ink, so it can't be taken for a chord. On the Lyrics tab it's its block's first row instead (`blockHead`).
      return (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.sm }}>
          <Text style={{ color: look.soft, fontSize: size.small * scale, fontWeight: weight.bold, paddingVertical: space.xs * scale }}>{line.name}</Text>
          {repeats.has(i) ? <RepeatMark color={look.soft} scale={scale} /> : null}
        </View>
      );
    }
    // A repeated section is played in the key its bare heading starts in, so its chords move there.
    const shownKey = under !== null ? sectionKey(lyrics, songKey, under) : keys[i] ?? songKey;
    const shownChord = (chord: string) => (under !== null ? chordUnder(chord, keys, i, shownKey) : chord);
    // Each word can wrap on its own; a chord stays with the first word after it.
    // `offset` is where a piece starts in the line's words with its chords left out (src/core/chordDrop.ts).
    const pieces: { chord: string | null; text: string; offset: number }[] = [];
    let offset = 0;
    for (const seg of line.kind === 'lyric' ? line.segments : []) {
      const words = seg.text.match(/\S+\s*|\s+/g) ?? [''];
      words.forEach((w, n) => {
        pieces.push({ chord: n === 0 ? seg.chord : null, text: w, offset });
        offset += w.length;
      });
    }
    // A line that grows takes the whole width, so a sheet around it can't be narrower than its column; with
    // `fit` it only shrinks (and wraps) when the line is too long for the space.
    const count = syllables ? lineSyllables(raw) : 0;
    const marks = stresses ? lineStresses(raw) : [];
    const note = copy ? null : lineNote?.(raw, i) ?? null;
    const marked = copy ? undefined : sounds?.lines.get(i);
    const heard = marked && sounds ? { marks: marksInWords(raw, marked, lettered), only: sounds.only } : null;
    const chords = typed ? lineParts(raw, lettered).chords : [];
    const words = typed ? (
      <LineSlot
        slot={typed.slot}
        words={typed.text}
        chords={chords}
        chord={(n) => {
          const chord = chords[n].mark.slice(1, -1).trim();
          return <ChordName text={chordText(chord, shownKey)} size={chordSize} color={look.chord} pill={chordPill} />;
        }}
        ink={look.ink}
        fontSize={wordSize}
        lineHeight={wordSize * 1.4}
        chordHeight={chordSize * 1.4}
        hug={!!note}
        sounds={heard}
      />
    ) : (
      // A row has room for the space after its last word, as a text box does, so a line wraps alike read and typed on.
      <View style={{ ...(note || fit ? { flexShrink: 1 } : { flex: 1, marginRight: -wordSize * 0.25 }), flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end' }}>
        {pieces.map((p, n) => (
          <ChordTarget key={n} line={i} offset={p.offset} enabled={droppable && !copy && /\S/.test(p.text)} wash={look.wash}>
            {/* Only over the words that have one: the words sit on the line's bottom, so a row with a chord makes the room for it, and the
                rest of a line that wrapped has no gap above it to be taken for a new line. */}
            {p.chord ? (
              <ChordName
                text={chordText(shownChord(p.chord), shownKey)}
                size={chordSize}
                color={look.chord}
                pill={chordPill}
                onPress={onChord && isChord(p.chord) && !copy ? () => onChord(p.chord!, i) : undefined}
              />
            ) : null}
            <Text style={{ color: copy ? look.soft : look.ink, fontSize: wordSize, lineHeight: wordSize * 1.4 }}>{heard ? <SoundText text={p.text.replace(/ /g, '\u00A0')} from={p.offset} sounds={heard} /> : p.text.replace(/ /g, '\u00A0') || NO_WORD}</Text>
          </ChordTarget>
        ))}
      </View>
    );
    // What the line says to VoiceOver, as one element: read a word at a time, with the chords between, it can't be followed.
    const said = [spokenLine(line.kind === 'lyric' ? line.segments : [], (chord) => chordText(shownChord(chord), shownKey)), letters ? (letters[i] ? `Rhyme ${letters[i]}` : 'No rhyme') : '', note ?? '', count > 0 ? `${count} ${count === 1 ? 'syllable' : 'syllables'}` : ''].filter(Boolean).join('. ');
    // "N.C." stands where a chord does but has nothing to finger, so it isn't one to show.
    const actions = copy ? [] : lineActions(onChord ? pieces.flatMap((p) => (p.chord && isChord(p.chord) ? [p.chord] : [])) : [], (chord) => chordText(chord, shownKey), !!(onScheme && letters), !!(onNote && note));
    const asOne = {
      accessible: true,
      accessibilityLabel: said,
      accessibilityActions: actions.length > 0 ? actions.map(({ name, label }) => ({ name, label })) : undefined,
      onAccessibilityAction: (e: AccessibilityActionEvent) => {
        const action = actions.find((a) => a.name === e.nativeEvent.actionName);
        if (!action) return;
        if (action.chord) onChord?.(action.chord, i);
        else if (action.name === 'versions') onNote?.(i);
        else onScheme?.(i);
      },
    };
    const tappable = !!onLine && !copy && !typed;
    const letter = letters ? schemeMark(letters[i], i, copy, look) : null;
    const row = (
      <View {...(tappable || typed ? {} : asOne)} style={{ gap: space.xxs }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space.sm }}>
          {note ? null : letter}
          {note ? (
            // A small soft badge right after the line's last word, sitting on its baseline, so it reads as a note on the line and not as one of its words. It goes under a line with no room for it.
            // The rhyme letter keeps a column of its own, so a badge that wraps lands under the words.
            <View ref={typed ? (node) => void (typed.slot.room = node) : undefined} style={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', columnGap: space.sm, paddingLeft: letter ? letterWidth + space.sm : 0 }}>
              <View style={{ maxWidth: '100%', flexDirection: 'row', alignItems: 'flex-end' }}>
                {letter ? <View style={{ position: 'absolute', bottom: 0, left: -(letterWidth + space.sm) }}>{letter}</View> : null}
                {words}
              </View>
              {/* Tapped, but not a button of its own to VoiceOver: the line has it as an action (`lineActions`). */}
              <Pressable accessible={false} disabled={!onNote} hitSlop={space.sm} onPress={() => onNote?.(i)} style={pressDim({ marginBottom: wordSize * 0.2, paddingHorizontal: space.sm, paddingVertical: 1, borderRadius: radius.pill, backgroundColor: look.wash })}>
                <Text style={{ color: look.onWash, fontSize: size.caption, fontWeight: weight.semibold }}>{note}</Text>
              </Pressable>
            </View>
          ) : (
            words
          )}
          {syllables && count > 0 ? (
            <Text style={{ width: 28, textAlign: 'right', color: look.faint, fontSize: size.small, lineHeight: wordSize * 1.4, fontVariant: ['tabular-nums'] }}>{count}</Text>
          ) : null}
        </View>
        {marks.length > 0 ? <StressDots stresses={marks} dot={7} color={look === looks.page ? undefined : look.soft} /> : null}
      </View>
    );
    if (!tappable) return row;
    return (
      <Pressable
        {...asOne}
        accessibilityRole="button"
        accessibilityHint={TYPE_HINT}
        onPress={(e) => onLine(i, e)}
        style={TEXT_CURSOR}
      >
        {row}
      </Pressable>
    );
  }
}

/** Under a chord with no word of its own, so it's still a line's height over where one would be. */
const NO_WORD = '\u200B';
const RHYME_HINT = 'Choose which line this one rhymes with';
const TYPE_HINT = 'Puts the cursor in this line';

/** A chord over its word: text in the chords' color, or a filled pill (`chordPill`). */
function ChordName({ text, size: fontSize, color, pill, onPress }: { text: string; size: number; color: string; pill?: (shown: string) => { back: string; ink: string } | null; onPress?: () => void }) {
  const colors = pill?.(text) ?? null;
  const press = onPress ? { onPress, suppressHighlighting: true } : {};
  if (!colors) {
    return (
      <Text {...press} style={{ color, fontSize, fontWeight: weight.bold, minHeight: fontSize * 1.4, paddingRight: space.xs }}>
        {text}
      </Text>
    );
  }
  return (
    // The gap after it is outside the pill, so two in a row stay apart.
    <View style={{ alignSelf: 'flex-start', marginRight: space.xs, paddingHorizontal: space.xsm, borderRadius: radius.xs, backgroundColor: colors.back }}>
      <Text {...press} style={{ color: colors.ink, fontSize, lineHeight: fontSize * 1.4, fontWeight: weight.bold }}>
        {text}
      </Text>
    </View>
  );
}

/**
 * A line's chords and rhyme letter as VoiceOver actions on the line. The line is one element to
 * VoiceOver, which can't reach a button inside it, and on the web a button can't hold another; so inside
 * a line they're tapped as before but reached this way. Each chord once, in the order it's played.
 */
function lineActions(chords: readonly string[], chordText: (chord: string) => string, rhyme: boolean, versions: boolean): { name: string; label: string; chord: string | null }[] {
  const out: { name: string; label: string; chord: string | null }[] = [...new Set(chords)].map((chord) => ({ name: `chord ${chord}`, label: `Show how to play ${spokenChord(chordText(chord))}`, chord }));
  if (rhyme) out.push({ name: 'rhyme', label: RHYME_HINT, chord: null });
  if (versions) out.push({ name: 'versions', label: 'Show other versions of this line', chord: null });
  return out;
}
