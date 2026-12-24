import { barSeconds } from './grid';
import { MAX_BEAT_BARS, barsOf, drumBars, hitValue, levelOf, rollOf, rowOf, rowValues, stepsPerBar, tidySteps, withBars, DRUM_SOUNDS } from './drums';
import { soundsOfSteps } from './drumRows';
import { fft } from './spectrum';
import { ONSET_BUCKET, noteOnsets } from './tighten';
import type { DrumBeat, KitSound, DrumSteps, Section, Song } from './types';

/**
 * Beatboxing a beat: the person beatboxes over a part going round on a loop, and what they played
 * becomes steps of a Drums track's beat, added to the beat that's there or in place of it.
 *
 * The engine only records (a loop recording, src/state/useTransport.ts) and reads the samples back.
 * Everything else is here: where each hit starts (`noteOnsets`, as Tighten finds notes), which drum
 * it sounds like from how its sound is spread across low, middle and high pitches (`soundOf`), which
 * step of which bar of which pass it falls on (`beatboxPasses`), and how a pass goes into the beat
 * (`beatWithHeard`). Nothing is written until the person picks Add or Replace, and the recording is
 * kept as a take either way.
 */

/** The rate the recording is read at: high enough for a hat's hiss (up to 11 kHz). */
export const BEATBOX_RATE = 22050;
/** The longest recording that's listened to, as a Drums track can be no longer. */
export const MAX_BEATBOX_SECONDS = 600;
/** The drums a beatbox can be heard as. A clap and a tom have no sound of their own to tell them apart by. */
export const BEATBOX_SOUNDS: readonly KitSound[] = ['kick', 'snare', 'hat', 'openHat'];

/** Samples looked at for a hit's sound: 46 ms at `BEATBOX_RATE`, about one beatboxed sound. */
const WINDOW = 1024;
/** A little before the onset, which is found up to one bucket late. */
const LEAD = 0.005;
/** Below this is a kick's thump. */
const LOW_HZ = 200;
/** Above this is a hat's hiss. */
const HIGH_HZ = 4500;
/** At least this share of a hit's sound below `LOW_HZ` makes it a kick. */
const KICK_SHARE = 0.4;
/** At least this share above `HIGH_HZ` (and not a kick) makes it a hat. */
const HAT_SHARE = 0.45;
/** A hat ringing on this long before dying away 20 dB is an open hat: a long "tsss" rather than a "ts". */
const OPEN_HAT_SECONDS = 0.15;
/** Within this much of a hit's loudest moment after its onset. */
const PEAK_SECONDS = 0.05;
/** This many dB over the usual hit of its sound makes a louder hit. */
const LOUDER_DB = 3;

export interface BeatboxHit {
  /** Seconds into the recording. */
  at: number;
  sound: KitSound;
  /** The loudest sample near its start. */
  peak: number;
}

/** Shares of a hit's sound below `LOW_HZ`, between, and above `HIGH_HZ`, from `WINDOW` samples at `start`. */
export function bandShares(samples: ArrayLike<number>, start: number, rate: number): { low: number; mid: number; high: number } {
  const re = new Float64Array(WINDOW);
  const im = new Float64Array(WINDOW);
  for (let i = 0; i < WINDOW; i++) {
    const v = start + i >= 0 && start + i < samples.length ? samples[start + i] : 0;
    re[i] = v * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (WINDOW - 1)));
  }
  fft(re, im);
  let low = 0, mid = 0, high = 0;
  const binHz = rate / WINDOW;
  for (let k = 1; k < WINDOW / 2; k++) {
    const p = re[k] * re[k] + im[k] * im[k];
    const f = k * binHz;
    if (f < LOW_HZ) low += p;
    else if (f < HIGH_HZ) mid += p;
    else high += p;
  }
  const all = low + mid + high;
  return all > 0 ? { low: low / all, mid: mid / all, high: high / all } : { low: 0, mid: 0, high: 0 };
}

/** The drum a hit sounds like, from its shares of low, middle and high and how long it rings. */
export function soundOf(shares: { low: number; high: number }, rings: number): KitSound {
  if (shares.low >= KICK_SHARE) return 'kick';
  if (shares.high >= HAT_SHARE) return rings >= OPEN_HAT_SECONDS ? 'openHat' : 'hat';
  return 'snare';
}

/** The loudness of `samples`: the loudest sample in each `bucket` seconds, as `noteOnsets` reads it. */
export function levelsOf(samples: ArrayLike<number>, rate: number, bucket = ONSET_BUCKET): number[] {
  const per = Math.max(1, Math.round(bucket * rate));
  const out: number[] = [];
  for (let i = 0; i < samples.length; i += per) {
    let peak = 0;
    for (let j = i; j < Math.min(samples.length, i + per); j++) peak = Math.max(peak, Math.abs(samples[j]));
    out.push(peak);
  }
  return out;
}

