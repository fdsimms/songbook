import { samePlugin, type PluginInfo } from './plugins';
import { checked, isStoredId } from './storedNames';
import type { TrackPlugin } from './types';

/**
 * Presets of the owner's own for a plugin from another app: its settings saved under a name ("Vocal wide"),
 * to pick from the plugin's Presets in any song. Plugins list only the presets their maker made (and any
 * the plugin saved itself, where it allows that), so these are kept by Tinpan as files beside the songs,
 * which the iPhone and the Mac share:
 *
 *     <songs>/Plugin presets/<id>.json      the preset: its name and which plugin it is for
 *     <songs>/Plugin presets/<id>.aupreset  the plugin's settings, as the plugin wrote them
 *
 * Picking one copies the settings into the song as a new plugin settings file (`Library.copyPluginPreset`),
 * the same as picking a preset the plugin made, so Undo and a mix version see an ordinary edit.
 */
export const PLUGIN_PRESETS = 'Plugin presets';

type Which = Pick<PluginInfo, 'type' | 'subtype' | 'manufacturer'>;

export interface PluginPreset extends Which {
  id: string;
  name: string;
  savedAt: string;
}

/** The file holding a preset's settings, in the preset folder. */
export function pluginPresetFile(id: string): string {
  return `${id}.aupreset`;
}

export function parsePluginPreset(text: string): PluginPreset | null {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const code = (v: unknown) => (typeof v === 'string' && v.length === 4 ? v : null);
  const type = code(r.type);
  const subtype = code(r.subtype);
  const manufacturer = code(r.manufacturer);
  if (typeof r.id !== 'string' || !r.id || typeof r.name !== 'string' || !r.name.trim() || !type || !subtype || !manufacturer) return null;
  return { id: checked(r.id, isStoredId), name: r.name.trim(), type, subtype, manufacturer, savedAt: typeof r.savedAt === 'string' ? r.savedAt : new Date(0).toISOString() };
}

export function serializePluginPreset(preset: PluginPreset): string {
  return JSON.stringify(preset, null, 2) + '\n';
}

/** The presets saved for this plugin, by name. */
export function presetsFor(presets: readonly PluginPreset[], plugin: Which): PluginPreset[] {
  return presets.filter((p) => samePlugin(p, plugin)).sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
}

/** The saved preset this plugin is on, from the name it was picked by, or null. */
export function presetOf(presets: readonly PluginPreset[], plugin: Pick<TrackPlugin, 'type' | 'subtype' | 'manufacturer' | 'preset'>): PluginPreset | null {
  return plugin.preset ? (presetsFor(presets, plugin).find((p) => p.name === plugin.preset) ?? null) : null;
}

/**
 * What's wrong with a name for a preset, or null when it will do: blank, or the same as one of the plugin's
 * own presets or another of yours (`exceptId` is the one being renamed), since the Presets row would show
 * two chips that read the same.
 */
export function presetNameProblem(name: string, own: readonly string[], saved: readonly PluginPreset[], exceptId: string | null = null): string | null {
  const n = name.trim();
  if (!n) return 'Give the preset a name.';
  const key = n.toLowerCase();
  if (own.some((o) => o.trim().toLowerCase() === key)) return `${n} is one of the plugin's own presets. Choose another name.`;
  if (saved.some((p) => p.id !== exceptId && p.name.toLowerCase() === key)) return `You already have a preset called ${n}. Choose another name.`;
  return null;
}
