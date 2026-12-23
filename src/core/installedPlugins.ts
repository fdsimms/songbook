import { FIND_PLUGINS, FIND_PLUGIN_KINDS, isInstalled, type FindPluginKind } from './findPlugins';
import { instrumentChoices } from './instruments';
import { pluginChoices, type PluginInfo } from './plugins';

/**
 * The effect plugins and instruments installed on a device, kept in the songs folder for the MCP (mcp/src/tools.ts
 * `get_installed_plugins`): iOS lists them only to the app on that device, so an agent on the Mac
 * can't ask. One file for each device, since the iPhone and the Mac don't have the same ones, and
 * each only ever writes its own, so iCloud has nothing to merge. Only what the pickers offer is kept
 * (`pluginChoices`, `instrumentChoices`), with what Find plugins says each does where it knows the plugin.
 */

/** The folder beside the songs the files are in (library.ts lists it with the folders that aren't songs). */
export const INSTALLED_PLUGINS_FOLDER = 'Installed plugins';

/** One plugin as kept: its name and its maker's as iOS lists them, and what it does when Find plugins knows it. An instrument always says it is one, since a Keys track plays on it and no track takes it as an effect. */
export interface SavedPlugin {
  name: string;
  maker: string;
  kind?: FindPluginKind;
  does?: string;
}

/** A device's plugins as kept. */
export interface SavedInstalledPlugins {
  /** What the device is called (`deviceName`): "iPhone", "iPad" or "Mac". */
  device: string;
  /** When it was read, as an ISO time. */
  at: string;
  plugins: SavedPlugin[];
}

/** The file for a device. A device's name is a short word, but anything a path can't hold is dropped. */
export function installedPluginsFile(device: string): string {
  return `${device.replace(/[^A-Za-z0-9 _-]/g, '').trim() || 'Device'}.json`;
}

/** What the device has, as kept: the effects and then the instruments the pickers would offer, each with what Find plugins says it is when it matches one. */
export function savedInstalledPlugins(installed: readonly PluginInfo[], device: string, at: Date): SavedInstalledPlugins {
  return {
    device,
    at: at.toISOString(),
    plugins: [
      ...pluginChoices(installed).map((p): SavedPlugin => {
        const known = FIND_PLUGINS.find((f) => f.kind !== 'instrument' && isInstalled(f, [p]));
        return { name: p.name, maker: p.maker, ...(known ? { kind: known.kind, does: known.does } : {}) };
      }),
      ...instrumentChoices(installed).map((p): SavedPlugin => {
        const known = FIND_PLUGINS.find((f) => f.kind === 'instrument' && isInstalled(f, [p]));
        return { name: p.name, maker: p.maker, kind: 'instrument', ...(known ? { does: known.does } : {}) };
      }),
    ],
  };
}

/** Whether two are the same plugins, so a read that found nothing new doesn't write the file again (iCloud syncs every write). */
export function samePlugins(a: Pick<SavedInstalledPlugins, 'plugins'>, b: Pick<SavedInstalledPlugins, 'plugins'>): boolean {
  return JSON.stringify(a.plugins) === JSON.stringify(b.plugins);
}

/** A kept file as read, or null when it isn't one. */
export function parseSavedInstalledPlugins(text: string | null): SavedInstalledPlugins | null {
  if (text === null) return null;
  try {
    const raw = JSON.parse(text) as Partial<SavedInstalledPlugins>;
    if (typeof raw.device !== 'string' || typeof raw.at !== 'string' || !Array.isArray(raw.plugins)) return null;
    const plugins: SavedPlugin[] = [];
    for (const p of raw.plugins as Partial<SavedPlugin>[]) {
      if (typeof p?.name !== 'string' || typeof p.maker !== 'string') continue;
      const kind = FIND_PLUGIN_KINDS.some((k) => k.kind === p.kind) ? p.kind : undefined;
      plugins.push({ name: p.name, maker: p.maker, ...(kind ? { kind } : {}), ...(typeof p.does === 'string' ? { does: p.does } : {}) });
    }
    return { device: raw.device, at: raw.at, plugins };
  } catch {
    return null;
  }
}
