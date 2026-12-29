import { useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { SongAudio, type NativeMix } from '../../modules/song-audio';
import { nativePlugins, pluginStateFile, withLatency, withLeadIn, withPluginPaths, withWholeLatency, type NativePlugin, type PluginInfo } from '../core/plugins';
import type { Segment } from '../core/loop';
import { failureText } from '../core/failure';
import { groupLatency } from '../core/groups';
import type { Song, TrackPlugin } from '../core/types';
import type { NativeWholeMix } from '../core/wholeMix';
import { statusStore } from './statusStore';
import type { Storage } from './storage';

/**
 * Plugins on the phone's side, effects and instruments alike: the list of what's installed, why a loaded plugin couldn't be
 * opened, its settings saved into the song, and the delay its plugins add made up for before playing
 * or mixing. What's offered and what a track does with them is src/core/plugins.ts
 * and src/core/instruments.ts.
 */

/** Why the plugins can't be used here at all (the web preview), or null. */
export function pluginsUnavailable(): string | null {
  return SongAudio ? null : 'Plugins play in the app on your iPhone, not in this preview.';
}

/** What this device is called, for "isn't installed on this iPhone". */
export function deviceName(): string {
  if (SongAudio?.onMac()) return 'Mac';
  return Platform.OS === 'ios' && Platform.isPad ? 'iPad' : 'iPhone';
}

/** Why the list of installed plugins couldn't be read, so the picker says so rather than "none are installed". */
const lookupFailures = statusStore<{ text: string }>();

/** The sentence saying the list couldn't be read, or null. */
export function useInstalledPluginsFailure(): string | null {
  return lookupFailures.use('installed')?.text ?? null;
}

/**
 * The effect plugins and instruments installed on this device, read again each time a screen shows them (one can be
 * installed while the app is open) and when the app comes back to the front. Null until read, and always on the web preview.
 * `wanted` false leaves it unread, for a screen that only sometimes needs it.
 */
export function useInstalledPlugins(wanted = true): PluginInfo[] | null {
  const [installed, setInstalled] = useState<PluginInfo[] | null>(null);
  useEffect(() => {
    const engine = SongAudio;
    if (!engine || !wanted) return;
    let stopped = false;
    const read = () =>
      void engine
        .installedPlugins()
        .then((list) => {
          if (stopped) return;
          lookupFailures.set('installed', null);
          setInstalled(list);
        })
        .catch((e) => {
          if (stopped) return;
          lookupFailures.set('installed', { text: failureText("Couldn't read the list of plugins.", e) });
          setInstalled([]);
        });
    read();
    // Back from the App Store, where one may just have been installed.
    const sub = AppState.addEventListener('change', (state) => state === 'active' && read());
    return () => {
      stopped = true;
      sub.remove();
    };
  }, [wanted]);
  return installed;
}

/** Why a plugin on a loaded track couldn't be opened, by `<trackId>:<pluginId>`. */
const failures = statusStore<{ reason: string }>();
let listening = false;

/** Why the engine couldn't open this plugin, or null when it did (or hasn't tried). */
export function usePluginFailure(trackId: string, pluginId: string): string | null {
  const ref = useRef(false);
  if (!ref.current) {
    ref.current = true;
    listen();
  }
  return failures.use(`${trackId}:${pluginId}`)?.reason ?? null;
}

/** Notes, once, every plugin the engine fails to open or opens after all. */
function listen(): void {
  const engine = SongAudio;
  if (listening || !engine) return;
  listening = true;
  engine.addListener('onPlugin', (e) => failures.set(`${e.trackId}:${e.pluginId}`, e.reason === null ? null : { reason: e.reason }));
}

/** Notes why a plugin couldn't be opened when asked something of it directly, or that it could. */
export function notePluginFailure(trackId: string, pluginId: string, reason: string | null): void {
  failures.set(`${trackId}:${pluginId}`, reason === null ? null : { reason });
}

/** The plugin as the engine takes it, its settings file an absolute path in the song's folder. */
export function enginePlugin(songId: string, plugin: TrackPlugin, storage: Storage): NativePlugin {
  const n = nativePlugins({ plugins: [plugin] })[0];
  return n.state ? { ...n, state: storage.library.path(songId, n.state) } : n;
}

/** Mix entries with their plugins' settings files made absolute for the engine (`withPluginPaths`). */
export function engineMix<T extends { plugins: NativePlugin[] }>(song: Song, mix: readonly T[], storage: Storage): T[] {
  return withPluginPaths(mix, (file) => storage.library.path(song.id, file));
}

/** The whole mix with its plugins' settings files made absolute for the engine, as `engineMix` does for the tracks. */
export function engineWholeMix(song: Song, whole: NativeWholeMix, storage: Storage): NativeWholeMix {
  return whole.plugins.some((p) => p.state) ? { ...whole, plugins: withPluginPaths([{ plugins: whole.plugins }], (file) => storage.library.path(song.id, file))[0].plugins } : whole;
}

/**
 * Fetches the plugin settings files a mix names (already absolute, `engineMix`) that iCloud hasn't
 * downloaded yet: the engine can only read one that's here, and a plugin whose file it can't read
 * plays, and is mixed down, with the plugin's own defaults. One that can't be fetched is left to the
 * engine, which says so on the plugin's row.
 */
export async function ensurePluginStates(mix: readonly { plugins?: readonly NativePlugin[] }[], storage: Storage): Promise<void> {
  const files = new Set(mix.flatMap((m) => (m.plugins ?? []).flatMap((p) => (p.state ? [p.state] : []))));
  for (const file of files) await storage.ensureDownloaded(file).catch(() => undefined);
}

/** Moves the settings the engine wrote to `tempPath` into the song for `pluginId`; returns the file to list on it. */
export async function savePluginState(storage: Storage, songId: string, tempPath: string, pluginId: string): Promise<string> {
  return storage.library.importPluginState(songId, tempPath, pluginStateFile(pluginId, new Date()));
}

/**
 * The segments with each track started early by the delay its plugins, its saturation and its amp add
 * (`withLatency`, src/core/saturation.ts `SATURATION_DELAY`, src/core/amp.ts `AMP_DELAY`), as the engine measures it now, and by
 * the delay the whole mix's plugins add, which every track goes through. Unchanged when none is on,
 * so a song without any isn't slowed. `whole` is the whole mix as it's rendered or played, so stems,
 * which leave its plugins out, aren't moved for them.
 */
export async function lateFor<S extends Segment>(mix: readonly NativeMix[], whole: NativeWholeMix, segments: S[], clips: readonly { trackId: string }[]): Promise<S[]> {
  const engine = SongAudio;
  const wholeOn = whole.plugins.some((p) => p.on);
  if (!engine || (!wholeOn && !mix.some((m) => m.saturationOn || m.ampOn || m.plugins?.some((p) => p.on)))) return segments;
  // A track in a group plays through the group's plugins too.
  const latency = groupLatency(mix, await engine.pluginLatency([...mix]));
  return withLatency(segments, clips, wholeOn ? withWholeLatency(latency, mix, await engine.wholeMixLatency(whole)) : latency);
}

/**
 * `lateFor` for an offline render (export or measure): the segments, and the render begun early enough
 * that a track started early for its delay keeps its start (src/core/plugins.ts `withLeadIn`).
 */
export async function lateForRender<S extends Segment, R extends { from: number }>(
  mix: readonly NativeMix[],
  whole: NativeWholeMix,
  segments: S[],
  clips: readonly { trackId: string }[],
  render: R,
): Promise<{ segments: S[]; render: R & { skip: number } }> {
  return withLeadIn(await lateFor(mix, whole, segments, clips), render);
}

/** Clears out plugin settings no track has used for a while, once each time a song is opened (`Library.cleanPluginStates`). */
export function usePluginFiles(song: Song | null, storage: Storage | null): void {
  const cleaned = useRef<string | null>(null);
  useEffect(() => {
    if (!song || !storage || cleaned.current === song.id) return;
    cleaned.current = song.id;
    void storage.library.cleanPluginStates(song, new Date()).catch(() => undefined);
  }, [song, storage]);
}
