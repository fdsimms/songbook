import { keyTonic } from './chords';
import { barIndexAt, barOneOf, barSeconds, barStart } from './grid';
import { newId } from './id';
import { MAX_BEATS, UNITS, beatUnitOf, groupsOf } from './timeSignature';
import { PUNCH_FADE } from './punch';
import { madePlaced, madeTake, playedOf, rebindMade } from './madeClips';
import { OUTPUT_RATE, seeded } from './synth';
import { DRUM_SOUNDS, HIT_VELOCITY, PLAIN_GAIN, anySolo, clampVelocity, levelOfVelocity, loudnessVelocity, noteOf, isOwnSound, rowGain, rowHeard, rowsField, soundsIn, soundsOfSteps, velocityLoudness } from './drumRows';
import { NO_VOICING, chokeTimes, lowPass, softCutoff, panned, sampleKey, shapedSeconds, type DrumVoicing } from './drumSamples';
import { rowEffectsKey, rowHasEffects, rowMix, rowTail, rowTrack, softClip, type RowSong } from './drumEffects';
import { fadeFields, withoutFades, type MixEntry } from './timeline';
import { INSTRUMENT_TAIL, instrumentKey, instrumentOf } from './instruments';
import { parsePlugins } from './plugins';
import { beatKey, nativeBeat, type NativeBeat } from './songBeat';
import type { BassSlide, DrumBeat, Drums, DrumSound, DrumSteps, KitSound, Note, Song, Take, Track, TrackPlugin } from './types';

/**
 * Drum beats. A Drums track holds a beat for each section of the song (and one for the bars outside
 * every section), each a grid of steps, one to a sixteenth note, for each of its bars: a beat of two
 * bars plays the first, then the second, then starts over, all through its stretch (`barsOf`). Its sound is made here, in TypeScript, as a
 * drum machine does it: a kick from a falling sine, a snare and claps from noise, and so on. The whole
 * track is made into one take (`renderDrums`), which the engine writes as it writes a synth version
 * (`writeAudio`) and plays like any other clip, so it mixes, shares and merges like a recording.
 *
 * What it's made from is summed up by `drumsKey`: the same beats at the same tempo over the same bars
 * make the same key, the take's id and its file's name come from it, and a track is up to date when its
 * clip plays that take (`drumsPlaced`). src/state/useDrums.ts makes it again whenever that changes.
 */

export { DRUM_SOUNDS, DRUM_SOUND_LABEL } from './drumRows';

/** The key in `Drums.beats` for the bars outside every section. */
export const OTHER_BARS = 'other';

/** The most swing: every second 16th 40% of a 16th late, a little past a triplet feel. */
export const MOST_SWING = 0.4;

/** The longest a Drums track is made: ten minutes of float samples is about 100 MB to hand the engine. */
export const MAX_DRUM_SECONDS = 600;

/** The most bars a beat can have before it starts over. */
export const MAX_BEAT_BARS = 8;

/** How long a song with nothing on it yet gets drums for, in bars. */
export const EMPTY_SONG_BARS = 8;

/** Left on after the last bar, so the last hit rings out rather than being cut off. Another app's drums get as long as any instrument does (`INSTRUMENT_TAIL`). */
export const DRUM_TAIL = 1;
/** How long a crash rings, and what's left on instead when one near the end would be cut off by `DRUM_TAIL`. */
export const CRASH_SECONDS = 3;

/**
 * How long the drums go on past the end of the song while a layer is recorded (`drumsRunOn`), so
 * playing on past the last bar still has a beat under it. Rounded up to whole bars.
 */
export const RUN_ON_SECONDS = 60;

/** Bumped when the sounds change, so every Drums track is made again with the new ones. */
const KIT_VERSION = 2;

/** A step a sound is hit on (negative: a louder hit), for writing the starter beats. */
type Hits = Partial<Record<DrumSound, number[]>>;

function stepsOf(hits: Hits): DrumSteps {
  const out: DrumSteps = {};
  for (const sound of DRUM_SOUNDS) {
    const list = hits[sound];
    if (!list) continue;
    const row = new Array<number>(16).fill(0);
    for (const s of list) row[Math.abs(s)] = s < 0 || Object.is(s, -0) ? 2 : 1;
    out[sound] = row;
  }
  return out;
}

/** Ready beats to start from, written for four beats to the bar. */
export const STARTER_BEATS: readonly { name: string; steps: DrumSteps; swing: number }[] = [
  { name: 'Rock', steps: stepsOf({ kick: [-0, 7, 8, 10], snare: [-4, -12], hat: [0, 2, 4, 6, 8, 10, 12, 14] }), swing: 0 },
  { name: 'Pop', steps: stepsOf({ kick: [-0, 6, 8, 11], snare: [-4, -12], clap: [12], hat: [-0, 2, -4, 6, -8, 10, -12, 14] }), swing: 0 },
  { name: 'Four on the floor', steps: stepsOf({ kick: [-0, -4, -8, -12], clap: [4, 12], hat: [0, 4, 8, 12], openHat: [2, 6, 10, 14] }), swing: 0 },
  { name: 'Hip-hop', steps: stepsOf({ kick: [-0, 3, 10], snare: [-4, -12], hat: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15] }), swing: 0.1 },
  { name: 'Shuffle', steps: stepsOf({ kick: [-0, 8], snare: [-4, -12], hat: [-0, 2, -4, 6, -8, 10, -12, 14] }), swing: 0.3 },
];

/** The fill a section's last bar starts with when one is turned on: the toms and snare rolling into the next bar. */
export const STARTER_FILL: DrumSteps = stepsOf({ kick: [-0, 8], snare: [4, 10, 11, -12, 13, -14, -15], tom: [6, 7, 8, 9], hat: [0, 2] });

/** The most steps a bar can have: the most beats, each the longest note a beat can be (16/2 is 128). */
export const MOST_STEPS = (MAX_BEATS * 16) / Math.min(...UNITS);

/** Steps in a bar. A step is a sixteenth note, so a bar of 4/4 is 16 and a bar of 6/8 is 12 (a beat is as many steps as sixteenths fit in its note). */
export function stepsPerBar(song: Pick<Song, 'beatsPerBar' | 'beatUnit'>): number {
  return Math.max(1, Math.round((Math.max(1, song.beatsPerBar) * 16) / beatUnitOf(song)));
}

/**
 * How the steps of a bar group for the grid: a group is a beat, or a run of beats when the song
 * groups them (the two threes of 6/8, the 2+2+3 of 7/8). With a quarter or longer note for a beat
 * every beat is a group, as in 4/4. The sizes add up to `stepsPerBar`.
 */
export function stepGroups(song: Pick<Song, 'beatsPerBar' | 'beatUnit' | 'grouping'>): number[] {
  const perBeat = 16 / beatUnitOf(song);
  const beats = beatUnitOf(song) >= 8 ? groupsOf(song) : Array(Math.max(1, song.beatsPerBar)).fill(1);
  return beats.map((b) => Math.max(1, Math.round(b * perBeat)));
}

/** The most hits a roll puts in one step. */
export const MOST_ROLL = 4;

/** A step's value for a hit of `level` (1 or 2) rolled `roll` times (1 to `MOST_ROLL`). */
export function hitValue(level: 1 | 2, roll: number): number {
  return level + 10 * (Math.min(MOST_ROLL, Math.max(1, Math.round(roll))) - 1);
}

/** A step's value as stored, or 0 when it isn't one (`hitValue` and `withVelocity` make them). */
function validValue(v: unknown): number {
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 1 || v >= 100 * (127 + 1)) return 0;
  const hit = v % 100;
  return hit <= hitValue(2, MOST_ROLL) && (hit % 10 === 1 || hit % 10 === 2) ? v : 0;
}

/** How hard a hit is, 1 to 127: its own loudness when it has one, else a plain or a louder hit's. 0 for a step that's off. */
export function velocityOf(v: number): number {
  const ok = validValue(v);
  if (ok === 0) return 0;
  return Math.floor(ok / 100) || HIT_VELOCITY[levelOf(ok) as 1 | 2];
}

/** A hit as hard as `velocity`, with the roll `v` has. One as hard as a plain or a louder hit is that, so it reads the same as one that was tapped in. */
export function withVelocity(v: number, velocity: number): number {
  const hard = clampVelocity(velocity);
  const level = levelOfVelocity(hard);
  return hitValue(level, rollOf(v)) + (hard === HIT_VELOCITY[level] ? 0 : 100 * hard);
}

