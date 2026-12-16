import { effectsOf } from './effects';
import { EQ_MOST_BANDS, pitchLabel, roundPitch, withBandAdded } from './eq';
import { LOUDNESS_TARGET, type MixLoudness } from './mixdown';
import { addToSpectrum, alreadyCut, cutFallsShort, cutFor, cutOffered, CUT_DEEPEST, emptySpectrumSum, ringingPitch, SPECTRUM_FREQS, spectrumDb, spectrumReads, type Spectrum, type SpectrumSum } from './spectrum';
import { loudPlaces } from './levels';
import type { Clip, EqBand, Song, Track, TrackEffects } from './types';
import { songMixOf } from './mixVersions';
import { editSong, editTrack } from './song';
import { wholeMixOf } from './wholeMix';

/**
 * Check the mix: six things worth a listen, each passed or flagged, with a fix to try. The app plays
 * each track (through its effects and group, as a stem in Share, each track) and the whole mix through
 * once without sound, reads pieces spread through each (src/state/mixCheck.ts), and everything here
 * works from what it heard: tracks loud at the same pitches, a track ringing at one pitch, a track or
 * the mix thinning out in mono, recordings that clipped, the mix leaning to one side, and how hard
 * Share mix's limiter has to work. These are suggestions to listen for, not rules.
 */

// ==== What was heard ====

/** A sound summed piece by piece: its spectrum (left and right together), and the energy of each side and of the two as one. */
export interface Heard {
  spectrum: SpectrumSum;
  left: number;
  right: number;
  /** Of (left + right) / 2: what's left when the two play as one, as on a phone speaker. */
  mono: number;
  samples: number;
}

export function nothingHeard(rate: number): Heard {
  return { spectrum: emptySpectrumSum(rate), left: 0, right: 0, mono: 0, samples: 0 };
}

/** Adds a piece: `samples` interleaved when `channels` is 2 (src/core/pcm.ts `splitChannels`), else one channel heard on both sides. */
export function addHeard(heard: Heard, samples: Float32Array, channels: number): Heard {
  const two = channels === 2;
  const n = two ? samples.length >> 1 : samples.length;
  const mid = new Float32Array(n);
  let left = 0;
  let right = 0;
  let mono = 0;
  for (let i = 0; i < n; i++) {
    const l = two ? samples[2 * i] : samples[i];
    const r = two ? samples[2 * i + 1] : samples[i];
    const m = (l + r) / 2;
    mid[i] = m;
    left += l * l;
    right += r * r;
    mono += m * m;
  }
  return { spectrum: addToSpectrum(heard.spectrum, mid), left: heard.left + left, right: heard.right + right, mono: heard.mono + mono, samples: heard.samples + n };
}

const db = (x: number) => 10 * Math.log10(Math.max(x, 1e-20));

/**
 * How much quieter it is with left and right played as one, in dB (0 for a part in the middle). A part
 * panned all the way to one side loses 3 dB; a wide part whose sides cancel loses much more.
 */
export function monoLossDb(heard: Heard): number {
  const both = (heard.left + heard.right) / 2;
  if (both <= 0) return 0;
  return Math.max(0, -db(heard.mono / both));
}

/** How much louder the left side is than the right, in dB (negative leans right). */
export function leanDb(heard: Pick<Heard, 'left' | 'right'>): number {
  if (heard.left <= 0 && heard.right <= 0) return 0;
  return db(heard.left) - db(heard.right);
}

// ==== The checks ====

export type MixCheckKind = 'crowding' | 'ringing' | 'mono' | 'clipping' | 'balance' | 'loudness';

/** What each check is called, in the order the panel lists them. */
export const MIX_CHECKS: readonly { kind: MixCheckKind; name: string }[] = [
  { kind: 'crowding', name: 'Tracks crowding each other' },
  { kind: 'ringing', name: 'Ringing' },
  { kind: 'mono', name: 'Mono' },
  { kind: 'clipping', name: 'Clipping' },
  { kind: 'balance', name: 'Left and right' },
  { kind: 'loudness', name: 'Loudness' },
];

