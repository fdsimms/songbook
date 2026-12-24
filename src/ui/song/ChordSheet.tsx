import { LyricsFont } from '../AppFont';
import React, { useEffect, useRef, useSyncExternalStore } from 'react';
import { Pressable, Text, View, type AccessibilityActionEvent, type HostInstance } from 'react-native';
import { isChord, letteredSections, parseLine } from '../../core/chords';
import { chordUnder, lineKeys, sectionKey } from '../../core/keyChanges';
import { blockSections, lyricBlocks, lyricsAt } from '../../core/follow';
import type { RhymeOverride, Section } from '../../core/types';
import { repeatsIn, sheetLines } from '../../core/repeats';
import { rhymeScheme } from '../../core/rhymeScheme';
import { spokenChord, spokenLine } from '../../core/spoken';
import { lineStresses, lineSyllables } from '../../core/words';
import { Icon } from '../kit';
import { ChordTarget } from './ChordDrag';
import { ReorderRow, type LineReorder } from './LineReorder';
import { dim, lyricSize, radius, rhymeColors, size, space, useColors, useIsDark, weight } from '../theme';
import { StressDots } from './StressDots';

/** What the chord sheet follows: the timeline time playing (null while stopped) and the song's sections. */
export interface Follow {
  at: number | null;
  sections: Section[];
  canPlay: boolean;
  onPlay: (section: Section) => void;
  reveal?: (node: HostInstance) => void;
}

/** The playing section's bar down its left edge; the lines inside move in by as much, so they stay where they were. */
const PLAYING_EDGE = 3;

