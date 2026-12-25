import { describe, expect, it } from 'vitest';
import { describeMix } from '../../mcp/src/mix';
import { TOOLS, type Context } from '../../mcp/src/tools';
import { DEFAULT_EFFECTS } from '../../src/core/effects';
import { DEFAULT_SONG_ECHO } from '../../src/core/songEcho';
import { DEFAULT_SONG_REVERB } from '../../src/core/songReverb';
import { newNoteTrack } from '../../src/core/noteTrack';
import { soundFromTrack } from '../../src/core/savedSounds';
import { withSound } from '../../src/core/sounds';
import { DEFAULT_WHOLE_MIX } from '../../src/core/wholeMix';
import { Library, MemoryFiles } from '../../src/core/library';
import { setRoom } from '../../src/core/realRoom';
import { recordedRoom, songInARoom } from '../support/realRoom';
import { addTrack, newSong, newTrack } from '../../src/core/song';
import type { Clip, Song, Take, Track } from '../../src/core/types';
import { stretchedTo } from '../support/stretched';

const NOW = new Date(2026, 11, 11, 12);

function song(tracks: Track[], extra: Partial<Song> = {}): Song {
  let s = { ...newSong('Porch Light', NOW), bpm: 100, ...extra };
  for (const t of tracks) s = addTrack(s, t, NOW);
  return s;
}

const track = (name: string, extra: Partial<Track> = {}): Track => ({ ...newTrack(name, NOW), ...extra });