/**
 * What a flagged check's button does, in the panel without leaving it (`applyFix`): add a cut to a track's EQ,
 * narrow a track or the whole mix, turn on Glue, or show a track's pan. Only a track whose EQ has no room for
 * another band opens the track, since which band to give up is a choice to make there.
 */
export type MixFix =
  | { kind: 'cut'; trackId: string; band: EqBand; label: string }
  /** Several cuts at once, each on its own track: one change, so one undo. */
  | { kind: 'cuts'; cuts: { trackId: string; band: EqBand }[]; label: string }
  | { kind: 'track'; trackId: string; label: string }
  | { kind: 'width'; trackId: string; label: string }
  | { kind: 'pan'; trackId: string; label: string }
  | { kind: 'glue'; label: string }
  | { kind: 'mixWidth'; label: string };

/** Where Stereo width starts when a mono fix narrows a track or the mix: half way to mono, which the slider then moves. */
export const MONO_NARROW = 0.5;

/** The song with the fix made: what its button does. A pan only shows its slider, so it changes nothing. */
export function applyFix(song: Song, fix: MixFix): Song {
  const now = new Date();
  const cutTrack = (s: Song, trackId: string, band: EqBand) => {
    const track = s.tracks.find((t) => t.id === trackId);
    // A track already cut there (by another button of this check, say) isn't cut twice.
    return track && !alreadyCuts(track, band.at) ? editTrack(s, track.id, { effects: withCut(track, band) }, now) : s;
  };
  switch (fix.kind) {
    case 'cut':
      return cutTrack(song, fix.trackId, fix.band);
    case 'cuts':
      return fix.cuts.reduce((next, cut) => cutTrack(next, cut.trackId, cut.band), song);
    case 'width': {
      const track = song.tracks.find((t) => t.id === fix.trackId);
      if (!track) return song;
      const effects = effectsOf(track);
      return editTrack(song, track.id, { effects: { ...effects, width: { ...effects.width, on: true, amount: MONO_NARROW } } }, now);
    }
    case 'glue': {
      const m = wholeMixOf(song);
      return editSong(song, { wholeMix: { ...m, glue: { ...m.glue, on: true } } }, now);
    }
    case 'mixWidth': {
      const m = wholeMixOf(song);
      return editSong(song, { wholeMix: { ...m, width: { ...m.width, on: true, amount: MONO_NARROW } } }, now);
    }
    case 'track':
    case 'pan':
      return song;
  }
}

/** Puts back what `applyFix` changed, as `before` (the song it was made on) had it, leaving everything since alone. */
export function undoFix(before: Song, fix: MixFix): (s: Song) => Song {
  const now = new Date();
  const ids = fix.kind === 'cuts' ? fix.cuts.map((c) => c.trackId) : fix.kind === 'cut' || fix.kind === 'width' ? [fix.trackId] : [];
  return (s) => {
    let next = s;
    for (const id of ids) {
      const was = before.tracks.find((t) => t.id === id);
      if (was && next.tracks.some((t) => t.id === id)) next = editTrack(next, id, { effects: effectsOf(was) }, now);
    }
    if (fix.kind === 'glue') next = editSong(next, { wholeMix: { ...wholeMixOf(next), glue: wholeMixOf(before).glue } }, now);
    if (fix.kind === 'mixWidth') next = editSong(next, { wholeMix: { ...wholeMixOf(next), width: wholeMixOf(before).width } }, now);
    return next;
  };
}

/** What a cut says once it's made, in place of its button; the other fixes show their controls instead. */
export function fixDone(fix: MixFix, song: Song): string | null {
  if (fix.kind === 'cut') {
    const track = song.tracks.find((t) => t.id === fix.trackId);
    return track ? `Cut added to ${track.name}'s EQ at ${pitchLabel(fix.band.at)}.` : null;
  }
  if (fix.kind === 'cuts') return `Cuts added to ${fix.cuts.length} tracks.`;
  return null;
}

/** What a fix's button says on this song: Glue already on is adjusted, not turned on. */
export function fixLabel(fix: MixFix, song: Song): string {
  return fix.kind === 'glue' && wholeMixOf(song).glue.on ? 'Adjust Glue' : fix.label;
}

