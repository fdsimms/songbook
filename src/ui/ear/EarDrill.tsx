import React, { useRef, useState } from 'react';
import { View } from 'react-native';
import {
  answerSound,
  askedSound,
  compareSound,
  firstWrong,
  grade,
  keyName,
  keySound,
  makeQuestion,
  mixUpText,
  nextKey,
  placeSound,
  questionSound,
  resolutionSound,
  resolutionText,
  stepSound,
  stepsOf,
  type EarMode,
  type EarProgress,
  type Question,
} from '../../core/ear';
import { answerNote, numberName } from '../../core/earNumbers';
import { Body, Button, Notice } from '../kit';
import { radius, size, space, useColors, weight } from '../theme';
import { EarHint, NumbersHelp } from './NumbersHelp';
import { DrillHead, PlayButton, Slots, slotsOf, StepCard, TapToHear, type HeadWords } from './parts';
import { HomeBall, Stairs, type StairMark } from './Stairs';
import { useEarSound } from './useEarSound';

const longest = (texts: readonly string[]) => texts.reduce((a, b) => (b.length > a.length ? b : a), '');

/** Questions in one key before moving to another. */
const PER_KEY = 10;

/**
 * Notes or chords by ear (src/core/ear.ts): the key is set, then a note or chord (or a few) plays, and
 * the answer is picked on a staircase of the key (Stairs.tsx). After it's checked, any step plays when it's tapped, the
 * right one can be heard after the key and against the one picked, and a note walking home to 1 with a ball hopping down
 * (or up) the stairs.
 */
export function EarDrill({ mode, progress, onAnswer, onSteps }: { mode: EarMode; progress: EarProgress; onAnswer: (mode: EarMode, step: number, right: boolean) => boolean; onSteps: () => void }) {
  const c = useColors();
  const key = useRef<{ tonic: number; asked: number }>({ tonic: nextKey(Math.random, null), asked: 0 });
  /** What the last questions asked, so every answer on the step gets played (`makeQuestion`). */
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
  const { play, sounding, lit, error } = useEarSound<'question' | 'home' | 'other'>();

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
    play('question', questionSound(made));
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
  // The key is the question until it's answered, so nothing that names it shows.
  const keyHidden = step.context === 'song' && !checked;
  const inKey = keyName(q.tonic, q.scale);
  const keyLine = keyHidden ? 'Find 1 from the chords' : `In the key of ${inKey}`;
  const help = keyHidden ? null : <NumbersHelp mode={mode} tonic={q.tonic} scale={q.scale} />;

  const lastNote = q.answer[q.answer.length - 1];
  const words = (label: string, wrong: string | null): HeadWords => ({
    over: `In ${inKey}, ${label} is ${numberName(mode, label, q.tonic, q.scale)}`,
    title: wrong === null ? "That's right." : `That was ${label}. You picked ${wrong}.`,
    under: mode === 'notes' ? resolutionText(label, q.scale) : answerNote(q.scale, label),
  });
  // The longest of each over every answer the step has, never this one's: a head made to fit the answer would give it away.
  const every = many ? [] : step.choices.map((label) => words(label, longest(step.choices)));
  const room = many ? undefined : { over: longest(every.map((w) => w.over)), title: longest(every.map((w) => w.title)), under: longest(every.map((w) => w.under ?? '')) };
  // Of several, the staircase shows the last note, the one that walks home; which were right is in the row over it.
  const marks: Record<string, StairMark> | undefined = !checked ? undefined : many ? (mode === 'notes' ? { [lastNote]: 'right' } : {}) : { ...(wrongAt >= 0 ? { [picked[0]]: 'wrong' as const } : {}), [q.answer[0]]: 'right' };
  const mixUp = mode === 'chords' && wrongAt >= 0 ? mixUpText(q.answer[wrongAt], picked[wrongAt]) : null;

  return (
    <View style={{ gap: space.lg }}>
      <EarHint mode={mode} step={q.step} tonic={q.tonic} />
      <View style={{ backgroundColor: c.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: c.border, padding: space.lg, gap: space.md }}>
        {!checked ? (
          <DrillHead
            play={<PlayButton sounding={sounding?.name === 'question'} label={heard ? `Hear the ${what} again` : `Hear the key, then the ${what}`} onPress={() => (heard ? play('question', askedSound(q)) : (setHeard(true), play('question', questionSound(q))))} />}
            over={keyLine}
            mark={help}
            title={ask}
            room={room}
          />
        ) : (
          <DrillHead
            answer={many ? undefined : q.answer[0]}
            {...(many ? { over: keyLine, title: `${rights} of ${q.answer.length} right`, under: mode === 'notes' ? resolutionText(lastNote, q.scale) : undefined } : words(q.answer[0], wrongAt < 0 ? null : picked[0]))}
            mark={help}
            room={room}
          />
        )}
        {many ? <Slots slots={slotsOf(q.answer, picked, checked)} keepRoom onHear={checked ? (i, label) => play('other', placeSound(q, i, label)) : undefined} lit={lit} /> : null}
        <Stairs mode={mode} scale={q.scale} choices={step.choices} snug={many && mode === 'chords'} onPick={pick} ready={heard} answered={marks && { marks, onHear: (s) => play('other', stepSound(q, s)), lit }}>
          {(width) => (checked && mode === 'notes' ? <HomeBall scale={q.scale} choices={step.choices} label={lastNote} width={width} walk={sounding?.name === 'home' ? sounding.n : null} /> : null)}
        </Stairs>
        {checked ? <TapToHear what={mode === 'notes' ? 'note' : 'chord'} /> : null}
        {mixUp ? <Body soft style={{ fontSize: size.small }}>{mixUp}</Body> : null}
        {movedTo !== null && steps[movedTo] ? (
          <Body style={{ fontWeight: weight.semibold }}>
            You've moved on to step {movedTo + 1}: {steps[movedTo].title}.
          </Body>
        ) : null}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: space.sm }}>
          {!checked ? <Button title="Hear the key again" small onPress={() => play('other', keySound(q))} disabled={!heard} /> : null}
          {/* One chord got wrong is heard on its own in the comparison, so hearing it after the key takes this one's place. */}
          {checked && (many || (mode === 'chords' && wrongAt < 0)) ? <Button title="Hear it again" small onPress={() => play('other', answerSound(q, false))} /> : null}
          {wrongAt >= 0 ? <Button title={`Hear the key, then ${many ? `the ${what}` : q.answer[0]}`} small onPress={() => play('other', answerSound(q, true))} /> : null}
          {checked && mode === 'notes' && lastNote !== '1' ? <Button title={`Hear ${lastNote} go home`} small onPress={() => play('home', resolutionSound(q))} /> : null}
          {wrongAt >= 0 ? <Button title={`Hear ${picked[wrongAt]}, then ${q.answer[wrongAt]}`} small onPress={() => play('other', compareSound(q, picked[wrongAt], wrongAt))} /> : null}
        </View>
      </View>
      {many && !checked ? (
        <View style={{ flexDirection: 'row' }}>
          <Button title="Delete" small icon="delete.left" disabled={!picked.length} onPress={() => setPicked(picked.slice(0, -1))} />
        </View>
      ) : null}
      {checked ? <Button title={mode === 'notes' ? (many ? 'Next notes' : 'Next note') : many ? 'Next chords' : 'Next chord'} kind="primary" onPress={next} /> : null}
      {error ? <Notice text={error} /> : null}
      <StepCard mode={mode} progress={progress} step={progress.steps[mode].step} onPress={onSteps} />
    </View>
  );
}