/** How hard a step hits: 0 off, 1 a hit, 2 a louder hit, whatever its roll. */
export function levelOf(v: number): number {
  return validValue(v) % 10;
}

/** How many hits a step makes: 1, or 2 to `MOST_ROLL` for a roll. */
export function rollOf(v: number): number {
  const ok = validValue(v);
  return ok > 0 ? 1 + Math.floor((ok % 100) / 10) : 1;
}

/** A sound's row `n` steps long as stored (`hitValue`), rolls included: cut short, or filled out with rests, for a bar of another length. */
export function rowValues(steps: DrumSteps, sound: DrumSound, n: number): number[] {
  const row = steps[sound] ?? [];
  const out = new Array<number>(n).fill(0);
  for (let i = 0; i < n && i < row.length; i++) out[i] = validValue(row[i]);
  return out;
}

/** A sound's row `n` steps long, each 0, 1 or 2: how hard it hits, rolls or not. */
export function rowOf(steps: DrumSteps, sound: DrumSound, n: number): number[] {
  return rowValues(steps, sound, n).map(levelOf);
}

/** A sound's rolls `n` steps long: how many hits each step makes (1 where it doesn't roll or doesn't hit). */
export function rollsOf(steps: DrumSteps, sound: DrumSound, n: number): number[] {
  return rowValues(steps, sound, n).map(rollOf);
}

/** The lowest and highest 808 note, in half steps from the song's key. */
export const LOWEST_BASS = -5;
export const HIGHEST_BASS = 19;

/** The two octaves the 808's grid shows one of at a time (BassLane.tsx), lowest and highest note included; the note where they meet is in both. */
export const BASS_OCTAVES = { low: [LOWEST_BASS, 7], high: [7, HIGHEST_BASS] } as const;
export type BassOctave = keyof typeof BASS_OCTAVES;

/** Which way a note is from the octave shown, for the arrow over its step: null when it's in view. */
export function outOfView(note: number, octave: BassOctave): 'above' | 'below' | null {
  const [lowest, highest] = BASS_OCTAVES[octave];
  return note < lowest ? 'below' : note > highest ? 'above' : null;
}

/** An 808 step's value: 0 off, else the note (`LOWEST_BASS` to `HIGHEST_BASS`) and whether it slides into the next note. */
export function bassValue(note: number, slide: boolean): number {
  return 1 + (Math.min(HIGHEST_BASS, Math.max(LOWEST_BASS, Math.round(note))) - LOWEST_BASS) + (slide ? 100 : 0);
}

/** What an 808 step holds, or null when it's off or isn't a note. */
export function bassOf(v: number | undefined): { note: number; slide: boolean } | null {
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 1) return null;
  const slide = v > 100;
  const n = (slide ? v - 100 : v) - 1 + LOWEST_BASS;
  return n >= LOWEST_BASS && n <= HIGHEST_BASS ? { note: n, slide } : null;
}

/** The 808's row `n` steps long, as stored (0 where there's no note). */
export function bassRow(steps: DrumSteps, n: number): number[] {
  const row = steps.bass ?? [];
  const out = new Array<number>(n).fill(0);
  for (let i = 0; i < n && i < row.length; i++) out[i] = bassOf(row[i]) ? row[i] : 0;
  return out;
}

/** `steps` with only rows that have a hit, each `n` long: how a beat is kept. */
export function tidySteps(steps: DrumSteps, n: number): DrumSteps {
  const out: DrumSteps = {};
  for (const sound of soundsOfSteps(steps)) {
    const row = rowValues(steps, sound, n);
    if (row.some((v) => v > 0)) out[sound] = row;
  }
  const bass = bassRow(steps, n);
  if (bass.some((v) => v > 0)) out.bass = bass;
  return out;
}

/** A tap on a step: off to a loud hit, a loud hit to a plain one, a plain one to off. One set to a loudness of its own goes on from the one it's nearest to. */
export function cycleStep(steps: DrumSteps, sound: DrumSound, step: number, n: number): DrumSteps {
  if (step < 0 || step >= n) return steps;
  const row = rowValues(steps, sound, n);
  const next = (levelOf(row[step]) + 2) % 3;
  // A roll stays through the levels and goes when the hit does.
  row[step] = next === 0 ? 0 : hitValue(next as 1 | 2, rollOf(row[step]));
  return tidySteps({ ...steps, [sound]: row }, n);
}

/** `steps` with the hit on `step` rolled `roll` times (1 puts it back to a single hit). A step with no hit is left alone. */
export function setRoll(steps: DrumSteps, sound: DrumSound, step: number, roll: number, n: number): DrumSteps {
  if (step < 0 || step >= n) return steps;
  const row = rowValues(steps, sound, n);
  if (row[step] === 0) return steps;
  row[step] = 100 * Math.floor(row[step] / 100) + hitValue(levelOf(row[step]) as 1 | 2, roll);
  return tidySteps({ ...steps, [sound]: row }, n);
}

/** `steps` with the hit on `step` as hard as `velocity`, 1 to 127. A step with no hit is left alone. */
export function setVelocity(steps: DrumSteps, sound: DrumSound, step: number, velocity: number, n: number): DrumSteps {
  if (step < 0 || step >= n) return steps;
  const row = rowValues(steps, sound, n);
  if (row[step] === 0) return steps;
  row[step] = withVelocity(row[step], velocity);
  return tidySteps({ ...steps, [sound]: row }, n);
}

/** `steps` with the 808 on `step` set to `note` (sliding or not), or taken off when `note` is null. */
export function setBass(steps: DrumSteps, step: number, note: { note: number; slide: boolean } | null, n: number): DrumSteps {
  if (step < 0 || step >= n) return steps;
  const row = bassRow(steps, n);
  row[step] = note ? bassValue(note.note, note.slide) : 0;
  return tidySteps({ ...steps, bass: row }, n);
}

/** Whether two beats' steps hit the same steps, at the same strength, through a bar of `n` steps. */
export function sameSteps(a: DrumSteps, b: DrumSteps, n: number): boolean {
  return soundsOfSteps(a, b).every((sound) => rowValues(a, sound, n).join() === rowValues(b, sound, n).join()) && bassRow(a, n).join() === bassRow(b, n).join();
}

/** The starter beat `steps` matches, for showing which one it still is; null once it's been changed. */
export function starterOf(steps: DrumSteps, n: number): string | null {
  return STARTER_BEATS.find((s) => sameSteps(s.steps, steps, n))?.name ?? null;
}

export function clampSwing(swing: number): number {
  return Number.isFinite(swing) ? Math.min(MOST_SWING, Math.max(0, swing)) : 0;
}

/** How a swing reads: Straight, or how late every second note is, as a share of a step. */
export function swingLabel(swing: number): string {
  return swing < 0.025 ? 'Straight' : `${Math.round(swing * 100)}%`;
}

/** The beat a new Drums track starts with, for every bar. */
export function firstBeat(song: Pick<Song, 'beatsPerBar' | 'beatUnit'>): DrumBeat {
  const rock = STARTER_BEATS[0];
  return { steps: tidySteps(rock.steps, stepsPerBar(song)), swing: rock.swing };
}

/** A new Drums track, playing the first starter beat everywhere. Made into sound once it's added. */
export function newDrumTrack(song: Pick<Song, 'beatsPerBar' | 'beatUnit'>, now: Date): Track {
  return { id: newId(now), name: 'Drums', volume: 0.8, pan: 0, muted: false, solo: false, clips: [], drums: { beats: { [OTHER_BARS]: firstBeat(song) } } };
}

/** Why drums can't be made for the song, or null when they can. */
export function drumsRefusal(song: Pick<Song, 'bpm' | 'beatsPerBar' | 'beatUnit' | 'barOne' | 'tracks' | 'sections'>): string | null {
  if (!song.bpm) return 'Drums need a tempo.';
  if (barOneOf(song) + drumBars(song).length * barSeconds(song) > MAX_DRUM_SECONDS) return `Drums go up to ${MAX_DRUM_SECONDS / 60} minutes. This song is longer.`;
  return null;
}

export { barSeconds };