export interface MixCheckResult {
  kind: MixCheckKind;
  name: string;
  flagged: boolean;
  /** What was found, in a sentence or two. */
  text: string;
  /** For a result that is several findings at once: each with its own fix; `fix` then applies them all. */
  items?: { text: string; fix: MixFix | null }[];
  fix: MixFix | null;
}

/** One track as the check heard it, alone through its effects and group. */
export interface TrackHeard {
  track: Track;
  heard: Heard;
}

export interface MixCheckInput {
  tracks: TrackHeard[];
  mix: Heard;
  /** Each track's recordings: how many places went over full scale in the parts its clips play. */
  clipped: { track: Track; places: number }[];
  /** How Share mix is set to come out, and how far its limiter would pull the loudest moment down (null when it wouldn't run). */
  loudness: MixLoudness;
  limitedDb: number | null;
}

/** Every check, in `MIX_CHECKS` order. */
export function checkMix(input: MixCheckInput): MixCheckResult[] {
  const results: Record<MixCheckKind, Omit<MixCheckResult, 'kind' | 'name'>> = {
    crowding: crowdingCheck(input.tracks),
    ringing: ringingCheck(input.tracks),
    mono: monoCheck(input.tracks, input.mix),
    clipping: clippingCheck(input.clipped),
    balance: balanceCheck(input.tracks, input.mix),
    loudness: loudnessCheck(input.loudness, input.limitedDb),
  };
  return MIX_CHECKS.map(({ kind, name }) => ({ kind, name, ...results[kind] }));
}

/** How many checks are flagged, as the Layers row says it. */
export function flaggedLabel(results: readonly MixCheckResult[]): string {
  const n = results.filter((r) => r.flagged).length;
  return n === 0 ? 'Nothing to look at' : `${n} to look at`;
}

const passed = (text: string) => ({ flagged: false, text, fix: null });

// ==== Crowding ====

/** Where tracks are compared, a third of an octave apart: below is the bass's, above the air's. */
export const CROWD_LOWEST = 125;
export const CROWD_HIGHEST = 5000;
const CROWD_CENTERS: number[] = (() => {
  const out: number[] = [];
  for (let f = CROWD_LOWEST; f <= CROWD_HIGHEST * 1.01; f *= Math.pow(2, 1 / 3)) out.push(f);
  return out;
})();
/** Within this of its own strongest, a stretch of pitches is one a track is strongest at. */
export const STRONG_WITHIN = 4;
/** Two tracks this close in level at a stretch they're both strongest at crowd each other. */
export const CROWD_WITHIN = 6;

/**
 * A track's level in each third of an octave from `CROWD_LOWEST` to `CROWD_HIGHEST` (power averaged
 * over the octave around it), tilted up 3 dB an octave so a sound that's even to the ear reads flat:
 * where it's highest is where the track is strongest, not just where any sound has most energy.
 */
export function crowdLevels(spectrum: Spectrum): (number | null)[] {
  return CROWD_CENTERS.map((center) => {
    let power = 0;
    let n = 0;
    SPECTRUM_FREQS.forEach((f, i) => {
      const v = spectrum[i];
      if (v === null || Math.abs(Math.log2(f / center)) > 0.5) return;
      power += Math.pow(10, v / 10);
      n++;
    });
    return n === 0 ? null : db(power / n) + 3 * Math.log2(center / 1000);
  });
}

