import type { Segment } from './loop';
import type { Track, TrackPlugin } from './types';

/**
 * Effect plugins on a track: Audio Units that other apps install (an amp sim, a pedal, a reverb), the
 * kind GarageBand lists under Plug-ins. A track plays through its plugins in order, before its own EQ,
 * compression and the rest (src/core/effects.ts), so a guitar recorded clean can be put through an amp
 * after it's played, and changed at any time. The recordings themselves never change.
 *
 * What's decided here: which installed plugins are offered, the order on a track, what the engine is
 * told to load (`nativePlugins`), how far each track's clips are moved earlier to make up for the time
 * its plugins take (`withLatency`), and what a track says when a plugin isn't on this device. The
 * engine (modules/song-audio) only loads the plugins it's given, wires them in that order, and saves
 * and restores each one's settings as the plugin writes them.
 *
 * A plugin's settings are the plugin's own (the knobs it draws), saved as a file beside the song
 * (`plugins/<id>-<time>.aupreset`) each time its controls are closed or a preset is picked. A new file
 * each time, so the iPhone and the Mac never write the same one, and the song lists the one in use.
 */

/** A plugin installed on this device, as the engine lists it: which Audio Unit, its name and its maker's. */
export interface PluginInfo {
  type: string;
  subtype: string;
  manufacturer: string;
  name: string;
  maker: string;
}

/** Apple's maker code. Apple's own effects are already the track's EQ, compression, echo and reverb, so they aren't offered. */
const APPLE = 'appl';
/** Tinpan's own de-esser, saturation, width and modulation units (DeEsser.swift and its siblings), which iOS may list with the rest. They're in Effects already. */
const TINPAN = 'Tinp';

/** Effects that take sound in and give sound out: plain effects and the ones that also take MIDI. */
const EFFECT_TYPES = ['aufx', 'aumf'];

/** The same Audio Unit: type, subtype and maker all match. */
export function samePlugin(a: Pick<PluginInfo, 'type' | 'subtype' | 'manufacturer'>, b: Pick<PluginInfo, 'type' | 'subtype' | 'manufacturer'>): boolean {
  return a.type === b.type && a.subtype === b.subtype && a.manufacturer === b.manufacturer;
}

/** The plugins offered for a track, from what's installed: effects not made by Apple or by Tinpan itself, each once, by name. */
export function pluginChoices(installed: readonly PluginInfo[]): PluginInfo[] {
  const out: PluginInfo[] = [];
  for (const p of installed) {
    if (!EFFECT_TYPES.includes(p.type) || p.manufacturer === APPLE || p.manufacturer === TINPAN) continue;
    if (out.some((o) => samePlugin(o, p))) continue;
    out.push(p);
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) || a.maker.localeCompare(b.maker, undefined, { sensitivity: 'base' }));
}

/** The track's plugins, or none. */
export function pluginsOf(track: Pick<Track, 'plugins'>): TrackPlugin[] {
  return track.plugins ?? [];
}

/** Whether any plugin on the track is switched on. */
export function hasPluginsOn(track: Pick<Track, 'plugins'>): boolean {
  return pluginsOf(track).some((p) => p.on);
}

/** `info` added after the track's other plugins, switched on, with its own settings as it starts. */
export function withPluginAdded(list: readonly TrackPlugin[], info: PluginInfo, id: string): TrackPlugin[] {
  const { type, subtype, manufacturer, name, maker } = info;
  return [...list, { id, type, subtype, manufacturer, name, maker, on: true }];
}

export function withPluginRemoved(list: readonly TrackPlugin[], id: string): TrackPlugin[] {
  return list.filter((p) => p.id !== id);
}

/** The plugin switched on or off. */
export function withPluginOn(list: readonly TrackPlugin[], id: string, on: boolean): TrackPlugin[] {
  return list.map((p) => (p.id === id ? { ...p, on } : p));
}

/**
 * The plugin's settings saved as `state`: with the preset they came from when one was just picked, or
 * none when its controls were changed by hand, since they may no longer be that preset.
 */
export function withPluginState(list: readonly TrackPlugin[], id: string, state: string, preset: string | null): TrackPlugin[] {
  return list.map((p) => {
    if (p.id !== id) return p;
    const { preset: _old, ...rest } = p;
    return preset ? { ...rest, state, preset } : { ...rest, state };
  });
}

/** Where a plugin's settings saved at `now` go, in the song's folder: a new file each time (see above). */
export function pluginStateFile(pluginId: string, now: Date): string {
  return `plugins/${pluginId}-${now.getTime().toString(36)}.aupreset`;
}

/** Every plugin settings file the song's tracks use, for clearing out the rest (`Library.cleanPluginStates`). */
export function pluginStateFiles(tracks: readonly Pick<Track, 'plugins'>[]): Set<string> {
  return new Set(tracks.flatMap((t) => pluginsOf(t).flatMap((p) => (p.state ? [p.state] : []))));
}

const code = (v: unknown): string | null => (typeof v === 'string' && v.length === 4 ? v : null);
const text = (v: unknown): string => (typeof v === 'string' ? v : '');

