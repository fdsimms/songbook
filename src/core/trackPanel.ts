import { HISS_LABELS } from './clean';
import { EFFECT_STEPS, effectOrderOf, pluginStep, type EffectStep } from './effectOrder';
import {
  DISTORTION_LABEL,
  REVERB_LABEL,
  compressionThreshold,
  echoTimeLabel,
  effectsOf,
  filterFrequency,
  frequencyLabel,
  gateLabel,
  repeatsName,
  strength,
  sweepLabel,
  thresholdLabel,
} from './effects';
import { bandName, boostLabel, heardBands } from './eq';
import { LINE_NAME, lineIsOn, lineKindsOf } from './lines';
import { DOUBLER_PLACE_LABEL, TREMOLO_SHAPE_LABEL, chorusSpeedLabel, phaserSpeedLabel, tremoloSpeedLabel } from './modulation';
import { pluginsOf } from './plugins';
import { AMOUNT_LABELS, SPEED_LABELS, STRENGTH_LABELS, scaleName } from './tune';
import type { EffectLineKind, Track, TrackClean, TrackEffects, TrackPanelView, TrackTune } from './types';
import { widthName } from './width';

/**
 * What a track's panel on Layers shows in each view. Simple has the few controls most tracks need.
 * Everything reads like a channel strip, top to bottom: volume and left and right, the sends and where
 * the track plays through, what fixes the recording before the effects, then the effects in the order
 * they play (`stripSteps`), each one line that says what it's set to (`effectSummary`) until it's
 * opened, and Add an effect for the rest (`addableEffects`).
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

/** What Clean up does in one line, for its Spotlight command. Its explanation on the panel is `TERM_HELP.cleanUp`. */
export const CLEAN_ABOUT = 'Takes out hiss and hum.';

/** Every effect, in the order Add an effect lists them: the ones most tracks use first. */
export const ADD_EFFECTS: readonly EffectKey[] = ['eq', 'compression', 'reverb', 'echo', 'deEsser', 'gate', 'saturation', 'distortion', 'chorus', 'doubler', 'tremolo', 'phaser', 'filter', 'width'];

type Paneled = Pick<Track, 'effects' | 'plugins' | 'effectOrder'>;

const namesOn = (track: Pick<Track, 'effects'>, keys: readonly EffectKey[]) => keys.filter((k) => effectsOf(track)[k].on).map((k) => EFFECT_NAME[k]);
const pluginsOn = (track: Pick<Track, 'plugins'>) => pluginsOf(track).filter((p) => p.on).map((p) => p.name);