function crowdingCheck(tracks: readonly TrackHeard[]): Omit<MixCheckResult, 'kind' | 'name'> {
  const levels = tracks
    .map((t) => ({ track: t.track, spectrum: spectrumDb(t.heard.spectrum) }))
    .filter((t): t is { track: Track; spectrum: Spectrum } => t.spectrum !== null)
    .map((t) => {
      const lv = crowdLevels(t.spectrum);
      const top = Math.max(...lv.map((v) => v ?? -Infinity));
      return { track: t.track, lv, strong: lv.map((v) => v !== null && v >= top - STRONG_WITHIN), top };
    });
  let worst: { a: (typeof levels)[number]; b: (typeof levels)[number]; from: number; to: number; level: number } | null = null;
  for (let i = 0; i < levels.length; i++) {
    for (let j = i + 1; j < levels.length; j++) {
      const a = levels[i];
      const b = levels[j];
      const shared = CROWD_CENTERS.map((_, k) => a.strong[k] && b.strong[k] && Math.abs(a.lv[k]! - b.lv[k]!) <= CROWD_WITHIN);
      // The loudest stretch both are strongest at.
      for (let k = 0; k < shared.length; k++) {
        if (!shared[k] || (k > 0 && shared[k - 1])) continue;
        let end = k;
        while (end + 1 < shared.length && shared[end + 1]) end++;
        let level = -Infinity;
        for (let m = k; m <= end; m++) level = Math.max(level, Math.min(a.lv[m]!, b.lv[m]!));
        if (!worst || level > worst.level) worst = { a, b, from: k, to: end, level };
      }
    }
  }
  if (!worst) return passed('No two tracks are strongest at the same pitches.');
  const { a, b, from, to } = worst;
  const low = CROWD_CENTERS[from] / Math.pow(2, 1 / 6);
  const high = CROWD_CENTERS[to] * Math.pow(2, 1 / 6);
  const center = Math.sqrt(low * high);
  // Cut the one that's also strong somewhere else, so it has another place to be heard; between
  // two that aren't, the quieter there.
  const elsewhere = (t: { strong: boolean[] }) => t.strong.filter((on, k) => on && (k < from || k > to)).length;
  const loudness = (t: { lv: (number | null)[] }) => Math.max(...t.lv.slice(from, to + 1).map((v) => v ?? -Infinity));
  const cut = elsewhere(a) !== elsewhere(b) ? (elsewhere(a) > elsewhere(b) ? a : b) : loudness(a) <= loudness(b) ? a : b;
  const band: EqBand = { kind: 'bell', on: true, at: roundPitch(center), db: -3, width: Math.min(2, Math.max(0.5, Math.round(Math.log2(high / low) * 4) / 4)) };
  const span = `${pitchLabel(low)} to ${pitchLabel(high)}`;
  const text = `${a.track.name} and ${b.track.name} crowd each other. Both are strongest from ${span}, so each is harder to hear.`;
  // Nothing more to offer once that track's EQ cuts there or has no band left; flagging it again is a check that can never pass.
  if (alreadyCuts(cut.track, band.at) || effectsOf(cut.track).eq.bands.length >= EQ_MOST_BANDS) return passed('No two tracks are strongest at the same pitches.');
  return { flagged: true, text, fix: cutFix(cut.track, band) };
}

/** Whether a track's EQ already turns down a bell near `at`. */
function alreadyCuts(track: Track, at: number): boolean {
  return alreadyCut(effectsOf(track).eq, { at, by: 0 });
}

/** The cut as a fix, or opening the track when its EQ has no room for another band. */
function cutFix(track: Track, band: EqBand): MixFix {
  if (effectsOf(track).eq.bands.length >= EQ_MOST_BANDS) return { kind: 'track', trackId: track.id, label: `Open ${track.name}` };
  return { kind: 'cut', trackId: track.id, band, label: `Cut ${track.name} at ${pitchLabel(band.at)}` };
}

/** A track's effects with a cut's band added to its EQ, and the EQ turned on so it's heard: what a cut fix does. */
export function withCut(track: Track, band: EqBand): TrackEffects {
  const effects = effectsOf(track);
  return { ...effects, eq: { ...withBandAdded(effects.eq, band), on: true } };
}

// ==== Ringing ====

function ringingCheck(tracks: readonly TrackHeard[]): Omit<MixCheckResult, 'kind' | 'name'> {
  const found: { track: Track; at: number; by: number }[] = [];
  for (const t of tracks) {
    const ring = ringingPitch(t.heard.spectrum);
    // A track whose EQ is full has no band left for a cut, so there is nothing to offer for it.
    const eq = effectsOf(t.track).eq;
    if (!ring || !cutOffered(eq, ring) || eq.bands.length >= EQ_MOST_BANDS) continue;
    found.push({ track: t.track, ...ring });
  }
  if (found.length === 0) return passed('No track rings at one pitch.');
  found.sort((a, b) => b.by - a.by);
  const describe = (f: (typeof found)[number]) => `${f.track.name} rings at ${pitchLabel(f.at)}. One pitch stands ${Math.round(f.by)} dB above the ones around it.${cutFallsShort(f) ? ` The cut takes off ${CUT_DEEPEST} dB, so it may still stand out.` : ''}`;
  const cutOf = (f: (typeof found)[number]) => cutFix(f.track, cutFor(f));
  if (found.length === 1) return { flagged: true, text: describe(found[0]), fix: cutOf(found[0]) };
  const cuts = found.map((f) => ({ trackId: f.track.id, band: cutFor(f) }));
  return {
    flagged: true,
    text: `${found.length} tracks ring at one pitch.`,
    items: found.map((f) => ({ text: describe(f), fix: cutOf(f) })),
    fix: { kind: 'cuts', cuts, label: `Cut all ${found.length} tracks` },
  };
}

