import type { Segment } from './loop';
import type { OutputKind } from './output';
import type { Clip, Song, Take, Track } from './types';
import { isSilenced } from './volume';

/**
 * A recording made over the iPhone's speaker, where the microphone hears the song as well as the singer: when the
 * song is taken out of it after Stop (src/core/songRemoval.ts), and how the version without it takes the recording's
 * place. The recording itself is never changed. It stays in Takes beside the version without the song, and Undo puts it back on the track.
 */

/** What played while a recording was made: the song (its clicks with it), or only the metronome's clicks. */
export type PlayedUnder = 'song' | 'click';

/** What the engine plays, in its run's time (src/state/engineLoad.ts `EngineRun`). */
interface Plays {
  schedule: readonly { trackId: string }[];
  segments: readonly Pick<Segment, 'clip' | 'at' | 'length'>[];
  clicks: readonly { time: number }[];
}

/**
 * What of `plays` is heard from `from` on, where the recording starts being kept: a count-in alone is cut off it, so it
 * counts for nothing. `onto` is a track that falls silent under the recording, for one that starts while the song plays.
 */
export function playedUnder(plays: Plays, tracks: readonly Track[], from: number, onto: string | null = null): PlayedUnder | null {
  const heard = new Set(tracks.filter((t) => t.id !== onto && !isSilenced(t, tracks)).map((t) => t.id));
  if (plays.segments.some((s) => s.at + s.length > from && heard.has(plays.schedule[s.clip]?.trackId ?? ''))) return 'song';
  return plays.clicks.some((c) => c.time >= from - 1e-6) ? 'click' : null;
}

/** Whether what plays is kept beside the recording, to take out of it after: only on the speaker, as headphones keep the song from the microphone. */
export function keepsPlayed(setting: boolean, output: OutputKind, under: PlayedUnder | null): boolean {
  return setting && output === 'speaker' && under !== null;
}

/** How loud what was taken out has to be against the recording for the version without it to be worth having (34 dB under it). */
const LEAST_TAKEN = 0.02;

/** Whether what was taken out of a recording made a difference, and isn't a mistake: more than was there can't have been the song. */
export function worthKeeping(made: { recording: number; taken: number }): boolean {
  return made.taken > 0 && made.taken >= made.recording * LEAST_TAKEN && made.taken <= made.recording * 1.1;
}

const NAME = { song: 'song taken out', click: 'click taken out' } as const;

export function withoutSongName(source: Pick<Take, 'name'>, under: PlayedUnder): string {
  return `${source.name}, ${NAME[under]}`;
}

/** Whether a take is one of these versions by its name, so `nextTakeName` counts the recording it was made from once. */
export function isWithoutSong(take: Pick<Take, 'name'>): boolean {
  return Object.values(NAME).some((n) => take.name.endsWith(`, ${n}`));
}

export function withoutSongNote(source: Pick<Take, 'name'>, under: PlayedUnder): string {
  return `Made from ${source.name}, with the ${under} the microphone heard from the speaker taken out.`;
}

/** What the message after it says. */
export function takenOutText(names: readonly string[], under: PlayedUnder): string {
  return `The ${under} was taken out of ${names.length === 1 ? names[0] : `${names.length} takes`}.`;
}

export function couldntTakeOutText(names: readonly string[], under: PlayedUnder): string {
  return `Couldn't take the ${under} out of ${names.length === 1 ? names[0] : `${names.length} takes`}. The recording is as the microphone heard it.`;
}

/** Two takes as long as each other, one to play in place of the other. */
export interface Swap {
  from: string;
  to: string;
}

/**
 * The version without the song as a take, from the file `made` it was written to, playing turned up by `db`. It lines up
 * with `source` sample for sample, so it has its marks. A pass of a loop is a pass of `loopId`, so the passes stay
 * together as ones to choose between.
 */
export function withoutSong(made: Take, source: Take, under: PlayedUnder, loopId: string, db: number | undefined): Take {
  const { db: _db, ...take } = made;
  return {
    ...take,
    name: withoutSongName(source, under),
    note: withoutSongNote(source, under),
    ...(source.loop ? { loop: { ...source.loop, id: loopId } } : {}),
    ...(source.marks ? { marks: source.marks } : {}),
    ...(db !== undefined ? { db } : {}),
  };
}

/**
 * Every clip, and every recording kept on a track to comp from, that plays a swap's `from` plays its `to` instead, and
 * passes of a loop change places, so the ones on the track are still the ones it can choose between. The same again
 * the other way round undoes it. A swap with either take gone is left out.
 */
export function swapTakes(song: Song, swaps: readonly Swap[], now: Date): Song {
  const takes = new Map(song.takes.map((t) => [t.id, t]));
  const good = swaps.filter((s) => takes.has(s.from) && takes.has(s.to));
  if (good.length === 0) return song;
  const to = new Map(good.map((s) => [s.from, s.to]));
  const loops = new Map(good.flatMap((s) => [[s.from, takes.get(s.to)!.loop] as const, [s.to, takes.get(s.from)!.loop] as const]));
  const swapped = <C extends Pick<Clip, 'takeId'>>(c: C): C => (to.has(c.takeId) ? { ...c, takeId: to.get(c.takeId)! } : c);
  return {
    ...song,
    takes: song.takes.map((t) => {
      if (!loops.has(t.id)) return t;
      const { loop: _loop, ...rest } = t;
      const loop = loops.get(t.id);
      return loop ? { ...rest, loop } : rest;
    }),
    tracks: song.tracks.map((t) => ({ ...t, clips: t.clips.map(swapped), ...(t.lanes ? { lanes: t.lanes.map(swapped) } : {}) })),
    updatedAt: now.toISOString(),
  };
}

/** `swaps` the other way round. */
export function swapBack(swaps: readonly Swap[]): Swap[] {
  return swaps.map(({ from, to }) => ({ from: to, to: from }));
}