/** Every hit in a beatbox recording (`rate` samples a second), in time order, each heard as a drum. */
export function beatboxHits(samples: ArrayLike<number>, rate: number): BeatboxHit[] {
  const bucket = ONSET_BUCKET;
  const levels = levelsOf(samples, rate, bucket);
  const onsets = noteOnsets(levels, bucket, 0, samples.length / rate);
  return onsets.map((at, i) => {
    const next = onsets[i + 1] ?? Infinity;
    const first = Math.floor(at / bucket);
    let top = first;
    for (let b = first; b < levels.length && (b - first) * bucket < PEAK_SECONDS && b * bucket < next; b++) if (levels[b] > levels[top]) top = b;
    const peak = levels[top] ?? 0;
    // How long it rings: until 20 dB under its peak, or the next hit.
    let end = top;
    while (end < levels.length && end * bucket < next && levels[end] > peak * 0.1) end++;
    const rings = end * bucket - at;
    const shares = bandShares(samples, Math.round((at - LEAD) * rate), rate);
    return { at, sound: soundOf(shares, rings), peak };
  });
}

/** One time round the loop, as steps: `bars` of them, each a bar of the grid. */
export interface BeatboxPass {
  /** From 1. */
  pass: number;
  bars: DrumSteps[];
  /** Whether the recording went all the way through it. */
  complete: boolean;
  /** How many hits it has. */
  hits: number;
}

const toDb = (v: number) => 20 * Math.log10(Math.max(v, 1e-6));

/**
 * The hits put on the grid, pass by pass. `origin` is where the loop's first pass starts in the
 * recording (after the count-in), each pass `bars` bars of `bar` seconds. A hit goes on its nearest
 * step, so one a little early for the first beat of a pass still counts for that pass; hits before
 * the first pass (the count-in) and after the recording's last pass are left out. A hit this many dB
 * (`LOUDER_DB`) over the middle of its sound's hits is a louder hit.
 */
export function beatboxPasses(args: { hits: readonly BeatboxHit[]; origin: number; duration: number; bar: number; stepsPerBar: number; bars: number }): BeatboxPass[] {
  const { hits, origin, duration, bar, bars } = args;
  const n = Math.max(1, args.stepsPerBar);
  const step = bar / n;
  const passLength = bar * bars;
  if (!(step > 0) || bars < 1 || duration <= origin) return [];
  const count = Math.ceil((duration - origin) / passLength - 1e-6);
  const middle = new Map<KitSound, number>();
  for (const sound of DRUM_SOUNDS) {
    const dbs = hits.filter((h) => h.sound === sound).map((h) => toDb(h.peak)).sort((a, b) => a - b);
    if (dbs.length > 0) middle.set(sound, dbs[Math.floor((dbs.length - 1) / 2)]);
  }
  const passes: BeatboxPass[] = Array.from({ length: count }, (_, k) => ({
    pass: k + 1,
    bars: Array.from({ length: bars }, () => ({})),
    complete: origin + (k + 1) * passLength <= duration + 0.02,
    hits: 0,
  }));
  for (const hit of hits) {
    const index = Math.round((hit.at - origin) / step);
    if (index < 0) continue;
    const k = Math.floor(index / (n * bars));
    if (k >= count) continue;
    const within = index - k * n * bars;
    const b = Math.floor(within / n);
    const s = within - b * n;
    const level = toDb(hit.peak) >= (middle.get(hit.sound) ?? 0) + LOUDER_DB ? 2 : 1;
    const steps = passes[k].bars[b];
    const row = rowOf(steps, hit.sound, n);
    if (row[s] === 0) passes[k].hits++;
    row[s] = Math.max(row[s], level);
    steps[hit.sound] = row;
  }
  return passes.map((p) => ({ ...p, bars: p.bars.map((b) => tidySteps(b, n)) }));
}

/** The pass to show first: the last whole one with hits in it, else the one with the most. Null when none has any. */
export function chosenBeatboxPass(passes: readonly BeatboxPass[]): number | null {
  for (let i = passes.length - 1; i >= 0; i--) if (passes[i].complete && passes[i].hits > 0) return i;
  let best: number | null = null;
  passes.forEach((p, i) => {
    if (p.hits > 0 && (best === null || p.hits > passes[best].hits)) best = i;
  });
  return best;
}

/** The drums heard in a pass, in `BEATBOX_SOUNDS` order. */
export function soundsIn(pass: BeatboxPass): KitSound[] {
  return BEATBOX_SOUNDS.filter((sound) => pass.bars.some((b) => (b[sound] ?? []).some((v) => v > 0)));
}

/** A pass's bars with only the sounds in `use`. */
export function heardBars(pass: BeatboxPass, use: readonly KitSound[], n: number): DrumSteps[] {
  return pass.bars.map((b) => {
    const out: DrumSteps = {};
    for (const sound of use) if (b[sound]) out[sound] = b[sound];
    return tidySteps(out, n);
  });
}