/** A beat's bars in the order they play: always at least one. */
export function barsOf(beat: DrumBeat): DrumSteps[] {
  return [beat.steps, ...(beat.moreBars ?? [])];
}

/** `beat` playing `bars` (one at least, `MAX_BEAT_BARS` at most), its fill and swing kept. */
export function withBars(beat: DrumBeat, bars: readonly DrumSteps[]): DrumBeat {
  const { moreBars: _gone, ...rest } = beat;
  const kept = bars.slice(0, MAX_BEAT_BARS);
  const first = kept[0] ?? {};
  return kept.length > 1 ? { ...rest, steps: first, moreBars: kept.slice(1) } : { ...rest, steps: first };
}

/** One bar of a beat changed by `fn`; a bar it doesn't have is left alone. */
export function editBar(beat: DrumBeat, bar: number, fn: (steps: DrumSteps) => DrumSteps): DrumBeat {
  const bars = barsOf(beat);
  if (bar < 0 || bar >= bars.length) return beat;
  return withBars(beat, bars.map((b, i) => (i === bar ? fn(b) : b)));
}

/** A bar added to the end of the beat, a copy of bar `copy` (so it starts as the beat it follows). */
export function addBar(beat: DrumBeat, copy: number): DrumBeat {
  const bars = barsOf(beat);
  if (bars.length >= MAX_BEAT_BARS) return beat;
  return withBars(beat, [...bars, bars[Math.min(Math.max(0, copy), bars.length - 1)]]);
}

/** The beat without bar `bar`; its only bar can't go. */
export function removeBar(beat: DrumBeat, bar: number): DrumBeat {
  const bars = barsOf(beat);
  if (bars.length <= 1 || bar < 0 || bar >= bars.length) return beat;
  return withBars(beat, bars.filter((_, i) => i !== bar));
}

/** The beat a section (or `OTHER_BARS`) plays: its own, else the other bars', else none. */
export function beatFor(drums: Drums, key: string): DrumBeat {
  return drums.beats[key] ?? drums.beats[OTHER_BARS] ?? { steps: {}, swing: 0 };
}

/** One bar of a Drums track: where it starts, whose beat it plays, and whether it's the last bar of that stretch. */
export interface DrumBar {
  start: number;
  /** A section's id, or `OTHER_BARS`. */
  beat: string;
  /** Which bar of its stretch it is, from 0: which of the beat's bars it plays (`barOfBeat`). */
  index: number;
  last: boolean;
}

/** Which of `beat`'s bars the stretch's bar `index` plays: they go round in turn. */
export function barOfBeat(beat: DrumBeat, index: number): number {
  return index % barsOf(beat).length;
}

/**
 * The bars drums play under: from bar 1 (src/core/grid.ts, the song's start unless bar 1 was moved later)
 * to the end of the last recording or section, whichever is later, in whole bars (`EMPTY_SONG_BARS` when
 * there's nothing yet). A pickup before bar 1 has no drums: a beat starts on its first bar, the way a
 * drummer comes in on the one. Drums tracks don't count, or they would keep themselves long. A bar plays
 * the beat of the section it starts in; where sections overlap, the one that started later.
 */
export function drumBars(song: Pick<Song, 'bpm' | 'beatsPerBar' | 'beatUnit' | 'barOne' | 'tracks' | 'sections'>): DrumBar[] {
  const bar = barSeconds(song);
  if (bar <= 0) return [];
  const one = barOneOf(song);
  let end = 0;
  for (const t of song.tracks) if (!t.drums) for (const c of t.clips) end = Math.max(end, c.start + c.length);
  for (const s of song.sections) end = Math.max(end, s.end);
  // A hair under a whole bar still counts as that bar, not one more.
  const count = end > one ? Math.max(1, Math.ceil((end - one) / bar - 1e-6)) : EMPTY_SONG_BARS;
  const bars: DrumBar[] = [];
  for (let i = 0; i < count; i++) {
    const start = barStart(song, i);
    let section: { id: string; start: number } | null = null;
    for (const s of song.sections) {
      if (s.start <= start + 1e-3 && start + 1e-3 < s.end && (!section || s.start > section.start)) section = s;
    }
    const beat = section ? section.id : OTHER_BARS;
    const before = bars[bars.length - 1];
    bars.push({ start, beat, index: before && before.beat === beat ? before.index + 1 : 0, last: false });
  }
  for (let i = 0; i < bars.length; i++) bars[i].last = i === bars.length - 1 || bars[i + 1].beat !== bars[i].beat;
  return bars;
}

/**
 * The step of the grid the playhead is on, for the beat `key` (a section's id or `OTHER_BARS`): which
 * step of the bar, which of the beat's bars it is (`barOfBeat`), and whether the bar plays the
 * stretch's fill. Null when the playhead is outside the song's bars or in a bar that plays another
 * beat. A swung step starts late, as `drumHits` places it.
 */
export function playingStep(
  song: Pick<Song, 'bpm' | 'beatsPerBar' | 'beatUnit' | 'barOne' | 'tracks' | 'sections'>,
  drums: Drums,
  key: string,
  position: number,
): { step: number; bar: number; fill: boolean } | null {
  const bars = drumBars(song);
  const bar = barSeconds(song);
  if (bar <= 0 || !(position >= 0)) return null;
  const at = bars[barIndexAt(song, position)];
  if (!at || at.beat !== key) return null;
  const n = stepsPerBar(song);
  const step = bar / n;
  const swing = clampSwing(beatFor(drums, key).swing);
  const into = position - at.start;
  let s = n - 1;
  while (s > 0 && into < s * step + (s % 2 === 1 ? swing * step : 0)) s--;
  const beat = beatFor(drums, key);
  return { step: s, bar: barOfBeat(beat, at.index), fill: at.last && !!beat.fill };
}

/** Where the song's playhead is among the drum bars: which bar, how far across it, and what that bar plays. */
export interface DrumPlayhead {
  /** The bar's place in `drumBars`, from 0. */
  bar: number;
  /** How far across the bar, 0 to 1. */
  fraction: number;
  /** The beat the bar plays: a section's id, or `OTHER_BARS`. */
  key: string;
  /** Whether the bar plays its stretch's fill. */
  fill: boolean;
  /** Which bar of its stretch this is, from 0, and how many bars the stretch has. */
  inStretch: number;
  stretchBars: number;
}

/** The bar the playhead is in, whatever beat it plays. Null outside the song's bars. */
export function drumPlayhead(song: Pick<Song, 'bpm' | 'beatsPerBar' | 'beatUnit' | 'barOne' | 'tracks' | 'sections'>, drums: Drums, position: number): DrumPlayhead | null {
  const bars = drumBars(song);
  const len = barSeconds(song);
  if (len <= 0 || !(position >= 0)) return null;
  const i = barIndexAt(song, position);
  const at = bars[i];
  if (!at) return null;
  const beat = beatFor(drums, at.beat);
  let first = i;
  while (first > 0 && bars[first - 1].beat === at.beat) first--;
  let last = i;
  while (last < bars.length - 1 && bars[last + 1].beat === at.beat) last++;
  return { bar: i, fraction: Math.min(1, Math.max(0, (position - at.start) / len)), key: at.beat, fill: at.last && !!beat.fill, inStretch: i - first, stretchBars: last - first + 1 };
}

/** What `bar` plays: its stretch's fill when it is the last bar and the beat has one, else the beat's bar that comes round for it. */
export function stepsOfBar(drums: Drums, bar: DrumBar): DrumSteps {
  const beat = beatFor(drums, bar.beat);
  return bar.last && beat.fill ? beat.fill : barsOf(beat)[barOfBeat(beat, bar.index)];
}

/** How many seconds from song time `songTime` to the next step of the grid (0 when it is on one). */
export function untilNextStep(song: Pick<Song, 'bpm' | 'beatsPerBar' | 'beatUnit' | 'barOne'>, songTime: number): number {
  const step = barSeconds(song) / stepsPerBar(song);
  if (!(step > 0)) return 0;
  const one = barOneOf(song);
  return Math.max(0, one + Math.ceil((songTime - one) / step - 1e-9) * step - songTime);
}

