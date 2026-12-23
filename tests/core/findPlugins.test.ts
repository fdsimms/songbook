import { describe, expect, it } from 'vitest';
import { FIND_PLUGINS, FIND_PLUGIN_KINDS, appStoreUrl, findPluginsOf, isInstalled } from '../../src/core/findPlugins';
import { parseSettings, DEFAULT_SETTINGS } from '../../src/core/library';
import type { PluginInfo } from '../../src/core/plugins';

const plugin = (name: string, maker: string): PluginInfo => ({ type: 'aufx', subtype: 'abcd', manufacturer: 'Test', name, maker });

describe('the plugins Find plugins lists', () => {
  it('has each app once, with a kind the screen offers', () => {
    const ids = FIND_PLUGINS.map((p) => p.appStoreId);
    expect(new Set(ids).size).toBe(ids.length);
    const kinds = FIND_PLUGIN_KINDS.map((k) => k.kind);
    expect(FIND_PLUGINS.filter((p) => !kinds.includes(p.kind))).toEqual([]);
    expect(kinds.filter((k) => !FIND_PLUGINS.some((p) => p.kind === k))).toEqual([]);
  });

  it('keeps the order above, all together or one kind at a time', () => {
    expect(findPluginsOf(null)).toEqual(FIND_PLUGINS.filter((p) => p.kind !== 'instrument'));
    expect(findPluginsOf('instrument').length).toBeGreaterThan(0);
    expect(findPluginsOf('reverb').map((p) => p.name)).toEqual(['Blackhole Reverb', 'ShimmerVerb']);
  });

  it('links to the app in the App Store', () => {
    expect(appStoreUrl({ appStoreId: '1452345570' })).toBe('https://apps.apple.com/app/id1452345570');
  });
});

describe('which of them are installed', () => {
  const blackhole = FIND_PLUGINS.find((p) => p.name === 'Blackhole Reverb')!;
  const amplitube = FIND_PLUGINS.find((p) => p.name === 'AmpliTube')!;

  it('matches the name and maker the device lists, whatever the case', () => {
    expect(isInstalled(blackhole, [plugin('Blackhole', 'Eventide')])).toBe(true);
    expect(isInstalled(blackhole, [plugin(' BLACKHOLE ', 'Eventide Inc.')])).toBe(true);
  });

  it('does not count another plugin with the same name from someone else', () => {
    expect(isInstalled(blackhole, [plugin('Blackhole', 'Somebody Else')])).toBe(false);
  });

  it('does not count AmpliTube TONEX as AmpliTube', () => {
    expect(isInstalled(amplitube, [plugin('AmpliTube TONEX', 'IK Multimedia')])).toBe(false);
    expect(isInstalled(amplitube, [plugin('AmpliTube', 'IK Multimedia')])).toBe(true);
  });

  it('says nothing is installed before the device list is read', () => {
    expect(isInstalled(blackhole, null)).toBe(false);
  });
});

describe('the setting', () => {
  it('starts off, and only a real boolean turns it on', () => {
    expect(DEFAULT_SETTINGS.findPlugins).toBe(false);
    expect(parseSettings(null).findPlugins).toBe(false);
    expect(parseSettings('{"version":1,"findPlugins":true}').findPlugins).toBe(true);
    expect(parseSettings('{"version":1,"findPlugins":"yes"}').findPlugins).toBe(false);
  });
});
