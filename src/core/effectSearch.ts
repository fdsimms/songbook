import { strength } from './effects';
import { EFFECT_STEPS, STEP_LABEL, type ControlStep, type EffectStep } from './effectOrder';
import { REAL_ROOM, canHaveRoom, roomSummary } from './realRoom';
import { plain } from './search';
import { beatUnitOf } from './timeSignature';
import { ROOM_STEP, effectSummary, type SummaryTimes } from './trackPanel';
import type { Song, Track } from './types';
import { wholeMixOf } from './wholeMix';

/**
 * Spotlight finding a track's effects by name (src/core/songSearch.ts): "compress" is Compression on
 * the track picked on the Tracks tab, or on every track when none is, and "bass eq" is EQ on the Bass
 * track. A result opens that one effect's card docked under the timeline (`EffectPanel`). Glue, the
 * whole mix's compression, is found by the same words.
 */

/** Other words for each effect, besides its name (`STEP_LABEL`). Not "comp", which is comping takes here. */
export const EFFECT_WORDS: Record<EffectStep, readonly string[]> = {
  eq: ['equalizer', 'tone', 'frequencies', 'rumble', 'highs', 'lows', 'lowcut'],
  gate: ['noise gate', 'bleed'],
  compression: ['compress', 'compressor', 'squash', 'squeeze', 'dynamics', 'limiter'],
  deEsser: ['deesser', 'sibilance', 'sibilant', 'esses'],
  saturation: ['warmth', 'warm', 'tape', 'drive', 'grit'],
  distortion: ['distort', 'fuzz', 'overdrive', 'crunch', 'dirty'],
  amp: ['amplifier', 'guitar amp', 'amp sim', 'cab', 'cabinet', 'clean', 'lead'],
  autoWah: ['wah', 'auto wah', 'autowah', 'envelope', 'envelope filter', 'touch wah', 'funk', 'funky', 'quack'],
  transientShaper: ['transient', 'transients', 'punch', 'punchy', 'snap', 'attack', 'sustain', 'percussive', 'tighten'],
  bitcrusher: ['bit crusher', 'crush', 'lo-fi', 'lofi', 'sampler', 'crunchy', '8-bit', 'retro', 'digital'],
  chorus: ['shimmer', 'detune'],
  doubler: ['double', 'doubling', 'thicken'],
  tremolo: ['wobble', 'pulse'],
  phaser: ['phase', 'swirl', 'sweep'],
  filter: ['low pass', 'lowpass', 'muffle', 'brightness'],
  echo: ['delay', 'slapback', 'repeats'],
  reverb: ['room', 'hall', 'plate', 'ambience', 'space'],
  width: ['wide', 'wider', 'stereo', 'narrow'],
};

/** Other words for Real room. */
export const ROOM_WORDS: readonly string[] = ['room', 'rooms', 'reamp', 're-amp', 'stairwell', 'bathroom', 'hallway', 'jar', 'place', 'speaker', 'ambience', 'space'];

const CONTROLS: readonly { step: ControlStep; name: string; words: readonly string[] }[] = [
  ...EFFECT_STEPS.map((step) => ({ step, name: STEP_LABEL[step], words: EFFECT_WORDS[step] })),
  { step: ROOM_STEP, name: REAL_ROOM, words: ROOM_WORDS },
];
const nameOf = (step: ControlStep) => (step === ROOM_STEP ? REAL_ROOM : STEP_LABEL[step]);
/** What it's set to now, as its card says while it's shut. */
const settingOf = (track: Track, step: ControlStep, times: SummaryTimes) => (step === ROOM_STEP ? roomSummary(track) : effectSummary(track, step, times));

const GLUE_WORDS = ['compress', 'compression', 'compressor', 'squash', 'bus', 'master'];