// ==== Mono ====

/** A track losing more than this in mono thins out; a part panned all the way to one side loses 3 dB. */
export const MONO_TRACK_DB = 6;
/**
 * The whole mix losing more than this in mono thins out. A mix whose sides share nothing at all loses
 * 3 dB, which is ordinary for a wide one; past that, something is cancelling.
 */
export const MONO_MIX_DB = 4.5;

function monoCheck(tracks: readonly TrackHeard[], mix: Heard): Omit<MixCheckResult, 'kind' | 'name'> {
  let worst: { track: Track; loss: number } | null = null;
  for (const t of tracks) {
    const loss = monoLossDb(t.heard);
    if (loss > MONO_TRACK_DB && (!worst || loss > worst.loss)) worst = { track: t.track, loss };
  }
  if (worst) {
    return {
      flagged: true,
      text: `${worst.track.name} thins out in mono. It's ${Math.round(worst.loss)} dB quieter when left and right play as one, as on a phone speaker.`,
      fix: { kind: 'width', trackId: worst.track.id, label: `Narrow ${worst.track.name}` },
    };
  }
  const loss = monoLossDb(mix);
  if (loss > MONO_MIX_DB) {
    return {
      flagged: true,
      text: `The mix thins out in mono. It's ${Math.round(loss)} dB quieter when left and right play as one, as on a phone speaker.`,
      fix: { kind: 'mixWidth', label: 'Narrow the whole mix' },
    };
  }
  return passed('Every track holds up in mono.');
}

// ==== Clipping ====

function clippingCheck(clipped: readonly { track: Track; places: number }[]): Omit<MixCheckResult, 'kind' | 'name'> {
  const over = clipped.filter((c) => c.places > 0).sort((a, b) => b.places - a.places);
  if (over.length === 0) return passed('No recording clipped.');
  const first = over[0];
  const places = first.places === 1 ? 'in 1 place' : `in ${first.places} places`;
  const more = over.length > 1 ? ` ${over.length - 1 === 1 ? '1 more track' : `${over.length - 1} more tracks`} clipped too.` : '';
  return {
    flagged: true,
    text: `${first.track.name}'s recording clipped ${places}. Turning it down won't undo that: record that part again a little quieter. The Takes tab marks where.${more}`,
    fix: null,
  };
}

/**
 * How many places a track's recordings went over full scale, in the parts its clips play: `peaks` is
 * each take's waveform (`PEAK_BUCKET` seconds a value), by take id; a take not read counts none.
 */
export function clippedPlaces(clips: readonly Pick<Clip, 'takeId' | 'offset' | 'length'>[], peaks: ReadonlyMap<string, readonly number[]>, bucket: number): number {
  let n = 0;
  for (const c of clips) {
    const p = peaks.get(c.takeId);
    if (!p) continue;
    n += loudPlaces(p, bucket).filter((t) => t >= c.offset && t < c.offset + c.length).length;
  }
  return n;
}

/** Where a rendered file is read: `READ_PIECES` short pieces spread through its `length` seconds. */
export function checkReads(length: number): { from: number; length: number }[] {
  return spectrumReads([{ takeId: '', offset: 0, length }]).map(({ from, length: l }) => ({ from, length: l }));
}

// ==== Left and right ====

/** The mix leaning more than this to one side is worth a listen. */
export const LEAN_DB = 2;

