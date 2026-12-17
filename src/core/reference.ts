import { DEFAULT_EFFECTS, nativeEffects, NO_EFFECT_LINES } from './effects';
import { barOneOf } from './grid';
import { pitchLabel } from './eq';
import { fromDb } from './loudness';
import { NO_SONG_REVERB, type NativeSongReverb } from './songReverb';
import { SPECTRUM_FREQS, type Spectrum } from './spectrum';
import type { MixEntry } from './timeline';
import type { Song, Track } from './types';
import { LEAST_VOLUME_DB, MOST_VOLUME_DB } from './volume';
import { NO_WHOLE_MIX, type NativeWholeMix } from './wholeMix';

/**
 * Comparing the mix with a reference: a finished song (or a cover's original) on a reference track
 * (src/core/cover.ts), heard in place of the mix while the song plays. Both keep playing in time and
 * switching is only who is heard (`comparedSound`), so it's instant. The reference plays as it is,
 * without the track's effects, the song reverb or the whole mix, and at the mix's loudness when Same
 * loudness is on (`matchDb`), so the louder one doesn't just sound better. Nothing of this is saved
 * with the song: like Hear in mono, it's how the song is being listened to now.
 */

export type Hearing = 'mix' | 'reference';

export interface Comparing {
  hearing: Hearing;
  /** The reference track chosen. When it's gone, the first one there is (`compareTrack`). */
  trackId: string | null;
  sameLoudness: boolean;
  /** How far the reference is turned up (+) or down (−) to match the mix, in dB; null until measured. */
  matchDb: number | null;
}

export function startComparing(hearing: Hearing): Comparing {
  return { hearing, trackId: null, sameLoudness: true, matchDb: null };
}

/** The reference tracks the mix can be compared with: those with something on them. */
export function compareTracks(song: Pick<Song, 'tracks'>): Track[] {
  return song.tracks.filter((t) => t.reference && t.clips.length > 0);
}

/** The reference being compared with: the one chosen, or the first when it's gone. Null with none. */
export function compareTrack(song: Pick<Song, 'tracks'>, comparing: Pick<Comparing, 'trackId'>): Track | null {
  const all = compareTracks(song);
  return all.find((t) => t.id === comparing.trackId) ?? all[0] ?? null;
}

/** What the mixer's Compare button says: which reference, or that there's none yet. */
export function compareSummary(song: Pick<Song, 'tracks' | 'streamReference'>, comparing: Pick<Comparing, 'trackId'> | null): string {
  if (song.streamReference) return `With ${song.streamReference.title}`;
  const ref = compareTrack(song, { trackId: comparing?.trackId ?? null });
  return ref ? `With ${ref.name}` : 'No reference yet';
}

/** The reference's level while it's heard: matched to the mix when Same loudness is on and it's been measured, otherwise as recorded. */
export function referenceGain(comparing: Pick<Comparing, 'sameLoudness' | 'matchDb'>): number {
  return comparing.sameLoudness && comparing.matchDb !== null ? fromDb(comparing.matchDb) : 1;
}

/** What the engine plays: the tracks, the song reverb and the whole mix. */
export interface Sound {
  mix: MixEntry[];
  songReverb: NativeSongReverb;
  wholeMix: NativeWholeMix;
}

/**
 * The sound while comparing. Hearing the mix, every reference track is silent. Hearing the reference,
 * every other track is, and the reference plays as it was recorded: no effects (plugins turned off,
 * so nothing has to be opened again on the way back), no pan, volume line, song reverb or song echo, and no whole
 * mix. Unchanged when not comparing or with no reference to compare with.
 */
export function comparedSound(song: Pick<Song, 'tracks' | 'bpm' | 'beatsPerBar' | 'barOne'>, sound: Sound, comparing: Comparing | null): Sound {
  if (!comparing) return sound;
  const ref = compareTrack(song, comparing);
  if (!ref) return sound;
  if (comparing.hearing === 'mix') {
    const references = new Set(song.tracks.filter((t) => t.reference).map((t) => t.id));
    return { ...sound, mix: sound.mix.map((m) => (references.has(m.trackId) ? { ...m, gain: 0 } : m)) };
  }
  const flat = { ...nativeEffects(DEFAULT_EFFECTS, song.bpm, song.beatsPerBar, barOneOf(song)), ...NO_EFFECT_LINES };
  return {
    mix: sound.mix.map((m) =>
      m.trackId === ref.id
        ? { ...m, ...flat, gain: referenceGain(comparing), pan: 0, volumeLine: [], send: 0, panLine: [], sendLine: [], echoSend: 0, echoSendLine: [], plugins: m.plugins.map((p) => ({ ...p, on: false })) }
        : { ...m, gain: 0, send: 0, sendLine: [], echoSend: 0, echoSendLine: [] },
    ),
    songReverb: NO_SONG_REVERB,
    wholeMix: NO_WHOLE_MIX,
  };
}

/** What's measured to match the two: each as it's heard while comparing, the reference at its own level. */
export function measuredSound(song: Pick<Song, 'tracks' | 'bpm' | 'beatsPerBar'>, sound: Sound, trackId: string, hearing: Hearing): Sound {
  return comparedSound(song, sound, { hearing, trackId, sameLoudness: false, matchDb: null });
}

/**
 * How far to turn the reference to be as loud as the mix, from both in LUFS: to the half dB, within a
 * track's volume range. Null when either is silent.
 */
export function matchDb(mixLufs: number, referenceLufs: number): number | null {
  if (!Number.isFinite(mixLufs) || !Number.isFinite(referenceLufs)) return null;
  const db = Math.round((mixLufs - referenceLufs) * 2) / 2;
  return Math.min(MOST_VOLUME_DB, Math.max(LEAST_VOLUME_DB, db));
}