describe('describeMix', () => {
  it("shows volume, left and right and the sends as the screens do", () => {
    const mix = describeMix(song([track('Vocal', { volume: 0.5, pan: -0.3, songReverbSend: 0.25 })]), []);
    expect(mix.tracks[0]).toMatchObject({ name: 'Vocal', kind: 'recordings', volume: '−6.0 dB', leftAndRight: '30% left', reverbSend: '25%', echoSend: 'Off', effects: [] });
  });

  it('lists only the effects that are on, in the order they play, in the app\'s words', () => {
    const effects = {
      ...DEFAULT_EFFECTS,
      reverb: { ...DEFAULT_EFFECTS.reverb, on: true, amount: 0.4 },
      compression: { ...DEFAULT_EFFECTS.compression, on: true, attack: 'fast' as const },
      eq: { on: true, lowCut: true, bands: [{ kind: 'bell' as const, on: true, at: 300, db: -4, width: 1 }, { kind: 'high' as const, on: true, at: 8000, db: 0, width: 1 }, { kind: 'low' as const, on: true, at: 120, db: 3, width: 1 }] },
    };
    const mix = describeMix(song([track('Vocal', { effects })]), []);
    expect(mix.tracks[0].effects).toEqual([
      { name: 'EQ', lowCut: 'On', flatBands: 1, bands: [{ band: '300 Hz', boost: '−4 dB', width: 'Medium' }, { band: 'Bass', boost: '+3 dB', from: '120 Hz' }] },
      { name: 'Compression', amount: '50%', startsTurningDownAt: '−18 dB, set by Amount', turnItBackUp: 'By what it took off (+7.2 dB)', attack: 'Fast', release: 'Medium' },
      { name: 'Reverb', amount: '40%', space: 'Room', length: expect.stringMatching(/ s$/), wait: expect.stringMatching(/ ms$/), tone: expect.any(String) },
    ]);
  });

  it('marks a band that is switched off, and says it keeps its settings', () => {
    const eq = { on: true, lowCut: false, bands: [{ kind: 'bell' as const, on: false, at: 420, db: -9, width: 0.25 }, { kind: 'bell' as const, on: true, at: 900, db: -3, width: 1 }] };
    const mix = describeMix(song([track('Vocal', { effects: { ...DEFAULT_EFFECTS, eq } })]), []);
    expect(mix.tracks[0].effects[0]).toMatchObject({ name: 'EQ', bands: [{ band: '420 Hz', boost: '−9 dB', state: 'Off' }, { band: '900 Hz', boost: '−3 dB' }] });
    expect(JSON.stringify(mix.tracks[0].effects[0])).not.toContain('"state":"On"');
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
    const mix = describeMix(song([track('Keys', { effects })]), []);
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
    const mix = describeMix(song([track('Guitar', { effects, effectOrder: ['reverb', 'saturation'] })]), []);
    expect(mix.tracks[0].effects.map((e) => e.name)).toEqual(['Reverb', 'Saturation']);
  });

  it('puts a group first with its tracks under it, and says what is not heard', () => {
    const group = track('Backing', { isGroup: true, muted: true });
    const mix = describeMix(song([track('Vocal', { solo: false }), track('Harmony', { group: group.id }), group]), []);
    expect(mix.tracks.map((t) => t.name)).toEqual(['Vocal', 'Backing', 'Harmony']);
    expect(mix.tracks[1]).toMatchObject({ kind: 'group', tracksInGroup: ['Harmony'], muted: true });
    expect(mix.tracks[2]).toMatchObject({ playsThroughGroup: 'Backing', heard: false });
    expect(mix.tracks[0]).not.toHaveProperty('heard');
  });

  it('names the track another is turned down under', () => {
    const vocal = track('Vocal');
    const mix = describeMix(song([vocal, track('Guitar', { duck: { on: true, under: vocal.id, db: 6 } })]), []);
    expect(mix.tracks[1]).toMatchObject({ turnedDownUnder: { track: 'Vocal', by: '−6.0 dB', when: 'While it sounds' } });
    const drums = track('Drums', { drums: { beats: {} } });
    const pumped = describeMix(song([drums, track('Pad', { duck: { on: true, under: drums.id, db: 6, onHits: true } })]), []);
    expect(pumped.tracks[0]).not.toHaveProperty('bass808');
    const low = track('Drums', { drums: { bassDrive: 0.5, beats: { other: { swing: 0, steps: { bass: [6] } } } } });
    expect(describeMix(song([low]), []).tracks[0]).toMatchObject({ bass808: { drive: '50%', slide: 'Medium' } });
    expect(pumped.tracks[1]).toMatchObject({ turnedDownUnder: { when: 'On each hit', hits: 'Kick', backUpInBeats: 0.75 } });
  });

  it('says when nothing is sent to the song reverb or echo, and leaves the whole mix empty when nothing is on', () => {
    const mix = describeMix(song([track('Vocal')]), []);
    expect(mix).toMatchObject({ songReverb: 'No tracks sent to it', songEcho: 'No tracks sent to it', wholeMix: {} });
    expect(mix).not.toHaveProperty('mixVersions');
  });

  it('describes the song reverb once a track sends to it', () => {
    const mix = describeMix(song([track('Vocal', { songReverbSend: 0.2 })]), []);
    expect(mix.songReverb).toMatchObject({ space: 'Hall' });
  });

  it('marks the song reverb and echo off while they are turned off, with their settings and every send kept', () => {
    const sending = song([track('Vocal', { songReverbSend: 0.2, songEchoSend: 0.3 })]);
    const off = { ...sending, songReverb: { ...DEFAULT_SONG_REVERB, on: false }, songEcho: { ...DEFAULT_SONG_ECHO, on: false } };
    const mix = describeMix(off, []);
    expect(mix.songReverb).toEqual({ ...(describeMix(sending, []).songReverb as object), off: true });
    expect(mix.songEcho).toEqual({ ...(describeMix(sending, []).songEcho as object), off: true });
    expect(mix.tracks[0]).toMatchObject({ reverbSend: '20%', echoSend: '30%' });
    expect(describeMix({ ...off, songReverb: DEFAULT_SONG_REVERB, songEcho: DEFAULT_SONG_ECHO }, [])).toMatchObject({ songReverb: { space: 'Hall' }, songEcho: { repeats: '35%' } });
  });
});

const TAKE: Take = { id: 't1', file: 'audio/t1.m4a', name: 'Vocal take 2 (louder)', duration: 30, recordedAt: NOW.toISOString(), starred: false, note: '' };
const clip = (extra: Partial<Clip> = {}): Clip => ({ id: 'c1', takeId: 't1', start: 4, offset: 0, length: 12.5, ...extra });