/** The words of a name, each to be started by a word of the search. */
const wordsOf = (text: string) => plain(text).split(/[^\p{L}\p{N}']+/u).filter(Boolean);
const startsOne = (w: string, words: readonly string[]) => words.some((x) => x.startsWith(w));

/** Where a control opens: one effect of one track (Real room among them), or the whole mix's panel for Glue. */
export type ControlTarget = { kind: 'effect'; track: string; effect: ControlStep } | { kind: 'wholeMix' };

export interface ControlMatch {
  id: string;
  title: string;
  /** What it's set to now, as its row in the track's panel says while shut (`effectSummary`). */
  subtitle: string;
  target: ControlTarget;
  /** The picked track's name, for its heading; absent for any other track's and for Glue. */
  context?: string;
  /** How well it matched, on `nameTier`'s scale; see `controlMatches`. */
  tier: number;
}

/**
 * The effects a search names, best first. Every word of the search is either a word of an effect's
 * name or other words, or starts a word of a track's name, and at least one is the effect's: "vocals"
 * alone is the track, not its fourteen effects. The picked track's (`picked`) come first, then a track
 * named in the search, then Glue, then the other tracks', which rank under anything else in the song
 * matched by name ("chorus" is the section before the Chorus effect on every track).
 */
export function controlMatches(query: string, song: Pick<Song, 'tracks' | 'wholeMix' | 'bpm' | 'beatsPerBar' | 'beatUnit'>, picked: string | null): ControlMatch[] {
  const words = plain(query).split(' ').filter(Boolean);
  if (words.length === 0) return [];
  const times = { bpm: song.bpm, beatsPerBar: song.beatsPerBar, beatUnit: beatUnitOf(song) };
  const out: ControlMatch[] = [];
  for (const { step, name: called, words: others } of CONTROLS) {
    const label = wordsOf(called);
    const other = others.flatMap(wordsOf);
    const isEffectWord = (w: string) => startsOne(w, label) || startsOne(w, other);
    for (const track of song.tracks) {
      if (step === ROOM_STEP && !canHaveRoom(track)) continue;
      const name = wordsOf(track.name);
      const trackWords = words.filter((w) => !isEffectWord(w));
      const effectWords = words.filter(isEffectWord);
      if (effectWords.length === 0 || !trackWords.every((w) => startsOne(w, name))) continue;
      const byName = effectWords.every((w) => startsOne(w, label)) ? 3 : 1;
      const named = trackWords.length > 0;
      const isPicked = track.id === picked;
      const tier = isPicked ? byName + 0.25 : named ? byName + 0.5 : 0.5 + byName / 10;
      const trackName = track.name.trim() || 'Track';
      out.push({
        id: `control:${track.id}:${step}`,
        title: isPicked ? called : `${called} on ${trackName}`,
        subtitle: settingOf(track, step, times),
        target: { kind: 'effect', track: track.id, effect: step },
        ...(isPicked ? { context: trackName } : {}),
        tier,
      });
    }
  }
  // "compress" finds Glue just under the picked or named track's compression and above every other
  // track's (at most 0.8), so a song with many tracks doesn't push it off the list.
  const glue = words.every((w) => startsOne(w, ['glue', ...GLUE_WORDS])) ? (words.every((w) => 'glue'.startsWith(w)) ? 3 : 0.9) : 0;
  if (glue > 0 && song.tracks.length > 0) {
    const g = wholeMixOf(song).glue;
    out.push({ id: 'control:wholeMix:glue', title: 'Glue on the whole mix', subtitle: g.on ? strength(g.amount) : 'Off', target: { kind: 'wholeMix' }, tier: glue });
  }
  return out.sort((a, b) => b.tier - a.tier);
}

/** An effect opened from Spotlight, kept to offer again (`Settings.recentControls`). */
export interface RecentControl {
  track: string;
  effect: ControlStep;
}

/** How many are kept, across every song's tracks. */
export const RECENT_CONTROLS_KEPT = 20;
/** How many of the picked track's are offered while the field is empty. */
export const RECENT_CONTROLS_SHOWN = 3;

/** The recent effects with this one first, once each, at most `RECENT_CONTROLS_KEPT`. */
export function rememberControl(recent: readonly RecentControl[], control: RecentControl): RecentControl[] {
  return [control, ...recent.filter((r) => r.track !== control.track || r.effect !== control.effect)].slice(0, RECENT_CONTROLS_KEPT);
}

/** The recent effects as read from settings: anything that isn't one is dropped. */
export function parseRecentControls(raw: unknown): RecentControl[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((r): r is RecentControl => !!r && typeof r === 'object' && typeof (r as RecentControl).track === 'string' && CONTROLS.some((x) => x.step === (r as RecentControl).effect))
    .map(({ track, effect }) => ({ track, effect }))
    .slice(0, RECENT_CONTROLS_KEPT);
}

/** The picked track's recent effects, newest first, as results for the empty field: under its name, saying what each is set to. */
export function recentControlMatches(song: Pick<Song, 'tracks' | 'bpm' | 'beatsPerBar' | 'beatUnit'>, picked: string | null, recent: readonly RecentControl[]): ControlMatch[] {
  const track = picked ? song.tracks.find((t) => t.id === picked) : undefined;
  if (!track) return [];
  const times = { bpm: song.bpm, beatsPerBar: song.beatsPerBar, beatUnit: beatUnitOf(song) };
  const trackName = track.name.trim() || 'Track';
  return recent
    .filter((r) => r.track === track.id)
    .slice(0, RECENT_CONTROLS_SHOWN)
    .map((r) => ({ id: `control:${track.id}:${r.effect}`, title: nameOf(r.effect), subtitle: settingOf(track, r.effect, times), target: { kind: 'effect', track: track.id, effect: r.effect }, context: trackName, tier: 0 }));
}
