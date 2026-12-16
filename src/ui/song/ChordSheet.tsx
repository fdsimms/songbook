import { LyricsFont } from '../AppFont';
import React, { useEffect, useRef, useSyncExternalStore } from 'react';
import { Pressable, Text, View, type HostInstance } from 'react-native';
import { letteredSections, parseLine, stripChords } from '../../core/chords';
import { blockSections, lyricBlocks, lyricsAt } from '../../core/follow';
import type { RhymeOverride, Section, SurenessLevel } from '../../core/types';
import { repeatsIn, sheetLines } from '../../core/repeats';
import { rhymeScheme } from '../../core/rhymeScheme';
import { lineStresses, lineSyllables } from '../../core/words';
import { Icon } from '../kit';
import { ChordTarget } from './ChordDrag';
import { ReorderRow, type LineReorder } from './LineReorder';
import { lyricSize, radius, rhymeColors, size, space, useColors, useIsDark, weight } from '../theme';
import { StressDots } from './StressDots';
import { SurenessDot, surenessSpoken } from './Sureness';

/** What the chord sheet follows: the timeline time playing (null while stopped) and the song's sections. */
export interface Follow {
  at: number | null;
  sections: Section[];
  canPlay: boolean;
  onPlay: (section: Section) => void;
  reveal?: (node: HostInstance) => void;
}

