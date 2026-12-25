import React, { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import {
  answerSound,
  askedSound,
  compareSound,
  doneSound,
  doneText,
  firstWrong,
  grade,
  keyName,
  keySound,
  makeQuestion,
  mixUpText,
  nextKey,
  placeSound,
  questionSound,
  RECENT_ASKED,
  resolutionSound,
  resolutionText,
  rightsInRow,
  rightText,
  stepSound,
  stepsOf,
  type EarMode,
  type EarProgress,
  type Finished,
  type Question,
} from '../../core/ear';
import { BEFORE_DONE } from '../../core/earCheer';
import { answersReached, answerWords, headRoom } from '../../core/earNumbers';
import { prepareSound } from '../../state/earAudio';
import { useAnnounced } from '../announce';
import { Body, Button, Notice, SMALL_BUTTON, success } from '../kit';
import { radius, size, space, useColors } from '../theme';
import { EarHint, NumbersHelp } from './NumbersHelp';
import { DrillHead, PlayButton, Slots, slotsOf, StepCard, TapToHear } from './parts';
import { HomeBall, Stairs, type StairMark } from './Stairs';
import { NextStep, StepDoneStairs } from './StepDone';
import { useEarSound } from './useEarSound';

/** Questions in one key before moving to another. */
const PER_KEY = 10;

/**
 * Notes or chords by ear (src/core/ear.ts): the key is set, then a note or chord (or a few) plays, and
 * the answer is picked on a staircase of the key (Stairs.tsx). After it's checked, any step plays when it's tapped, the
 * right one can be heard after the key and against the one picked, and a note walking home to 1 with a ball hopping down
 * (or up) the stairs.
 *
 * A right answer ripples along the stairs. When an answer finishes the step, the card then turns into the steps
 * themselves (StepDone.tsx) until the next one is started: by itself once the ripple is over, or, when that answer was one
 * of the wrong ones a step allows, after Next, so what was wrong with it can be read and heard first.
 */
export function EarDrill({ mode, progress, onAnswer, onSteps }: { mode: EarMode; progress: EarProgress; onAnswer: (mode: EarMode, step: number, right: boolean) => Finished | null; onSteps: () => void }) {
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
  /** The step this answer finished, and whether that's being celebrated yet. */
  const [finished, setFinished] = useState<Finished | null>(null);
  const [celebrating, setCelebrating] = useState(false);
  /** How tall the card was with the answer in it, which it keeps for the celebration so nothing under it moves. */
  const cardHeight = useRef(0);
  const { play, sounding, lit, making, error } = useEarSound<'question' | 'home' | 'key' | 'again' | 'after key' | 'compare' | 'part' | 'done'>();

  function next() {
    const k = key.current;
    k.asked++;
    if (k.asked >= PER_KEY) {
      k.tonic = nextKey(Math.random, k.tonic);
      k.asked = 0;
    }
    const made = makeQuestion(mode, progress.steps[mode].step, k.tonic, Math.random, q.answer, recent.current);
    recent.current = [...recent.current, ...made.answer].slice(-RECENT_ASKED);
    setQ(made);
    setPicked([]);
    setChecked(false);
    setFinished(null);
    setCelebrating(false);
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
    const allRight = firstWrong(q.answer, now) < 0;
    if (allRight) success();
    const done = onAnswer(mode, q.step, allRight);
    if (!done) return;
    setFinished(done);
    prepareSound(doneSound(q));
  }

  function celebrate() {
    setCelebrating(true);
    success();
    play('done', doneSound(q));
  }

  const steps = stepsOf(mode);
  const right = checked && firstWrong(q.answer, picked) < 0;
  useEffect(() => {
    if (!finished || celebrating || !right) return;
    const timer = setTimeout(celebrate, BEFORE_DONE * 1000);
    return () => clearTimeout(timer);
  }, [finished, celebrating, right]);
  const after = finished ? steps[finished.step + 1] : undefined;
  useAnnounced(celebrating && finished ? `${doneText(mode, finished.step)}${after ? ` Step ${finished.step + 2}: ${after.title}.` : ''}` : null);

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
  const help = keyHidden ? null : <NumbersHelp mode={mode} tonic={q.tonic} scale={q.scale} asked={answersReached(mode, q.step)} />;

  const lastNote = q.answer[q.answer.length - 1];
  const cheer = rightText(rightsInRow(progress, mode), q.answer.length);
  const inThisKey = { mode, tonic: q.tonic, scale: q.scale };
  const room = many ? undefined : headRoom(inThisKey, step.choices);
  // Of several, the staircase shows the last note, the one that walks home; which were right is in the row over it.
  const marks: Record<string, StairMark> | undefined = !checked ? undefined : many ? (mode === 'notes' ? { [lastNote]: 'right' } : {}) : { ...(wrongAt >= 0 ? { [picked[0]]: 'wrong' as const } : {}), [q.answer[0]]: 'right' };
  const mixUp = mode === 'chords' && wrongAt >= 0 ? mixUpText(q.answer[wrongAt], picked[wrongAt]) : null;

  // Not in the moment between a right answer and the step's celebration, when a tap meant for Next would start the next step instead.
  const canGoOn = checked && !(finished && right && !celebrating);
  const goOn = celebrating && finished ? (after ? `Start step ${finished.step + 2}` : 'Keep practicing') : mode === 'notes' ? (many ? 'Next notes' : 'Next note') : many ? 'Next chords' : 'Next chord';

  return (
    <View style={{ gap: space.lg }}>
      <EarHint mode={mode} step={q.step} tonic={q.tonic} />
      <View
        onLayout={(e) => {
          if (!celebrating) cardHeight.current = e.nativeEvent.layout.height;
        }}
        style={{ backgroundColor: c.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: c.border, padding: space.lg, gap: celebrating ? space.sm : space.md, minHeight: celebrating ? cardHeight.current : undefined, justifyContent: 'space-between' }}
      >
        {celebrating && finished ? (
          <DrillHead tile={{ done: finished.step }} over={steps[finished.step].title} title={doneText(mode, finished.step)} mark={null} />
        ) : !checked ? (
          <DrillHead
            play={<PlayButton sounding={sounding?.name === 'question'} making={making === 'question'} label={heard ? `Hear the ${what} again` : `Hear the key, then the ${what}`} onPress={() => (heard ? play('question', askedSound(q)) : (setHeard(true), play('question', questionSound(q))))} />}
            over={keyLine}
            mark={help}
            title={ask}
            room={room}
          />
        ) : (
          <DrillHead
            tile={many ? undefined : { label: q.answer[0], right }}
            {...(many ? { over: keyLine, title: right ? cheer : `${rights} of ${q.answer.length} right`, under: mode === 'notes' ? resolutionText(lastNote, q.scale) : undefined } : answerWords(inThisKey, q.answer[0], right ? null : picked[0], cheer))}
            mark={help}
            room={room}
          />
        )}
        {celebrating && finished ? (
          <>
            <StepDoneStairs mode={mode} done={finished.step} />
            <NextStep mode={mode} done={finished.step} />
          </>
        ) : (
          <>
            {many ? <Slots slots={slotsOf(q.answer, picked, checked)} keepRoom cheer={right} onHear={checked ? (i, label) => play('part', placeSound(q, i, label)) : undefined} lit={lit} /> : null}
            <Stairs mode={mode} scale={q.scale} choices={step.choices} snug={many && mode === 'chords'} onPick={pick} ready={heard} answered={marks && { marks, onHear: (s) => play('part', stepSound(q, s)), lit }} cheer={right ? lastNote : undefined}>
              {(width, clock) => (checked && mode === 'notes' ? <HomeBall scale={q.scale} choices={step.choices} label={lastNote} width={width} walk={sounding?.name === 'home' ? sounding.n : null} clock={clock} /> : null)}
            </Stairs>
            <TapToHear what={mode === 'notes' ? 'note' : 'chord'} shown={checked} />
            {mixUp ? <Body soft style={{ fontSize: size.small }}>{mixUp}</Body> : null}
            {/* As tall with nothing in it, after a 1, which has no way home to hear. */}
            <View style={{ minHeight: SMALL_BUTTON, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: space.sm }}>
              {!checked ? <Button title="Hear the key again" small busy={making === 'key'} onPress={() => play('key', keySound(q))} disabled={!heard} /> : null}
              {/* One chord got wrong is heard on its own in the comparison, so hearing it after the key takes this one's place. */}
              {checked && (many || (mode === 'chords' && wrongAt < 0)) ? <Button title="Hear it again" small busy={making === 'again'} onPress={() => play('again', answerSound(q, false))} /> : null}
              {wrongAt >= 0 ? <Button title={`Hear the key, then ${many ? `the ${what}` : q.answer[0]}`} small busy={making === 'after key'} onPress={() => play('after key', answerSound(q, true))} /> : null}
              {checked && mode === 'notes' && lastNote !== '1' ? <Button title={`Hear ${lastNote} go home`} small busy={making === 'home'} onPress={() => play('home', resolutionSound(q))} /> : null}
              {wrongAt >= 0 ? <Button title={`Hear ${picked[wrongAt]}, then ${q.answer[wrongAt]}`} small busy={making === 'compare'} onPress={() => play('compare', compareSound(q, picked[wrongAt], wrongAt))} /> : null}
            </View>
          </>
        )}
      </View>
      {/* Next keeps its place while there's nothing to go on to, so the latest answers under it don't move as one is given. */}
      <View>
        <View style={{ opacity: canGoOn ? 1 : 0 }} pointerEvents={canGoOn ? 'auto' : 'none'} accessibilityElementsHidden={!canGoOn} importantForAccessibility={canGoOn ? 'auto' : 'no-hide-descendants'}>
          <Button title={goOn} kind="primary" disabled={!canGoOn} onPress={finished && !celebrating ? celebrate : next} />
        </View>
        {many && !checked ? (
          <View style={{ position: 'absolute', top: 0, left: 0, bottom: 0, justifyContent: 'center' }}>
            <Button title="Delete" small icon="delete.left" disabled={!picked.length} onPress={() => setPicked(picked.slice(0, -1))} />
          </View>
        ) : null}
      </View>
      {error ? <Notice text={error} /> : null}
      <StepCard mode={mode} progress={progress} finished={finished} fresh={right} colored={celebrating} onPress={onSteps} />
    </View>
  );
}
