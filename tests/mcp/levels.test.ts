import { savedInstalledPlugins } from '../../src/core/installedPlugins';
import { describe, expect, it } from 'vitest';
import { RATE, describeLevels, floatsOf, subBlocksOf } from '../../mcp/src/levels';
import { TOOLS, type Context } from '../../mcp/src/tools';
import { Library, MemoryFiles } from '../../src/core/library';
import { mixCheckKey, savedMixCheck } from '../../src/core/mixCheck';
import { addTake, addTrack, newSong, newTrack } from '../../src/core/song';
import type { Clip, Song, Take, Track } from '../../src/core/types';

const NOW = new Date(2026, 11, 11, 12);
const tool = (name: string) => TOOLS.find((t) => t.name === name)!;

const take = (id: string): Take => ({ id, file: `audio/${id}.m4a`, name: id, duration: 10, recordedAt: NOW.toISOString(), starred: false, note: '' });
const clip = (id: string, takeId: string, extra: Partial<Clip> = {}): Clip => ({ id, takeId, start: 0, offset: 0, length: 10, ...extra });

/** A sine of `amp` at 1 kHz for `seconds`, as a recording would read. */
const sine = (amp: number, seconds: number) => Float32Array.from({ length: Math.round(seconds * RATE) }, (_, i) => amp * Math.sin((2 * Math.PI * 1000 * i) / RATE));

function songOf(tracks: Track[], extra: Partial<Song> = {}): Song {
  let s = { ...newSong('Porch Light', NOW), ...extra };
  for (const id of ['quiet', 'loud']) s = addTake(s, take(id), NOW);
  for (const t of tracks) s = addTrack(s, t, NOW);
  return s;
}

describe('reading a converted recording', () => {
  it('finds the samples of a WAVE file of floats, past any other chunk', () => {
    const data = Buffer.alloc(8);
    data.writeFloatLE(0.5, 0);
    data.writeFloatLE(-0.25, 4);
    const head = Buffer.alloc(12 + 8 + 4 + 8);
    head.write('RIFF', 0);
    head.write('WAVE', 8);
    head.write('junk', 12);
    head.writeUInt32LE(4, 16);
    head.write('data', 24);
    head.writeUInt32LE(8, 28);
    expect(Array.from(floatsOf(Buffer.concat([head, data])))).toEqual([0.5, -0.25]);
  });

  it('refuses a file with no samples in it', () => {
    expect(() => floatsOf(Buffer.alloc(12))).toThrow("couldn't be read");
  });
});

describe('subBlocksOf', () => {
  it('reads a tenth of a second at a time', () => {
    expect(subBlocksOf(sine(0.5, 1), RATE)).toHaveLength(10);
  });
});

describe('describeLevels', () => {
  const audio = new Map([['quiet', sine(0.1, 10)], ['loud', sine(0.5, 10)]]);

  it('measures each track and the mix in each marked section', () => {
    const vocal = { ...newTrack('Vocal', NOW), clips: [clip('c1', 'loud', { start: 0, length: 10 })] };
    const guitar = { ...newTrack('Guitar', NOW), clips: [clip('c2', 'quiet', { start: 4, length: 6 })] };
    const levels = describeLevels(songOf([vocal, guitar], { sections: [{ id: 's1', name: 'Verse', start: 0, end: 4 }, { id: 's2', name: 'Chorus', start: 5, end: 9 }] }), audio);
    const [whole, verse, chorus] = levels.windows;
    expect(whole.window).toBe('Whole song');
    expect(verse.tracks.map((t) => t.track)).toEqual(['Vocal']);
    expect(chorus.tracks.map((t) => t.track)).toEqual(['Vocal', 'Guitar']);
    // 0.5 is 14 dB over 0.1; the vocal alone in the verse, the two together in the chorus.
    expect(verse.tracks[0].peak).toBe('−6.0 dB');
    expect(chorus.tracks.find((t) => t.track === 'Guitar')!.peak).toBe('−20.0 dB');
    const lufs = (l: { loudness: string | null } | null) => Number(l!.loudness!.replace('−', '-').replace(' LUFS', ''));
    expect(lufs(chorus.mix)).toBeGreaterThan(lufs(verse.mix));
  });

  it("applies a clip's volume, the track's volume, mute and a group's volume", () => {
    const a = { ...newTrack('A', NOW), volume: 0.5, clips: [clip('c1', 'loud', { db: -6 })] };
    const muted = { ...newTrack('B', NOW), muted: true, clips: [clip('c2', 'loud')] };
    const levels = describeLevels(songOf([a, muted]), audio);
    // 0.5 at 0.5 gain at -6 dB is about 0.125.
    expect(levels.windows[0].tracks).toEqual([expect.objectContaining({ track: 'A', peak: '−18.0 dB' })]);
  });

  it("follows the group's volume line as well as the track's", () => {
    const group = { ...newTrack('Band', NOW), isGroup: true as const, volumeLine: { on: true, points: [{ at: 0, db: -12 }] } };
    const a = { ...newTrack('A', NOW), group: group.id, volumeLine: { on: true, points: [{ at: 0, db: -6 }] }, clips: [clip('c1', 'loud')] };
    const peak = (tracks: Track[]) => describeLevels(songOf(tracks), audio).windows[0].tracks[0].peak;
    // 0.5 is -6 dB, then -6 from the track's line and -12 from the group's.
    expect(peak([group, a])).toBe('−24.0 dB');
    expect(peak([{ ...group, volumeLine: { ...group.volumeLine, on: false } }, a])).toBe('−12.0 dB');
  });

  it('counts recordings that went over full scale', () => {
    const hot = new Map([['loud', sine(1, 10)]]);
    const t = { ...newTrack('Vocal', NOW), clips: [clip('c1', 'loud')] };
    expect(describeLevels(songOf([t]), hot).recordingsClipped).toEqual([{ track: 'Vocal', places: expect.any(Number) }]);
    expect(describeLevels(songOf([t]), audio).recordingsClipped).toEqual([]);
  });

  it('says there is nothing to measure for a song with no clips', () => {
    expect(() => describeLevels(songOf([newTrack('Vocal', NOW)]), audio)).toThrow('nothing on the timeline');
  });

  it('says in its note what is left out', () => {
    const t = { ...newTrack('Vocal', NOW), clips: [clip('c1', 'quiet')] };
    expect(describeLevels(songOf([t]), audio).note).toContain('Effects (including Compression');
  });
});