/**
 * The lyrics with each chord printed over the word it falls on, and sections as headings. With
 * `syllables`, each line's syllable count sits at its right; with `stresses`, its stressed syllables
 * show under it (src/core/words.ts); with `scheme`, each line starts with its letter in the rhyme scheme
 * (src/core/rhymeScheme.ts), corrected by `overrides`, and tapping a letter calls `onScheme`. `onChord` makes each
 * chord's name tappable (as written, with the line it's on). With `follow`, the part playing is marked and scrolled into view,
 * and a heading linked to a section plays from it.
 *
 * `chordText` turns a chord into what's shown (capo shapes or numbers, src/core/chords.ts `showChord`);
 * `scale` makes everything larger (the performance view). With `fit`, a line is only as wide as its words
 * rather than the whole width, so the sheet is as wide as its longest line and can be centered as a block
 * (the performance view). `onLine` makes each sung line tappable, and `lineNote` and `after` put something
 * at a line's end and under it (other versions of the line). With `sureness`, each sung line starts with a
 * dot for how sure its writer is of it (src/core/sureness.ts), tapped to change it; with `only`, just those
 * line numbers show, under the headings of the sections that have any.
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
  chordText = (chord: string) => chord,
  follow,
  scale = 1,
  fit = false,
  onLine,
  lineNote,
  after,
  sureness,
  only,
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
  chordText?: (chord: string) => string;
  follow?: Follow;
  scale?: number;
  fit?: boolean;
  onLine?: (index: number) => void;
  lineNote?: (raw: string, index: number) => string | null;
  after?: (index: number) => React.ReactNode;
  sureness?: { level: (raw: string) => SurenessLevel | null; onPress: (index: number) => void };
  only?: ReadonlySet<number>;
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
  const letters = scheme ? rhymeScheme(lyrics, overrides) : null;
  // The lines in groups: what comes before the first heading, then each heading with its lines.
  const groups: { from: number; to: number; block: number | null }[] = [];
  const firstHeading = blocks.length > 0 ? blocks[0].heading : lines.length;
  if (firstHeading > 0) groups.push({ from: 0, to: firstHeading, block: null });
  blocks.forEach((b, n) => groups.push({ from: b.heading, to: b.end, block: n }));

  return (
    <View style={{ gap: space.xs * scale }}>
      {groups.map((g) => {
        if (only && ![...only].some((i) => i >= g.from && i < g.to)) return null;
        const isPlaying = g.block !== null && blocks[g.block].heading === playingHeading;
        return (
          <View
            key={g.from}
            ref={isPlaying ? current : undefined}
            collapsable={false}
            style={{
              gap: space.xs * scale,
              borderLeftWidth: 3,
              borderLeftColor: isPlaying ? c.accent : 'transparent',
              backgroundColor: isPlaying ? c.accentSoft : 'transparent',
              borderRadius: radius.sm,
              zIndex: liftedLine >= g.from && liftedLine < g.to ? 10 : 0,
              marginLeft: -space.sm,
              paddingLeft: space.sm - 3,
              paddingRight: space.xs,
            }}
          >
            {sheet
              .filter((l) => (l.under ?? l.index) >= g.from && (l.under ?? l.index) < g.to)
              .filter((l) => !only || (l.under === null && (only.has(l.index) || parseLine(l.raw, lettered).kind === 'section')))
              .map((l) => (
                <React.Fragment key={l.under === null ? l.index : `${l.under}:${l.index}`}>
                  {/* The lines in the lyrics' font; what opens under a line (its other versions) stays in the app's. */}
                  {reorder && l.under === null ? (
                    <ReorderRow reorder={reorder} line={l.index}>
                      <LyricsFont>{sheetLine(l.raw, l.index, g.block !== null ? linked[g.block] : null, false)}</LyricsFont>
                    </ReorderRow>
                  ) : (
                    <LyricsFont>{sheetLine(l.raw, l.index, g.block !== null ? linked[g.block] : null, l.under !== null)}</LyricsFont>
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
        // Inside a tappable line it's tapped, not a button of its own: the line has it as an action (`lineActions`).
        accessible={!onLine}
        accessibilityLabel={letter ? `Rhyme ${letter}` : 'No rhyme'}
        {...(onScheme && !copy ? { ...(onLine ? {} : { accessibilityRole: 'button' as const, accessibilityHint: RHYME_HINT }), onPress: () => onScheme(i) } : {})}
        style={{ width: 22 * scale, height: wordSize * 1.4, alignItems: 'center', justifyContent: 'center' }}
      >
        {hue ? (
          <View style={{ width: 20 * scale, height: 20 * scale, borderRadius: 6, alignItems: 'center', justifyContent: 'center', backgroundColor: `${hue}33` }}>
            <Text style={{ color: hue, fontSize: size.tiny * scale, fontWeight: weight.bold }}>{letter}</Text>
          </View>
        ) : (
          <Text style={{ color: c.inkFaint, fontSize: size.tiny * scale }}>–</Text>
        )}
      </Mark>
    );
  }

  /** A line's dot for how sure its writer is of it. Space is kept for it on every sung line, marked or not. */
  function sureMark(raw: string, i: number) {
    const level = sureness!.level(raw);
    return (
      <Pressable
        // Inside a tappable line it's tapped, not a button of its own: the line has it as an action (`lineActions`).
        accessible={!onLine}
        accessibilityLabel={surenessSpoken(level)}
        {...(onLine ? {} : { accessibilityRole: 'button' as const, accessibilityHint: SURENESS_HINT })}
        hitSlop={4}
        onPress={() => sureness!.onPress(i)}
        style={{ width: 22 * scale, height: wordSize * 1.4, alignItems: 'center', justifyContent: 'center' }}
      >
        <SurenessDot level={level} scale={scale} />
      </Pressable>
    );
  }

  /** `copy`: a repeated section's line written out under its bare heading, shown softer and only read. */
  function sheetLine(raw: string, i: number, section: Section | null, copy = false) {
    const line = parseLine(raw, lettered);
    if (line.kind === 'blank') return <View style={{ height: space.md * scale }} />;
    if (line.kind === 'section') {
      // A section's name as an outlined pill in the accent, so it can't be taken for a chord. Its left edge
      // lines up with the lyrics, so it stays inside the highlight around the playing section instead of
      // reaching past that block's edge.
      const pad = 0.75 * size.small;
      const pill = { flexDirection: 'row' as const, alignItems: 'center' as const, gap: space.xs, alignSelf: 'flex-start' as const, borderWidth: 1.5, borderColor: c.accent, borderRadius: radius.pill, paddingHorizontal: pad - 1.5, paddingVertical: 2.5 * scale, marginTop: space.sm };
      const heading = <Text style={{ color: c.accent, fontSize: (size.small - 1) * scale, fontWeight: weight.bold }}>{line.name}</Text>;
      const repeat = repeats.has(i) ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 * scale, marginTop: space.sm }}>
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
          style={({ pressed }) => ({ ...pill, opacity: pressed ? 0.6 : 1 })}
        >
          {heading}
          {follow.canPlay ? <Icon name="play.fill" color={c.accent} size={10 * scale} fallback="▶" /> : null}
        </Pressable>
      );
    }
    const hasChords = line.segments.some((s) => s.chord);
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
            {hasChords ? (
              <Text
                {...(onChord && p.chord && !copy ? { ...(onLine ? {} : { accessibilityRole: 'button' as const, accessibilityHint: 'Shows how to play this chord' }), onPress: () => onChord(p.chord!, i), suppressHighlighting: true } : {})}
                style={{ color: c.chord, fontSize: chordSize, fontWeight: weight.bold, minHeight: chordSize * 1.4, paddingRight: p.chord ? space.xs : 0 }}
              >
                {p.chord ? chordText(p.chord) : ' '}
              </Text>
            ) : null}
            <Text style={{ color: copy ? c.inkSoft : c.ink, fontSize: wordSize, lineHeight: wordSize * 1.4 }}>{p.text.replace(/ /g, '\u00A0')}</Text>
          </ChordTarget>
        ))}
      </View>
    );
    const count = syllables ? lineSyllables(raw) : 0;
    const marks = stresses ? lineStresses(raw) : [];
    const note = copy ? null : lineNote?.(raw, i) ?? null;
    const row = (
      <View style={{ gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space.sm }}>
          {/* A chord-only line has no words to mark, and a repeated section's copy isn't marked where it's read: both keep the dot's space so the lines stay lined up. */}
          {sureness ? !copy && stripChords(raw).trim() ? sureMark(raw, i) : <View style={{ width: 22 * scale }} /> : null}
          {letters ? schemeMark(letters[i], i, copy) : null}
          {words}
          {note ? <Text style={{ color: c.accent, fontSize: size.small, lineHeight: wordSize * 1.4 }}>{note}</Text> : null}
          {syllables && count > 0 ? (
            <Text style={{ width: 28, textAlign: 'right', color: c.inkFaint, fontSize: size.small, lineHeight: wordSize * 1.4, fontVariant: ['tabular-nums'] }}>{count}</Text>
          ) : null}
        </View>
        {marks.length > 0 ? <StressDots stresses={marks} dot={7} /> : null}
      </View>
    );
    if (!onLine || copy) return row;
    const actions = lineActions(onChord ? pieces.flatMap((p) => (p.chord ? [p.chord] : [])) : [], chordText, !!(onScheme && letters), !!sureness);
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityHint="Shows other versions of this line"
        accessibilityActions={actions.length > 0 ? actions.map(({ name, label }) => ({ name, label })) : undefined}
        onAccessibilityAction={(e) => {
          const action = actions.find((a) => a.name === e.nativeEvent.actionName);
          if (!action) return;
          if (action.chord) onChord?.(action.chord, i);
          else if (action.name === 'sureness') sureness?.onPress(i);
          else onScheme?.(i);
        }}
        onPress={() => onLine(i)}
        style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
      >
        {row}
      </Pressable>
    );
  }
}

const noSubscribe = () => () => undefined;

const RHYME_HINT = 'Choose which line this one rhymes with';
const SURENESS_HINT = 'Choose how sure you are of this line';

/**
 * A tappable line's chords and rhyme letter as VoiceOver actions on the line. The line is one element to
 * VoiceOver, which can't reach a button inside it, and on the web a button can't hold another; so inside
 * a line they're tapped as before but reached this way. Each chord once, in the order it's played.
 */
function lineActions(chords: readonly string[], chordText: (chord: string) => string, rhyme: boolean, sure: boolean): { name: string; label: string; chord: string | null }[] {
  const out: { name: string; label: string; chord: string | null }[] = [...new Set(chords)].map((chord) => ({ name: `chord ${chord}`, label: `Show how to play ${chordText(chord)}`, chord }));
  if (rhyme) out.push({ name: 'rhyme', label: RHYME_HINT, chord: null });
  if (sure) out.push({ name: 'sureness', label: SURENESS_HINT, chord: null });
  return out;
}
