import { reverbSpaceOf } from './effects';
import { STARTING_BANDS } from './eq';
import { EFFECT_NAME, listed, SOUND_ROW_EFFECTS } from './trackPanel';
import type { CompressionAttack, CompressionRelease, DistortionKind, EqBand, ReverbKind, TrackEffects, TrackPanelView } from './types';

/**
 * Starting sounds: the effects that suit a kind of track, for someone who doesn't know where to set
 * them. Each sets the Sound row's five effects (`SOUND_ROW_EFFECTS`: EQ, compression, saturation,
 * distortion and the track's reverb): on with its settings where the sound uses one, off where it
 * doesn't, so switching from one sound to another never leaves the first one's reverb behind. Picking
 * one is one edit, so Undo takes it back, and every setting can be changed afterward. They are
 * ordinary settings, saved as the track's effects: nothing remembers which sound was picked, `soundOf`
 * reads it back off them. Sounds of the owner's own are src/core/savedSounds.ts.
 */
export type StartingSound = 'voice' | 'acoustic' | 'electric' | 'bass' | 'keys' | 'lofi' | 'roomy' | 'radio';

export const STARTING_SOUNDS: readonly StartingSound[] = ['voice', 'acoustic', 'electric', 'bass', 'keys', 'lofi', 'roomy', 'radio'];

export const SOUND_NAME: Record<StartingSound, string> = {
  voice: 'Voice',
  acoustic: 'Acoustic guitar',
  electric: 'Electric guitar',
  bass: 'Bass',
  keys: 'Keys',
  lofi: 'Lo-fi vocal',
  roomy: 'Roomy acoustic',
  radio: 'Radio voice',
};

interface Sound {
  lowCut: boolean;
  bands: EqBand[];
  compression: { amount: number; attack: CompressionAttack; release: CompressionRelease };
  /** Left out where the sound doesn't use it: picking the sound turns it off. */
  saturation?: number;
  distortion?: { kind: DistortionKind; amount: number };
  reverb?: { amount: number; space: ReverbKind };
}

const [LOW, BELL, HIGH] = STARTING_BANDS;

/**
 * What each sound sets. Gentle on purpose (no band past 3 dB): a starting point that can't make a take
 * sound worse than it was, for the owner to push further by ear.
 */
const SOUND: Record<StartingSound, Sound> = {
  // Less boxiness around 250 Hz, the words brought forward around 3 kHz, a little air on top.
  voice: {
    lowCut: true,
    bands: [
      { ...BELL, at: 250, db: -2 },
      { ...BELL, at: 3000, db: 2, width: 1.5 },
      { ...HIGH, at: 10000, db: 2 },
    ],
    compression: { amount: 0.5, attack: 'medium', release: 'medium' },
  },
  // The boom of the body turned down, the strings brightened, and a slow attack so strums keep their start.
  acoustic: {
    lowCut: true,
    bands: [
      { ...BELL, at: 200, db: -3 },
      { ...BELL, at: 2500, db: 1 },
      { ...HIGH, at: 8000, db: 2 },
    ],
    compression: { amount: 0.3, attack: 'slow', release: 'medium' },
  },
  // An amp has already evened it out, so only a little: less mud, more bite.
  electric: {
    lowCut: true,
    bands: [
      { ...BELL, at: 400, db: -2 },
      { ...BELL, at: 3000, db: 2 },
      { ...HIGH, at: 8000, db: -1 },
    ],
    compression: { amount: 0.2, attack: 'medium', release: 'medium' },
  },
  // The low cut stays off so the bottom is kept. Held steady, with the notes' edges brought out.
  bass: {
    lowCut: false,
    bands: [
      { ...LOW, at: 80, db: 2 },
      { ...BELL, at: 250, db: -3 },
      { ...BELL, at: 800, db: 2 },
    ],
    compression: { amount: 0.7, attack: 'medium', release: 'medium' },
  },
  keys: {
    lowCut: true,
    bands: [
      { ...BELL, at: 300, db: -2 },
      { ...BELL, at: 2500, db: 1 },
      { ...HIGH, at: 8000, db: 1 },
    ],
    compression: { amount: 0.3, attack: 'medium', release: 'medium' },
  },
  // Dull on top and thin underneath, squashed and warmed, with a little crunch: a voice on an old tape.
  lofi: {
    lowCut: true,
    bands: [
      { ...LOW, at: 250, db: -3 },
      { ...BELL, at: 1500, db: 2 },
      { ...HIGH, at: 5000, db: -3 },
    ],
    compression: { amount: 0.7, attack: 'medium', release: 'medium' },
    saturation: 0.5,
    distortion: { kind: 'lofi', amount: 0.15 },
  },
  // The acoustic guitar sound in a small room, for a strummed part that needs some space around it.
  roomy: {
    lowCut: true,
    bands: [
      { ...BELL, at: 200, db: -3 },
      { ...BELL, at: 2500, db: 1 },
      { ...HIGH, at: 8000, db: 2 },
    ],
    compression: { amount: 0.3, attack: 'slow', release: 'medium' },
    reverb: { amount: 0.35, space: 'room' },
  },
  // Only the middle kept and held flat, through the radio distortion: a voice from a speaker.
  radio: {
    lowCut: true,
    bands: [
      { ...LOW, at: 400, db: -3 },
      { ...BELL, at: 2000, db: 3 },
      { ...HIGH, at: 4000, db: -3 },
    ],
    compression: { amount: 0.8, attack: 'fast', release: 'medium' },
    distortion: { kind: 'radio', amount: 0.4 },
  },
};