/** A drum hit: `at` seconds into the song, `level` 1 or 2 (louder), and `gain` (1 when absent) for a hit inside a roll, which builds. */
export interface DrumHit {
  at: number;
  sound: DrumSound;
  level: number;
  gain?: number;
  /** How much louder or softer than `level` it plays, from its own loudness and its row's. Absent is as `level` is. */
  by?: number;
}

/** The hits a step makes, pushed on `hits`: one, or a roll's evenly spaced hits in the step, the first quietest. */
function pushStep(hits: DrumHit[], sound: DrumSound, value: number, at: number, step: number, row: number): void {
  const level = levelOf(value);
  if (level === 0) return;
  const own = value >= 100 ? velocityLoudness(velocityOf(value)) / levelGain(level) : 1;
  const by = own * row === 1 ? {} : { by: own * row };
  const roll = rollOf(value);
  if (roll === 1) {
    hits.push({ at, sound, level, ...by });
    return;
  }
  for (let k = 0; k < roll; k++) hits.push({ at: at + (k * step) / roll, sound, level, gain: ROLL_FIRST + ((1 - ROLL_FIRST) * k) / (roll - 1), ...by });
}

/** How loud a roll's first hit is, against its last. */
const ROLL_FIRST = 0.65;

/** An 808 note: `at` seconds into the song, its pitch `hz`, and whether it slides into the next note (which then carries on the same sound). */
export interface BassNote {
  at: number;
  hz: number;
  slide: boolean;
}

/** The name of the 808's `note` in `key`, as the lane labels it: G for the key itself in G, F where the key isn't set. */
export function bassNoteName(key: string, note: number): string {
  const names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  return names[((((keyTonic(key) ?? 5) + note) % 12) + 12) % 12];
}

/** The 808's pitch for `note` half steps from the song's key: its tonic sits between F1 and E2, and F is the key where there is none. */
export function bassHz(key: string, note: number): number {
  const tonic = keyTonic(key);
  const root = 29 + (((tonic ?? 5) - 5 + 12) % 12);
  return 440 * Math.pow(2, (root + note - 69) / 12);
}

export const BASS_SLIDES: readonly BassSlide[] = ['quick', 'medium', 'long'];
export const BASS_SLIDE_LABEL: Record<BassSlide, string> = { quick: 'Quick', medium: 'Medium', long: 'Long' };
/** How long each slide takes to reach the next note, in seconds. */
export const BASS_SLIDE_SECONDS: Record<BassSlide, number> = { quick: 0.05, medium: 0.12, long: 0.3 };

/** How a track's 808 sounds: how hard it's driven (0 to 1) and how long its slides take. */
export interface BassSound {
  drive: number;
  slide: BassSlide;
}

export const PLAIN_BASS: BassSound = { drive: 0, slide: 'medium' };

export function bassSoundOf(drums: Drums): BassSound {
  return { drive: drums.bassDrive ?? PLAIN_BASS.drive, slide: drums.bassSlide ?? PLAIN_BASS.slide };
}

/** A Drums track's 808 sound changed, for every beat it plays. A setting back where it starts isn't kept. */
export function editBassSound(song: Song, trackId: string, patch: Partial<BassSound>, now: Date): Song {
  const track = song.tracks.find((t) => t.id === trackId);
  if (!track?.drums) return song;
  const { drive, slide } = { ...bassSoundOf(track.drums), ...patch };
  const { bassDrive: _drive, bassSlide: _slide, ...rest } = track.drums;
  const drums = { ...rest, ...bassSoundFields(drive, slide) };
  return { ...song, tracks: song.tracks.map((t) => (t.id === trackId ? { ...t, drums } : t)), updatedAt: now.toISOString() };
}

/** The 808's sound as it's kept: a whole percent of drive, and only what differs from `PLAIN_BASS`. */
function bassSoundFields(drive: unknown, slide: unknown): Pick<Drums, 'bassDrive' | 'bassSlide'> {
  const percent = typeof drive === 'number' && Number.isFinite(drive) ? Math.round(Math.min(1, Math.max(0, drive)) * 100) : 0;
  return { ...(percent > 0 ? { bassDrive: percent / 100 } : {}), ...(slide === 'quick' || slide === 'long' ? { bassSlide: slide } : {}) };
}

/** Whether any beat on the track has an 808 note. */
export function hasBass(drums: Drums): boolean {
  return Object.values(drums.beats).some((b) => [...barsOf(b), ...(b.fill ? [b.fill] : [])].some((steps) => (steps.bass ?? []).some((v) => bassOf(v))));
}

/** Every hit a Drums track plays, in time order: none from a row that's muted, or silent under another's solo. */
export function drumHits(song: Pick<Song, 'bpm' | 'beatsPerBar' | 'beatUnit' | 'barOne' | 'tracks' | 'sections'>, drums: Drums): DrumHit[] {
  const n = stepsPerBar(song);
  const step = barSeconds(song) / n;
  const hits: DrumHit[] = [];
  const sounds = soundsIn(drums);
  for (const bar of drumBars(song)) {
    const beat = beatFor(drums, bar.beat);
    const steps = bar.last && beat.fill ? beat.fill : barsOf(beat)[barOfBeat(beat, bar.index)];
    const swing = clampSwing(beat.swing);
    for (const sound of sounds) {
      if (!rowHeard(drums, sound)) continue;
      const row = rowValues(steps, sound, n);
      const gain = rowGain(drums, sound);
      for (let s = 0; s < n; s++) pushStep(hits, sound, row[s], bar.start + s * step + (s % 2 === 1 ? swing * step : 0), step, gain);
    }
  }
  return hits.sort((a, b) => a.at - b.at || sounds.indexOf(a.sound) - sounds.indexOf(b.sound));
}

/** Every 808 note a Drums track plays, in time order, pitched for the song's key (`key`). */
export function drumBass(song: Pick<Song, 'bpm' | 'beatsPerBar' | 'beatUnit' | 'barOne' | 'tracks' | 'sections'>, drums: Drums, key: string): BassNote[] {
  const n = stepsPerBar(song);
  const step = barSeconds(song) / n;
  const notes: BassNote[] = [];
  for (const bar of drumBars(song)) {
    const beat = beatFor(drums, bar.beat);
    const swing = clampSwing(beat.swing);
    const row = bassRow(stepsOfBar(drums, bar), n);
    for (let s = 0; s < n; s++) {
      const b = bassOf(row[s]);
      if (b) notes.push({ at: bar.start + s * step + (s % 2 === 1 ? swing * step : 0), hz: bassHz(key, b.note), slide: b.slide });
    }
  }
  return notes;
}

/**
 * What a Drums track is made from, worked out once. The file holds the song's bars and a while to
 * ring out (`played`, what the track's clip plays), then the run-on: `RUN_ON_SECONDS` more of the
 * other bars' beat, with no fill, which only a layer recording plays (`drumsRunOn`).
 */
export interface DrumPlan {
  /** Every hit in the file, the run-on's included, at its time in the file. */
  hits: DrumHit[];
  /** The 808's notes, likewise. */
  bass: BassNote[];
  bassSound: BassSound;
  /** How long the file is. */
  seconds: number;
  /** How much of it the track's clip plays: the song's bars and the ring-out after them. */
  played: number;
  /** How much of `played` is ring-out after the last bar. */
  tail: number;
  key: string;
  /** The app's drums that play `notes`, or null for Tinpan's kit playing `hits` and `bass`. */
  instrument: TrackPlugin | null;
  notes: Note[];
  /** The song's tempo and beat, for the instrument. */
  beat: NativeBeat | null;
  /** The rows' settings: Tinpan's kit reads each one's own sample and where it sits left to right. */
  rows: NonNullable<Drums['rows']>;
  /** The rows that play through effects of their own, and how the engine plays each. */
  fx: { sound: DrumSound; mix: MixEntry }[];
  /** What the engine's render of a row is told of the song. */
  song: RowSong;
}

