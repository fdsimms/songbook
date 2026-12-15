import { STARTING_BANDS } from './eq';
import type { CompressionAttack, CompressionRelease, EqBand, TrackEffects } from './types';

/**
 * Starting sounds: an EQ and a compression that suit a kind of track, for someone who doesn't know where
 * to set either. Picking one only switches those two effects on with these settings, in one edit, so
 * Undo takes it back, and every setting can be changed afterward. They are ordinary settings, saved as
 * the track's effects: nothing remembers which sound was picked, `soundOf` reads it back off them.
 */
export type StartingSound = 'voice' | 'acoustic' | 'electric' | 'bass' | 'keys';

export const STARTING_SOUNDS: readonly StartingSound[] = ['voice', 'acoustic', 'electric', 'bass', 'keys'];

export const SOUND_NAME: Record<StartingSound, string> = {
  voice: 'Voice',
  acoustic: 'Acoustic guitar',
  electric: 'Electric guitar',
  bass: 'Bass',
  keys: 'Keys',
};

interface Sound {
  lowCut: boolean;
  bands: EqBand[];
  compression: { amount: number; attack: CompressionAttack; release: CompressionRelease };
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
};

/**
 * The track's effects with a starting sound picked: EQ and compression on, set for it. Null is "As
 * recorded": both off, their settings left as they were. Every other effect is untouched.
 */
export function withSound(effects: TrackEffects, sound: StartingSound | null): TrackEffects {
  if (sound === null) return { ...effects, eq: { ...effects.eq, on: false }, compression: { ...effects.compression, on: false } };
  const s = SOUND[sound];
  return {
    ...effects,
    eq: { on: true, lowCut: s.lowCut, bands: s.bands.map((b) => ({ ...b })) },
    compression: { on: true, ...s.compression },
  };
}

const sameBands = (a: readonly EqBand[], b: readonly EqBand[]) => a.length === b.length && a.every((x, i) => x.kind === b[i].kind && x.at === b[i].at && x.db === b[i].db && x.width === b[i].width);

/**
 * Which starting sound the track's EQ and compression are set to: null when both are off ("As
 * recorded"), and undefined when either is on with settings of the owner's own, so no choice is marked.
 */
export function soundOf(effects: TrackEffects): StartingSound | null | undefined {
  const { eq, compression: c } = effects;
  if (!eq.on && !c.on) return null;
  if (!eq.on || !c.on) return undefined;
  return STARTING_SOUNDS.find((id) => {
    const s = SOUND[id];
    return eq.lowCut === s.lowCut && sameBands(eq.bands, s.bands) && c.threshold === undefined && c.makeup === undefined && c.amount === s.compression.amount && c.attack === s.compression.attack && c.release === s.compression.release;
  });
}

/** What the Sound row says under its choices. */
export function soundHint(sound: StartingSound | null | undefined): string {
  if (sound === undefined) return 'EQ and Compression have settings of your own. Picking a sound here replaces them.';
  if (sound === null) return 'A starting point for this kind of track. Picking one switches on EQ and Compression with settings that suit it.';
  return `EQ and Compression are set for ${SOUND_NAME[sound].toLowerCase()}. Change them under Everything.`;
}
