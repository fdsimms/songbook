import { effectsOf } from './effects';
import { EFFECT_STEPS, effectOrderOf, type EffectStep } from './effectOrder';
import { EFFECT_NAME } from './trackPanel';
import type { Track, TrackEffects } from './types';

/**
 * Copying effects from another track of the song onto this one: the effects picked, each with its
 * settings. Plugins, Clean up, pitch correction, the order effects play in and lines over the song
 * stay as they are.
 */

/** The effects `track` has on, in the order they play: what can be copied from it. */
export function copyableEffects(track: Track): EffectStep[] {
  const effects = effectsOf(track);
  return effectOrderOf(track).filter((s): s is EffectStep => (EFFECT_STEPS as readonly string[]).includes(s) && effects[s as EffectStep].on);
}

/** The tracks and groups `track` can copy effects from: every other one with an effect on. Not a reference, which is someone else's recording. */
export function copySources(tracks: readonly Track[], track: Pick<Track, 'id'>): Track[] {
  return tracks.filter((t) => t.id !== track.id && !t.reference && copyableEffects(t).length > 0);
}

/** `track`'s effects with each of `keys` set as `source` has it. */
export function effectsCopied(track: Pick<Track, 'effects'>, source: Pick<Track, 'effects'>, keys: readonly EffectStep[]): TrackEffects {
  const from = effectsOf(source);
  const picked = Object.fromEntries(keys.map((k) => [k, { ...from[k] }]));
  return { ...effectsOf(track), ...picked } as TrackEffects;
}

/** What the copy button says: the effect by name when it's one, else how many. */
export function copyTitle(keys: readonly EffectStep[]): string {
  if (keys.length === 0) return 'Copy effects';
  return keys.length === 1 ? `Copy ${EFFECT_NAME[keys[0]]}` : `Copy ${keys.length} effects`;
}