/** The plan for `track`'s drums, or null when the track has none or they can't be made (`drumsRefusal`). */
export function drumPlan(song: Pick<Song, 'bpm' | 'beatsPerBar' | 'beatUnit' | 'barOne' | 'tracks' | 'sections' | 'key' | 'wholeMix'>, track: Track): DrumPlan | null {
  if (!track.drums || drumsRefusal(song)) return null;
  const bar = barSeconds(song);
  // The file starts at the song's start, so it holds the silence before bar 1 too.
  const end = barOneOf(song) + drumBars(song).length * bar;
  const drums = track.drums;
  const instrument = instrumentOf(track);
  const own = drumHits(song, drums);
  const ringing = own.some((h) => h.sound === 'crash' && h.at + CRASH_SECONDS > end + DRUM_TAIL);
  // A long sound of the person's own near the end rings out past it, as a crash does.
  const rung = own.reduce((most, h) => {
    const sample = drums.rows?.[h.sound]?.sample;
    return sample ? Math.max(most, h.at + shapedSeconds(sample) - end) : most;
  }, 0);
  // A row's effects ring on after its sound does.
  const echoing = own.reduce((most, h) => {
    const row = drums.rows?.[h.sound];
    if (!rowHasEffects(row)) return most;
    const long = row!.sample ? shapedSeconds(row!.sample) : DRUM_TAIL;
    return Math.max(most, h.at + long + rowTail(song, row) - end);
  }, 0);
  const tail = instrument ? INSTRUMENT_TAIL : Math.max(ringing ? CRASH_SECONDS : DRUM_TAIL, rung, echoing);
  const played = end + tail;
  // Never past the longest drums there can be.
  const runOnBars = Math.max(0, Math.min(Math.ceil(RUN_ON_SECONDS / bar - 1e-6), Math.floor((MAX_DRUM_SECONDS - end) / bar + 1e-6)));
  const hits = [...own, ...runOnHits(song, track.drums, runOnBars, played)];
  const seconds = runOnBars > 0 ? played + runOnBars * bar + tail : played;
  // The rows rendered on their own, through their effects (src/core/drumEffects.ts).
  const fx = [...new Set(hits.map((h) => h.sound))].filter((s) => rowHasEffects(drums.rows?.[s])).sort()
    .map((sound) => ({ sound, mix: rowMix(song, rowTrack(track, drums, sound)) }));
  const plan = { hits, seconds, played, tail, beat: nativeBeat(song), rows: drums.rows ?? {}, fx: instrument ? [] : fx, song: { bpm: song.bpm, beatsPerBar: song.beatsPerBar, beatUnit: song.beatUnit, barOne: song.barOne, wholeMix: song.wholeMix } };
  // With nothing to play it's silence, which needs no app to make.
  if (instrument && hits.length > 0) {
    const notes = drumNotes(drums, hits, bar / stepsPerBar(song));
    return { ...plan, bass: [], bassSound: PLAIN_BASS, instrument, notes, key: appDrumsKey(notes, instrument, seconds, played, plan.beat) };
  }
  // Another app's drums have no 808, and it's silent under a row's solo as any other row is.
  const bass = instrument || anySolo(drums) ? [] : [...drumBass(song, track.drums, song.key), ...runOnBass(song, track.drums, runOnBars, played, song.key)];
  const bassSound = bassSoundOf(track.drums);
  return { ...plan, bass, bassSound, instrument: null, notes: [], key: drumsKey(hits, bass, bassSound, seconds, played, plan.rows, song.bpm) };
}

/** How loud a hit is, where a louder hit is 1. */
export function hitLoudness(hit: Pick<DrumHit, 'level' | 'gain' | 'by'>): number {
  return levelGain(hit.level) * (hit.gain ?? 1) * (hit.by ?? 1);
}

/**
 * The notes that play `hits` on another app's drums: each its row's note, as hard as Tinpan's kit would play it,
 * and held for a step, since a synth stops when its note does where a sampled drum rings on by itself.
 */
export function drumNotes(drums: Pick<Drums, 'rows'>, hits: readonly DrumHit[], step: number): Note[] {
  return hits.map((h, i) => ({ id: String(i), pitch: noteOf(drums, h.sound), start: h.at, length: step, velocity: loudnessVelocity(hitLoudness(h)) }));
}

/** `drumsKey` for beats played on another app's drums: the notes, which app and its settings, and the song's beat. */
function appDrumsKey(notes: readonly Note[], instrument: TrackPlugin, seconds: number, played: number, beat: NativeBeat | null): string {
  let text = `a1;${instrumentKey(instrument)};${beatKey(beat)};${Math.round(seconds * 1000)};${Math.round(played * 1000)};`;
  for (const n of notes) text += `${Math.round(n.start * 1000)}:${Math.round(n.length * 1000)}:${n.pitch}:${n.velocity};`;
  // The `a` apart from Tinpan's drums and a Keys track's notes, kept in the same folder.
  return `a${hash(text, 0x811c9dc5)}${hash(text, 0x01000193)}`;
}

/** The run-on's hits: `bars` bars of the other bars' beat, its bars in turn from its first, no fill, from `at` seconds into the file. */
function runOnHits(song: Pick<Song, 'bpm' | 'beatsPerBar' | 'beatUnit'>, drums: Drums, bars: number, at: number): DrumHit[] {
  const n = stepsPerBar(song);
  const bar = barSeconds(song);
  const step = bar / n;
  const beat = beatFor(drums, OTHER_BARS);
  const swing = clampSwing(beat.swing);
  const hits: DrumHit[] = [];
  const sounds = soundsIn(drums);
  for (let b = 0; b < bars; b++) {
    const steps = barsOf(beat)[barOfBeat(beat, b)];
    for (const sound of sounds) {
      if (!rowHeard(drums, sound)) continue;
      const row = rowValues(steps, sound, n);
      const gain = rowGain(drums, sound);
      for (let s = 0; s < n; s++) pushStep(hits, sound, row[s], at + b * bar + s * step + (s % 2 === 1 ? swing * step : 0), step, gain);
    }
  }
  return hits.sort((a, b) => a.at - b.at || sounds.indexOf(a.sound) - sounds.indexOf(b.sound));
}

/** The run-on's 808 notes, placed as `runOnHits` places its hits. */
function runOnBass(song: Pick<Song, 'bpm' | 'beatsPerBar' | 'beatUnit'>, drums: Drums, bars: number, at: number, key: string): BassNote[] {
  const n = stepsPerBar(song);
  const bar = barSeconds(song);
  const step = bar / n;
  const beat = beatFor(drums, OTHER_BARS);
  const swing = clampSwing(beat.swing);
  const notes: BassNote[] = [];
  for (let b = 0; b < bars; b++) {
    const row = bassRow(barsOf(beat)[barOfBeat(beat, b)], n);
    for (let s = 0; s < n; s++) {
      const note = bassOf(row[s]);
      if (note) notes.push({ at: at + b * bar + s * step + (s % 2 === 1 ? swing * step : 0), hz: bassHz(key, note.note), slide: note.slide });
    }
  }
  return notes;
}

/** A sound's letters in a key. Never changed: the drums a song already has are found by them. */
const SOUND_CODE: Record<KitSound, string> = { kick: 'k', snare: 's', clap: 'c', hat: 'h', openHat: 'oo', tom: 't', crash: 'cr', tambourine: 'ta', shaker: 'sh', sleighBells: 'sl' };

/** A short name for exactly this sound: the hits to the millisecond, the lengths and the kit's version. */
export function drumsKey(hits: readonly DrumHit[], bass: readonly BassNote[], sound: BassSound, seconds: number, played: number, rows: NonNullable<Drums['rows']>, bpm: number | null = null): string {
  let text = `v${KIT_VERSION};${Math.round(seconds * 1000)};${Math.round(played * 1000)};`;
  for (const h of hits) text += `${Math.round(h.at * 1000)}${isOwnSound(h.sound) ? `~${h.sound}~` : SOUND_CODE[h.sound]}${h.level}${h.gain === undefined ? '' : `g${Math.round(h.gain * 100)}`}${h.by === undefined ? '' : `x${Math.round(h.by * 10000)}`};`;
  // The person's own sounds and where rows sit, only for rows that hit, so beats without either keep their names.
  for (const s of [...new Set(hits.map((h) => h.sound))].sort()) {
    const row = rows[s];
    if (row?.sample) text += `${s}=${sampleKey(row.sample)};`;
    // `s2`: a stereo sound's pan changed (both its sides are heard), and only beats with a sound of the person's own to a side are made again.
    if (row?.pan) text += `${s}<${row.pan}${row.sample ? 's2' : ''};`;
    if (rowHasEffects(row)) text += `${s}+${rowEffectsKey(row!.effects!, bpm)};`;
  }
  // Only when there are some, so beats made before the 808 keep the names their files have.
  // `s2`: a slid note's sound changed (it comes back up to full), and only beats with one are made again.
  for (const b of bass) text += `${Math.round(b.at * 1000)}b${Math.round(b.hz * 100)}${b.slide ? 's2' : ''};`;
  if (bass.length > 0 && sound.drive > 0) text += `d${Math.round(sound.drive * 100)};`;
  if (bass.some((b) => b.slide) && sound.slide !== PLAIN_BASS.slide) text += `${sound.slide};`;
  return hash(text, 0x811c9dc5) + hash(text, 0x01000193);
}

