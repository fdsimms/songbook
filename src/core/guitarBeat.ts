import { DRUM_TAIL, OTHER_BARS, PLAIN_BASS, STARTER_BEATS, barSeconds, drumHits, renderDrums, type DrumHit } from './drums';
import { LOOP_RUN_LIMIT } from './loop';
import { OUTPUT_RATE } from './synth';
import { FASTEST_BPM, SLOWEST_BPM, type Drums, type Song } from './types';

/**
 * What plays along on the Guitar tab: the click, or one of the ready-made beats a Drums track starts from (`STARTER_BEATS`), at the
 * tab's own tempo. A beat is two bars rendered once and looped, so it never stops while someone is playing over it.
 */

export const CLICK = 'click';

/** The beats offered, by name. Four on the floor is left out: the ones here are what a guitar is practiced over. */
const OFFERED = ['Rock', 'Pop', 'Hip-hop', 'Shuffle'];

export interface GuitarBeat {
  id: string;
  name: string;
}

export const GUITAR_BEATS: readonly GuitarBeat[] = [{ id: CLICK, name: 'Click' }, ...STARTER_BEATS.filter((b) => OFFERED.includes(b.name)).map((b) => ({ id: b.name.toLowerCase(), name: b.name }))];

/** A beat as kept, or the click for one that isn't offered. */
export function parseBeat(raw: unknown): string {
  return GUITAR_BEATS.some((b) => b.id === raw) ? (raw as string) : CLICK;
}

export function beatName(id: string): string {
  return GUITAR_BEATS.find((b) => b.id === id)?.name ?? GUITAR_BEATS[0].name;
}

/** The tempo the tab starts at. */
export const GUITAR_TEMPO = 100;

/** A tempo as a song can have one, or the one the tab starts at for anything that isn't a number. */
export function guitarTempo(raw: unknown): number {
  return typeof raw === 'number' && Number.isFinite(raw) ? Math.min(FASTEST_BPM, Math.max(SLOWEST_BPM, Math.round(raw))) : GUITAR_TEMPO;
}

/** Bars in one time round. */
const BARS = 2;

/** One time round of a beat: its hits, and how many samples long it is. Null for the click, which the engine plays itself. */
export function beatLoop(beat: string, song: Pick<Song, 'bpm' | 'beatsPerBar' | 'beatUnit' | 'barOne'>, rate = OUTPUT_RATE): { hits: DrumHit[]; frames: number } | null {
  const found = STARTER_BEATS.find((b) => b.name.toLowerCase() === beat);
  if (!found || beat === CLICK || !song.bpm) return null;
  const drums: Drums = { beats: { [OTHER_BARS]: { steps: found.steps, swing: found.swing } } };
  const bar = barSeconds(song);
  const end = BARS * bar;
  const section = { id: 'loop', name: '', start: 0, end };
  const hits = drumHits({ ...song, barOne: 0, tracks: [], sections: [section] }, drums).filter((h) => h.at < end - 1e-6);
  return { hits, frames: Math.round(end * rate) };
}

/** Renders one time round with what rings past its end added to its start, so going round again sounds as if it had never stopped. Yields between pieces, as `renderDrums` does. */
export function* renderBeatLoop(loop: { hits: readonly DrumHit[]; frames: number }, rate = OUTPUT_RATE): Generator<number, Float32Array[]> {
  const rung = yield* renderDrums(loop.hits, [], PLAIN_BASS, loop.frames / rate + DRUM_TAIL, rate);
  return rung.map((channel) => {
    const out = channel.slice(0, loop.frames);
    for (let i = loop.frames; i < channel.length; i++) out[(i - loop.frames) % loop.frames] += channel[i];
    return out;
  });
}

/** Seconds one play of it lasts before it's started again: as long as the click or a loop is given to the engine at once (`practiceClicks`, `LOOP_RUN_LIMIT`). */
export const BEAT_RUN = LOOP_RUN_LIMIT;

/** Where to carry on from, in seconds, for a tempo changed from `was` to `now` while it plays: the same beat as `at` was on. */
export function sameBeat(at: number, was: number, now: number): number {
  return now > 0 ? (Math.max(0, at) * was) / now : 0;
}
