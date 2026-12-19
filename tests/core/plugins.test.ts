import { DEFAULT_SONG_ECHO } from '../../src/core/songEcho';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { effectsTail, hasEffects, reverbSpaceOf } from '../../src/core/effects';
import { stemsPlan } from '../../src/core/mixdown';
import {
  PLUGIN_TAIL,
  hasPluginsOn,
  namedPresets,
  nativePlugins,
  noPluginsNotice,
  parsePlugins,
  pluginChoices,
  pluginNotice,
  pluginStateFile,
  pluginStateFiles,
  pluginStatus,
  samePlugin,
  withLatency,
  withWholeLatency,
  WHOLE_MIX_ID,
  withLeadIn,
  withPluginAdded,
  withPluginOn,
  withPluginPaths,
  withPluginRemoved,
  withPluginState,
  type PluginInfo,
} from '../../src/core/plugins';
import { addTake, addTrack, editTrack, newSong, newTrack, parseSong, serializeSong } from '../../src/core/song';
import { mixOf } from '../../src/core/timeline';
import type { Track, TrackPlugin } from '../../src/core/types';

const NOW = new Date(2026, 11, 12, 12);

const info = (name: string, maker: string, subtype: string, manufacturer = 'Hllw', type = 'aufx'): PluginInfo => ({ type, subtype, manufacturer, name, maker });
const CRUNCH = info('Crunchbox', 'Hollow Audio', 'crbx');
const SPRING = info('Spring Tank', 'Moss Pedals', 'sprt', 'Moss');
const FUZZ = info('Fuzz Garden', 'Moss Pedals', 'fuzg', 'Moss');

function chain(): TrackPlugin[] {
  return withPluginAdded(withPluginAdded(withPluginAdded([], CRUNCH, 'a'), SPRING, 'b'), FUZZ, 'c');
}

describe('which plugins are offered', () => {
  it('lists effects by name, each once, leaving out Apple\'s own and anything that isn\'t an effect', () => {
    const offered = pluginChoices([
      SPRING,
      info('AUDelay', 'Apple', 'dely', 'appl'),
      // Tinpan's own units are in Effects already.
      info('Tinpan: De-esser', 'Tinpan', 'dees', 'Tinp'),
      CRUNCH,
      info('Synth', 'Someone', 'synt', 'Smon', 'aumu'),
      { ...CRUNCH },
      info('arpeggiator', 'Someone', 'arpg', 'Smon', 'aumf'),
      FUZZ,
    ]);
    expect(offered.map((p) => p.name)).toEqual(['arpeggiator', 'Crunchbox', 'Fuzz Garden', 'Spring Tank']);
  });

  it('knows the same Audio Unit by its three codes, not its name', () => {
    expect(samePlugin(CRUNCH, { ...CRUNCH, name: 'Renamed' } as PluginInfo)).toBe(true);
    expect(samePlugin(CRUNCH, { ...CRUNCH, subtype: 'crb2' })).toBe(false);
  });
});

describe('a track\'s plugins', () => {
  it('adds a plugin last, switched on, with its name kept for a device without it', () => {
    const list = withPluginAdded([], CRUNCH, 'a');
    expect(list).toEqual([{ id: 'a', type: 'aufx', subtype: 'crbx', manufacturer: 'Hllw', name: 'Crunchbox', maker: 'Hollow Audio', on: true }]);
    expect(chain().map((p) => p.id)).toEqual(['a', 'b', 'c']);
  });

  it('switches one off, and removes one', () => {
    const off = withPluginOn(chain(), 'b', false);
    expect(off.map((p) => p.on)).toEqual([true, false, true]);
    expect(withPluginRemoved(off, 'b').map((p) => p.id)).toEqual(['a', 'c']);
  });

  it('keeps the preset a picked one came from, and forgets it once the controls were changed by hand', () => {
    const picked = withPluginState(chain(), 'a', 'plugins/a-1.aupreset', 'Edge of breakup');
    expect(picked[0]).toMatchObject({ state: 'plugins/a-1.aupreset', preset: 'Edge of breakup' });
    const turned = withPluginState(picked, 'a', 'plugins/a-2.aupreset', null);
    expect(turned[0].state).toBe('plugins/a-2.aupreset');
    expect(turned[0]).not.toHaveProperty('preset');
    expect(turned.slice(1)).toEqual(picked.slice(1));
  });

  it('counts as an effect only while one is on', () => {
    const track: Track = { ...newTrack('Guitar', NOW), plugins: withPluginAdded([], CRUNCH, 'a') };
    expect(hasPluginsOn(track)).toBe(true);
    expect(hasEffects(track)).toBe(true);
    const off = { ...track, plugins: withPluginOn(track.plugins!, 'a', false) };
    expect(hasPluginsOn(off)).toBe(false);
    expect(hasEffects(off)).toBe(false);
  });

  it('lets a mix ring on at the end while a plugin is on, since what it holds on to isn\'t known', () => {
    const track: Track = { ...newTrack('Guitar', NOW), plugins: withPluginAdded([], CRUNCH, 'a') };
    const room = { on: true, ...reverbSpaceOf('room') };
    expect(effectsTail(track, 1, 120, room, DEFAULT_SONG_ECHO)).toBe(PLUGIN_TAIL);
    expect(effectsTail({ ...track, plugins: withPluginOn(track.plugins!, 'a', false) }, 1, 120, room, DEFAULT_SONG_ECHO)).toBe(0);
    expect(effectsTail(track, 0, 120, room, DEFAULT_SONG_ECHO)).toBe(0);
  });
});

