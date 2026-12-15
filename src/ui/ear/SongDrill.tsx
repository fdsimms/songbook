import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import {
  askedSound,
  bassSound,
  compareSound,
  earChordNumber,
  firstWrong,
  grade,
  keyName,
  keySound,
  mixUpText,
  phraseQuestion,
  questionSound,
  songChoices,
  songPhrases,
  type SongPhrase,
  type Sound,
} from '../../core/ear';
import { prettyAccidentals } from '../../core/chords';
import { failureText } from '../../core/failure';
import { useApp } from '../../state/AppState';
import { playSound, stopSound } from '../../state/earAudio';
import { Body, Button, Empty, Label } from '../kit';
import { ChordSheet } from '../song/ChordSheet';
import { radius, size, space, useColors, weight } from '../theme';
import { Pad, PlayButton, Slots, type Slot } from './parts';

/** Every line to name from the songs, in a random order. */
function useSongPhrases(): SongPhrase[] | null {
  const { storage, songs } = useApp();
  const [phrases, setPhrases] = useState<SongPhrase[] | null>(null);
  useEffect(() => {
    if (!storage) return;
    let gone = false;
    void (async () => {
      const out: SongPhrase[] = [];
      for (const summary of songs) {
        try {
          const song = await storage.library.loadSong(summary.id);
          if (song) out.push(...songPhrases(song));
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
  }, [storage]);
  return phrases;
}

/**
 * Naming the chords of a line from one of the songs (src/core/ear.ts `songPhrases`), played on the synth
 * in the song's key. The song is named only once the answer is checked.
 */
export function SongDrill() {
  const c = useColors();
  const phrases = useSongPhrases();
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<string[]>([]);
  const [checked, setChecked] = useState(false);
  const [heard, setHeard] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => () => void stopSound(), []);

  if (!phrases) return <ActivityIndicator style={{ marginTop: space.xxl }} />;
  if (!phrases.length) {
    return (
      <Empty
        icon="music.note"
        fallback="♪"
        title="No lines to name yet"
        body="Lines come from your songs that have a key and chords. Set a song's key in its details, and write chords in its lyrics in brackets, e.g. [G]."
      />
    );
  }

  const phrase = phrases[index % phrases.length];
  const q = phraseQuestion(phrase);
  const choices = songChoices(phrase);
  const wrongAt = checked ? firstWrong(q.answer, picked) : -1;
  const rights = checked ? grade(q.answer, picked).filter(Boolean).length : 0;

  function play(s: Sound) {
    setError(null);
    playSound(s).catch((e: unknown) => setError(failureText("Couldn't play the sound.", e)));
  }

  function pick(label: string) {
    if (checked) return;
    const now = [...picked, label];
    setPicked(now);
    if (now.length >= q.answer.length) setChecked(true);
  }

  function next() {
    const n = index + 1;
    setIndex(n);
    setPicked([]);
    setChecked(false);
    setHeard(true);
    play(questionSound(phraseQuestion(phrases![n % phrases!.length])));
  }

  const slots: Slot[] = q.answer.map((a, i) =>
    checked ? (picked[i] === a ? { kind: 'right', label: a } : { kind: 'wrong', label: a, picked: picked[i] }) : i < picked.length ? { kind: 'filled', label: picked[i] } : i === picked.length ? { kind: 'next' } : { kind: 'empty' },
  );
  const mixUp = wrongAt >= 0 ? mixUpText(q.answer[wrongAt], picked[wrongAt]) : null;

  return (
    <View style={{ gap: space.lg }}>
      <View style={{ backgroundColor: c.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: c.border, padding: space.lg, gap: space.md }}>
        {!checked ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
            <PlayButton diameter={56} label={heard ? 'Hear the chords again' : 'Hear the key, then the chords'} onPress={() => (heard ? play(askedSound(q)) : (setHeard(true), play(questionSound(q))))} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ color: c.ink, fontSize: size.body, fontWeight: weight.semibold }}>A line from one of your songs</Text>
              <Text style={{ color: c.inkSoft, fontSize: size.small }}>In the key of {prettyAccidentals(keyName(phrase.tonic, phrase.scale))}</Text>
              <Text style={{ color: c.inkSoft, fontSize: size.small }}>{q.answer.length} chords</Text>
            </View>
          </View>
        ) : (
          <View style={{ gap: 2 }}>
            <Text style={{ color: c.ink, fontSize: size.heading, fontWeight: weight.semibold }}>
              {rights} of {q.answer.length} right
            </Text>
            <Text style={{ color: c.inkSoft, fontSize: size.small }}>{phrase.title}</Text>
            {phrase.section ? <Text style={{ color: c.inkSoft, fontSize: size.small }}>{phrase.section}</Text> : null}
          </View>
        )}
        <Slots slots={slots} />
        {checked ? (
          <>
            <ChordSheet lyrics={phrase.lines.join('\n')} chordText={(chord) => earChordNumber(chord, phrase.tonic) ?? chord} />
            {mixUp ? <Body soft style={{ fontSize: size.small }}>{mixUp}</Body> : null}
          </>
        ) : null}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          {checked ? (
            <>
              <Button title="Hear it again" small onPress={() => play(askedSound(q))} />
              {wrongAt >= 0 ? <Button title={`Hear ${picked[wrongAt]}, then ${q.answer[wrongAt]}`} small onPress={() => play(compareSound(q, picked[wrongAt], wrongAt))} /> : null}
            </>
          ) : (
            <>
              <Button title="Hear the key again" small disabled={!heard} onPress={() => play(keySound(q))} />
              <Button title="Bass only" small disabled={!heard} onPress={() => play(bassSound(q))} />
            </>
          )}
        </View>
      </View>
      {!checked ? (
        <View style={{ gap: space.sm }}>
          <Label>In the key</Label>
          <Pad choices={choices.inKey} columns={choices.inKey.length === 7 ? 4 : 3} onPick={pick} disabled={!heard} />
          <Label style={{ marginTop: space.xs }}>Outside the key</Label>
          <Pad choices={choices.outside} columns={choices.outside.length > 4 ? 5 : 4} onPick={pick} disabled={!heard} />
          {picked.length ? (
            <View style={{ flexDirection: 'row' }}>
              <Button title="Delete" small icon="delete.left" onPress={() => setPicked(picked.slice(0, -1))} />
            </View>
          ) : null}
          <Body soft style={{ fontSize: size.small }}>Only the root and major or minor count. A 7, a sus or a bass note is left out.</Body>
        </View>
      ) : (
        <>
          <Button title="Next line" kind="primary" onPress={next} />
          <Body soft style={{ fontSize: size.small, textAlign: 'center' }}>
            Lines come from your songs that have a key and chords. The song is named after you check, so it doesn't give the answer away.
          </Body>
        </>
      )}
      {error ? <Body soft>{error}</Body> : null}
    </View>
  );
}
