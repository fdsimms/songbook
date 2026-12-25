import { beatSeconds } from './grid';
import { fadesOf, formatMillis, setFade, slipClip, trimEnd, trimStart } from './timeline';
import type { Clip, Song } from './types';

/**
 * A clip's exact times in its panel: one step for all of them (`timeSteps`), and a row for each with its value and
 * what − and + do to it. Starts at isn't here, since moving a clip is also the lines' and its neighbors' business
 * (`moveClips`).
 */

/** The steps − and + can take, the smallest first: a beat only with a tempo. */
export function timeSteps(song: Pick<Song, 'bpm'>): { value: string; label: string; seconds: number }[] {
  const beat = beatSeconds(song);
  return [
    { value: '1ms', label: '1 ms', seconds: 0.001 },
    { value: '10ms', label: '10 ms', seconds: 0.01 },
    { value: '100ms', label: '0.1 s', seconds: 0.1 },
    ...(beat > 0 ? [{ value: 'beat', label: '1 beat', seconds: beat }] : []),
  ];
}

export type ClipTime = 'front' | 'back' | 'inside' | 'fadeIn' | 'fadeOut';

const seconds = (s: number) => `${Math.max(0, s).toFixed(3)} s`;

/** What a clip's row shows. `duration` is how far its recording goes, or a Drums or Keys clip's sound (`playedOf`). */
export function clipTimeLabel(clip: Clip, duration: number, time: ClipTime): string {
  if (time === 'front') return `${seconds(clip.offset)} trimmed`;
  if (time === 'back') return `${seconds(duration - clip.offset - clip.length)} trimmed`;
  if (time === 'inside') return `From ${formatMillis(clip.offset)}`;
  const fade = fadesOf(clip)[time];
  return fade > 0 ? seconds(fade) : 'None';
}

/**
 * The clip after − (`by` below zero) or + on a row. + moves an edge later, as dragging it to the right does, starts
 * the sound inside further into the recording, and makes a fade longer.
 */
export function clipTimeStepped(clip: Clip, duration: number, time: ClipTime, by: number): Clip {
  if (time === 'front') return trimStart(clip, by);
  if (time === 'back') return trimEnd(clip, { duration }, by);
  if (time === 'inside') return slipClip(clip, { duration }, -by);
  const edge = time === 'fadeIn' ? 'in' : 'out';
  return setFade(clip, edge, fadesOf(clip)[time] + by);
}