describe('plugin settings files', () => {
  it('gets a new file each time, named for the plugin', () => {
    expect(pluginStateFile('a', NOW)).toBe(`plugins/a-${NOW.getTime().toString(36)}.aupreset`);
    expect(pluginStateFile('a', new Date(NOW.getTime() + 1))).not.toBe(pluginStateFile('a', NOW));
  });

  it('lists every file the tracks use', () => {
    const a = withPluginState(chain(), 'a', 'plugins/a-1.aupreset', null);
    const b = withPluginState(withPluginAdded([], SPRING, 'd'), 'd', 'plugins/d-1.aupreset', null);
    expect(pluginStateFiles([{ plugins: a }, { plugins: b }, {}])).toEqual(new Set(['plugins/a-1.aupreset', 'plugins/d-1.aupreset']));
  });
});

describe('reading plugins from a song file', () => {
  it('keeps well-formed ones and drops the rest', () => {
    const parsed = parsePlugins([
      { id: 'a', type: 'aufx', subtype: 'crbx', manufacturer: 'Hllw', name: 'Crunchbox', maker: 'Hollow Audio', on: false, state: 'plugins/a-1.aupreset', preset: 'Clean' },
      { id: 'b', type: 'aufx', subtype: 'toolong', manufacturer: 'Hllw' },
      { id: 'a', type: 'aufx', subtype: 'crbx', manufacturer: 'Hllw' },
      { id: 'c', type: 'aufx', subtype: 'sprt', manufacturer: 'Moss', state: '../../secret' },
      'nonsense',
    ]);
    expect(parsed).toEqual([
      { id: 'a', type: 'aufx', subtype: 'crbx', manufacturer: 'Hllw', name: 'Crunchbox', maker: 'Hollow Audio', on: false, state: 'plugins/a-1.aupreset', preset: 'Clean' },
      { id: 'c', type: 'aufx', subtype: 'sprt', manufacturer: 'Moss', name: 'Plugin', maker: '', on: true },
    ]);
    expect(parsePlugins([])).toBeNull();
    expect(parsePlugins(undefined)).toBeNull();
  });

  it('round-trips through a song, and a track with none has no key', () => {
    const song = addTrack(newSong('Song', NOW), { ...newTrack('Guitar', NOW), id: 't' }, NOW);
    const withPlugins = editTrack(song, 't', { plugins: withPluginState(chain(), 'b', 'plugins/b-1.aupreset', 'Wet') }, NOW);
    const back = parseSong(serializeSong(withPlugins));
    expect(back.tracks[0].plugins).toEqual(withPlugins.tracks[0].plugins);
    const none = editTrack(withPlugins, 't', { plugins: [] }, NOW);
    expect(none.tracks[0]).not.toHaveProperty('plugins');
  });
});