function balanceCheck(tracks: readonly TrackHeard[], mix: Heard): Omit<MixCheckResult, 'kind' | 'name'> {
  const lean = leanDb(mix);
  if (Math.abs(lean) <= LEAN_DB) return passed('Left and right are in balance.');
  const side = lean > 0 ? 'left' : 'right';
  // The track putting the most on that side over the other.
  let most: { track: Track; by: number } | null = null;
  for (const t of tracks) {
    const by = lean > 0 ? t.heard.left - t.heard.right : t.heard.right - t.heard.left;
    if (by > 0 && (!most || by > most.by)) most = { track: t.track, by };
  }
  return {
    flagged: true,
    text: `The mix leans ${side}. The ${side} side is ${Math.abs(lean).toFixed(1)} dB louder over the song.${most ? ` ${most.track.name} puts the most there.` : ''}`,
    fix: most ? { kind: 'pan', trackId: most.track.id, label: `Adjust ${most.track.name}'s pan` } : null,
  };
}

// ==== Loudness ====

/** Share mix's limiter pulling the loudest moment down more than this can sound squashed. */
export const SQUASHED_DB = 4;

function loudnessCheck(loudness: MixLoudness, limitedDb: number | null): Omit<MixCheckResult, 'kind' | 'name'> {
  if (loudness === 'asis') return passed('Share mix is set to keep the mix as loud as it is, so nothing is held down.');
  const target = `Share mix at ${LOUDNESS_TARGET[loudness]} LUFS`;
  const by = limitedDb ?? 0;
  if (by > SQUASHED_DB) {
    return {
      flagged: true,
      text: `${target} has to turn the loudest moments down by up to ${Math.round(by)} dB, which can sound squashed. Turning on Glue in Whole mix evens the mix out first.`,
      fix: { kind: 'glue', label: 'Turn on Glue' },
    };
  }
  return passed(by < 0.5 ? `${target} doesn't need to hold anything down.` : `${target} takes off ${by.toFixed(1)} dB at most.`);
}

// ==== Kept until the mix changes ====

/**
 * What a check was made of: every track's mix and clips, the song reverb and the whole mix. A check
 * stays shown until this changes, then the panel says the mix has changed since.
 */
export function mixCheckKey(song: Song): string {
  return JSON.stringify({ mix: songMixOf(song), clips: song.tracks.map((t) => [t.id, t.clips]) });
}

// ==== Kept for the MCP ====

/** The file in a song's folder the last check is kept in, so an agent reading the song can see it (mcp/src/tools.ts `get_mix_check`). */
export const MIX_CHECK_FILE = 'mixcheck.json';

/** The last check as kept: what each check found, in words, and what the mix was made of (`mixCheckKey`) when it ran. */
export interface SavedMixCheck {
  /** When it ran, as an ISO time. */
  at: string;
  /** `mixCheckKey` of the song when it ran: the check is out of date once the song's key differs. */
  key: string;
  /** Share mix's loudness setting it was checked against (Loudness depends on it). */
  shareLoudness: MixLoudness;
  results: { kind: MixCheckKind; name: string; flagged: boolean; text: string; items?: string[]; fix?: string }[];
}

/** A check's results as kept: the words only, since the buttons that open a fix mean nothing off the phone. */
export function savedMixCheck(results: readonly MixCheckResult[], key: string, shareLoudness: MixLoudness, at: Date): SavedMixCheck {
  return {
    at: at.toISOString(),
    key,
    shareLoudness,
    results: results.map((r) => ({ kind: r.kind, name: r.name, flagged: r.flagged, text: r.text, ...(r.items ? { items: r.items.map((i) => i.text) } : {}), ...(r.fix ? { fix: r.fix.label } : {}) })),
  };
}

/** A kept check as read from its file, or null when it isn't one. */
export function parseSavedMixCheck(text: string | null): SavedMixCheck | null {
  if (text === null) return null;
  try {
    const raw = JSON.parse(text) as Partial<SavedMixCheck>;
    if (typeof raw.at !== 'string' || typeof raw.key !== 'string' || !Array.isArray(raw.results)) return null;
    return { at: raw.at, key: raw.key, shareLoudness: raw.shareLoudness === 'streaming' || raw.shareLoudness === 'loud' ? raw.shareLoudness : 'asis', results: raw.results };
  } catch {
    return null;
  }
}