/** FNV-1a, 32 bits, as 8 hex digits: a file's name made from what's in it (`drumsKey`, `tuneKey`). */
export function hash(text: string, seed: number): string {
  let h = seed >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

/** The take a key's drums are: its id, from the key, so two devices making the same drums make one take. */
export function drumTakeId(key: string): string {
  return `drums-${key}`;
}

/** Where a key's drums are kept in the song's folder, apart from the recordings in `audio/`. */
export function drumFile(key: string, ext: string): string {
  return `drums/${key}.${ext}`;
}

/** Whether `track` plays the drums `plan` describes: every clip a window onto them (`madePlaced`). */
export function drumsPlaced(song: Pick<Song, 'takes'>, track: Track, plan: DrumPlan): boolean {
  return madePlaced(song, track, drumTakeId(plan.key), plan.played);
}

/**
 * Puts the drums `plan` describes, made into `file`, on their track: its clips keep where they are and play
 * them (`rebindMade`), and a track with none plays the song's bars and their ring-out from the start, never the
 * run-on. Drum takes no track plays any more are dropped (`withoutUnusedMade`).
 */
export function placeDrums(song: Song, trackId: string, plan: DrumPlan, file: string, now: Date): Song {
  const track = song.tracks.find((t) => t.id === trackId && t.drums);
  if (!track) return song;
  const take = { ...madeTake(drumTakeId(plan.key), file, 'Drums', plan.seconds, plan.played, now), ...(plan.tail === DRUM_TAIL ? {} : { tail: plan.tail }) };
  // Already there (made on the other device, or undone back to): it keeps its id, with the file found here.
  const takes = song.takes.some((t) => t.id === take.id) ? song.takes.map((t) => (t.id === take.id ? { ...t, file, played: plan.played } : t)) : [...song.takes, take];
  const clips = rebindMade(song, track, take.id, plan.played);
  const tracks = song.tracks.map((t) => (t.id === trackId ? { ...t, clips } : t));
  return withoutUnusedMade({ ...song, takes, tracks, updatedAt: now.toISOString() });
}

/**
 * The song as a layer recording plays it: each Drums track goes on past the end of the song into its
 * run-on, so there's still a beat under a recording that runs past the last bar. The song's own bars
 * are cut at the bar line and the run-on joins there, both with a short fade so the join doesn't
 * click. Only for what the engine plays; the song itself never holds these clips.
 */
export function drumsRunOn(song: Song): Song {
  let changed = false;
  const tracks = song.tracks.map((t) => {
    const clip = t.drums ? [...t.clips].sort((x, y) => x.start - y.start).at(-1) : undefined;
    const take = clip ? song.takes.find((x) => x.id === clip.takeId && x.made) : undefined;
    const played = take ? playedOf(song, t) : null;
    // Only a last clip that reaches the end of the song's bars goes on, and only where there is run-on left
    // (drums made before there was one, or with none left under the longest there can be, have none).
    const tail = take?.tail ?? DRUM_TAIL;
    if (!clip || !take || played === null || clip.offset + clip.length < played - 1e-3 || take.duration <= played + tail + 1e-3) return t;
    const end = clip.length - tail;
    changed = true;
    return {
      ...t,
      clips: t.clips.flatMap((c) =>
        c !== clip
          ? [c]
          : [
              { ...withoutFades(clip), length: end, ...fadeFields(clip, 'in'), fadeOut: PUNCH_FADE },
              { id: `${clip.id}-on`, takeId: take.id, start: clip.start + end, offset: clip.offset + clip.length, length: take.duration - clip.offset - clip.length, fadeIn: PUNCH_FADE },
            ],
      ),
    };
  });
  return changed ? { ...song, tracks } : song;
}

/** A Drums track gone quiet: its drums can't be made (`drumsRefusal`), so the ones it had are out of date. Its beats are kept. */
export function clearDrums(song: Song, trackId: string, now: Date): Song {
  if (!song.tracks.some((t) => t.id === trackId && t.drums && t.clips.length > 0)) return song;
  const tracks = song.tracks.map((t) => (t.id === trackId ? { ...t, clips: [] } : t));
  return withoutUnusedMade({ ...song, tracks, updatedAt: now.toISOString() });
}

/**
 * The song without the takes the app made that nothing plays: they're made from beats, notes or a recording, so
 * there's nothing to keep. A stretched take (src/core/stretch.ts) recorded over stays on its track as a lane to go back to. Their files go when the
 * song is next opened (`Library.cleanMadeTakes`, `clearOldStretched`).
 */
export function withoutUnusedMade(song: Song): Song {
  const used = new Set(song.tracks.flatMap((t) => [...t.clips, ...(t.lanes ?? [])].map((c) => c.takeId)));
  return song.takes.some((t) => t.made && !used.has(t.id)) ? { ...song, takes: song.takes.filter((t) => !t.made || used.has(t.id)) } : song;
}

/** Changes one beat of a Drums track: `fn` is given the beat the stretch plays now (its own or the other bars'), and its answer becomes the stretch's own. */
export function editBeat(song: Song, trackId: string, key: string, fn: (beat: DrumBeat) => DrumBeat, now: Date): Song {
  const n = stepsPerBar(song);
  let changed = false;
  const tracks = song.tracks.map((t) => {
    if (t.id !== trackId || !t.drums) return t;
    const next = fn(beatFor(t.drums, key));
    const beat = withBars({ steps: {}, swing: clampSwing(next.swing), ...(next.fill ? { fill: tidySteps(next.fill, n) } : {}) }, barsOf(next).map((b) => tidySteps(b, n)));
    changed = true;
    return { ...t, drums: { ...t.drums, beats: { ...t.drums.beats, [key]: beat } } };
  });
  return changed ? { ...song, tracks, updatedAt: now.toISOString() } : song;
}

/** A fill turned on (starting from `STARTER_FILL`) or off. */
export function withFill(beat: DrumBeat, on: boolean): DrumBeat {
  if (!on) {
    const { fill: _gone, ...rest } = beat;
    return rest;
  }
  return beat.fill ? beat : { ...beat, fill: STARTER_FILL };
}

/** A track's beats and 808 sound as read from a song file: rows of steps (`hitValue`), swing and drive in range. Null when it has no beats. */
export function parseDrums(v: unknown): Drums | null {
  if (!v || typeof v !== 'object') return null;
  const raw = (v as { beats?: unknown }).beats;
  if (!raw || typeof raw !== 'object') return null;
  const beats: Record<string, DrumBeat> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!value || typeof value !== 'object') continue;
    const b = value as { steps?: unknown; moreBars?: unknown; fill?: unknown; swing?: unknown };
    const fill = parseSteps(b.fill);
    const more = Array.isArray(b.moreBars) ? b.moreBars.map((m) => parseSteps(m) ?? {}) : [];
    const beat: DrumBeat = { steps: {}, swing: clampSwing(typeof b.swing === 'number' ? b.swing : 0), ...(fill ? { fill } : {}) };
    beats[key] = withBars(beat, [parseSteps(b.steps) ?? {}, ...more]);
  }
  const { bassDrive, bassSlide, rows, instrument } = v as { bassDrive?: unknown; bassSlide?: unknown; rows?: unknown; instrument?: unknown };
  const app = parsePlugins([instrument])?.[0];
  return { beats, ...bassSoundFields(bassDrive, bassSlide), ...rowsField(rows), ...(app ? { instrument: app } : {}) };
}

function parseSteps(v: unknown): DrumSteps | null {
  if (!v || typeof v !== 'object') return null;
  const out: DrumSteps = {};
  for (const sound of soundsOfSteps(v as DrumSteps)) {
    const row = (v as Record<string, unknown>)[sound];
    if (Array.isArray(row)) out[sound] = row.slice(0, MOST_STEPS).map(validValue);
  }
  const bass = (v as Record<string, unknown>).bass;
  if (Array.isArray(bass)) out.bass = bass.slice(0, MOST_STEPS).map((x) => (bassOf(x as number) ? (x as number) : 0));
  return out;
}