describe('what the engine is told', () => {
  it('loads each plugin in order, off ones included, with its settings file', () => {
    const plugins = withPluginOn(withPluginState(chain(), 'a', 'plugins/a-1.aupreset', null), 'b', false);
    expect(nativePlugins({ plugins })).toEqual([
      { id: 'a', type: 'aufx', subtype: 'crbx', manufacturer: 'Hllw', on: true, state: 'plugins/a-1.aupreset' },
      { id: 'b', type: 'aufx', subtype: 'sprt', manufacturer: 'Moss', on: false, state: '' },
      { id: 'c', type: 'aufx', subtype: 'fuzg', manufacturer: 'Moss', on: true, state: '' },
    ]);
    expect(nativePlugins({})).toEqual([]);
  });

  it('makes settings files absolute, leaving plugins without one alone', () => {
    const mix = [{ trackId: 't', plugins: nativePlugins({ plugins: withPluginState(chain(), 'a', 'plugins/a-1.aupreset', null) }) }, { trackId: 'u', plugins: [] }];
    const out = withPluginPaths(mix, (f) => `/songs/x/${f}`);
    expect(out[0].plugins.map((p) => p.state)).toEqual(['/songs/x/plugins/a-1.aupreset', '', '']);
    expect(out[1]).toBe(mix[1]);
  });

  it('puts the plugins in the song\'s mix, and leaves them out of stems as recorded', () => {
    let song = newSong('Song', NOW);
    song = addTake(song, { id: 'k', file: 'audio/k.m4a', name: 'Take', duration: 10, recordedAt: NOW.toISOString(), starred: false, note: '' }, NOW);
    song = addTrack(song, { ...newTrack('Guitar', NOW), id: 't', clips: [{ id: 'c', takeId: 'k', start: 0, offset: 0, length: 10 }], plugins: chain() }, NOW);
    expect(mixOf(song, {})[0].plugins.map((p) => p.id)).toEqual(['a', 'b', 'c']);
    expect(mixOf(song, {})[0].order.slice(0, 4)).toEqual(['plugin:a', 'plugin:b', 'plugin:c', 'eq']);
    expect(stemsPlan(song, ['t'], 'mix', {})!.stems[0].mix[0].plugins.map((p) => p.id)).toEqual(['a', 'b', 'c']);
    expect(stemsPlan(song, ['t'], 'dry', {})!.stems[0].mix[0].plugins).toEqual([]);
    // Ringing on for a plugin as mixed; as recorded there's nothing to ring.
    expect(stemsPlan(song, ['t'], 'mix', {})!.length).toBe(10 + PLUGIN_TAIL);
    expect(stemsPlan(song, ['t'], 'dry', {})!.length).toBe(10);
  });
});

describe('making up for the delay plugins add', () => {
  const clips = [{ trackId: 'gtr' }, { trackId: 'vox' }, { trackId: 'gtr' }];
  const segments = [
    { clip: 0, at: 0, offset: 0, length: 4 },
    { clip: 1, at: 1, offset: 0, length: 4, gainFrom: 0, gainTo: 1 },
    { clip: 2, at: 8, offset: 2, length: 4 },
  ];

  it('starts each track early by its plugins\' delay, leaving the rest where they are', () => {
    const out = withLatency(segments, clips, { gtr: 0.012 });
    expect(out.map((s) => s.at)).toEqual([-0.012, 1, 7.988]);
    expect(out[1]).toBe(segments[1]);
    expect(out[2]).toMatchObject({ offset: 2, length: 4 });
  });

  it('changes nothing with no delay to make up', () => {
    expect(withLatency(segments, clips, {})).toEqual(segments);
    expect(withLatency(segments, clips, { gtr: 0 })).toEqual(segments);
  });
});

describe('an offline render of tracks started early for their delay', () => {
  const clips = [{ trackId: 'gtr' }, { trackId: 'vox' }];
  const segments = [
    { clip: 0, at: 0, offset: 0, length: 4 },
    { clip: 1, at: 0, offset: 0, length: 4 },
  ];

  it('begins early enough that a clip at the start keeps its start, and drops that much', () => {
    const late = withLatency(segments, clips, { gtr: 0.012, vox: 0.003 });
    const { segments: out, render } = withLeadIn(late, { from: 30, length: 10 });
    // Nothing is queued before the render begins, so the engine skips none of it.
    expect(Math.min(...out.map((s) => s.at))).toBe(0);
    expect(out.map((s) => s.at)).toEqual([0, 0.012 - 0.003]);
    expect(render).toEqual({ from: 30 - 0.012, length: 10, skip: 0.012 });
  });

  it('changes nothing when no clip starts before the render', () => {
    expect(withLeadIn(segments, { from: 0 })).toEqual({ segments, render: { from: 0, skip: 0 } });
  });
});