/**
 * The lyrics with each chord printed over the word it falls on, and sections as headings. With
 * `syllables`, each line's syllable count sits at its right; with `stresses`, its stressed syllables
 * show under it (src/core/words.ts); with `scheme`, each line starts with its letter in the rhyme scheme
 * (src/core/rhymeScheme.ts), corrected by `overrides`, and tapping a letter calls `onScheme`. `onChord` makes each
 * chord's name tappable (as written, with the line it's on). With `follow`, the part playing is marked and scrolled into view,
 * and a heading linked to a section plays from it.
 *
 * `chordText` turns a chord into what's shown (capo shapes or numbers, src/core/chords.ts `showChord`), given the
 * key the line is in (`songKey`, then each key change above it, src/core/keyChanges.ts);
 * `scale` makes everything larger (the performance view). With `fit`, a line is only as wide as its words
 * rather than the whole width, so the sheet is as wide as its longest line and can be centered as a block
 * (the performance view). `onLine` makes each sung line tappable, and `lineNote` and `after` put something
 * at a line's end and under it (other versions of the line).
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
  lineNote,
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
  onLine?: (index: number) => void;
  lineNote?: (raw: string, index: number) => string | null;
  after?: (index: number) => React.ReactNode;
  /** Each word can be dropped on by a chord dragged from the strip under the lyrics (`ChordDrawer`). Only the song's own lyrics are, not a copy of them. */
  droppable?: boolean;
  /** A line or a section heading can be touched and held to lift it and move it (LineReorder.tsx). Only the song's own lyrics. */
  reorder?: LineReorder;
}) {
  const c = useColors();
  const dark = useIsDark();
  const current = useRef<HostInstance>(null);
  const blocks = lyricBlocks(lyrics);
  const playing = follow && follow.at !== null ? lyricsAt({ lyrics, sections: follow.sections }, follow.at) : null;
  const linked = follow ? blockSections({ lyrics, sections: follow.sections }, blocks) : [];
  const playingHeading = playing?.heading ?? null;
  const reveal = follow?.reveal;
  // Which line is lifted, so its section's block is drawn over the ones after it while it is carried.
  const liftedLine = useSyncExternalStore(reorder ? reorder.subscribe : noSubscribe, () => (reorder ? reorder.liftedFrom() : -1));
  const wordSize = lyricSize * scale;
  const chordSize = size.small * scale;

  useEffect(() => {
    if (playingHeading !== null && current.current && reveal) reveal(current.current);
  }, [playingHeading, reveal]);

  if (!lyrics.trim()) {
    return <Text style={{ color: c.inkFaint, fontSize: size.body }}>No lyrics yet. Switch to Edit to write some.</Text>;
  }

  const lines = lyrics.split('\n');
  const sheet = sheetLines(lyrics);
  const repeats = repeatsIn(lyrics);
  const lettered = letteredSections(lyrics);
  const keys = lineKeys(lyrics, songKey);
  const letters = scheme ? rhymeScheme(lyrics, overrides) : null;
  // The lines in groups: what comes before the first heading, then each heading with its lines.
  const groups: { from: number; to: number; block: number | null }[] = [];
  const firstHeading = blocks.length > 0 ? blocks[0].heading : lines.length;
  if (firstHeading > 0) groups.push({ from: 0, to: firstHeading, block: null });
  blocks.forEach((b, n) => groups.push({ from: b.heading, to: b.end, block: n }));

  return (
    <View style={{ gap: space.xs * scale }}>
      {groups.map((g) => {
        const isPlaying = g.block !== null && blocks[g.block].heading === playingHeading;
        return (
          <View
            key={g.from}
            ref={isPlaying ? current : undefined}
            collapsable={false}
            style={{
              gap: space.xs * scale,
              borderLeftWidth: PLAYING_EDGE,
              borderLeftColor: isPlaying ? c.accent : 'transparent',
              backgroundColor: isPlaying ? c.accentSoft : 'transparent',
              borderRadius: radius.sm,
              zIndex: liftedLine >= g.from && liftedLine < g.to ? 10 : 0,
              marginLeft: -space.sm,
              paddingLeft: space.sm - PLAYING_EDGE,
              paddingRight: space.xs,
            }}
          >
            {sheet
              .filter((l) => (l.under ?? l.index) >= g.from && (l.under ?? l.index) < g.to)
              .map((l) => (
                <React.Fragment key={l.under === null ? l.index : `${l.under}:${l.index}`}>
                  {/* The lines in the lyrics' font; what opens under a line (its other versions) stays in the app's. */}
                  {reorder && l.under === null ? (
                    <ReorderRow reorder={reorder} line={l.index}>
                      <LyricsFont>{sheetLine(l.raw, l.index, g.block !== null ? linked[g.block] : null)}</LyricsFont>
                    </ReorderRow>
                  ) : (
                    <LyricsFont>{sheetLine(l.raw, l.index, g.block !== null ? linked[g.block] : null, l.under)}</LyricsFont>
                  )}
                  {l.under === null ? after?.(l.index) : null}
                </React.Fragment>
              ))}
          </View>
        );
      })}
    </View>
  );

  /** A line's letter in the scheme in its group's color, or a faint dash when it rhymes with nothing in its section. */
  function schemeMark(letter: string | null, i: number, copy: boolean) {
    const hue = letter ? rhymeColors[dark ? 'dark' : 'light'][(letter.charCodeAt(0) - 65) % 5] : null;
    const Mark = onScheme && !copy ? Pressable : View;
    return (
      <Mark
        // Tapped, but not a button of its own to VoiceOver: the line says its letter and has this as an action (`lineActions`).
        accessible={false}
        {...(onScheme && !copy ? { onPress: () => onScheme(i) } : {})}
        style={{ width: 22 * scale, height: wordSize * 1.4, alignItems: 'center', justifyContent: 'center' }}
      >
        {hue ? (
          <View style={{ width: 20 * scale, height: 20 * scale, borderRadius: radius.xs, alignItems: 'center', justifyContent: 'center', backgroundColor: `${hue}33` }}>
            <Text style={{ color: hue, fontSize: size.tiny * scale, fontWeight: weight.bold }}>{letter}</Text>
          </View>
        ) : (
          <Text style={{ color: c.inkFaint, fontSize: size.tiny * scale }}>–</Text>
        )}
      </Mark>
    );
  }

  /** `under`: the bare heading a repeated section's line is written out under, shown softer and only read. */
  function sheetLine(raw: string, i: number, section: Section | null, under: number | null = null) {
    const copy = under !== null;
    const line = parseLine(raw, lettered);
    if (line.kind === 'blank') return <View style={{ height: space.md * scale }} />;
    if (line.kind === 'key') {
      // A key change as a rule across the sheet with the key in the accent, so it can't be taken for a lyric or a chord.
      return (
        <View accessible accessibilityLabel={`Key of ${line.key}`} style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.sm }}>
          <View style={{ flex: 1, height: 1, backgroundColor: c.accent, opacity: 0.5 }} />
          <Text style={{ color: c.accent, fontSize: size.small * scale, fontWeight: weight.bold, paddingHorizontal: space.sm, paddingVertical: 1, borderWidth: 1, borderColor: c.accent, borderRadius: radius.pill }}>{`Key of ${line.key}`}</Text>
          <View style={{ flex: 1, height: 1, backgroundColor: c.accent, opacity: 0.5 }} />
        </View>
      );
    }
    if (line.kind === 'section') {
      // A section's name as a small heading in the soft ink, so it can't be taken for a chord (chords are in the
      // accent), with the accent's play mark when it plays from its section. Its left edge lines up with the
      // lyrics, so it stays inside the highlight around the playing section.
      const pill = { flexDirection: 'row' as const, alignItems: 'center' as const, gap: space.xsm, alignSelf: 'flex-start' as const, paddingVertical: space.xs * scale, marginTop: space.sm };
      const heading = <Text style={{ color: c.inkSoft, fontSize: size.small * scale, fontWeight: weight.bold }}>{line.name}</Text>;
      const repeat = repeats.has(i) ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xxs * scale, marginTop: space.sm }}>
          <Icon name="repeat" size={11 * scale} color={c.inkSoft} fallback="↻" />
          <Text style={{ color: c.inkSoft, fontSize: size.tiny * scale, fontWeight: weight.semibold }}>Repeat</Text>
        </View>
      ) : null;
      const withRepeat = (pillView: React.ReactNode) => (repeat ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>{pillView}{repeat}</View> : pillView);
      if (!section || !follow) return withRepeat(<View style={pill}>{heading}</View>);
      return withRepeat(
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Play from ${section.name}`}
          disabled={!follow.canPlay}
          onPress={() => follow.onPlay(section)}
          style={({ pressed }) => ({ ...pill, opacity: pressed ? dim.pressed : 1 })}
        >
          {heading}
          {follow.canPlay ? <Icon name="play.fill" color={c.accent} size={10 * scale} fallback="▶" /> : null}
        </Pressable>
      );
    }
    // A repeated section is played in the key its bare heading starts in, so its chords move there.
    const shownKey = under !== null ? sectionKey(lyrics, songKey, under) : keys[i] ?? songKey;
    const shownChord = (chord: string) => (under !== null ? chordUnder(chord, keys, i, shownKey) : chord);
    // Each word can wrap on its own; a chord stays with the first word after it.
    // `offset` is where a piece starts in the line's words with its chords left out (src/core/chordDrop.ts).
    const pieces: { chord: string | null; text: string; offset: number }[] = [];
    let offset = 0;
    for (const seg of line.segments) {
      const words = seg.text.match(/\S+\s*|\s+/g) ?? [''];
      words.forEach((w, n) => {
        pieces.push({ chord: n === 0 ? seg.chord : null, text: w, offset });
        offset += w.length;
      });
    }
    // A line that grows takes the whole width, so a sheet around it can't be narrower than its column; with
    // `fit` it only shrinks (and wraps) when the line is too long for the space.
    const words = (
      <View style={{ ...(fit ? { flexShrink: 1 } : { flex: 1 }), flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end' }}>
        {pieces.map((p, n) => (
          <ChordTarget key={n} line={i} offset={p.offset} enabled={droppable && !copy && /\S/.test(p.text)}>
            {/* Only over the words that have one: the words sit on the line's bottom, so a row with a chord makes the room for it, and the
                rest of a line that wrapped has no gap above it to be taken for a new line. */}
            {p.chord ? (
              <ChordName
                text={chordText(shownChord(p.chord), shownKey)}
                size={chordSize}
                pill={chordPill}
                onPress={onChord && isChord(p.chord) && !copy ? () => onChord(p.chord!, i) : undefined}
              />
            ) : null}
            <Text style={{ color: copy ? c.inkSoft : c.ink, fontSize: wordSize, lineHeight: wordSize * 1.4 }}>{p.text.replace(/ /g, '\u00A0')}</Text>
          </ChordTarget>
        ))}
      </View>
    );
    const count = syllables ? lineSyllables(raw) : 0;
    const marks = stresses ? lineStresses(raw) : [];
    const note = copy ? null : lineNote?.(raw, i) ?? null;
    // What the line says to VoiceOver, as one element: read a word at a time, with the chords between, it can't be followed.
    const said = [spokenLine(line.segments, (chord) => chordText(shownChord(chord), shownKey)), letters ? (letters[i] ? `Rhyme ${letters[i]}` : 'No rhyme') : '', note ?? '', count > 0 ? `${count} ${count === 1 ? 'syllable' : 'syllables'}` : ''].filter(Boolean).join('. ');
    // "N.C." stands where a chord does but has nothing to finger, so it isn't one to show.
    const actions = copy ? [] : lineActions(onChord ? pieces.flatMap((p) => (p.chord && isChord(p.chord) ? [p.chord] : [])) : [], (chord) => chordText(chord, shownKey), !!(onScheme && letters));
    const asOne = {
      accessible: true,
      accessibilityLabel: said,
      accessibilityActions: actions.length > 0 ? actions.map(({ name, label }) => ({ name, label })) : undefined,
      onAccessibilityAction: (e: AccessibilityActionEvent) => {
        const action = actions.find((a) => a.name === e.nativeEvent.actionName);
        if (!action) return;
        if (action.chord) onChord?.(action.chord, i);
        else onScheme?.(i);
      },
    };
    const tappable = !!onLine && !copy;
    const row = (
      <View {...(tappable ? {} : asOne)} style={{ gap: space.xxs }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space.sm }}>
          {letters ? schemeMark(letters[i], i, copy) : null}
          {words}
          {note ? (
            // A small soft badge at the line's end, sitting on the words' baseline, so it reads as a note on the line and not as one of its words.
            <View style={{ marginBottom: wordSize * 0.2, paddingHorizontal: space.xsm, paddingVertical: 1, borderRadius: radius.pill, backgroundColor: c.accentSoft }}>
              <Text style={{ color: c.accent, fontSize: size.micro, fontWeight: weight.semibold }}>{note}</Text>
            </View>
          ) : null}
          {syllables && count > 0 ? (
            <Text style={{ width: 28, textAlign: 'right', color: c.inkFaint, fontSize: size.small, lineHeight: wordSize * 1.4, fontVariant: ['tabular-nums'] }}>{count}</Text>
          ) : null}
        </View>
        {marks.length > 0 ? <StressDots stresses={marks} dot={7} /> : null}
      </View>
    );
    if (!tappable) return row;
    return (
      <Pressable
        {...asOne}
        accessibilityRole="button"
        accessibilityHint="Shows other versions of this line"
        onPress={() => onLine(i)}
        style={({ pressed }) => ({ opacity: pressed ? dim.pressed : 1 })}
      >
        {row}
      </Pressable>
    );
  }
}

const noSubscribe = () => () => undefined;

const RHYME_HINT = 'Choose which line this one rhymes with';

/** A chord over its word: text in the chords' color, or a filled pill (`chordPill`). */
function ChordName({ text, size: fontSize, pill, onPress }: { text: string; size: number; pill?: (shown: string) => { back: string; ink: string } | null; onPress?: () => void }) {
  const c = useColors();
  const colors = pill?.(text) ?? null;
  const press = onPress ? { onPress, suppressHighlighting: true } : {};
  if (!colors) {
    return (
      <Text {...press} style={{ color: c.chord, fontSize, fontWeight: weight.bold, minHeight: fontSize * 1.4, paddingRight: space.xs }}>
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
function lineActions(chords: readonly string[], chordText: (chord: string) => string, rhyme: boolean): { name: string; label: string; chord: string | null }[] {
  const out: { name: string; label: string; chord: string | null }[] = [...new Set(chords)].map((chord) => ({ name: `chord ${chord}`, label: `Show how to play ${spokenChord(chordText(chord))}`, chord }));
  if (rhyme) out.push({ name: 'rhyme', label: RHYME_HINT, chord: null });
  return out;
}