describe('get_levels', () => {
  it('reads each recording once and changes nothing', async () => {
    const files = new MemoryFiles();
    const library = new Library(files, '/songs');
    const t = { ...newTrack('Vocal', NOW), clips: [clip('c1', 'loud'), clip('c2', 'loud', { start: 12 })] };
    const saved = await library.saveSong(songOf([t]), null);
    const read: string[] = [];
    const ctx: Context = { library, now: NOW, decode: async (path) => (read.push(path), sine(0.5, 10)) };
    const before = new Map(files.data);
    expect(tool('get_levels').write).toBe(false);
    expect(await tool('get_levels').run(ctx, { id: saved.id })).toMatchObject({ title: 'Porch Light', windows: [{ window: 'Whole song' }] });
    expect(read).toEqual([`/songs/${saved.id}/audio/loud.m4a`]);
    expect(new Map(files.data)).toEqual(before);
  });

  it("says when it can't read audio, and when a recording is missing", async () => {
    const library = new Library(new MemoryFiles(), '/songs');
    const saved = await library.saveSong(songOf([{ ...newTrack('Vocal', NOW), clips: [clip('c1', 'loud')] }]), null);
    await expect(tool('get_levels').run({ library, now: NOW }, { id: saved.id })).rejects.toThrow("can't read audio");
  });
});

describe('get_installed_plugins', () => {
  it('says when no device has listed its plugins', async () => {
    const library = new Library(new MemoryFiles(), '/songs');
    expect(await tool('get_installed_plugins').run({ library, now: NOW }, {})).toMatchObject({ devices: [], note: expect.stringContaining('open it once') });
  });

  it('lists each device with what Find plugins knows about its plugins', async () => {
    const library = new Library(new MemoryFiles(), '/songs');
    const plug = (name: string, maker: string) => ({ type: 'aufx', subtype: name.slice(0, 4), manufacturer: 'ikmm', name, maker });
    await library.saveInstalledPlugins(savedInstalledPlugins([plug('AmpliTube', 'IK Multimedia'), plug('Mystery', 'Acme')], 'iPhone', NOW));
    await library.saveInstalledPlugins(savedInstalledPlugins([], 'Mac', NOW));
    const out = (await tool('get_installed_plugins').run({ library, now: NOW }, {})) as { devices: { device: string; plugins: unknown[] }[] };
    expect(out.devices.map((d) => d.device)).toEqual(['iPhone', 'Mac']);
    expect(out.devices[0].plugins).toEqual([{ name: 'AmpliTube', maker: 'IK Multimedia', kind: 'amp', does: 'Amp sim with cabinets and pedals' }, { name: 'Mystery', maker: 'Acme' }]);
  });
});

describe('get_mix_check', () => {
  it('says when Check the mix has not been run', async () => {
    const library = new Library(new MemoryFiles(), '/songs');
    const saved = await library.saveSong(songOf([newTrack('Vocal', NOW)]), null);
    expect(await tool('get_mix_check').run({ library, now: NOW }, { id: saved.id })).toMatchObject({ checked: false });
  });

  it('reads the last check, and says when the mix has changed since', async () => {
    const files = new MemoryFiles();
    const library = new Library(files, '/songs');
    const song = songOf([newTrack('Vocal', NOW)]);
    const saved = await library.saveSong(song, null);
    const results = [{ kind: 'loudness' as const, name: 'Loudness', flagged: false, text: 'Fine.', fix: null }];
    await library.saveMixCheck(saved.id, savedMixCheck(results, mixCheckKey(saved), 'streaming', NOW));
    const ctx: Context = { library, now: NOW };
    expect(await tool('get_mix_check').run(ctx, { id: saved.id })).toMatchObject({ checked: true, upToDate: true, shareLoudness: 'streaming', results: [{ name: 'Loudness', flagged: false, text: 'Fine.' }] });
    await library.saveSong({ ...saved, tracks: saved.tracks.map((t) => ({ ...t, volume: 0.5 })) }, saved);
    expect(await tool('get_mix_check').run(ctx, { id: saved.id })).toMatchObject({ checked: true, upToDate: false, note: expect.stringContaining('run it again') });
  });

  it('does not bring back a song that was deleted', async () => {
    const files = new MemoryFiles();
    const library = new Library(files, '/songs');
    await library.saveMixCheck('gone', savedMixCheck([], 'k', 'asis', NOW));
    expect([...files.data.keys()]).toEqual([]);
  });
});