// ==== The sounds ====

/** A biquad filter (Robert Bristow-Johnson's cookbook), run over `x` in place. */
function biquad(x: Float32Array, kind: 'highpass' | 'bandpass', freq: number, q: number, rate: number): void {
  const w = (2 * Math.PI * Math.min(freq, rate * 0.45)) / rate;
  const alpha = Math.sin(w) / (2 * q);
  const cos = Math.cos(w);
  let b0: number, b1: number, b2: number;
  if (kind === 'highpass') {
    b0 = (1 + cos) / 2;
    b1 = -(1 + cos);
    b2 = (1 + cos) / 2;
  } else {
    b0 = alpha;
    b1 = 0;
    b2 = -alpha;
  }
  const a0 = 1 + alpha;
  const a1 = -2 * cos;
  const a2 = 1 - alpha;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const y = (b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
    x2 = x1;
    x1 = x[i];
    y2 = y1;
    y1 = y;
    x[i] = y;
  }
}

function noise(length: number, seed: number): Float32Array {
  const rand = seeded(seed);
  const out = new Float32Array(length);
  for (let i = 0; i < length; i++) out[i] = rand() * 2 - 1;
  return out;
}

/** A sine whose pitch falls from `high` to `low` (`fall` seconds to get most of the way), dying away over `decay`. */
function drop(length: number, rate: number, high: number, low: number, fall: number, decay: number): Float32Array {
  const out = new Float32Array(length);
  let phase = 0;
  for (let i = 0; i < length; i++) {
    const t = i / rate;
    phase += (2 * Math.PI * (low + (high - low) * Math.exp(-t / fall))) / rate;
    out[i] = Math.sin(phase) * Math.exp(-t / decay);
  }
  return out;
}

/**
 * Scaled so its loudest sample is `peak`, with a 1 ms fade in so it doesn't click, and its last 8 ms
 * faded to nothing: a kick or a tom is still ringing where its length runs out (about a twentieth of
 * its peak), and stopping there is a tick after every hit.
 */
function shaped(x: Float32Array, rate: number, peak: number): Float32Array {
  let most = 0;
  for (const v of x) most = Math.max(most, Math.abs(v));
  const gain = most > 0 ? peak / most : 0;
  const ramp = Math.max(1, Math.round(rate * 0.001));
  const tail = Math.min(x.length, Math.max(1, Math.round(rate * 0.008)));
  for (let i = 0; i < x.length; i++) {
    const left = x.length - 1 - i;
    x[i] *= gain * (i < ramp ? i / ramp : 1) * (left < tail ? left / tail : 1);
  }
  return x;
}

/**
 * Metal jingles struck together: a tone at each of `tones`, a little out of tune from strike to strike, dying
 * away over `decay` (the higher ones sooner), started again at each of `strikes`, with `hiss` of noise mixed in.
 */
function jingles(length: number, rate: number, tones: readonly number[], decay: number, strikes: readonly number[], seed: number, hiss: number): Float32Array {
  const rand = seeded(seed);
  const out = noise(length, seed + 100);
  biquad(out, 'highpass', 6000, 0.7, rate);
  for (let i = 0; i < length; i++) out[i] *= hiss * strikes.reduce((sum, at) => (i / rate >= at ? sum + Math.exp(-(i / rate - at) / (decay * 0.6)) : sum), 0);
  for (const at of strikes) {
    for (const tone of tones) {
      const hz = tone * (1 + (rand() - 0.5) * 0.04);
      if (hz > rate * 0.45) continue;
      const from = Math.round(at * rate);
      const phase = rand() * 2 * Math.PI;
      const fall = decay * Math.sqrt(tones[0] / tone);
      for (let i = from; i < length; i++) {
        const t = (i - from) / rate;
        out[i] += (Math.sin(2 * Math.PI * hz * t + phase) * Math.exp(-t / fall)) / tones.length;
      }
    }
  }
  return out;
}

/** Each sound once, at full strength, at `rate`. The same every time, so the same beats make the same file. */
export function drumVoices(rate = OUTPUT_RATE): Record<KitSound, Float32Array> {
  const len = (s: number) => Math.round(s * rate);

  const kick = drop(len(0.5), rate, 160, 48, 0.035, 0.18);
  const click = noise(len(0.006), 1);
  for (let i = 0; i < click.length; i++) kick[i] += click[i] * 0.25 * (1 - i / click.length);

  const snareLen = len(0.3);
  const snare = drop(snareLen, rate, 240, 185, 0.02, 0.06);
  const snareNoise = noise(snareLen, 2);
  biquad(snareNoise, 'highpass', 1800, 0.7, rate);
  for (let i = 0; i < snareLen; i++) snare[i] = snare[i] * 0.6 + snareNoise[i] * 1.4 * Math.exp(-i / rate / 0.075);

  const clapLen = len(0.35);
  const clap = noise(clapLen, 3);
  biquad(clap, 'bandpass', 1200, 1.4, rate);
  for (let i = 0; i < clapLen; i++) {
    const t = i / rate;
    // Three quick slaps, then the room after them.
    let env = 0;
    for (const at of [0, 0.011, 0.022]) if (t >= at) env = Math.max(env, Math.exp(-(t - at) / 0.005));
    if (t >= 0.03) env = Math.max(env, 0.7 * Math.exp(-(t - 0.03) / 0.1));
    clap[i] *= env;
  }

  const hatSource = (length: number, seed: number) => {
    const x = noise(length, seed);
    biquad(x, 'highpass', 7000, 0.7, rate);
    return x;
  };
  const hat = hatSource(len(0.1), 4);
  for (let i = 0; i < hat.length; i++) hat[i] *= Math.exp(-i / rate / 0.025);
  const openHat = hatSource(len(0.6), 5);
  for (let i = 0; i < openHat.length; i++) openHat[i] *= Math.exp(-i / rate / 0.2);

  const tom = drop(len(0.45), rate, 170, 100, 0.06, 0.15);

  // A big thin plate: low metal tones under a wash of noise, the brightest of it gone first.
  const crash = jingles(len(CRASH_SECONDS), rate, [410, 587, 853, 1270, 1890, 2830], 0.75, [0], 9, 0);
  const wash = noise(crash.length, 10);
  biquad(wash, 'highpass', 2600, 0.6, rate);
  const splash = noise(crash.length, 11);
  biquad(splash, 'highpass', 6500, 0.7, rate);
  for (let i = 0; i < crash.length; i++) {
    const t = i / rate;
    crash[i] = crash[i] * 0.7 + wash[i] * 0.55 * Math.exp(-t / 0.55) + splash[i] * (0.8 * Math.exp(-t / 0.06) + 0.35 * Math.exp(-t / 0.3));
  }

  // Small jingles: high tones that don't line up, over a little noise, shaken twice close together.
  const tambourine = jingles(len(0.3), rate, [5400, 6900, 8300, 9700, 11300], 0.09, [0, 0.018], 6, 0.5);
  // Beads thrown forward: noise that swells before it stops.
  const shaker = noise(len(0.13), 7);
  biquad(shaker, 'bandpass', 6500, 0.8, rate);
  for (let i = 0; i < shaker.length; i++) {
    const t = i / rate;
    shaker[i] *= t < 0.035 ? (t / 0.035) ** 2 : Math.exp(-(t - 0.035) / 0.022);
  }
  // Bells on a strap: lower and longer than a tambourine's jingles, landing a few at a time.
  const sleighBells = jingles(len(0.6), rate, [3150, 3720, 4480, 5230, 6310, 7450], 0.17, [0, 0.013, 0.031], 8, 0.12);

  return {
    kick: shaped(kick, rate, 0.9),
    snare: shaped(snare, rate, 0.7),
    clap: shaped(clap, rate, 0.6),
    hat: shaped(hat, rate, 0.3),
    openHat: shaped(openHat, rate, 0.3),
    tom: shaped(tom, rate, 0.65),
    crash: shaped(crash, rate, 0.5),
    tambourine: shaped(tambourine, rate, 0.32),
    shaker: shaped(shaker, rate, 0.3),
    sleighBells: shaped(sleighBells, rate, 0.3),
  };
}

