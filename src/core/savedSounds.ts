import { effectsOf, parseEffects } from './effects';
import { parseEffectOrder } from './effectOrder';
import { parsePlugins, pluginsOf, pluginStateFile } from './plugins';
import { CHANGE_THEM, SOUND_NAME, STARTING_SOUNDS } from './sounds';
import type { Track, TrackEffects, TrackPanelView, TrackPlugin } from './types';

/**
 * Sounds of the owner's own: a track's whole set of effects (every effect, on or off with its
 * settings, the order they play in, and its plugins with their settings) saved under a name ("My lead
 * vocal"), to start any track from in any song. They sit beside the songs as files, like setlists, so
 * the iPhone and the Mac share them:
 *
 *     <songs>/Sounds/<id>.json                    the sound
 *     <songs>/Sounds/<id>/plugins/<plugin>.aupreset  each plugin's settings, copied from the song
 *
 * Picking one replaces the track's effects, their order and its plugins in one edit, so Undo takes it
 * back; each plugin's settings are copied into the song first (`Files.copy`), since a plugin's
 * settings are a file, not text in the song. Like a built-in sound (src/core/sounds.ts), nothing
 * remembers which was picked: `savedSoundOf` reads it back off the track.
 */
export interface SavedSound {
  id: string;
  name: string;
  savedAt: string;
  effects: TrackEffects;
  /** As `Track.effectOrder`, with the plugins' ids as they are in `plugins`. Absent is the usual order. */
  effectOrder?: string[];
  /** As `Track.plugins`, each `state` relative to the sound's own folder. Absent is none. */
  plugins?: TrackPlugin[];
}

/** The folder beside the songs that holds them. */
export const SOUNDS = 'Sounds';

/** A file copied as a sound is saved or picked: `from` and `to` each relative to its own folder (the song's, or the sound's). */
export interface FileCopy {
  from: string;
  to: string;
}

export function parseSavedSound(text: string): SavedSound | null {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== 'string' || !r.id || typeof r.name !== 'string' || !r.name.trim()) return null;
  const effectOrder = parseEffectOrder(r.effectOrder);
  const plugins = parsePlugins(r.plugins);
  return {
    id: r.id,
    name: r.name.trim(),
    savedAt: typeof r.savedAt === 'string' ? r.savedAt : new Date(0).toISOString(),
    effects: parseEffects(r.effects),
    ...(effectOrder ? { effectOrder } : {}),
    ...(plugins ? { plugins } : {}),
  };
}

export function serializeSavedSound(sound: SavedSound): string {
  return JSON.stringify(sound, null, 2) + '\n';
}

/** By name, as the Sound row lists them. */
export function sortedSounds(sounds: readonly SavedSound[]): SavedSound[] {
  return [...sounds].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
}

/**
 * What's wrong with a name for a saved sound, or null when it will do: blank, or the name of a built-in
 * sound or another saved one (`exceptId` is the one being renamed), since the Sound row would show two
 * choices that read the same.
 */
export function soundNameProblem(name: string, sounds: readonly SavedSound[], exceptId: string | null = null): string | null {
  const n = name.trim();
  if (!n) return 'Give the sound a name.';
  const key = n.toLowerCase();
  if (n.toLowerCase() === 'as recorded' || STARTING_SOUNDS.some((s) => SOUND_NAME[s].toLowerCase() === key)) return `${n} is one of the sounds that come with Tinpan. Choose another name.`;
  if (sounds.some((s) => s.id !== exceptId && s.name.trim().toLowerCase() === key)) return `You already have a sound called ${n}. Choose another name.`;
  return null;
}

/**
 * A track's effects saved as a sound, and the plugin settings files to copy from the song's folder into
 * the sound's. A plugin's settings go to `plugins/<its id>.aupreset` in the sound's folder; one still as
 * it starts (no `state`) has none to copy.
 */