/** A list as a sentence would have it: "Gate", "Gate and Filter", "Gate, Filter and Width". */
export function listed(names: readonly string[]): string {
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** One row of the effects in a track's panel. */
export type StripStep = { step: string; on: boolean; name: string } & ({ kind: 'effect'; effect: EffectStep } | { kind: 'plugin'; pluginId: string });

/**
 * The effects a track's panel lists, in the order they play (`effectOrderOf`): every plugin on the
 * track, on or off, since a plugin stays until it's removed; every effect that's on; and the effects
 * in `kept`, the ones added or switched off since the panel opened, so switching one off to hear the
 * difference doesn't take its row away. An effect that's off is back under Add an effect next time.
 */
export function stripSteps(track: Paneled, kept: ReadonlySet<string>): StripStep[] {
  const effects = effectsOf(track);
  const plugins = pluginsOf(track);
  return effectOrderOf(track).flatMap((s): StripStep[] => {
    const plugin = plugins.find((p) => pluginStep(p.id) === s);
    if (plugin) return [{ step: s, kind: 'plugin', pluginId: plugin.id, name: plugin.name, on: plugin.on }];
    const effect = s as EffectStep;
    if (!(EFFECT_STEPS as readonly string[]).includes(s)) return [];
    const on = effects[effect].on;
    return on || kept.has(s) ? [{ step: s, kind: 'effect', effect, name: EFFECT_NAME[effect], on }] : [];
  });
}

/** What Add an effect lists: every effect the panel isn't showing, in `ADD_EFFECTS` order. */
export function addableEffects(track: Paneled, kept: ReadonlySet<string>): EffectKey[] {
  const shown = new Set(stripSteps(track, kept).map((s) => s.step));
  return ADD_EFFECTS.filter((k) => !shown.has(k));
}

/** What the song's tempo and meter make of the effects' times. */
export interface SummaryTimes {
  bpm: number | null;
  beatsPerBar: number;
  /** The note a beat is (`beatUnitOf`). */
  beatUnit: number;
}

const REPEATS: Record<string, string> = { One: 'one repeat', 'A few': 'a few repeats', Many: 'many repeats' };

const pct = (v: number) => `${Math.round(v * 100)}%`;

/**
 * What an effect's row says while it's shut: what it's set to, in the words and numbers its controls
 * show. An amount a line changes over the song says so instead of a number that isn't heard.
 */
export function effectSummary(track: Pick<Track, 'effects' | 'effectLines'>, effect: EffectStep, times: SummaryTimes): string {
  const e = effectsOf(track);
  if (!e[effect].on) return 'Off';
  const amount = (kind: EffectLineKind, v: number) => (lineIsOn(track, kind) ? 'follows its line' : pct(v));
  const { bpm, beatsPerBar, beatUnit } = times;
  switch (effect) {
    case 'reverb':
      return `${REVERB_LABEL[e.reverb.kind]} on this track only, ${amount('reverb', e.reverb.amount)}`;
    case 'echo':
      return `${echoTimeLabel(e.echo.beats, bpm, beatUnit)}, ${REPEATS[repeatsName(e.echo.repeats)] ?? ''}, ${amount('echo', e.echo.amount)}`;
    case 'eq': {
      const parts = [...(e.eq.lowCut ? ['Low cut'] : []), ...heardBands(e.eq).filter((b) => Math.round(b.db) !== 0).map((b) => `${bandName(b)} ${boostLabel(b.db)}`)];
      return parts.length > 0 ? parts.join(', ') : 'Flat';
    }
    case 'compression':
      return `${strength(e.compression.amount)}, starts at ${thresholdLabel(compressionThreshold(e.compression))}`;
    case 'deEsser':
      return `${strength(e.deEsser.amount)}, at ${frequencyLabel(e.deEsser.at)}`;
    case 'gate':
      return `Silent below ${gateLabel(e.gate.below)}`;
    case 'saturation':
      return amount('saturation', e.saturation.amount);
    case 'distortion':
      return `${DISTORTION_LABEL[e.distortion.kind]}, ${amount('distortion', e.distortion.amount)}`;
    case 'chorus':
      return `${amount('chorus', e.chorus.amount)}, once every ${chorusSpeedLabel(e.chorus.speed, bpm, beatsPerBar)}`;
    case 'doubler':
      return `${amount('doubler', e.doubler.amount)}, ${DOUBLER_PLACE_LABEL[e.doubler.spread ? 'spread' : 'middle'].toLowerCase()}`;
    case 'tremolo':
      return `${amount('tremolo', e.tremolo.amount)}, ${TREMOLO_SHAPE_LABEL[e.tremolo.choppy ? 'choppy' : 'smooth'].toLowerCase()}, every ${tremoloSpeedLabel(e.tremolo.beats, bpm, beatUnit)}`;
    case 'phaser':
      return `${amount('phaser', e.phaser.amount)}, every ${phaserSpeedLabel(e.phaser.bars, bpm, beatsPerBar)}`;
    case 'filter': {
      const at = lineIsOn(track, 'filter') ? 'Follows its line' : `Cuts above ${frequencyLabel(filterFrequency(e.filter.brightness))}`;
      return e.filter.sweep > 0 ? `${at}, sweeps over ${sweepLabel(e.filter.sweep, bpm, beatsPerBar)}` : at;
    }
    case 'width':
      return widthName(e.width.amount);
  }
}

/** What Clean up's row says while it's shut. */
export function cleanSummary(clean: TrackClean): string {
  if (!clean.on) return 'Off';
  const hiss = clean.hiss > 0 ? `hiss (${HISS_LABELS[clean.hiss]})` : null;
  const hum = clean.hum ? `${clean.hum} Hz hum` : null;
  const out = [hiss, hum].filter((x): x is string => x !== null);
  return out.length > 0 ? `Takes out ${out.join(' and ')}` : 'Hiss and hum are both off';
}

/** What Pitch correction's row says while it's shut. */
export function tuneSummary(tune: TrackTune): string {
  if (!tune.on) return 'Off';
  const key = scaleName(tune.tonic, tune.scale);
  return tune.detailed ? `${key}, ${SPEED_LABELS[tune.speed]} speed, ${AMOUNT_LABELS[tune.amount]}` : `${key}, ${STRENGTH_LABELS[tune.strength]}`;
}

/**
 * The one line under a track's effects, saying what they do and don't change. Nothing is recorded onto a
 * group, a Drums track or a note track, so theirs only says where the effects are heard.
 */
export function effectsNote(track: Pick<Track, 'name' | 'isGroup' | 'drums' | 'notes'>): string {
  if (track.isGroup) return `Effects here change every track in ${track.name} together. They're heard on playback and in Share mix.`;
  if (track.drums) return `Effects change how ${track.name} sounds on playback and in Share mix. The beats stay as you set them.`;
  if (track.notes) return `Effects change how ${track.name} sounds on playback and in Share mix. The notes stay as you set them.`;
  return "Effects don't change the recordings. They're heard on playback, in Share mix, and in wired headphones while you record onto this track.";
}

/** What the Change over the song row says while it's shut: which lines are on. */
export function overTheSongSummary(track: Track): string {
  const on = lineKindsOf(track).filter((k) => lineIsOn(track, k)).map((k) => LINE_NAME[k]);
  return on.length > 0 ? `Changing: ${listed(on)}` : 'Volume, left and right, and sends at different points';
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
  out.push(...namesOn(track, ADD_EFFECTS.filter((k) => !shown.includes(k))));
  out.push(...pluginsOn(track));
  if (!track.reference && (track.songEchoSend ?? 0) > 0) out.push(LINE_NAME.echoSend);
  if (track.duck?.on) out.push('Turn down under another track');
  if (lineKindsOf(track).some((k) => lineIsOn(track, k))) out.push('Changes over the song');
  return out;
}