export type BeatboxUse = 'add' | 'replace';

function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b);
}

/**
 * How many bars a beat of `had` bars becomes once `heard` bars are added to it: long enough for both
 * to come round whole (a 1-bar beat and 2 heard bars make 2; 2 and 3 make 6), or the longer of the
 * two where that would pass `MAX_BEAT_BARS`.
 */
export function addedLength(had: number, heard: number): number {
  const both = (had * heard) / gcd(had, heard);
  return both <= MAX_BEAT_BARS ? both : Math.max(had, heard);
}

/**
 * The beat with what was heard in it. Adding keeps every hit there and puts the heard ones in too
 * (the louder where both hit a step), each repeated to the length both fit (`addedLength`).
 * Replacing makes the beat's bars exactly what was heard. The fill and swing are kept either way.
 */
export function beatWithHeard(beat: DrumBeat, heard: readonly DrumSteps[], use: BeatboxUse, n: number): DrumBeat {
  if (heard.length === 0) return beat;
  if (use === 'replace') return withBars(beat, heard.map((b) => tidySteps(b, n)));
  const had = barsOf(beat);
  const length = addedLength(had.length, heard.length);
  const bars = Array.from({ length }, (_, i) => {
    const a = had[i % had.length];
    const b = heard[i % heard.length];
    const out: DrumSteps = {};
    for (const sound of soundsOfSteps(a, b)) {
      const x = rowValues(a, sound, n);
      const y = rowOf(b, sound, n);
      // A hit already there keeps its roll, and its own loudness unless what was heard is louder.
      out[sound] = x.map((v, s) => {
        return y[s] > levelOf(v) ? hitValue(y[s] as 1 | 2, rollOf(v)) : v;
      });
    }
    // Beatboxing hears no 808, so the beat's stays.
    if (a.bass) out.bass = a.bass;
    return tidySteps(out, n);
  });
  return withBars(beat, bars);
}

type Timing = Pick<Song, 'bpm' | 'beatsPerBar' | 'beatUnit' | 'barOne' | 'tracks' | 'sections'>;

/** The bars of the beat `key` from its first bar on, while they play that beat: where beatboxing it starts. */
function firstStretch(song: Timing, key: string): { start: number; bars: number } | null {
  const all = drumBars(song);
  const first = all.findIndex((b) => b.beat === key);
  if (first < 0) return null;
  let bars = 0;
  while (first + bars < all.length && all[first + bars].beat === key) bars++;
  return { start: all[first].start, bars };
}

/**
 * How many bars can be beatboxed for the beat `key`: 1, 2, 4 and 8, as far as the part's first
 * stretch goes, and the whole of it when that's shorter (`whole`, for "All 3").
 */
export function beatboxBarChoices(song: Timing, key: string): { bars: number; whole: boolean }[] {
  const stretch = firstStretch(song, key);
  if (!stretch) return [];
  const most = Math.min(stretch.bars, MAX_BEAT_BARS);
  const out = [1, 2, 4, 8].filter((b) => b < most).map((bars) => ({ bars, whole: false }));
  return [...out, { bars: most, whole: most === stretch.bars && most > 1 }];
}

/** The loop beatboxing goes round: `bars` bars from the beat's first bar, as a section named `name`. Null when the beat plays nowhere. */
export function beatboxLoop(song: Timing, key: string, bars: number, name: string): Section | null {
  const stretch = firstStretch(song, key);
  if (!stretch || !song.bpm) return null;
  const bar = barSeconds(song);
  return { id: key, name, start: stretch.start, end: stretch.start + bar * Math.max(1, Math.min(bars, MAX_BEAT_BARS)) };
}

/** A beatbox recorded and kept as a take, for the Drums panel to listen to. */
export interface BeatboxRecording {
  takeId: string;
  /** The Drums track, and the beat on it (a section's id or `OTHER_BARS`), it was recorded for. */
  trackId: string;
  key: string;
  /** Seconds into the take where the loop's first pass starts, after the count-in, with the recording delay taken off. */
  origin: number;
  duration: number;
  /** Bars in a pass. */
  bars: number;
}

/** The name of a beatbox's take: "Beatbox 1", then one more than the highest there. */
export function nextBeatboxName(song: Pick<Song, 'takes'>): string {
  let highest = 0;
  for (const t of song.takes) {
    const m = /^Beatbox (\d+)$/.exec(t.name);
    if (m) highest = Math.max(highest, Number(m[1]));
  }
  return `Beatbox ${highest + 1}`;
}

/** Seconds in a bar of the song, and steps in it: what the grid needs to place hits. */
export function gridOf(song: Pick<Song, 'bpm' | 'beatsPerBar' | 'beatUnit'>): { bar: number; stepsPerBar: number } {
  return { bar: barSeconds(song), stepsPerBar: stepsPerBar(song) };
}
