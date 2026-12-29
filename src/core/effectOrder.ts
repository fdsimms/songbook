import { effectsOf } from './effects';
import { moveItem } from './order';
import { pluginsOf } from './plugins';
import type { Track } from './types';

/**
 * The order a track's plugins and effects play in (the effects in a track's panel, TrackPanel.tsx, are listed in it). Each
 * step hears what the one before it made. The order is kept as a list of steps: an effect by its name
 * in `EFFECT_STEPS`, a plugin as `plugin:` and its id. What's missing from a saved list (a plugin added
 * since, an effect it predates) goes in its usual place, so a list never has to be complete, and a
 * track with no list plays in the usual order: its plugins first, then the effects in `EFFECT_STEPS`.
 */

/** The track's own effects, in their usual order. Pitch correction isn't one: it makes a corrected copy of a take, played before everything. */
export const EFFECT_STEPS = ['eq', 'gate', 'compression', 'transientShaper', 'deEsser', 'autoWah', 'saturation', 'distortion', 'amp', 'bitcrusher', 'chorus', 'doubler', 'tremolo', 'phaser', 'filter', 'echo', 'reverb', 'width'] as const;
export type EffectStep = (typeof EFFECT_STEPS)[number];

/** What each effect is called, the same as its row in the track's panel. */
export const STEP_LABEL: Record<EffectStep, string> = {
  eq: 'EQ',
  gate: 'Gate',
  compression: 'Compression',
  deEsser: 'De-esser',
  saturation: 'Saturation',
  distortion: 'Distortion',
  amp: 'Amp',
  bitcrusher: 'Bitcrusher',
  transientShaper: 'Transient shaper',
  autoWah: 'Auto-wah',
  chorus: 'Chorus',
  doubler: 'Doubler',
  tremolo: 'Tremolo',
  phaser: 'Phaser',
  filter: 'Filter',
  echo: 'Echo',
  reverb: 'Reverb',
  width: 'Stereo width',
};

const PLUGIN = 'plugin:';

/** A plugin's step. */
export function pluginStep(id: string): string {
  return PLUGIN + id;
}

/** One step of the order, as the mix's readout (mcp/src/mix.ts) names it. */
export type OrderStep = { step: string; kind: 'effect'; effect: EffectStep; name: string } | { step: string; kind: 'plugin'; pluginId: string; name: string };

type Ordered = Pick<Track, 'plugins' | 'effects' | 'effectOrder'>;

function usual(track: Pick<Track, 'plugins'>): string[] {
  return [...pluginsOf(track).map((p) => pluginStep(p.id)), ...EFFECT_STEPS];
}

/** Every step of the track, plugins and effects, on or off, in the order they play. */
export function effectOrderOf(track: Ordered): string[] {
  const all = usual(track);
  const known = new Set(all);
  const order: string[] = [];
  for (const s of track.effectOrder ?? []) if (known.has(s) && !order.includes(s)) order.push(s);
  // Each step the saved list lacks goes right after the step it usually follows, or first.
  all.forEach((s, i) => {
    if (order.includes(s)) return;
    const before = i === 0 ? -1 : order.indexOf(all[i - 1]);
    order.splice(before + 1, 0, s);
  });
  return order;
}

/** Whether a step is heard: an effect or a plugin that's on. */
function isOn(track: Ordered, step: string): boolean {
  if (step.startsWith(PLUGIN)) return pluginsOf(track).some((p) => pluginStep(p.id) === step && p.on);
  const effect = step as EffectStep;
  return effectsOf(track)[effect].on;
}

/**
 * What opens alone in the panel under the timeline (src/ui/song/EffectPanel.tsx, RoomPanel.tsx): one of a track's
 * effects, or its Real room (src/core/realRoom.ts), which always comes before them and so has no place in the order.
 */
export type ControlStep = EffectStep | 'room';

/** The steps that are on, in the order they play. */
export function heardOrder(track: Ordered): OrderStep[] {
  return effectOrderOf(track)
    .filter((s) => isOn(track, s))
    .map((s): OrderStep => {
      if (s.startsWith(PLUGIN)) {
        const id = s.slice(PLUGIN.length);
        return { step: s, kind: 'plugin', pluginId: id, name: pluginsOf(track).find((p) => p.id === id)?.name ?? '' };
      }
      const effect = s as EffectStep;
      return { step: s, kind: 'effect', effect, name: STEP_LABEL[effect] };
    });
}

/** Whether the track plays in the usual order, so "Back to the usual order" has nothing to do. */
export function isUsualOrder(track: Ordered): boolean {
  return effectOrderOf(track).join('\n') === usual(track).join('\n');
}

/**
 * The track's saved order after moving `step` to place `to` in the list a person sees (`shown`, in
 * play order: the track panel's strip, `stripSteps`). The shown steps take each other's places, and the
 * steps that aren't shown keep theirs. Undefined when that's the usual order, so a track moved back
 * reads the same as one never moved.
 */
export function withStepMovedTo(track: Ordered, step: string, to: number, shown: readonly string[]): string[] | undefined {
  const order = effectOrderOf(track);
  const from = shown.indexOf(step);
  const moved = moveItem(shown, from, to);
  // The places the shown steps hold in the whole order, filled again in their new sequence.
  const places = order.map((s, i) => (shown.includes(s) ? i : -1)).filter((i) => i >= 0);
  const kept = moved.filter((s) => order.includes(s));
  places.forEach((place, k) => (order[place] = kept[k]));
  return orderToSave(track, order);
}

/** `step` moved one place earlier (`by` -1) or later in `shown`: VoiceOver's Move earlier and Move later. */
export function withStepMoved(track: Ordered, step: string, by: -1 | 1, shown: readonly string[]): string[] | undefined {
  return withStepMovedTo(track, step, shown.indexOf(step) + by, shown);
}

function orderToSave(track: Ordered, order: string[]): string[] | undefined {
  return order.join('\n') === usual(track).join('\n') ? undefined : order;
}

/** A saved order as read from a song file: a list of steps, or null for none. Unknown steps are dropped by `effectOrderOf`. */
export function parseEffectOrder(raw: unknown): string[] | null {
  if (!Array.isArray(raw)) return null;
  const list = raw.filter((s): s is string => typeof s === 'string' && s.length > 0);
  return list.length > 0 ? list : null;
}
