import { markEqs } from './eq';
import { effectsOf, parseEffects } from './effects';
import { parseEffectOrder } from './effectOrder';
import { GUITAR_SOUNDS } from './guitarSounds';
import { parsePlugins, pluginsOf, pluginStateFile } from './plugins';
import { CHANGE_THEM, SOUND_NAME, STARTING_SOUNDS } from './sounds';
import { checked, isStoredId } from './storedNames';
import { canTune, parseTune, tuneOf } from './tune';
import type { Track, TrackEffects, TrackPlugin, TuneSettings } from './types';

/**
 * Sounds of the owner's own: a track's whole set of effects (every effect, on or off with its
 * settings, the order they play in, its plugins with their settings, and its pitch correction) saved
 * under a name ("My lead vocal"), to start any track from in any song. Pitch correction is kept as how
 * it pulls (on or off, Strength or Speed and Amount), not the key it pulls to, which is the song's: a
 * sound picked in another song keeps the track's own key (`withSavedSound`). Not Real room, whose rooms are recordings of
 * one track (src/core/realRoom.ts); saving a sound says so. They sit beside the songs as files, like setlists, so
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
  /** Pitch correction as the track had it, without the key (`SoundTune`). Absent on a sound saved before sounds kept it, or from a track that can't have it, and picking one leaves pitch correction as it is. */
  tune?: SoundTune;
  /** Saved on the Guitar tab, which lists it whether or not it has an amp on (src/core/guitar.ts `forGuitar`). */
  guitar?: true;
}

/** Pitch correction as a sound keeps it: whether it's on, and how it pulls, never the key. */
export type SoundTune = { on: boolean } & Pick<TuneSettings, 'detailed' | 'strength' | 'speed' | 'amount'>;

function soundTuneOf(tune: TuneSettings & { on: boolean }): SoundTune {
  return { on: tune.on, detailed: tune.detailed, strength: tune.strength, speed: tune.speed, amount: tune.amount };
}

/** Whether two sounds' pitch correction sound the same: both off, or both on and pulling the same way. */
function sameTune(a: SoundTune, b: SoundTune): boolean {
  if (!a.on || !b.on) return a.on === b.on;
  return a.detailed === b.detailed && a.strength === b.strength && a.speed === b.speed && a.amount === b.amount;
}

/** The track kinds `soundFromTrack` and `withSavedSound` read. */
type SoundTrack = Pick<Track, 'effects' | 'effectOrder' | 'plugins' | 'tune' | 'drums' | 'notes' | 'reference' | 'isGroup'>;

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
  const tune = parseTune(r.tune);
  return {
    id: checked(r.id, isStoredId),
    name: r.name.trim(),
    savedAt: typeof r.savedAt === 'string' ? r.savedAt : new Date(0).toISOString(),
    effects: parseEffects(r.effects),
    ...(effectOrder ? { effectOrder } : {}),
    ...(plugins ? { plugins } : {}),
    ...(tune ? { tune: soundTuneOf(tune) } : {}),
    ...(r.guitar === true ? { guitar: true as const } : {}),
  };
}

export function serializeSavedSound(sound: SavedSound): string {
  return JSON.stringify(sound, markEqs, 2) + '\n';
}

/** By name, as the Sound menu lists them. */
export function sortedSounds(sounds: readonly SavedSound[]): SavedSound[] {
  return [...sounds].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
}

/**
 * What's wrong with a name for a saved sound, or null when it will do: blank, or the name of a built-in
 * sound or another saved one (`exceptId` is the one being renamed), since the Sound menu would show two
 * choices that read the same.
 */
export function soundNameProblem(name: string, sounds: readonly SavedSound[], exceptId: string | null = null): string | null {
  const n = name.trim();
  if (!n) return 'Give the sound a name.';
  const key = n.toLowerCase();
  const own = [...STARTING_SOUNDS.map((s) => SOUND_NAME[s]), ...GUITAR_SOUNDS.map((s) => s.name)];
  if (key === 'as recorded' || own.some((s) => s.toLowerCase() === key)) return `${n} is one of the sounds that come with Tinpan. Choose another name.`;
  if (sounds.some((s) => s.id !== exceptId && s.name.trim().toLowerCase() === key)) return `You already have a sound called ${n}. Choose another name.`;
  return null;
}

/**
 * A track's effects saved as a sound, and the plugin settings files to copy from the song's folder into
 * the sound's. A plugin's settings go to `plugins/<its id>.aupreset` in the sound's folder; one still as
 * it starts (no `state`) has none to copy.
 */
export function soundFromTrack(track: SoundTrack, id: string, name: string, now: Date): { sound: SavedSound; copies: FileCopy[] } {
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
      // Off when the track has none, so picking the sound turns pitch correction off as it was here.
      ...(canTune(track) ? { tune: soundTuneOf(tuneOf(track, '')) } : {}),
    },
    copies,
  };
}

/**
 * What picking a saved sound changes on a track: its effects, their order, its plugins and its pitch
 * correction, all replaced. Each plugin gets a new id (`newId`), since the same sound can go on two tracks of one song,
 * and the order follows it. Its settings file is copied into the song's `plugins/` folder under a new
 * name, as a plugin's settings always are (`pluginStateFile`). Pitch correction keeps the track's own
 * key and changed notes, or starts from the song's key (`songKey`) when the track has none yet; a sound
 * without pitch correction, or a track that can't have it, leaves it as it is.
 */
export function withSavedSound(
  sound: SavedSound,
  track: SoundTrack,
  songKey: string,
  newId: () => string,
  now: Date,
): { changes: Pick<Track, 'effects' | 'effectOrder' | 'plugins'> & Partial<Pick<Track, 'tune'>>; copies: FileCopy[] } {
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
  // Turned off, the track keeps its own settings for when it's turned on again.
  const tune = !sound.tune || !canTune(track) ? null : sound.tune.on ? { ...tuneOf(track, songKey), ...sound.tune } : track.tune ? { ...track.tune, on: false } : null;
  return {
    changes: {
      effects: JSON.parse(JSON.stringify(sound.effects)) as TrackEffects,
      effectOrder: effectOrder && effectOrder.length > 0 ? effectOrder : undefined,
      plugins: plugins.length > 0 ? plugins : undefined,
      ...(tune ? { tune } : {}),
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
 * The saved sound the track is set to: the same effects, order, plugins and pitch correction (where the
 * sound keeps it). Null when it matches none. A plugin's own controls changed since are not seen, since
 * its settings are a file the plugin writes.
 */
export function savedSoundOf(track: SoundTrack, sounds: readonly SavedSound[]): SavedSound | null {
  const effects = JSON.stringify(effectsOf(track));
  const plugins = pluginsOf(track);
  const tune = canTune(track) ? soundTuneOf(tuneOf(track, '')) : null;
  return (
    sounds.find(
      (s) =>
        JSON.stringify(s.effects) === effects &&
        pluginKey(s.plugins ?? []) === pluginKey(plugins) &&
        orderKey(s.effectOrder, s.plugins ?? []) === orderKey(track.effectOrder, plugins) &&
        (!s.tune || !tune || sameTune(s.tune, tune)),
    ) ?? null
  );
}

/** What the Sound menu says with a saved sound picked. */
export function savedSoundHint(sound: SavedSound): string {
  const what = sound.tune ? 'Every effect, the order they play in, the plugins and pitch correction' : 'Every effect, the order they play in and the plugins';
  return `${what} are set from ${sound.name}. ${CHANGE_THEM}`;
}
