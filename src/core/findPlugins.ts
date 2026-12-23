import type { PluginInfo } from './plugins';

/**
 * Find plugins, under Add an effect on a track, and Find instruments, in a Keys track's Sound: a short list
 * chosen by hand of effect and instrument apps that work as Audio Units, each opening its own page in the App Store. Tinpan can't install a plugin (iOS installs
 * them only with the app that carries them), so this only says where to get one. It sends nothing
 * itself: opening a page is the App Store's request, and it waits for `Settings.findPlugins`.
 *
 * Every entry here was checked to be an Audio Unit (AUv3) app on its App Store page. An app that only
 * does Inter-App Audio, which iOS has deprecated and Tinpan can't load, doesn't belong in the list.
 */

export type FindPluginKind = 'amp' | 'reverb' | 'instrument';

export const FIND_PLUGIN_KINDS: readonly { kind: FindPluginKind; title: string }[] = [
  { kind: 'amp', title: 'Amp sims' },
  { kind: 'reverb', title: 'Reverb' },
  { kind: 'instrument', title: 'Instruments' },
];

/** The kinds that go on a track as an effect; an instrument is what a Keys track plays on (src/core/instruments.ts), and is found from its Sound. */
export const FIND_EFFECT_KINDS = FIND_PLUGIN_KINDS.filter((k) => k.kind !== 'instrument');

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
  // The names these go by in iOS's list are their apps' own, unconfirmed: a miss only shows View instead of Installed.
  { appStoreId: '1672644102', name: 'King of FM 2', maker: 'AudioKit Pro', does: 'Eighties FM synth and electric pianos', kind: 'instrument', pluginNames: ['king of fm', 'king of fm 2'], pluginMaker: 'audiokit' },
  { appStoreId: '6761128182', name: 'Retro Keys', maker: 'AudioKit Pro', does: 'Piano and vintage electric pianos', kind: 'instrument', pluginNames: ['retro keys'], pluginMaker: 'audiokit' },
  { appStoreId: '1514017716', name: 'AudioKit Retro Piano', maker: 'Audiobus', does: 'Vintage piano, clean or lo-fi', kind: 'instrument', pluginNames: ['retro piano', 'audiokit retro piano'], pluginMaker: 'audio' },
  { appStoreId: '1339418001', name: 'Minimoog Model D', maker: 'Moog Music', does: 'Classic synth for basses and leads', kind: 'instrument', pluginNames: ['model d', 'minimoog model d'], pluginMaker: 'moog' },
  { appStoreId: '932191687', name: 'KORG Module Pro', maker: 'KORG', does: 'Pianos, organs, strings and more', kind: 'instrument', pluginNames: ['module', 'korg module', 'korg module pro'], pluginMaker: 'korg' },
];

/** The effects of one kind, or all of them when `kind` is null, in the order above; the instruments for that kind. */
export function findPluginsOf(kind: FindPluginKind | null): FindPlugin[] {
  return FIND_PLUGINS.filter((p) => (kind === null ? p.kind !== 'instrument' : p.kind === kind));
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
