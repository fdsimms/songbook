import type { PluginInfo } from './plugins';

/**
 * Find plugins, under Add an effect on a track: a short list chosen by hand of effect apps that work as
 * Audio Units, each opening its own page in the App Store. Tinpan can't install a plugin (iOS installs
 * them only with the app that carries them), so this only says where to get one. It sends nothing
 * itself: opening a page is the App Store's request, and it waits for `Settings.findPlugins`.
 *
 * Every entry here was checked to be an Audio Unit (AUv3) app on its App Store page. An app that only
 * does Inter-App Audio, which iOS has deprecated and Tinpan can't load, doesn't belong in the list.
 */

export type FindPluginKind = 'amp' | 'reverb';

export const FIND_PLUGIN_KINDS: readonly { kind: FindPluginKind; title: string }[] = [
  { kind: 'amp', title: 'Amp sims' },
  { kind: 'reverb', title: 'Reverb' },
];

export interface FindPlugin {
  /** The app's App Store id, the number in its link. */
  appStoreId: string;
  name: string;
  maker: string;
  /** What it does, in a few words. */
  does: string;
  kind: FindPluginKind;
  /** The name the app's plugin goes by in iOS's list, lower case, where it differs from the app's; all of them count as installed. */
  pluginNames: string[];
  /** Part of the maker's name as iOS lists it, lower case. */
  pluginMaker: string;
}

export const FIND_PLUGINS: readonly FindPlugin[] = [
  { appStoreId: '373524000', name: 'AmpliTube', maker: 'IK Multimedia', does: 'Amp sim with cabinets and pedals', kind: 'amp', pluginNames: ['amplitube'], pluginMaker: 'ik multimedia' },
  { appStoreId: '1613359930', name: 'AmpliTube TONEX', maker: 'IK Multimedia', does: 'Amp and pedal models of real gear', kind: 'amp', pluginNames: ['tonex', 'amplitube tonex'], pluginMaker: 'ik multimedia' },
  { appStoreId: '1452345570', name: 'Blackhole Reverb', maker: 'Eventide', does: 'Large, long reverb', kind: 'reverb', pluginNames: ['blackhole', 'blackhole reverb'], pluginMaker: 'eventide' },
  { appStoreId: '1463786346', name: 'ShimmerVerb', maker: 'Eventide', does: 'Reverb with a rising shimmer', kind: 'reverb', pluginNames: ['shimmerverb'], pluginMaker: 'eventide' },
];

/** The entries of one kind, or all of them when `kind` is null, in the order above. */
export function findPluginsOf(kind: FindPluginKind | null): FindPlugin[] {
  return FIND_PLUGINS.filter((p) => kind === null || p.kind === kind);
}

/**
 * Whether this device already has the app's plugin. Matched on the name and maker iOS lists, since
 * the list has no App Store ids. A plugin this misses shows View instead of Installed, which is
 * harmless: the App Store page then says Open.
 */
export function isInstalled(entry: FindPlugin, installed: readonly PluginInfo[] | null): boolean {
  if (!installed) return false;
  return installed.some((p) => entry.pluginNames.includes(p.name.trim().toLowerCase()) && p.maker.toLowerCase().includes(entry.pluginMaker));
}

/** The link that opens the app's page in the App Store. */
export function appStoreUrl(entry: Pick<FindPlugin, 'appStoreId'>): string {
  return `https://apps.apple.com/app/id${entry.appStoreId}`;
}
