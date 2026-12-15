import { isUsualOrder } from './effectOrder';
import { effectsOf } from './effects';
import { LINE_NAME, lineIsOn, lineKindsOf } from './lines';
import { pluginsOf } from './plugins';
import type { Track, TrackEffects, TrackPanelView } from './types';

/**
 * What a track's panel on Layers shows in each view, and what its folded rows say while they're shut.
 * Simple has the few controls most tracks need. Everything has all of them, with the ones used less
 * often folded away, and a folded row always says what's on inside it, so nothing that changes the
 * sound is out of sight.
 */
export const TRACK_PANEL_VIEWS: readonly TrackPanelView[] = ['simple', 'everything'];

export const TRACK_PANEL_VIEW_NAME: Record<TrackPanelView, string> = { simple: 'Simple', everything: 'Everything' };

type EffectKey = keyof TrackEffects;

export const EFFECT_NAME: Record<EffectKey, string> = {
  reverb: 'Reverb',
  echo: 'Echo',
  eq: 'EQ',
  compression: 'Compression',
  deEsser: 'De-esser',
  gate: 'Gate',
  saturation: 'Saturation',
  distortion: 'Distortion',
  filter: 'Filter',
  width: 'Stereo width',
  chorus: 'Chorus',
  doubler: 'Doubler',
  tremolo: 'Tremolo',
  phaser: 'Phaser',
};

/** One line on what each effect does, shown under its name while it's off. */
export const EFFECT_ABOUT: Record<EffectKey, string> = {
  reverb: 'Puts the track in a room or a hall.',
  echo: 'Repeats the sound after a short wait.',
  eq: 'Turns the low, middle and high parts up or down.',
  compression: 'Evens out the loud and quiet parts.',
  deEsser: 'Turns down sharp "s" and "t" sounds.',
  gate: 'Silences the gaps between phrases.',
  saturation: 'Adds warmth, the way tape does.',
  distortion: 'Fuzz, lo-fi, radio or robot.',
  filter: 'Cuts the high end, like a synth.',
  width: 'Spreads left and right apart, or draws them together.',
  chorus: 'Thickens the sound with slightly detuned copies that drift around it.',
  doubler: 'Sounds like two takes sung or played together.',
  tremolo: 'Turns the track up and down in time with the song.',
  phaser: 'A slow, swirling sweep through the sound.',
};

export const CLEAN_ABOUT = 'Takes out hiss and hum.';
export const TUNE_ABOUT = 'Moves notes that are a little off onto the right pitch.';

/** The effects shown first under Everything, and the ones folded under More effects (with plugins). */
export const MAIN_EFFECTS: readonly EffectKey[] = ['reverb', 'echo', 'eq', 'compression'];
export const MORE_EFFECTS: readonly EffectKey[] = ['deEsser', 'gate', 'saturation', 'distortion', 'chorus', 'doubler', 'tremolo', 'phaser', 'filter', 'width'];

type Paneled = Pick<Track, 'effects' | 'plugins'>;

const namesOn = (track: Paneled, keys: readonly EffectKey[]) => keys.filter((k) => effectsOf(track as Track)[k].on).map((k) => EFFECT_NAME[k]);
const pluginsOn = (track: Paneled) => pluginsOf(track).filter((p) => p.on).map((p) => p.name);

/** A list as a sentence would have it: "Gate", "Gate and Filter", "Gate, Filter and Width". */
export function listed(names: readonly string[]): string {
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** What the More effects row says while it's shut: what's on inside it, or else what's in it. */
export function moreEffectsSummary(track: Paneled): string {
  const on = [...namesOn(track, MORE_EFFECTS), ...pluginsOn(track)];
  return on.length > 0 ? `On: ${listed(on)}` : `${listed(MORE_EFFECTS.map((k) => EFFECT_NAME[k]))}, and plugins`;
}

/** What the Change over the song row says while it's shut: which lines are on. */
export function overTheSongSummary(track: Track): string {
  const on = lineKindsOf(track).filter((k) => lineIsOn(track, k)).map((k) => LINE_NAME[k]);
  return on.length > 0 ? `Changing: ${listed(on)}` : 'Volume, left and right, and sends at different points';
}

/** What the Order of effects row says while it's shut. */
export function orderSummary(track: Parameters<typeof isUsualOrder>[0]): string {
  return isUsualOrder(track) ? 'The usual order' : 'Your own order';
}

/** The effects the Sound row sets (src/core/sounds.ts): a built-in sound turns each on as it has it, and off where it doesn't use it. */
export const SOUND_ROW_EFFECTS: readonly EffectKey[] = ['eq', 'compression', 'saturation', 'distortion', 'reverb'];

/** Whether Simple offers starting sounds: on a track of recordings, not a group, Drums, a note track or a reference. */
export function hasSoundRow(track: Pick<Track, 'isGroup' | 'drums' | 'notes' | 'reference'>): boolean {
  return !track.isGroup && !track.drums && !track.notes && !track.reference;
}

/**
 * What Simple leaves out that is changing the track's sound right now, so it can say so: every effect
 * its own rows don't set (the Sound row sets `SOUND_ROW_EFFECTS`), pitch correction, plugins, lines,
 * ducking, and an echo send. Empty when Simple shows everything that's on.
 */
export function onOutsideSimple(track: Track): string[] {
  const out: string[] = [];
  if (track.tune?.on) out.push('Pitch correction');
  const shown: readonly EffectKey[] = hasSoundRow(track) ? SOUND_ROW_EFFECTS : [];
  out.push(...namesOn(track, [...MAIN_EFFECTS, ...MORE_EFFECTS].filter((k) => !shown.includes(k))));
  out.push(...pluginsOn(track));
  if (!track.reference && (track.songEchoSend ?? 0) > 0) out.push(LINE_NAME.echoSend);
  if (track.duck?.on) out.push('Turn down under another track');
  if (lineKindsOf(track).some((k) => lineIsOn(track, k))) out.push('Changes over the song');
  return out;
}