describe('clips', () => {
  it("gives each clip's start, end, take and volume", () => {
    const s = song([track('Vocal', { clips: [clip({ db: 3, offset: 2, fadeIn: 0.5, fadeOut: 1, fadeOutShape: 's' }), clip({ id: 'c2', start: 20, length: 4 })] })], { takes: [TAKE] });
    expect(describeMix(s, []).tracks[0]).toMatchObject({ clips: [
      { start: 4, end: 16.5, take: 'Vocal take 2 (louder)', startsIntoTake: 2, volume: '+3.0 dB', fadeIn: 0.5, fadeInShape: 'Round', fadeOut: 1, fadeOutShape: 'S-curve' },
      { start: 20, end: 24, take: 'Vocal take 2 (louder)', volume: '0.0 dB' },
    ] });
  });

  it('says how fast a stretched clip plays, and where in the recording it begins', () => {
    expect(describeMix(stretchedTo(5), []).tracks[0]).toMatchObject({ clips: [{ start: 8, end: 13, take: 'Melody idea', startsIntoTake: 5, stretchedToSpeed: '80%' }] });
  });

  it('says which tracks play in each marked section, and how long the song is', () => {
    const drums = track('Drums', { clips: [clip({ start: 0, length: 8 })] });
    const vocal = track('Vocal', { clips: [clip({ id: 'c2', start: 8, length: 8 })] });
    const mix = describeMix(song([drums, vocal], { takes: [TAKE], sections: [{ id: 's1', name: 'Intro', start: 0, end: 8 }, { id: 's2', name: 'Verse', start: 8, end: 16 }] }), []);
    expect(mix.songSeconds).toBe(16);
    expect(mix.sections).toEqual([
      { name: 'Intro', start: 0, end: 8, tracksPlaying: ['Drums'] },
      { name: 'Verse', start: 8, end: 16, tracksPlaying: ['Vocal'] },
    ]);
  });
});

describe('lines over the song', () => {
  it('lists every line drawn, on or off, with its points in the screens\' words', () => {
    const mix = describeMix(song([track('Vocal', { volumeLine: { on: true, points: [{ at: 0, db: 0 }, { at: 30, db: 3 }] }, panLine: { on: false, points: [{ at: 2, value: -0.5 }] } })]), []);
    expect(mix.tracks[0].linesOverTheSong).toEqual([
      { line: 'Volume', on: true, points: [{ at: 0, value: '0.0 dB' }, { at: 30, value: '+3.0 dB' }] },
      { line: 'Left and right', on: false, points: [{ at: 2, value: '50% left' }] },
    ]);
  });

  it("says an effect's line isn't heard while the effect is off", () => {
    const effectLines = { filter: { on: true, points: [{ at: 0, value: 0.2 }] } };
    expect(describeMix(song([track('Guitar', { effectLines })]), []).tracks[0].linesOverTheSong).toEqual([{ line: 'Filter brightness', on: true, heard: false, points: [{ at: 0, value: '360 Hz' }] }]);
  });
});

describe('effects that are off, and every setting of those that are on', () => {
  it('names the effects that are off, in the order they would play', () => {
    const effects = { ...DEFAULT_EFFECTS, compression: { ...DEFAULT_EFFECTS.compression, on: true } };
    const t = describeMix(song([track('Vocal', { effects })]), []).tracks[0];
    expect(t.effectsOff).toEqual(expect.arrayContaining(['EQ', 'Gate', 'De-esser', 'Saturation', 'Distortion', 'Filter', 'Echo', 'Reverb', 'Stereo width', 'Chorus', 'Phaser']));
    expect(t.effectsOff).not.toContain('Compression');
  });

  it('counts the flat bands of an EQ that is on', () => {
    const effects = { ...DEFAULT_EFFECTS, eq: { on: true, lowCut: false, bands: [{ kind: 'bell' as const, on: true, at: 300, db: -4, width: 1 }, { kind: 'high' as const, on: true, at: 8000, db: 0, width: 1 }] } };
    expect(describeMix(song([track('Vocal', { effects })]), []).tracks[0].effects[0]).toMatchObject({ name: 'EQ', lowCut: 'Off', flatBands: 1 });
  });
});

