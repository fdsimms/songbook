import { describe, expect, it } from 'vitest';
import { effectsOf } from '../../src/core/effects';
import { landed, newTracksFor, type Landing } from '../../src/core/landing';
import { parseSettings } from '../../src/core/library';
import { parseNewTrackSound, savedIdOf, savedPick, startedTrack } from '../../src/core/newTrackSound';
import { soundFromTrack } from '../../src/core/savedSounds';
import { newSong, newTrack } from '../../src/core/song';
import { soundOf, withSound } from '../../src/core/sounds';
import { mixOf, scheduleOf } from '../../src/core/timeline';
import type { Clip, Song, Track } from '../../src/core/types';
import { isSilenced, recordingTracks, trackGain } from '../../src/core/volume';

const NOW = new Date(2026, 11, 24, 12);
let n = 0;
const newId = () => `n${++n}`;
const clip = (id: string): Clip => ({ id, takeId: 'a', start: 0, offset: 0, length: 4 });
const track = (id: string, changes: Partial<Track> = {}): Track => ({ ...newTrack(id, NOW), id, clips: [clip(`${id}-c`)], ...changes });
const song = (tracks: Track[]): Song => ({ ...newSong('Song', NOW), key: 'G', tracks, takes: [{ id: 'a', file: 'audio/a.m4a', name: 'a', duration: 10, recordedAt: NOW.toISOString(), starred: false, note: '' }] });
const plugin = { id: 'p', name: 'Comp', maker: 'Someone', type: 'aufx', subtype: 'comp', manufacturer: 'some', on: true, state: 'plugins/p-1.aupreset' };

describe('the sound picked for the next new track', () => {
  it('is kept in Settings, and anything else reads as recorded', () => {
    expect(parseNewTrackSound('voice')).toBe('voice');
    expect(parseNewTrackSound(savedPick('s1'))).toBe('saved:s1');
    for (const wrong of [undefined, null, 3, '', 'loud', 'saved:', 'saved:../x']) expect(parseNewTrackSound(wrong)).toBeNull();
    expect(parseSettings(JSON.stringify({ newTrackSound: 'saved:s1' })).newTrackSound).toBe('saved:s1');
    expect(parseSettings(null).newTrackSound).toBeNull();
    expect(savedIdOf('saved:s1')).toBe('s1');
    expect(savedIdOf('voice')).toBeNull();
    expect(savedIdOf(null)).toBeNull();
  });

  it('is what the track starts with', () => {
    expect(soundOf(effectsOf(startedTrack('voice', null, 'G', newId, NOW).track))).toBe('voice');
    expect(startedTrack(null, null, 'G', newId, NOW).track.effects).toBeUndefined();
  });

  it("brings one of the owner's own with its plugins' settings, and leaves the track as recorded once it's gone", () => {
    const { sound } = soundFromTrack({ ...track('t'), effects: withSound(effectsOf(track('t')), 'radio'), plugins: [plugin] as never }, 's1', 'My lead', NOW);
    const { track: made, copies } = startedTrack('saved:s1', sound, 'G', newId, NOW);
    expect(soundOf(effectsOf(made))).toBe('radio');
    expect(made.plugins).toHaveLength(1);
    expect(made.plugins![0].id).not.toBe('p');
    expect(copies).toEqual([{ from: 'plugins/p.aupreset', to: made.plugins![0].state }]);
    const gone = startedTrack('saved:s1', null, 'G', newId, NOW);
    expect(gone.copies).toEqual([]);
    expect(gone.track.effects).toBeUndefined();
  });
});

describe('landing on a track with the sound picked', () => {
  const on = (trackId: string | null, input: string | null = null): Landing => {
    const c = { takeId: 'a', start: 0, offset: 0, length: 4 };
    return { trackId, input, playing: c, whole: c };
  };

  it('gives it to the new track, which is the one it was heard through', () => {
    const start = startedTrack('voice', null, 'G', newId, NOW).track;
    const after = landed(song([track('t')]), [on(null)], [start], newId, NOW);
    expect(after.tracks.map((t) => t.name)).toEqual(['t', 'Track 2']);
    expect(after.tracks[1].id).toBe(start.id);
    expect(soundOf(effectsOf(after.tracks[1]))).toBe('voice');
    expect(after.tracks[1].clips).toHaveLength(1);
  });

  it('leaves a track that was already there as it is', () => {
    const start = startedTrack('voice', null, 'G', newId, NOW).track;
    const after = landed(song([track('t')]), [on('t')], [start], newId, NOW);
    expect(after.tracks).toHaveLength(1);
    expect(after.tracks[0].effects).toBeUndefined();
  });

  it("gives it to each track an interface's inputs make", () => {
    const s = song([track('Input 1')]);
    const inputs = [on(null, 'Input 1'), on(null, 'Input 2'), on(null, 'Input 3')];
    expect(newTracksFor(s, inputs)).toBe(2);
    const starts = [startedTrack('bass', null, 'G', newId, NOW).track, startedTrack('bass', null, 'G', newId, NOW).track];
    const after = landed(s, inputs, starts, newId, NOW);
    expect(after.tracks.map((t) => [t.name, soundOf(effectsOf(t))])).toEqual([['Input 1', null], ['Input 2', 'bass'], ['Input 3', 'bass']]);
  });
});

describe('what is heard while a recording goes on a track', () => {
  const gains = (tracks: Track[]) => Object.fromEntries(tracks.map((t) => [t.id, trackGain(t, tracks)]));
  const playing = (tracks: Track[]) => scheduleOf(song(tracks)).filter((c) => trackGain(tracks.find((t) => t.id === c.trackId)!, tracks) > 0).map((c) => c.trackId);

  it('adds the new track, heard beside a soloed one', () => {
    const start = startedTrack('voice', null, 'G', newId, NOW).track;
    const heard = recordingTracks([track('a', { solo: true }), track('b')], null, start);
    expect(gains(heard)).toEqual({ a: 1, b: 0, [start.id]: 1 });
    expect(mixOf(song(heard), {}).find((m) => m.trackId === start.id)!.gain).toBe(1);
    expect(recordingTracks([track('a')], null, null)).toHaveLength(1);
  });

  it('hears a muted track being recorded, without what it already has', () => {
    const heard = recordingTracks([track('a', { muted: true }), track('b')], 'a', null);
    expect(gains(heard)).toEqual({ a: 1, b: 1 });
    expect(playing(heard)).toEqual(['b']);
  });

  it('hears one kept silent by a solo elsewhere, without what it already has', () => {
    const heard = recordingTracks([track('a'), track('b', { solo: true }), track('c')], 'a', null);
    expect(gains(heard)).toEqual({ a: 1, b: 1, c: 0 });
    expect(playing(heard)).toEqual(['b']);
  });

  it("hears one in a muted group, and none of the group's other tracks", () => {
    const group = { ...track('g', { muted: true, clips: [] }), isGroup: true };
    const heard = recordingTracks([group, track('a', { group: 'g' }), track('b', { group: 'g' })] as Track[], 'a', null);
    expect(isSilenced(heard[1], heard)).toBe(false);
    expect(playing(heard)).toEqual([]);
  });

  it('leaves a track already heard, and what it plays, alone', () => {
    const tracks = [track('a'), track('b')];
    expect(recordingTracks(tracks, 'a', null)).toEqual(tracks);
  });
});
