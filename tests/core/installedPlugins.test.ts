import { describe, expect, it } from 'vitest';
import { installedPluginsFile, parseSavedInstalledPlugins, samePlugins, savedInstalledPlugins } from '../../src/core/installedPlugins';
import { Library, MemoryFiles } from '../../src/core/library';
import type { PluginInfo } from '../../src/core/plugins';

const NOW = new Date(2026, 11, 19, 12);
const unit = (name: string, maker: string, manufacturer = 'abcd', type = 'aufx'): PluginInfo => ({ type, subtype: name.slice(0, 4), manufacturer, name, maker });

describe('savedInstalledPlugins', () => {
  it("keeps only what the pickers offer, effects then instruments, and says what Find plugins knows each is", () => {
    const saved = savedInstalledPlugins([unit('Blackhole', 'Eventide'), unit('AUPeakLimiter', 'Apple', 'appl'), unit('Synth', 'Acme', 'acme', 'aumu'), unit('King of FM', 'AudioKit Pro', 'akit', 'aumu'), unit('Mystery', 'Acme')], 'iPhone', NOW);
    expect(saved.plugins).toEqual([{ name: 'Blackhole', maker: 'Eventide', kind: 'reverb', does: 'Large, long reverb' }, { name: 'Mystery', maker: 'Acme' }, { name: 'King of FM', maker: 'AudioKit Pro', kind: 'instrument', does: 'Eighties FM synth and electric pianos' }, { name: 'Synth', maker: 'Acme', kind: 'instrument' }]);
    expect(parseSavedInstalledPlugins(JSON.stringify(saved))).toEqual(saved);
    expect(saved.device).toBe('iPhone');
  });

  it('round-trips through its file text and ignores what is malformed', () => {
    const saved = savedInstalledPlugins([unit('Mystery', 'Acme')], 'Mac', NOW);
    expect(parseSavedInstalledPlugins(JSON.stringify(saved))).toEqual(saved);
    expect(parseSavedInstalledPlugins('nope')).toBeNull();
    expect(parseSavedInstalledPlugins(null)).toBeNull();
    const odd = parseSavedInstalledPlugins(JSON.stringify({ ...saved, plugins: [{ name: 1 }, { name: 'A', maker: 'B', kind: 'bogus' }] }));
    expect(odd?.plugins).toEqual([{ name: 'A', maker: 'B' }]);
  });

  it('compares plugins without the time', () => {
    const a = savedInstalledPlugins([unit('Mystery', 'Acme')], 'Mac', NOW);
    expect(samePlugins(a, savedInstalledPlugins([unit('Mystery', 'Acme')], 'Mac', new Date(2027, 0, 1)))).toBe(true);
    expect(samePlugins(a, savedInstalledPlugins([], 'Mac', NOW))).toBe(false);
  });

  it("names a device's file safely", () => {
    expect(installedPluginsFile('iPhone')).toBe('iPhone.json');
    expect(installedPluginsFile('../x/')).toBe('x.json');
    expect(installedPluginsFile('///')).toBe('Device.json');
  });
});

describe('Library installed plugins', () => {
  it("writes a device's file once, again only when its plugins change, and does not list the folder as a song", async () => {
    const files = new MemoryFiles();
    const library = new Library(files, '/songs');
    await library.saveInstalledPlugins(savedInstalledPlugins([unit('Mystery', 'Acme')], 'iPhone', NOW));
    await library.saveInstalledPlugins(savedInstalledPlugins([unit('Mystery', 'Acme')], 'iPhone', new Date(2026, 11, 20)));
    expect((await library.loadInstalledPlugins())[0].at).toBe(NOW.toISOString());
    await library.saveInstalledPlugins(savedInstalledPlugins([], 'iPhone', new Date(2026, 11, 21)));
    expect((await library.loadInstalledPlugins())[0].plugins).toEqual([]);
    expect((await library.listSongs()).songs).toEqual([]);
  });
});
