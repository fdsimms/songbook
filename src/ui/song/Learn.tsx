import React, { useMemo, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { letteredSections, lyricsHaveChords, parseLine } from '../../core/chords';
import { LyricsFont } from '../AppFont';
import { sheetLines } from '../../core/repeats';
import { spokenLine } from '../../core/spoken';
import {
  answerDrill,
  drillLines,
  drillScore,
  hideWords,
  learnPieces,
  lineWords,
  linesToGoOver,
  pruneRecall,
  readiness,
  recordRecall,
  startDrill,
  stillMissed,
  type Drill,
  type DrillWhat,
  type HideLevel,
} from '../../core/memorize';
import type { Song } from '../../core/types';
import type { Change } from '../../state/useSong';
import { Body, Button, Card, Label, Segmented } from '../kit';
import { lyricSize, radius, size, space, useColors, weight } from '../theme';

/**
 * Learning the song by heart (src/core/memorize.ts): reading it through with words taken away a step
 * at a time, or going line by line, each line hidden until asked for. `chordText` shows chords the way
 * the chord sheet does (capo shapes or numbers).
 */
export function Learn({ song, change, chordText }: { song: Song; change: Change; chordText: (chord: string) => string }) {
  const [mode, setMode] = useState<'read' | 'lines'>('read');
  if (!song.lyrics.trim()) return <Body soft>Write the lyrics first, then come back here to learn them.</Body>;
  return (
    <View style={{ gap: space.lg }}>
      <Segmented
        options={[
          { value: 'read', label: 'Read through' },
          { value: 'lines', label: 'Line by line' },
        ]}
        value={mode}
        onChange={setMode}
      />
      {mode === 'read' ? <ReadThrough song={song} chordText={chordText} /> : <LineByLine song={song} change={change} chordText={chordText} />}
    </View>
  );
}

const LEVELS: { value: HideLevel; label: string }[] = [
  { value: 'none', label: 'All words' },
  { value: 'some', label: 'Some' },
  { value: 'initials', label: 'First letters' },
  { value: 'all', label: 'No words' },
];

/** The whole song with words (and chords, if asked) hidden; tapping one shows it. A repeated section is written out in full (`sheetLines`), to be sung through like the rest. */
function ReadThrough({ song, chordText }: { song: Song; chordText: (chord: string) => string }) {
  const lettered = letteredSections(song.lyrics);
  const c = useColors();
  const [level, setLevel] = useState<HideLevel>('some');
  const [hideChords, setHideChords] = useState(false);
  const [seed, setSeed] = useState(1);
  const [shown, setShown] = useState<Set<string>>(new Set());
  const reveal = (key: string) => setShown((s) => new Set(s).add(key));
  const hasChords = lyricsHaveChords(song.lyrics);
  return (
    <View style={{ gap: space.md }}>
      <Segmented
        options={LEVELS}
        value={level}
        onChange={(l) => {
          setLevel(l);
          setShown(new Set());
        }}
      />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {level === 'some' ? (
          <Button
            title="Hide other words"
            icon="shuffle"
            onPress={() => {
              setSeed((n) => n + 1);
              setShown(new Set());
            }}
          />
        ) : null}
        {hasChords ? (
          <Button
            title={hideChords ? 'Show chords' : 'Hide chords'}
            icon="music.note"
            onPress={() => {
              setHideChords(!hideChords);
              setShown(new Set());
            }}
          />
        ) : null}
      </View>
      <Body soft>Say or sing it through, and tap a word or chord you can't remember to see it.</Body>
      <View style={{ gap: space.xs }}>
        {sheetLines(song.lyrics).map(({ raw, index, under }) => {
          // A repeated section's lines appear twice: each copy has its own key, so a word tapped in one shows only there.
          const i = under === null ? String(index) : `${under}:${index}`;
          const line = parseLine(raw, lettered);
          if (line.kind === 'blank') return <View key={i} style={{ height: space.md }} />;
          if (line.kind === 'section') {
            return (
              <Text key={i} style={{ marginTop: space.sm, color: c.inkSoft, fontSize: size.small, fontWeight: weight.bold }}>
                {line.name}
              </Text>
            );
          }
          return (
            <LearnLine
              key={i}
              raw={raw}
              keyBase={i}
              level={level}
              seed={seed}
              hideChords={hideChords}
              chordText={chordText}
              shown={shown}
              onReveal={reveal}
            />
          );
        })}
      </View>
    </View>
  );
}

/**
 * One lyric line with chords over the words, any of either hidden. A hidden one shows its hint (a
 * blank, or its first letter) until tapped; `shown` holds the keys of the ones tapped.
 */
function LearnLine({
  raw,
  keyBase,
  level,
  seed,
  hideChords,
  chordText,
  shown,
  onReveal,
}: {
  raw: string;
  keyBase: string;
  level: HideLevel;
  seed: number;
  hideChords: boolean;
  chordText: (chord: string) => string;
  shown: Set<string>;
  onReveal?: (key: string) => void;
}) {
  const c = useColors();
  // Only ever handed a line already read as a lyric line, which reads the same whether or not the lyrics letter their sections.
  const pieces = learnPieces(raw, false);
  const hasChords = pieces.some((p) => p.chords.length > 0);
  const words = hideWords(pieces.map((p) => (p.word === null ? '' : p.text)).join(''), level, seed);
  const wordStyle = { fontSize: lyricSize, lineHeight: lyricSize * 1.4 };
  // With nothing left to uncover the line is one element to VoiceOver, as on the chord sheet; a hidden word or chord has to stay a button of its own.
  const hides = pieces.some((p, n) => (p.word !== null && words[p.word]?.hidden && !shown.has(`${keyBase}:w${n}`)) || (hideChords && p.chords.length > 0 && !shown.has(`${keyBase}:c${n}`)));
  const line = hides ? null : parseLine(raw, false);
  return (
    <LyricsFont>
      <View accessible={!hides} accessibilityLabel={line?.kind === 'lyric' ? spokenLine(line.segments, chordText) : undefined} style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end' }}>
        {pieces.map((p, n) => {
          const word = p.word === null ? null : words[p.word];
          const wordKey = `${keyBase}:w${n}`;
          const chordKey = `${keyBase}:c${n}`;
          const wordHidden = !!word?.hidden && !shown.has(wordKey);
          const chordHidden = hideChords && p.chords.length > 0 && !shown.has(chordKey);
          const gap = p.text.match(/\s*$/)?.[0] ?? '';
          const chords = p.chords.map(chordText).join(' ');
          return (
            <View key={n}>
              {hasChords ? (
                <Pressable
                  disabled={!chordHidden || !onReveal}
                  onPress={() => onReveal?.(chordKey)}
                  accessibilityRole={chordHidden ? 'button' : undefined}
                  accessibilityLabel={chordHidden ? 'Hidden chord' : undefined}
                  accessibilityHint={chordHidden ? 'Shows the chord' : undefined}
                >
                  <Text style={{ color: c.chord, fontSize: size.small, fontWeight: weight.bold, minHeight: size.small * 1.4, paddingRight: chords ? space.xs : 0 }}>
                    {chords ? (chordHidden ? p.chords.map(() => '?').join(' ') : chords) : ' '}
                  </Text>
                </Pressable>
              ) : null}
              {wordHidden && word ? (
                <Pressable onPress={() => onReveal?.(wordKey)} disabled={!onReveal} accessibilityRole="button" accessibilityLabel="Hidden word" accessibilityHint="Shows the word">
                  <Text style={{ color: c.ink, ...wordStyle }}>{(word.hint + gap).replace(/ /g, '\u00A0')}</Text>
                </Pressable>
              ) : (
                <Text style={{ color: c.ink, ...wordStyle }}>{p.text.replace(/ /g, '\u00A0')}</Text>
              )}
            </View>
          );
        })}
      </View>
    </LyricsFont>
  );
}

const WHAT_LABEL: Record<DrillWhat, string> = { words: 'Words', chords: 'Chords', both: 'Both' };

/** Each line in turn, hidden until asked for, with how much is known kept on the song. */
function LineByLine({ song, change, chordText }: { song: Song; change: Change; chordText: (chord: string) => string }) {
  const c = useColors();
  const hasChords = lyricsHaveChords(song.lyrics);
  const [what, setWhat] = useState<DrillWhat>('words');
  const asked: DrillWhat = hasChords ? what : 'words';
  const lines = useMemo(() => drillLines(song.lyrics, asked), [song.lyrics, asked]);
  const [drill, setDrill] = useState<Drill | null>(null);
  const [open, setOpen] = useState(false);
  const known = readiness(song, asked);
  const goOver = linesToGoOver(song, asked);

  function start(only?: number[]) {
    setDrill(startDrill(lines.length, only));
    setOpen(false);
  }

  // The run as it was when the last answer was taken. A second tap before the next line is drawn
  // answers the same line again: it would count twice toward what's learned and advance once.
  const answered = useRef<Drill | null>(null);
  function answer(right: boolean) {
    if (!drill || answered.current === drill) return;
    answered.current = drill;
    const line = lines[drill.queue[0]];
    if (line) change((s) => pruneRecall(recordRecall(s, line.raw, asked, right, new Date()), new Date()), { history: false });
    setDrill(answerDrill(drill, right));
    setOpen(false);
  }

  const knownLine = known.known > 0 ? `${known.known} of ${known.total} lines learned. A line counts as learned when you got it the last time.` : null;

  if (!drill) {
    return (
      <View style={{ gap: space.md }}>
        {hasChords ? <Segmented options={(['words', 'chords', 'both'] as const).map((v) => ({ value: v, label: WHAT_LABEL[v] }))} value={what} onChange={setWhat} /> : null}
        <Body soft>
          {asked === 'chords'
            ? 'Each line shows its words with the chords hidden. Play or say the changes, then check.'
            : 'Each line is hidden, with the line before it as a cue. Sing or say it, then check.'}
        </Body>
        {knownLine ? <Body>{knownLine}</Body> : null}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          <Button title="Start from the top" kind="primary" icon="play.fill" disabled={lines.length === 0} onPress={() => start()} />
          {goOver.length > 0 && goOver.length < lines.length ? (
            <Button title={goOver.length === 1 ? 'Go over the line not learned yet' : `Go over the ${goOver.length} lines not learned yet`} icon="arrow.counterclockwise" onPress={() => start(goOver)} />
          ) : null}
        </View>
        {lines.length === 0 ? <Body soft>{asked === 'chords' ? 'No lines have chords to learn yet.' : 'No lines have words to learn yet.'}</Body> : null}
      </View>
    );
  }

  const current = drill.queue.length > 0 ? lines[drill.queue[0]] : null;
  if (!current) {
    const score = drillScore(drill);
    const missed = stillMissed(drill).filter((m) => lines[m]);
    return (
      <Card style={{ padding: space.lg, gap: space.md }}>
        <Label>Done</Label>
        <Text style={{ color: c.ink, fontSize: size.heading, fontWeight: weight.semibold }}>
          {score.firstTry === score.asked ? `You got all ${score.asked} lines first time.` : `You got ${score.firstTry} of ${score.asked} lines first time.`}
        </Text>
        {missed.length > 0 ? (
          <View style={{ gap: space.xs }}>
            <Body soft>Still to learn:</Body>
            {missed.map((m) => (
              <Body key={m}>{lineWords(lines[m].raw)}</Body>
            ))}
          </View>
        ) : null}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          {missed.length > 0 ? <Button title="Go over these" kind="primary" icon="arrow.counterclockwise" onPress={() => start(missed)} /> : null}
          <Button title="Start again" icon="play.fill" onPress={() => start()} />
          <Button title="Done" kind="ghost" onPress={() => setDrill(null)} />
        </View>
      </Card>
    );
  }

  const position = drill.answers.length + 1;
  const total = drill.answers.length + drill.queue.length;
  return (
    <View style={{ gap: space.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Text style={{ flex: 1, color: c.inkSoft, fontSize: size.small }}>
          Line {position} of {total}
        </Text>
        <Button title="Stop" kind="ghost" onPress={() => setDrill(null)} />
      </View>
      <Card style={{ padding: space.lg, gap: space.md }}>
        {current.section ? <Label>{current.section}</Label> : null}
        {current.cue ? (
          <View style={{ gap: space.xs, opacity: 0.6 }}>
            <LearnLine raw={current.cue} keyBase="cue" level="none" seed={0} hideChords={false} chordText={chordText} shown={new Set()} />
          </View>
        ) : (
          <Body soft>{current.section ? `First line of ${current.section}` : 'First line of the song'}</Body>
        )}
        <View style={{ borderRadius: radius.sm, backgroundColor: c.fill, padding: space.md }}>
          <LearnLine
            raw={current.raw}
            keyBase="line"
            level={open || asked === 'chords' ? 'none' : 'all'}
            seed={0}
            hideChords={!open && asked !== 'words'}
            chordText={chordText}
            shown={new Set()}
          />
        </View>
      </Card>
      {open ? (
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <Button title="Missed it" icon="xmark" onPress={() => answer(false)} style={{ flex: 1 }} />
          <Button title="Got it" kind="primary" icon="checkmark" onPress={() => answer(true)} style={{ flex: 1 }} />
        </View>
      ) : (
        <Button title={asked === 'chords' ? 'Show the chords' : 'Show the line'} kind="primary" onPress={() => setOpen(true)} />
      )}
    </View>
  );
}