/**
 * The track's effects with a starting sound picked: each of the Sound row's effects on and set as the
 * sound has it, or off (its settings kept) where the sound doesn't use it. Null is "As recorded": all
 * five off, their settings left as they were. Every other effect is untouched.
 */
export function withSound(effects: TrackEffects, sound: StartingSound | null): TrackEffects {
  if (sound === null) {
    const out = { ...effects };
    for (const key of SOUND_ROW_EFFECTS) out[key] = { ...effects[key], on: false } as never;
    return out;
  }
  const s = SOUND[sound];
  return {
    ...effects,
    eq: { on: true, lowCut: s.lowCut, bands: s.bands.map((b) => ({ ...b })) },
    compression: { on: true, ...s.compression },
    saturation: s.saturation === undefined ? { ...effects.saturation, on: false } : { on: true, amount: s.saturation },
    distortion: s.distortion ? { on: true, ...s.distortion } : { ...effects.distortion, on: false },
    reverb: s.reverb ? { ...effects.reverb, on: true, amount: s.reverb.amount, ...reverbSpaceOf(s.reverb.space) } : { ...effects.reverb, on: false },
  };
}

const sameBands = (a: readonly EqBand[], b: readonly EqBand[]) => a.length === b.length && a.every((x, i) => x.kind === b[i].kind && x.on === b[i].on && x.at === b[i].at && x.db === b[i].db && x.width === b[i].width);

/** Whether the effects are set as `sound` sets them: every one it uses as it has it, and the rest off. */
function isSound(effects: TrackEffects, sound: StartingSound): boolean {
  const s = SOUND[sound];
  const { eq, compression: c, saturation, distortion, reverb } = effects;
  const space = s.reverb ? reverbSpaceOf(s.reverb.space) : null;
  return (
    eq.on &&
    c.on &&
    eq.lowCut === s.lowCut &&
    sameBands(eq.bands, s.bands) &&
    c.amount === s.compression.amount &&
    c.attack === s.compression.attack &&
    c.release === s.compression.release &&
    c.threshold === undefined &&
    c.makeup === undefined &&
    (s.saturation === undefined ? !saturation.on : saturation.on && saturation.amount === s.saturation) &&
    (!s.distortion ? !distortion.on : distortion.on && distortion.kind === s.distortion.kind && distortion.amount === s.distortion.amount) &&
    (!s.reverb || !space
      ? !reverb.on
      : reverb.on && reverb.amount === s.reverb.amount && reverb.kind === space.kind && reverb.length === space.length && reverb.wait === space.wait && reverb.tone === space.tone)
  );
}

/**
 * Which starting sound the track's effects are set to: null when all of the Sound row's effects are
 * off ("As recorded"), and undefined when any is on with settings of the owner's own, so no choice is
 * marked.
 */
export function soundOf(effects: TrackEffects): StartingSound | null | undefined {
  if (SOUND_ROW_EFFECTS.every((key) => !effects[key].on)) return null;
  return STARTING_SOUNDS.find((id) => isSound(effects, id));
}

/** The names of the effects a starting sound switches on: "EQ, Compression and Reverb". */
export function soundEffectNames(sound: StartingSound): string {
  const s = SOUND[sound];
  const uses: Partial<Record<keyof TrackEffects, boolean>> = { eq: true, compression: true, saturation: s.saturation !== undefined, distortion: !!s.distortion, reverb: !!s.reverb };
  const on = SOUND_ROW_EFFECTS.filter((key) => uses[key]);
  return listed(on.map((key) => EFFECT_NAME[key]));
}

/** Where a track's effects are changed, from the Sound row in each view of its panel. */
export const CHANGE_THEM: Record<TrackPanelView, string> = { simple: 'Change them under Everything.', everything: 'Change them below.' };

/** What the Sound row says under its choices, in `view` of the track's panel. */
export function soundHint(sound: StartingSound | null | undefined, view: TrackPanelView): string {
  const all = listed(SOUND_ROW_EFFECTS.map((key) => EFFECT_NAME[key]));
  if (sound === undefined) return `These effects have settings of your own. Picking a sound here sets ${all} again.`;
  if (sound === null) return 'A starting point for this kind of track. Picking one switches on EQ and Compression, and for some sounds Saturation, Distortion or Reverb, with settings that suit it.';
  return `${soundEffectNames(sound)} are set for the ${SOUND_NAME[sound].toLowerCase()} sound. ${CHANGE_THEM[view]}`;
}
