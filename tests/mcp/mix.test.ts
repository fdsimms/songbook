import { describe, expect, it } from 'vitest';
import { describeMix } from '../../mcp/src/mix';
import { TOOLS, type Context } from '../../mcp/src/tools';
import { DEFAULT_EFFECTS } from '../../src/core/effects';
import { Library, MemoryFiles } from '../../src/core/library';
import { addTrack, newSong, newTrack } from '../../src/core/song';
import type { Song, Track } from '../../src/core/types';

const NOW = new Date(2026, 11, 11, 12);

function song(tracks: Track[], extra: Partial<Song> = {}): Song {
  let s = { ...newSong('Porch Light', NOW), bpm: 100, ...extra };
  for (const t of tracks) s = addTrack(s, t, NOW);
  return s;
}

const track = (name: string, extra: Partial<Track> = {}): Track => ({ ...newTrack(name, NOW), ...extra });

describe('describeMix', () => {
  it("shows volume, left and right and the sends as the screens do", () => {
    const mix = describeMix(song([track('Vocal', { volume: 0.5, pan: -0.3, songReverbSend: 0.25 })]));
    expect(mix.tracks[0]).toMatchObject({ name: 'Vocal', kind: 'recordings', volume: '−6.0 dB', leftAndRight: '30% left', reverbSend: '25%', echoSend: 'Off', effects: [] });
  });

  it('lists only the effects that are on, in the order they play, in the app\'s words', () => {
    const effects = {
      ...DEFAULT_EFFECTS,
      reverb: { ...DEFAULT_EFFECTS.reverb, on: true, amount: 0.4 },
      compression: { ...DEFAULT_EFFECTS.compression, on: true, attack: 'fast' as const },
      eq: { on: true, lowCut: true, bands: [{ kind: 'bell' as const, at: 300, db: -4, width: 1 }, { kind: 'high' as const, at: 8000, db: 0, width: 1 }, { kind: 'low' as const, at: 120, db: 3, width: 1 }] },
    };
    const mix = describeMix(song([track('Vocal', { effects })]));
    expect(mix.tracks[0].effects).toEqual([
      { name: 'EQ', lowCut: 'On', bands: [{ band: '300 Hz', boost: '−4 dB', width: 'Medium' }, { band: 'Bass', boost: '+3 dB', from: '120 Hz' }] },
      { name: 'Compression', amount: '50%', startsTurningDownAt: '−18 dB, set by Amount', turnItBackUp: 'By what it took off (+7.2 dB)', attack: 'Fast', release: 'Medium' },
      { name: 'Reverb', amount: '40%', space: 'Room', length: expect.stringMatching(/ s$/), wait: expect.stringMatching(/ ms$/), tone: expect.any(String) },
    ]);
  });

  it('describes compression set by hand and the moving effects as their cards do', () => {
    const effects = {
      ...DEFAULT_EFFECTS,
      compression: { ...DEFAULT_EFFECTS.compression, on: true, threshold: -24, makeup: 3 },
      chorus: { ...DEFAULT_EFFECTS.chorus, on: true, speed: 'twoBeats' as const },
      doubler: { ...DEFAULT_EFFECTS.doubler, on: true },
      tremolo: { ...DEFAULT_EFFECTS.tremolo, on: true, beats: 0.25, choppy: true },
      phaser: { ...DEFAULT_EFFECTS.phaser, on: true, bars: 4 },
    };
    const mix = describeMix(song([track('Keys', { effects })]));
    expect(mix.tracks[0].effects).toEqual([
      { name: 'Compression', amount: '50%', startsTurningDownAt: '−24 dB, set by hand', turnItBackUp: 'By hand (+3.0 dB)', attack: 'Medium', release: 'Medium' },
      { name: 'Chorus', amount: '50%', speed: '2 beats' },
      { name: 'Doubler', amount: '50%', secondTake: 'Spread left and right' },
      { name: 'Tremolo', amount: '50%', speed: '1/16 note', shape: 'Choppy' },
      { name: 'Phaser', amount: '50%', speed: '4 bars' },
    ]);
  });

  it('follows a moved effect order', () => {
    const effects = { ...DEFAULT_EFFECTS, reverb: { ...DEFAULT_EFFECTS.reverb, on: true }, saturation: { ...DEFAULT_EFFECTS.saturation, on: true } };
    const mix = describeMix(song([track('Guitar', { effects, effectOrder: ['reverb', 'saturation'] })]));
    expect(mix.tracks[0].effects.map((e) => e.name)).toEqual(['Reverb', 'Saturation']);
  });

  it('puts a group first with its tracks under it, and says what is not heard', () => {
    const group = track('Backing', { isGroup: true, muted: true });
    const mix = describeMix(song([track('Vocal', { solo: false }), track('Harmony', { group: group.id }), group]));
    expect(mix.tracks.map((t) => t.name)).toEqual(['Vocal', 'Backing', 'Harmony']);
    expect(mix.tracks[1]).toMatchObject({ kind: 'group', tracksInGroup: ['Harmony'], muted: true });
    expect(mix.tracks[2]).toMatchObject({ playsThroughGroup: 'Backing', heard: false });
    expect(mix.tracks[0]).not.toHaveProperty('heard');
  });

  it('names the track another is turned down under', () => {
    const vocal = track('Vocal');
    const mix = describeMix(song([vocal, track('Guitar', { duck: { on: true, under: vocal.id, db: 6 } })]));
    expect(mix.tracks[1]).toMatchObject({ turnedDownUnder: { track: 'Vocal', by: '−6.0 dB' } });
  });

  it('says when nothing is sent to the song reverb or echo, and leaves the whole mix empty when nothing is on', () => {
    const mix = describeMix(song([track('Vocal')]));
    expect(mix).toMatchObject({ songReverb: 'No tracks sent to it', songEcho: 'No tracks sent to it', wholeMix: {} });
    expect(mix).not.toHaveProperty('mixVersions');
  });

  it('describes the song reverb once a track sends to it', () => {
    const mix = describeMix(song([track('Vocal', { songReverbSend: 0.2 })]));
    expect(mix.songReverb).toMatchObject({ space: 'Hall' });
  });
});

describe('get_mix', () => {
  it('reads a saved song and changes nothing', async () => {
    const files = new MemoryFiles();
    const library = new Library(files, '/songs');
    const saved = await library.saveSong(song([track('Vocal', { pan: 0.6 })]), null);
    const ctx: Context = { library, now: NOW };
    const before = new Map(files.data);
    const tool = TOOLS.find((t) => t.name === 'get_mix')!;
    expect(tool.write).toBe(false);
    expect(await tool.run(ctx, { id: saved.id })).toMatchObject({ title: 'Porch Light', tracks: [{ name: 'Vocal', leftAndRight: '60% right' }] });
    expect(new Map(files.data)).toEqual(before);
    await expect(tool.run(ctx, { id: 'nope' })).rejects.toThrow('list_songs');
  });
});