/** A track's plugins as read from a song file: only well-formed ones, each id once; null when none. */
export function parsePlugins(raw: unknown): TrackPlugin[] | null {
  if (!Array.isArray(raw)) return null;
  const out: TrackPlugin[] = [];
  for (const v of raw) {
    if (!v || typeof v !== 'object') continue;
    const r = v as Record<string, unknown>;
    const type = code(r.type);
    const subtype = code(r.subtype);
    const manufacturer = code(r.manufacturer);
    const id = text(r.id);
    if (!id || !type || !subtype || !manufacturer || out.some((p) => p.id === id)) continue;
    const state = text(r.state);
    const preset = text(r.preset);
    out.push({
      id,
      type,
      subtype,
      manufacturer,
      name: text(r.name) || 'Plugin',
      maker: text(r.maker),
      on: r.on !== false,
      ...(state.startsWith('plugins/') && !state.includes('..') ? { state } : {}),
      ...(preset ? { preset } : {}),
    });
  }
  return out.length > 0 ? out : null;
}

/**
 * One plugin as the engine loads it: which Audio Unit, whether it's heard, and its settings file
 * (relative to the song's folder here; the state layer makes it absolute, `withPluginPaths`), empty
 * for how it starts. A plugin that's off isn't wired in at all, so it can't be heard and adds no delay.
 */
export interface NativePlugin {
  id: string;
  type: string;
  subtype: string;
  manufacturer: string;
  on: boolean;
  state: string;
}

export function nativePlugins(track: Pick<Track, 'plugins'>): NativePlugin[] {
  return pluginsOf(track).map((p) => ({ id: p.id, type: p.type, subtype: p.subtype, manufacturer: p.manufacturer, on: p.on, state: p.state ?? '' }));
}

/** Mix entries with each plugin's settings file made absolute by `pathOf` (a song folder's `Library.path`). */
export function withPluginPaths<T extends { plugins: NativePlugin[] }>(mix: readonly T[], pathOf: (file: string) => string): T[] {
  return mix.map((m) => (m.plugins.some((p) => p.state) ? { ...m, plugins: m.plugins.map((p) => (p.state ? { ...p, state: pathOf(p.state) } : p)) } : m));
}

/**
 * How long a track that has a plugin on is let ring on at the end of a mix, in seconds: what a plugin
 * holds on to (an amp's own reverb) isn't known before it's loaded, so a mix allows this much.
 */
export const PLUGIN_TAIL = 2;

/**
 * Segments with each track's clips started earlier by the time its plugins take to give back what they
 * were given (`latency`, seconds, by track id, as the engine measured it): played that much early, they're
 * heard where they belong, in time with the tracks that have none. Recording needs no change, since
 * what's heard is in time. Where playback starts inside the shifted part, the engine starts that far
 * into the clip, so the first moment of a clip that starts right where playback does is lost to the delay.
 */
export function withLatency<S extends Segment>(segments: readonly S[], clips: readonly { trackId: string }[], latency: Record<string, number>): S[] {
  return segments.map((s) => {
    const late = latency[clips[s.clip]?.trackId ?? ''] ?? 0;
    return late > 0 ? { ...s, at: s.at - late } : s;
  });
}

/** What a plugin can be on a device: working, being opened, not installed here, or failed to open (`reason`). */
export type PluginStatus = { kind: 'ready' } | { kind: 'loading' } | { kind: 'missing' } | { kind: 'failed'; reason: string };

/**
 * Where a plugin stands on this device: missing when the device's list of installed plugins doesn't
 * have it (null `installed` is a list not read yet, so nothing is said), failed when opening it went
 * wrong (`failure`), otherwise as the engine reports.
 */
export function pluginStatus(plugin: TrackPlugin, installed: readonly PluginInfo[] | null, failure: string | null, loading: boolean): PluginStatus {
  if (installed && !installed.some((i) => samePlugin(i, plugin))) return { kind: 'missing' };
  if (failure !== null) return { kind: 'failed', reason: failure };
  return loading ? { kind: 'loading' } : { kind: 'ready' };
}

/**
 * What a plugin's card says when it can't be heard here: `device` is what this device is called
 * ("iPhone", "iPad", "Mac"). Null when it can.
 */
export function pluginNotice(plugin: Pick<TrackPlugin, 'name'>, status: PluginStatus, trackName: string, device: string): string | null {
  switch (status.kind) {
    case 'missing':
      return `${plugin.name} isn't installed on this ${device}, so ${trackName} plays without it here. Install it from the App Store to hear it. Its settings are kept.`;
    case 'failed':
      return `Couldn't open ${plugin.name}, so ${trackName} plays without it here.${status.reason ? ` ${status.reason}` : ''}`;
    default:
      return null;
  }
}

/**
 * The plugin section's note under the list, saying what plugins do and don't change. Nothing is
 * recorded onto a group, a Drums track or a note track, so theirs only says where the plugins are heard.
 */
export function pluginsHint(track: Pick<Track, 'name' | 'isGroup' | 'drums' | 'notes'>): string {
  if (track.isGroup) return `Plugins here change every track in ${track.name} together. They're heard on playback and in Share mix.`;
  if (track.drums) return `Plugins change how ${track.name} sounds on playback and in Share mix. The beats stay as you set them.`;
  if (track.notes) return `Plugins change how ${track.name} sounds on playback and in Share mix. The notes stay as you set them.`;
  return `${track.name} is recorded clean. Plugins are heard on playback, in Share mix, and in wired headphones while you record onto this track, so you can change the sound after you play.`;
}