describe('what a plugin says on a device that can\'t play it', () => {
  const plugin = withPluginAdded([], CRUNCH, 'a')[0];

  it('is missing when it isn\'t in the device\'s list, and says nothing before the list is read', () => {
    expect(pluginStatus(plugin, [SPRING], null, false)).toEqual({ kind: 'missing' });
    expect(pluginStatus(plugin, null, null, false)).toEqual({ kind: 'ready' });
    expect(pluginStatus(plugin, [CRUNCH], null, true)).toEqual({ kind: 'loading' });
    expect(pluginStatus(plugin, [CRUNCH], 'It said: no.', false)).toEqual({ kind: 'failed', reason: 'It said: no.' });
    // Not installed outranks a failure to open: installing it is what to do.
    expect(pluginStatus(plugin, [], 'It said: no.', false)).toEqual({ kind: 'missing' });
  });

  it('says the track plays without it, and what to do', () => {
    expect(pluginNotice(plugin, { kind: 'missing' }, 'Guitar', 'iPhone')).toBe(
      "Crunchbox isn't installed on this iPhone, so Guitar plays without it here. Install it from the App Store to hear it. Its settings are kept.",
    );
    expect(pluginNotice(plugin, { kind: 'missing' }, 'Guitar', 'Mac')).toContain('on this Mac');
    expect(pluginNotice(plugin, { kind: 'failed', reason: 'It said: no.' }, 'Guitar', 'iPhone')).toBe("Couldn't open Crunchbox, so Guitar plays without it here. It said: no.");
    expect(pluginNotice(plugin, { kind: 'failed', reason: '' }, 'Guitar', 'iPhone')).toBe("Couldn't open Crunchbox, so Guitar plays without it here.");
    expect(pluginNotice(plugin, { kind: 'ready' }, 'Guitar', 'iPhone')).toBeNull();
    expect(pluginNotice(plugin, { kind: 'loading' }, 'Guitar', 'iPhone')).toBeNull();
  });
});

describe('noPluginsNotice', () => {
  it('says only what belongs when iOS listed nothing', () => {
    expect(noPluginsNotice([])).not.toContain('iOS lists');
  });

  it('counts what iOS listed, by Apple, by Tinpan and by others', () => {
    const list = [info('Reverb', 'Apple', 'rvb2', 'appl'), info('Piano', 'Acme', 'pian', 'Acme', 'aumu'), info('Delay', 'Apple', 'dely', 'appl'), info('Tinpan: Width', 'Tinpan', 'widt', 'Tinp')];
    const notice = noPluginsNotice(list);
    expect(notice).toContain('iOS lists 4 audio units on this device: 2 from Apple, 1 built into Tinpan and 1 from other makers.');
    expect(notice).toContain('None of the ones from other makers is an effect');
  });

  it("doesn't count Tinpan's own effects as another maker's", () => {
    const list = [info('Reverb', 'Apple', 'rvb2', 'appl'), info('Tinpan: Width', 'Tinpan', 'widt', 'Tinp'), info('Tinpan: De-esser', 'Tinpan', 'dess', 'Tinp')];
    const notice = noPluginsNotice(list);
    expect(notice).toContain('1 from Apple, 2 built into Tinpan and 0 from other makers.');
    expect(notice).not.toContain('None of the ones');
  });
});

describe("making up for the delay the whole mix's plugins add", () => {
  const mix = [{ trackId: 'gtr' }, { trackId: 'vox' }, { trackId: 'kick' }];

  it('adds it to every track, on top of its own', () => {
    expect(withWholeLatency({ gtr: 0.01 }, mix, 0.02)).toEqual({ gtr: 0.03, vox: 0.02, kick: 0.02 });
  });

  it('changes nothing when they add none', () => {
    expect(withWholeLatency({ gtr: 0.01 }, mix, 0)).toEqual({ gtr: 0.01 });
  });

  it('starts every clip that much earlier through withLatency', () => {
    const segments = [{ clip: 0, at: 1, offset: 0, length: 2 }, { clip: 1, at: 1, offset: 0, length: 2 }];
    const out = withLatency(segments, [{ trackId: 'gtr' }, { trackId: 'vox' }], withWholeLatency({}, mix, 0.02));
    expect(out.map((s) => s.at)).toEqual([0.98, 0.98]);
  });
});

describe('the id the engine knows the whole mix by', () => {
  it('is the same in the Swift', () => {
    const swift = readFileSync(join(__dirname, '../../modules/song-audio/ios/SongAudioModule.swift'), 'utf8');
    expect(swift).toContain(`static let id = "${WHOLE_MIX_ID}"`);
  });
});

describe('namedPresets', () => {
  it('drops a preset with no name and keeps the rest in order', () => {
    expect(namedPresets(['', 'Wide', '  ', 'Narrow'])).toEqual(['Wide', 'Narrow']);
    expect(namedPresets([''])).toEqual([]);
  });
});
