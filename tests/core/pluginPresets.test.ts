import { describe, expect, it } from 'vitest';
import { Library, MemoryFiles } from '../../src/core/library';
import { parsePluginPreset, presetNameProblem, presetOf, presetsFor, serializePluginPreset, type PluginPreset } from '../../src/core/pluginPresets';
import { pluginStateFile } from '../../src/core/plugins';
import { newSong } from '../../src/core/song';

const NOW = new Date(2026, 11, 20, 12);
const wider = { type: 'aufx', subtype: 'wide', manufacturer: 'Mush' };
const preset = (id: string, name: string, plugin = wider): PluginPreset => ({ id, name, ...plugin, savedAt: NOW.toISOString() });

describe('plugin presets', () => {
  it('round-trips a preset and refuses one without codes or a name', () => {
    const p = preset('a', 'Vocal wide');
    expect(parsePluginPreset(serializePluginPreset(p))).toEqual(p);
    expect(parsePluginPreset('{"id":"a","name":"x","type":"aufx"}')).toBeNull();
    expect(parsePluginPreset('{"id":"a","name":" ","type":"aufx","subtype":"wide","manufacturer":"Mush"}')).toBeNull();
    expect(parsePluginPreset('nope')).toBeNull();
  });

  it("lists only this plugin's presets, by name, and finds the one a plugin is on", () => {
    const all = [preset('1', 'b'), preset('2', 'A'), preset('3', 'Other', { ...wider, subtype: 'othr' })];
    expect(presetsFor(all, wider).map((p) => p.name)).toEqual(['A', 'b']);
    expect(presetOf(all, { ...wider, preset: 'b' })?.id).toBe('1');
    expect(presetOf(all, { ...wider, preset: 'Other' })).toBeNull();
    expect(presetOf(all, wider)).toBeNull();
  });

  it("refuses a blank name, one of the plugin's own, or one already used", () => {
    const saved = [preset('1', 'Vocal wide')];
    expect(presetNameProblem('  ', [], saved)).toMatch(/name/);
    expect(presetNameProblem('narrow', ['Narrow'], saved)).toMatch(/own presets/);
    expect(presetNameProblem('vocal WIDE', [], saved)).toMatch(/already have/);
    expect(presetNameProblem('Vocal wide', [], saved, '1')).toBeNull();
    expect(presetNameProblem('Bright', ['Narrow'], saved)).toBeNull();
  });
});

describe('Library plugin presets', () => {
  it("saves a song's plugin settings as a preset, puts them in another song, renames and deletes it", async () => {
    const files = new MemoryFiles();
    const lib = new Library(files, '/songs');
    const from = newSong('One', NOW);
    const to = newSong('Two', NOW);
    await files.writeText(lib.path(from.id, 'plugins/p1-abc.aupreset'), 'settings');
    const p = preset('a', 'Vocal wide');
    await lib.savePluginPreset(p, from.id, 'plugins/p1-abc.aupreset');
    expect(await lib.listPluginPresets()).toEqual([p]);

    const file = await lib.copyPluginPreset(p.id, to.id, pluginStateFile('p2', NOW));
    expect(await files.readText(lib.path(to.id, file))).toBe('settings');

    await files.writeText(lib.path(from.id, 'plugins/p1-def.aupreset'), 'newer');
    await lib.updatePluginPreset(p, from.id, 'plugins/p1-def.aupreset');
    expect(await files.readText('/songs/Plugin presets/a.aupreset')).toBe('newer');

    await lib.renamePluginPreset({ ...p, name: 'Wide' });
    expect((await lib.listPluginPresets())[0].name).toBe('Wide');

    await lib.deletePluginPreset(p.id);
    expect(await lib.listPluginPresets()).toEqual([]);
    expect(await files.exists('/songs/Plugin presets/a.aupreset')).toBe(false);
  });

  it('is not listed as a song', async () => {
    const files = new MemoryFiles();
    const lib = new Library(files, '/songs');
    const song = newSong('One', NOW);
    await files.writeText(lib.path(song.id, 'plugins/p-a.aupreset'), 's');
    await lib.savePluginPreset(preset('a', 'x'), song.id, 'plugins/p-a.aupreset');
    expect((await lib.listSongs()).songs.map((s) => s.id)).not.toContain('Plugin presets');
  });
});