export function soundFromTrack(track: Pick<Track, 'effects' | 'effectOrder' | 'plugins'>, id: string, name: string, now: Date): { sound: SavedSound; copies: FileCopy[] } {
  const copies: FileCopy[] = [];
  const plugins = pluginsOf(track).map((p) => {
    if (!p.state) return { ...p };
    const to = `plugins/${p.id}.aupreset`;
    copies.push({ from: p.state, to });
    return { ...p, state: to };
  });
  return {
    sound: {
      id,
      name: name.trim(),
      savedAt: now.toISOString(),
      effects: JSON.parse(JSON.stringify(effectsOf(track))) as TrackEffects,
      ...(track.effectOrder ? { effectOrder: [...track.effectOrder] } : {}),
      ...(plugins.length > 0 ? { plugins } : {}),
    },
    copies,
  };
}

/**
 * What picking a saved sound changes on a track: its effects, their order and its plugins, all
 * replaced. Each plugin gets a new id (`newId`), since the same sound can go on two tracks of one song,
 * and the order follows it. Its settings file is copied into the song's `plugins/` folder under a new
 * name, as a plugin's settings always are (`pluginStateFile`).
 */
export function withSavedSound(sound: SavedSound, newId: () => string, now: Date): { changes: Pick<Track, 'effects' | 'effectOrder' | 'plugins'>; copies: FileCopy[] } {
  const copies: FileCopy[] = [];
  const ids = new Map<string, string>();
  const plugins = (sound.plugins ?? []).map((p) => {
    const id = newId();
    ids.set(p.id, id);
    if (!p.state) return { ...p, id };
    const to = pluginStateFile(id, now);
    copies.push({ from: p.state, to });
    return { ...p, id, state: to };
  });
  const effectOrder = sound.effectOrder?.map((key) => (key.startsWith('plugin:') && ids.has(key.slice(7)) ? `plugin:${ids.get(key.slice(7))}` : key));
  return {
    changes: {
      effects: JSON.parse(JSON.stringify(sound.effects)) as TrackEffects,
      effectOrder: effectOrder && effectOrder.length > 0 ? effectOrder : undefined,
      plugins: plugins.length > 0 ? plugins : undefined,
    },
    copies,
  };
}

/** A plugin as compared for `savedSoundOf`: which Audio Unit, and whether it's on, in order. Its settings file is a copy, so it isn't compared. */
const pluginKey = (plugins: readonly TrackPlugin[]) => JSON.stringify(plugins.map((p) => [p.type, p.subtype, p.manufacturer, p.on, p.preset ?? null]));

/** The order with each plugin as its place in the list, so the same order with other ids reads the same. */
function orderKey(order: readonly string[] | undefined, plugins: readonly TrackPlugin[]): string {
  return JSON.stringify((order ?? []).map((key) => (key.startsWith('plugin:') ? `plugin#${plugins.findIndex((p) => p.id === key.slice(7))}` : key)));
}

/**
 * The saved sound the track is set to: the same effects, order and plugins. Null when it matches none.
 * A plugin's own controls changed since are not seen, since its settings are a file the plugin writes.
 */
export function savedSoundOf(track: Pick<Track, 'effects' | 'effectOrder' | 'plugins'>, sounds: readonly SavedSound[]): SavedSound | null {
  const effects = JSON.stringify(effectsOf(track));
  const plugins = pluginsOf(track);
  return (
    sounds.find(
      (s) =>
        JSON.stringify(s.effects) === effects &&
        pluginKey(s.plugins ?? []) === pluginKey(plugins) &&
        orderKey(s.effectOrder, s.plugins ?? []) === orderKey(track.effectOrder, plugins),
    ) ?? null
  );
}

/** What the Sound row says with a saved sound picked, in `view` of the track's panel. */
export function savedSoundHint(sound: SavedSound, view: TrackPanelView): string {
  return `Every effect, the order they play in and the plugins are set from ${sound.name}. ${CHANGE_THEM[view]}`;
}
