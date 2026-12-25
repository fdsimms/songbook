import React, { useEffect, useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import {
  answerSound,
  asksInversions,
  askedSound,
  bassSound,
  compareSound,
  earChordNumber,
  firstWrong,
  grade,
  keyName,
  keySound,
  mixUpText,
  parseChordNumber,
  phraseQuestion,
  placeSound,
  questionSound,
  songChoices,
  songPhrases,
  type EarProgress,
  type SongPhrase,
} from '../../core/ear';
import { useApp } from '../../state/AppState';
import { Body, Button, Empty, Notice, success } from '../kit';
import { SongDrillSkeleton } from '../skeletons/Drill';
import { ChordSheet } from '../song/ChordSheet';
import { radius, size, space, useColors, weight } from '../theme';
import { useNumberLook } from './numberLook';
import { NumbersHelp } from './NumbersHelp';
import { DrillHead, lineRule, PlayButton, Slots, slotsOf, TapToHear } from './parts';
import { Stairs } from './Stairs';
import { useEarSound } from './useEarSound';

/** Every line to name from the songs, in a random order. */
function useSongPhrases(inversions: boolean): SongPhrase[] | null {
  const { storage, songs, reading } = useApp();
  const [phrases, setPhrases] = useState<SongPhrase[] | null>(null);
  useEffect(() => {
    // Not before the song list is here: with no songs in it there would be no lines to name.
    if (!storage || reading) return;
    let gone = false;
    void (async () => {
      const out: SongPhrase[] = [];
      for (const summary of songs) {
        try {
          const song = await storage.library.loadSong(summary.id);
          if (song) out.push(...songPhrases(song, inversions));
        } catch {
          // Still downloading or damaged: its lines are left out this time.
        }
        if (gone) return;
      }
      for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [out[i], out[j]] = [out[j], out[i]];
      }
      setPhrases(out);
    })();
    return () => {
      gone = true;
    };
    // Read once when the tab opens; a song changed meanwhile is read the next time.
  }, [storage, reading]);
  return phrases;
}

/**
 * Naming the chords of a line from one of the songs (src/core/ear.ts `songPhrases`), played on the synth
 * in the song's key. The inversions written in it are asked for once their steps have been reached. The song is named only once the answer is checked, and then each chord plays when it's tapped.
 */