/** What Same loudness says it did. */
export function matchLabel(db: number): string {
  if (Math.abs(db) < 0.5) return 'The reference is already as loud as your mix.';
  return `The reference is turned ${db < 0 ? 'down' : 'up'} ${Math.abs(db)} dB to match your mix.`;
}

// ==== Where the two spectra differ ====

/** A stretch of pitches where the mix is louder (`more`) or quieter than the reference. */
export interface Difference {
  more: boolean;
  /** Where it starts and ends, and where it differs most, in Hz. */
  from: number;
  to: number;
  at: number;
  /** By how much at most, in dB. */
  by: number;
  /** Whether it runs to the lowest or highest pitch compared, so it's "below" or "above" rather than "around". */
  low: boolean;
  high: boolean;
}

const COMPARED_LOWEST = 30;
const COMPARED_HIGHEST = 16000;
/** Points either side averaged, a third of an octave, so one note doesn't count as a difference. */
const SMOOTHING = 4;
/** How far apart, in dB, before a stretch counts. */
const DIFFERS_BY = 3;
/** The fewest points a stretch spans: a quarter of an octave. */
const NARROWEST = 3;

/** The mix less the reference at each pitch compared; null outside the range or where either is missing. */
function differencesOf(mix: Spectrum, reference: Spectrum): (number | null)[] {
  return SPECTRUM_FREQS.map((f, i) => {
    const a = mix[i];
    const b = reference[i];
    return f >= COMPARED_LOWEST && f <= COMPARED_HIGHEST && a !== null && a !== undefined && b !== null && b !== undefined ? a - b : null;
  });
}

/** The median difference, or null when less than half the range was heard in both. */
function medianOf(raw: readonly (number | null)[]): number | null {
  const known = raw.filter((d): d is number => d !== null).sort((x, y) => x - y);
  const inRange = SPECTRUM_FREQS.filter((f) => f >= COMPARED_LOWEST && f <= COMPARED_HIGHEST).length;
  return known.length < inRange / 2 ? null : known[Math.floor(known.length / 2)];
}

/**
 * The reference's spectrum moved up or down by the median difference, so on a graph it lies over the
 * mix's and what shows is the balance between pitches, as `spectrumDifferences` compares it.
 * Unchanged when too little of either was heard.
 */
export function linedUp(mix: Spectrum, reference: Spectrum): Spectrum {
  const median = medianOf(differencesOf(mix, reference));
  return median === null ? reference : reference.map((v) => (v === null ? null : v + median));
}

/**
 * Where the mix and the reference differ most, biggest first. Both are lined up by the median
 * difference, so only the balance between pitches counts, not which is louder overall. Empty when they
 * are within `DIFFERS_BY` everywhere, or when too little of either was heard.
 */
export function spectrumDifferences(mix: Spectrum, reference: Spectrum, most = 3): Difference[] {
  const raw = differencesOf(mix, reference);
  const median = medianOf(raw);
  if (median === null) return [];
  const smooth = raw.map((d, i) => {
    if (d === null) return null;
    let sum = 0;
    let n = 0;
    for (let j = Math.max(0, i - SMOOTHING); j <= Math.min(raw.length - 1, i + SMOOTHING); j++) {
      const e = raw[j];
      if (e === null) continue;
      sum += e - median;
      n++;
    }
    return sum / n;
  });
  const first = smooth.findIndex((d) => d !== null);
  let last = smooth.length - 1;
  while (last >= 0 && smooth[last] === null) last--;

  const found: (Difference & { area: number })[] = [];
  let i = 0;
  while (i < smooth.length) {
    const d = smooth[i];
    if (d === null || Math.abs(d) < DIFFERS_BY) {
      i++;
      continue;
    }
    const more = d > 0;
    let j = i;
    let area = 0;
    let peak = i;
    while (j < smooth.length) {
      const e = smooth[j];
      if (e === null || Math.abs(e) < DIFFERS_BY || e > 0 !== more) break;
      area += Math.abs(e);
      if (Math.abs(e) > Math.abs(smooth[peak] as number)) peak = j;
      j++;
    }
    if (j - i >= NARROWEST) {
      found.push({
        more,
        from: SPECTRUM_FREQS[i],
        to: SPECTRUM_FREQS[j - 1],
        at: SPECTRUM_FREQS[peak],
        by: Math.round(Math.abs(smooth[peak] as number)),
        low: i === first,
        high: j - 1 === last,
        area,
      });
    }
    i = j;
  }
  return found
    .sort((a, b) => b.area - a.area)
    .slice(0, most)
    .map(({ area: _area, ...d }) => d);
}

/**
 * A pitch rounded for a sentence rather than an EQ setting: to 5 Hz under 100 Hz, 10 Hz under 1 kHz,
 * half a kHz under 10 kHz and a whole one above, so a stretch of pitches reads "8.5 kHz", not "8.61 kHz".
 */
export function roughPitch(hz: number): number {
  if (hz < 100) return Math.round(hz / 5) * 5;
  if (hz < 1000) return Math.round(hz / 10) * 10;
  if (hz < 10000) return Math.round(hz / 500) * 500;
  return Math.round(hz / 1000) * 1000;
}

/** A difference as the Compare panel says it: "More around 300 Hz", "Less above 8.5 kHz", "Less below 80 Hz". */
export function differenceLabel(d: Difference): string {
  const at = (hz: number) => pitchLabel(roughPitch(hz));
  const where = d.low && !d.high ? `below ${at(d.to)}` : d.high && !d.low ? `above ${at(d.from)}` : `around ${at(d.at)}`;
  return `${d.more ? 'More' : 'Less'} ${where}`;
}