/** How loud a hit plays: a plain hit is a little over half a louder one. */
function levelGain(level: number): number {
  return level >= 2 ? 1 : PLAIN_GAIN;
}

/** How long an 808 rings after its last note, how fast it dies away, and how long a slid note takes to come back up to full. */
const BASS_RING = 1.2;
const BASS_FADE = 0.9;
const BASS_LIFT = 0.03;
/** The bend every 808 has, and how much Drive adds to it at full. */
const BASS_BEND = 1.6;
const MOST_BEND = 10;
/** How far off center Drive pushes the wave at full: bent unevenly, it gains the even overtones as well as the odd. */
const MOST_LEAN = 0.35;

/**
 * The 808's wave for a drive: a sine bent over, more as it's driven, which adds the higher tones a small
 * speaker can play. Kept centered on zero, and as loud overall as it is undriven, so Drive changes the tone
 * and not the balance. With none it is the wave the 808 always had.
 */
function bassShape(drive: number): (sine: number) => number {
  if (drive <= 0) return (x) => Math.tanh(BASS_BEND * x);
  const bend = BASS_BEND + drive * MOST_BEND;
  const lean = drive * MOST_LEAN;
  // Its middle and its power over one turn, against the undriven wave's.
  const points = 2048;
  let sum = 0, power = 0, plain = 0;
  for (let i = 0; i < points; i++) {
    const sine = Math.sin((2 * Math.PI * i) / points);
    const v = Math.tanh(bend * (sine + lean));
    sum += v;
    power += v * v;
    plain += Math.tanh(BASS_BEND * sine) ** 2;
  }
  const middle = sum / points;
  const gain = Math.sqrt(plain / points / (power / points - middle * middle));
  return (x) => (Math.tanh(bend * (x + lean)) - middle) * gain;
}

/**
 * The 808 added to `out`: one note at a time, a sine that starts a little high and falls onto its pitch,
 * rings out, and is cut by the next note. A note that slides isn't cut: the next note's pitch is reached by
 * gliding from wherever the last one had got to, and it comes back up to full as it starts, so it's as loud
 * as a new note without the start of one. A note still sounding where the file ends is faded over its last
 * 8 ms, as a drum hit is.
 */
export function renderBass(out: Float32Array, notes: readonly BassNote[], sound: BassSound, rate: number): void {
  const shape = bassShape(sound.drive);
  const glide = BASS_SLIDE_SECONDS[sound.slide];
  let i = 0;
  while (i < notes.length) {
    // The notes of one sound: this one and each that the one before slides into.
    let last = i;
    while (notes[last].slide && last + 1 < notes.length) last++;
    const first = notes[i];
    const stop = Math.min(last + 1 < notes.length ? notes[last + 1].at : Infinity, notes[last].at + BASS_RING, out.length / rate);
    const from = Math.round(first.at * rate);
    const to = Math.min(out.length, Math.round(stop * rate));
    let phase = 0;
    // The note playing, and the pitch and level the sound had as it began.
    let playing = i;
    let hz = first.hz;
    let level = 1;
    let fromHz = hz;
    let fromLevel = 1;
    for (let k = from; k < to; k++) {
      if (k < 0) continue;
      const t = k / rate;
      while (playing < last && t >= notes[playing + 1].at) {
        playing++;
        fromHz = hz;
        fromLevel = level;
      }
      const into = t - notes[playing].at;
      hz = playing === i ? first.hz : fromHz * Math.pow(notes[playing].hz / fromHz, Math.min(1, into / glide));
      level = (playing === i ? 1 : fromLevel + (1 - fromLevel) * Math.min(1, into / BASS_LIFT)) * Math.exp(-into / BASS_FADE);
      const since = t - first.at;
      const drop = since < 0.04 ? 1 + 0.6 * (1 - since / 0.04) : 1;
      phase += (2 * Math.PI * hz * drop) / rate;
      const attack = Math.min(1, since / 0.004);
      const ring = k >= to - Math.round(rate * 0.008) ? (to - k) / Math.round(rate * 0.008) : 1;
      out[k] += shape(Math.sin(phase)) * 0.6 * attack * level * ring;
    }
    i = last + 1;
  }
}

/** One 808 note on its own, for hearing a pitch before it is put in a beat: the same sound `renderBass` makes in the beat. */
export function bassVoice(key: string, note: number, drive: number, rate = OUTPUT_RATE): Float32Array {
  const out = new Float32Array(Math.round(BASS_RING * rate));
  renderBass(out, [{ at: 0, hz: bassHz(key, note), slide: false }], { ...PLAIN_BASS, drive }, rate);
  return out;
}

/**
 * The drums as samples at `rate`, `seconds` long, yielding how far along it is (0 to 1) now and then
 * so a screen can draw. One channel, or two (left, right) when a row sits to a side or plays a stereo
 * sound. A row plays Tinpan's sound, or the person's own from `voicing`, already trimmed and tuned
 * (src/core/drumSamples.ts). An open hat is cut short by the next hat, as on a drum machine, and a sound
 * of the person's own by whichever row they chose. Where hits pile up past full scale they're bent back
 * rather than clipped. A hit still sounding where the file ends is faded out over the file's last 8 ms
 * rather than stopped dead, which is a click.
 */
export function* renderDrums(hits: readonly DrumHit[], bass: readonly BassNote[], bassSound: BassSound, seconds: number, rate = OUTPUT_RATE, voicing: DrumVoicing = NO_VOICING, only?: (sound: DrumSound) => boolean): Generator<number, Float32Array[]> {
  const voices = drumVoices(rate);
  const frames = Math.max(1, Math.round(seconds * rate));
  const stereo = hits.some((h) => (!only || only(h.sound)) && ((voicing.rows[h.sound]?.pan ?? 0) !== 0 || (voicing.samples.get(h.sound)?.length ?? 1) > 1));
  const out = Array.from({ length: stereo ? 2 : 1 }, () => new Float32Array(frames));
  // From every hit, so a row rendered on its own is still cut off by the ones left out of it.
  const cuts = chokeTimes(hits, voicing.rows);
  /** Each sound as a row plays it, duller for a softer hit and sat where the row is, kept so every hit doesn't make it again. */
  const heard = new Map<string, readonly Float32Array[]>();
  let cutOff = false;
  for (let h = 0; h < hits.length; h++) {
    const hit = hits[h];
    const at = Math.round(hit.at * rate);
    const row = voicing.rows[hit.sound];
    // A row with a sample that wasn't handed over, or one of the person's own with none, plays nothing.
    let channels = only && !only(hit.sound) ? undefined : row?.sample ? voicing.samples.get(hit.sound) : isOwnSound(hit.sound) ? undefined : [voices[hit.sound]];
    if (!channels) continue;
    const cutoff = row?.sample?.soft ? softCutoff(hitLoudness(hit)) : null;
    const pan = row?.pan ?? 0;
    if (cutoff !== null || pan !== 0) {
      const id = `${hit.sound} ${cutoff}`;
      channels = heard.get(id) ?? panned(cutoff === null ? channels : lowPass(channels, rate, cutoff), pan);
      heard.set(id, channels);
    }
    const whole = channels[0].length;
    const length = Number.isFinite(cuts[h]) ? Math.min(whole, Math.round(cuts[h] * rate) - at) : whole;
    const fade = Math.min(length, Math.round(rate * 0.005));
    const gain = hitLoudness(hit);
    if (at + length > frames) cutOff = true;
    for (let c = 0; c < out.length; c++) {
      const voice = channels[Math.min(c, channels.length - 1)];
      for (let i = 0; i < length && at + i < frames; i++) {
        if (at + i < 0) continue;
        const end = i >= length - fade && length < whole ? (length - i) / fade : 1;
        out[c][at + i] += voice[i] * gain * end;
      }
    }
    if (h % 64 === 63) yield h / hits.length;
  }
  for (const channel of out) {
    renderBass(channel, bass, bassSound, rate);
    softClip(channel);
    if (cutOff) {
      const tail = Math.min(channel.length, Math.max(1, Math.round(rate * 0.008)));
      for (let i = 0; i < tail; i++) channel[channel.length - 1 - i] *= i / tail;
    }
  }
  return out;
}