describe('what a track is set from, and the rest the panels show', () => {
  it("names the Sound menu's pick: a starting sound, As recorded, the owner's own settings, or a saved sound", () => {
    const voice = withSound(DEFAULT_EFFECTS, 'voice');
    const own = { ...voice, saturation: { ...voice.saturation, on: true, amount: 0.9 } };
    const saved = soundFromTrack({ effects: own }, 'snd1', 'Porch vocal', NOW).sound;
    const tracks = [track('Vocal', { effects: voice }), track('Guitar'), track('Harmony', { effects: own })];
    expect(describeMix(song(tracks), []).tracks.map((t) => t.sound)).toEqual(['Voice', 'As recorded', 'Own settings']);
    expect(describeMix(song(tracks), [saved]).tracks[2].sound).toBe('Porch vocal (saved)');
  });

  it("calls a note track a Keys track and names its synth sound instead of a Sound menu", () => {
    const keys = { ...newNoteTrack('Piano', NOW), notes: { notes: [], voice: 'warm' as const } };
    expect(describeMix(song([keys]), []).tracks[0]).toMatchObject({ kind: 'keys', synthSound: 'Warm' });
    expect(describeMix(song([keys]), []).tracks[0]).not.toHaveProperty('sound');
  });

  it("gives a plugin's preset", () => {
    const plugins = [{ id: 'p1', type: 'aufx', subtype: 'bhol', manufacturer: 'Evnt', name: 'Blackhole', maker: 'Eventide', on: true, preset: 'Huge' }];
    const effects = describeMix(song([track('Guitar', { plugins })]), []).tracks[0].effects;
    expect(effects).toEqual([{ name: 'Blackhole', plugin: 'Eventide', preset: 'Huge' }]);
  });

  it('names whole-mix effects switched off with their settings changed, and what Compare plays', () => {
    const wholeMix = { ...DEFAULT_WHOLE_MIX, glue: { on: false, amount: 0.8 } };
    const mix = describeMix(song([track('Vocal')], { wholeMix }), []);
    expect(mix.wholeMix).toEqual({ effectsOff: ['Glue'] });
    expect(mix.compare).toBe('No reference yet');
    const streamReference = { id: '1', title: 'Harvest Moon', artist: 'Neil Young', mineAt: 0, theirsAt: 0 };
    expect(describeMix(song([track('Vocal')], { streamReference }), []).compare).toBe('With Harvest Moon');
  });
});

describe('the whole mix in describeMix', () => {
  const amp = { id: 'p1', type: 'aufx', subtype: 'amp1', manufacturer: 'Test', name: 'Amp', maker: 'Test Audio', on: true, preset: 'Clean' };
  const verb = { id: 'p2', type: 'aufx', subtype: 'verb', manufacturer: 'Test', name: 'Verb', maker: 'Test Audio', on: false };

  it('lists the plugins that are on, and names the ones that are off', () => {
    const wholeMix = { ...DEFAULT_WHOLE_MIX, plugins: [amp, verb] };
    expect(describeMix(song([track('Vocal')], { wholeMix }), []).wholeMix).toEqual({ plugins: [{ name: 'Amp', plugin: 'Test Audio', preset: 'Clean' }], effectsOff: ['Verb (plugin)'] });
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

describe('Real room in get_mix', () => {
  it('names the room, how it is set and what else was recorded', () => {
    const s = songInARoom({ rooms: [recordedRoom(), recordedRoom('jar', 'Glass jar', 1)] });
    const [vocal] = describeMix(s, []).tracks as Record<string, unknown>[];
    expect(vocal.realRoom).toEqual({ room: 'Stairwell', amount: '50%', timesThrough: 1, timesRecorded: 3, otherRooms: ['Glass jar'] });
    const off = describeMix(setRoom(s, 'v', { on: false }, NOW), []).tracks as Record<string, unknown>[];
    expect(off[0].realRoom).toMatchObject({ off: true, room: 'Stairwell' });
    expect((describeMix(songInARoom({ rooms: undefined, room: undefined }), []).tracks as Record<string, unknown>[])[0]).not.toHaveProperty('realRoom');
  });
});