export function SongDrill({ progress }: { progress: EarProgress }) {
  const c = useColors();
  // As it was when the tab opened, like the lines themselves.
  const [inversions] = useState(() => asksInversions(progress));
  const phrases = useSongPhrases(inversions);
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<string[]>([]);
  const [checked, setChecked] = useState(false);
  const [heard, setHeard] = useState(false);
  const { play, sounding, lit, making, error } = useEarSound<'question' | 'key' | 'bass' | 'again' | 'after key' | 'compare' | 'part'>();
  const lookOf = useNumberLook();
  const phrase = phrases?.length ? phrases[index % phrases.length] : null;
  // The same list from one render to the next, so the staircase isn't laid out again as sounds start and stop.
  const choices = useMemo(() => {
    if (!phrase) return [];
    const { inKey, outside } = songChoices(phrase, inversions);
    return [...inKey, ...outside];
  }, [phrase, inversions]);

  if (!phrases) return <SongDrillSkeleton inversions={inversions} />;
  if (!phrase) {
    return (
      <Empty
        icon="music.note"
        fallback="♪"
        title="No lines to name yet"
        body="Lines come from your songs that have a key and chords. Set a song's key in its details, and write chords in its lyrics in brackets, e.g. [G]."
      />
    );
  }

  const q = phraseQuestion(phrase);
  const wrongAt = checked ? firstWrong(q.answer, picked) : -1;
  const rights = checked ? grade(q.answer, picked).filter(Boolean).length : 0;

  function pick(label: string) {
    if (checked) return;
    const now = [...picked, label];
    setPicked(now);
    if (now.length < q.answer.length) return;
    setChecked(true);
    if (firstWrong(q.answer, now) < 0) success();
  }

  function next() {
    const n = index + 1;
    setIndex(n);
    setPicked([]);
    setChecked(false);
    setHeard(true);
    play('question', questionSound(phraseQuestion(phrases![n % phrases!.length])));
  }

  const mixUp = wrongAt >= 0 ? mixUpText(q.answer[wrongAt], picked[wrongAt]) : null;

  return (
    <View style={{ gap: space.lg }}>
      <View style={{ backgroundColor: c.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: c.border, padding: space.lg, gap: space.md }}>
        <DrillHead
          play={checked ? undefined : <PlayButton sounding={sounding?.name === 'question'} making={making === 'question'} label={heard ? 'Hear the chords again' : 'Hear the key, then the chords'} onPress={() => (heard ? play('question', askedSound(q)) : (setHeard(true), play('question', questionSound(q))))} />}
          over={`In the key of ${keyName(phrase.tonic, phrase.scale)}`}
          mark={<NumbersHelp mode="chords" tonic={phrase.tonic} scale={phrase.scale} asked={choices} />}
          title={checked ? `${rights} of ${q.answer.length} right` : 'A line from one of your songs'}
          under={checked ? undefined : `${q.answer.length} chords`}
        />
        {/* No room kept for the right answers: the staircase under them gives way to the song as they come in. */}
        <Slots slots={slotsOf(q.answer, picked, checked)} keepRoom={false} cheer={checked && wrongAt < 0} onHear={checked ? (i, label) => play('part', placeSound(q, i, label)) : undefined} lit={lit} />
        {checked ? (
          <>
            <TapToHear what="chord" shown />
            <View style={{ gap: space.xxs }}>
              <Text style={{ color: c.ink, fontSize: size.body, fontWeight: weight.semibold }}>{phrase.title}</Text>
              {phrase.section ? <Text style={{ color: c.inkSoft, fontSize: size.small }}>{phrase.section}</Text> : null}
            </View>
            <ChordSheet
              lyrics={phrase.lines.join('\n')}
              chordText={(chord) => earChordNumber(chord, phrase.tonic, inversions) ?? chord}
              chordPill={(shown) => (parseChordNumber(shown) ? { back: lookOf(shown).bright, ink: c.onTrack } : null)}
            />
            {mixUp ? <Body soft style={{ fontSize: size.small }}>{mixUp}</Body> : null}
          </>
        ) : (
          <Stairs mode="chords" scale={phrase.scale} choices={choices} snug={false} onPick={pick} ready={heard} />
        )}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: space.sm }}>
          {checked ? (
            <>
              <Button title="Hear it again" small busy={making === 'again'} onPress={() => play('again', answerSound(q, false))} />
              {wrongAt >= 0 ? <Button title="Hear the key, then the chords" small busy={making === 'after key'} onPress={() => play('after key', answerSound(q, true))} /> : null}
              {wrongAt >= 0 ? <Button title={`Hear ${picked[wrongAt]}, then ${q.answer[wrongAt]}`} small busy={making === 'compare'} onPress={() => play('compare', compareSound(q, picked[wrongAt], wrongAt))} /> : null}
            </>
          ) : (
            <>
              <Button title="Hear the key again" small busy={making === 'key'} disabled={!heard} onPress={() => play('key', keySound(q))} />
              <Button title="Bass only" small busy={making === 'bass'} disabled={!heard} onPress={() => play('bass', bassSound(q))} />
            </>
          )}
        </View>
      </View>
      {!checked ? (
        <View style={{ gap: space.md }}>
          <View style={{ flexDirection: 'row' }}>
            <Button title="Delete" small icon="delete.left" disabled={!picked.length} onPress={() => setPicked(picked.slice(0, -1))} />
          </View>
          <Body soft style={{ fontSize: size.small }}>{lineRule(inversions)}</Body>
        </View>
      ) : (
        <>
          <Button title="Next line" kind="primary" onPress={next} />
          <Body soft style={{ fontSize: size.small, textAlign: 'center' }}>
            Lines come from your songs that have a key and chords. The song is named after you check, so it doesn't give the answer away.
          </Body>
        </>
      )}
      {error ? <Notice text={error} /> : null}
    </View>
  );
}
