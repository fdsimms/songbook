import React, { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import {
  askedSound,
  compareSound,
  firstWrong,
  grade,
  keyName,
  keySound,
  makeQuestion,
  mixUpText,
  nextKey,
  questionSound,
  resolutionSound,
  resolutionText,
  stepsOf,
  type EarMode,
  type EarProgress,
  type Question,
  type Sound,
} from '../../core/ear';
import { prettyAccidentals } from '../../core/chords';
import { failureText } from '../../core/failure';
import { playSound, stopSound } from '../../state/earAudio';
import { Body, Button } from '../kit';
import { radius, size, space, useColors, weight } from '../theme';
import { Pad, PlayButton, Slots, StepCard, spoken, type PadMark, type Slot } from './parts';

/** Questions in one key before moving to another. */
const PER_KEY = 10;

/** Buttons per row for a step's answers, so they come out in even rows. */
function columnsFor(n: number): number {
  return n <= 4 ? n : n === 6 ? 3 : n === 10 ? 5 : 4;
}

/**
 * Notes or chords by ear (src/core/ear.ts): the key is set, then a note or chord (or a few) plays, and
 * the answer is picked from the step's buttons. After it's checked, the right one can be heard against
 * the one picked, and a note walking home to 1.
 */
export function EarDrill({ mode, progress, onAnswer, onSteps }: { mode: EarMode; progress: EarProgress; onAnswer: (mode: EarMode, step: number, right: boolean) => boolean; onSteps: () => void }) {
  const c = useColors();
  const key = useRef<{ tonic: number; asked: number }>({ tonic: nextKey(Math.random, null), asked: 0 });
  /** What the last questions asked, so every button on the step gets played (`makeQuestion`). */
  const recent = useRef<string[]>([]);
  const [q, setQ] = useState<Question>(() => {
    const first = makeQuestion(mode, progress.steps[mode].step, key.current.tonic, Math.random, [], []);
    recent.current = [...first.answer];
    return first;
  });
  const [picked, setPicked] = useState<string[]>([]);
  const [checked, setChecked] = useState(false);
  /** The question an answer has been counted for. */
  const answered = useRef<unknown>(null);
  const [heard, setHeard] = useState(false);
  const [movedTo, setMovedTo] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => () => void stopSound(), []);

  function play(s: Sound) {
    setError(null);
    playSound(s).catch((e: unknown) => setError(failureText("Couldn't play the sound.", e)));
  }

  function next() {
    const k = key.current;
    k.asked++;
    if (k.asked >= PER_KEY) {
      k.tonic = nextKey(Math.random, k.tonic);
      k.asked = 0;
    }
    const made = makeQuestion(mode, progress.steps[mode].step, k.tonic, Math.random, q.answer, recent.current);
    recent.current = [...recent.current, ...made.answer].slice(-24);
    setQ(made);
    setPicked([]);
    setChecked(false);
    setMovedTo(null);
    setHeard(true);
    play(questionSound(made));
  }

  function pick(label: string) {
    // The ref as well as the state: a second tap can land before the screen has drawn the first as
    // checked, and it would count as a second answer.
    if (checked || answered.current === q) return;
    const now = [...picked, label];
    setPicked(now);
    if (now.length < q.answer.length) return;
    answered.current = q;
    setChecked(true);
    if (onAnswer(mode, q.step, grade(q.answer, now).every(Boolean))) setMovedTo(q.step + 1);
  }

  const steps = stepsOf(mode);
  const step = steps[q.step];
  const many = q.answer.length > 1;
  const wrongAt = checked ? firstWrong(q.answer, picked) : -1;
  const rights = checked ? grade(q.answer, picked).filter(Boolean).length : 0;
  const what = mode === 'notes' ? (many ? 'notes' : 'note') : many ? 'chords' : 'chord';
  const ask = mode === 'notes' ? (many ? 'Which steps of the scale are these notes?' : 'Which step of the scale is this note?') : many ? 'Which chords are these?' : 'Which chord is this?';
  const keyLine = step.context === 'song' && !checked ? 'Find 1 from the chords' : `In the key of ${prettyAccidentals(keyName(q.tonic, q.scale))}`;

  const slots: Slot[] = q.answer.map((a, i) =>
    checked ? (picked[i] === a ? { kind: 'right', label: a } : { kind: 'wrong', label: a, picked: picked[i] }) : i < picked.length ? { kind: 'filled', label: picked[i] } : i === picked.length ? { kind: 'next' } : { kind: 'empty' },
  );
  const marks: Record<string, PadMark> | undefined = !checked ? undefined : many ? {} : { [q.answer[0]]: 'right', ...(picked[0] !== q.answer[0] ? { [picked[0]]: 'wrong' as const } : {}) };
  const lastNote = q.answer[q.answer.length - 1];

  return (
    <View style={{ gap: space.lg }}>
      <View style={{ backgroundColor: c.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: c.border, padding: space.lg, alignItems: 'center', gap: space.md }}>
        <Text style={{ color: c.inkSoft, fontSize: size.small }}>{keyLine}</Text>
        {!checked ? (
          <>
            <PlayButton label={heard ? `Hear the ${what} again` : `Hear the key, then the ${what}`} onPress={() => (heard ? play(askedSound(q)) : (setHeard(true), play(questionSound(q))))} />
            <Text style={{ color: c.ink, fontSize: size.heading, fontWeight: weight.semibold, textAlign: 'center' }}>{ask}</Text>
            {many ? <Slots slots={slots} /> : null}
            <Button title="Hear the key again" small onPress={() => play(keySound(q))} disabled={!heard} />
          </>
        ) : (
          <>
            {many ? (
              <>
                <Text style={{ color: c.ink, fontSize: size.heading, fontWeight: weight.semibold }}>
                  {rights} of {q.answer.length} right
                </Text>
                <Slots slots={slots} />
              </>
            ) : (
              <>
                <Text style={{ color: c.accent, fontSize: 56, fontWeight: weight.bold, lineHeight: 64 }} accessibilityLabel={spoken(q.answer[0])}>
                  {q.answer[0]}
                </Text>
                <Text style={{ color: c.ink, fontSize: size.heading, fontWeight: weight.semibold, textAlign: 'center' }}>
                  {wrongAt < 0 ? "That's right." : `That was ${q.answer[0]}. You picked ${picked[0]}.`}
                </Text>
              </>
            )}
            {mode === 'notes' ? <Body soft style={{ textAlign: 'center', fontSize: size.small }}>{resolutionText(lastNote, q.scale)}</Body> : null}
            {mode === 'chords' && wrongAt >= 0 && mixUpText(q.answer[wrongAt], picked[wrongAt]) ? (
              <Body soft style={{ textAlign: 'center', fontSize: size.small }}>{mixUpText(q.answer[wrongAt], picked[wrongAt])}</Body>
            ) : null}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: space.sm }}>
              {many || mode === 'chords' ? <Button title="Hear it again" small onPress={() => play(askedSound(q))} /> : null}
              {mode === 'notes' && lastNote !== '1' ? <Button title={`Hear ${lastNote} go home`} small onPress={() => play(resolutionSound(q))} /> : null}
              {wrongAt >= 0 ? <Button title={`Hear ${picked[wrongAt]}, then ${q.answer[wrongAt]}`} small onPress={() => play(compareSound(q, picked[wrongAt], wrongAt))} /> : null}
            </View>
            {movedTo !== null && steps[movedTo] ? (
              <Body style={{ textAlign: 'center', fontWeight: weight.semibold }}>
                You've moved on to step {movedTo + 1}: {steps[movedTo].title}.
              </Body>
            ) : null}
          </>
        )}
      </View>
      <Pad choices={step.choices} columns={columnsFor(step.choices.length)} onPick={pick} marks={marks} disabled={checked || !heard} big={mode === 'notes'} />
      {many && !checked && picked.length ? (
        <View style={{ flexDirection: 'row' }}>
          <Button title="Delete" small icon="delete.left" onPress={() => setPicked(picked.slice(0, -1))} />
        </View>
      ) : null}
      {checked ? <Button title={mode === 'notes' ? (many ? 'Next notes' : 'Next note') : many ? 'Next chords' : 'Next chord'} kind="primary" onPress={next} /> : null}
      {error ? <Body soft>{error}</Body> : null}
      <StepCard mode={mode} progress={progress} step={progress.steps[mode].step} onPress={onSteps} />
    </View>
  );
}
