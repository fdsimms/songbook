import { describe, expect, it } from 'vitest';
import { DEFAULT_EFFECTS } from '../../src/core/effects';
import { heardRaw, rawSummary } from '../../src/core/hearRaw';
import { nativeSongReverb, songReverbOf } from '../../src/core/songReverb';
import { nativeSongEcho } from '../../src/core/songEcho';
import { addTrack, newSong, newTrack } from '../../src/core/song';
import { mixOf, scheduleOf } from '../../src/core/timeline';
import { nativeWholeMix, NO_WHOLE_MIX } from '../../src/core/wholeMix';
import type { Song, Track } from '../../src/core/types';
import { songInARoom } from '../support/realRoom';

const T0 = new Date(2026, 11, 16, 12);

function song(): Song {
  const vocal: Track = {
    ...newTrack('Vocal', T0),
    id: 'vox',
    volume: 0.8,
    pan: -0.4,
    muted: true,
    effects: { ...DEFAULT_EFFECTS, reverb: { ...DEFAULT_EFFECTS.reverb, on: true } },
    effectOrder: ['reverb'],
    songReverbSend: 0.5,
    songEchoSend: 0.3,
    duck: { on: true, under: 'gtr', db: -4 },
    plugins: [{ id: 'p', type: 'aufx', subtype: 'abcd', manufacturer: 'Acme', name: 'Amp', maker: 'Acme', on: true }],
    tune: { on: true } as Track['tune'],
    clean: { on: true } as Track['clean'],
    volumeLine: [{ time: 0, db: -3 }] as unknown as Track['volumeLine'],
  };
  const ref: Track = { ...newTrack('Original', T0), id: 'ref', reference: true, effects: { ...DEFAULT_EFFECTS, reverb: { ...DEFAULT_EFFECTS.reverb, on: true } } };
  return {
    ...addTrack(addTrack(newSong('Porch Light', T0), vocal, T0), ref, T0),
    songReverb: { ...songReverbOf({}), on: true },
    wholeMix: { eq: DEFAULT_EFFECTS.eq, saturation: DEFAULT_EFFECTS.saturation, glue: { on: true, amount: 0.5 }, width: DEFAULT_EFFECTS.width },
  };
}

describe('heardRaw', () => {
  it('is the song itself when off', () => {
    const s = song();
    expect(heardRaw(s, false)).toBe(s);
  });

  it("takes a track's processing away and turns pitch correction and Clean up off, keeping their settings", () => {
    const vox = heardRaw(song(), true).tracks.find((t) => t.id === 'vox')!;
    for (const k of ['effects', 'effectOrder', 'songReverbSend', 'songEchoSend', 'duck', 'plugins'] as const) expect(vox[k]).toBeUndefined();
    expect(vox.tune?.on).toBe(false);
    expect(vox.clean?.on).toBe(false);
  });

  it('keeps the balance: volume, pan, their lines, mute and the clips', () => {
    const before = song().tracks[0];
    const vox = heardRaw(song(), true).tracks[0];
    expect(vox).toMatchObject({ volume: 0.8, pan: -0.4, muted: true, volumeLine: before.volumeLine, clips: before.clips });
  });

  it('plays a reference track as it is', () => {
    const s = song();
    expect(heardRaw(s, true).tracks[1]).toBe(s.tracks[1]);
  });

  it('turns the song reverb and echo off and the whole mix away', () => {
    const raw = heardRaw(song(), true);
    expect(nativeSongReverb(raw).on).toBe(false);
    expect(nativeSongEcho(raw).echoOn).toBe(false);
    expect(nativeWholeMix(raw, 'mix')).toEqual(NO_WHOLE_MIX);
  });

  it("sends nothing to the song reverb or echo and sets no effect on the engine's mix", () => {
    const entry = mixOf(heardRaw(song(), true), {}).find((m) => m.trackId === 'vox')!;
    expect(entry).toMatchObject({ send: 0, echoSend: 0, plugins: [] });
  });

  it('does not change the song it was given', () => {
    const s = song();
    const copy = JSON.stringify(s);
    heardRaw(s, true);
    expect(JSON.stringify(s)).toBe(copy);
  });
});

describe('rawSummary', () => {
  it('says whether processing is on', () => {
    expect(rawSummary(true)).toBe('Processing off');
    expect(rawSummary(false)).toBe('Processing on');
  });
});

describe('Real room', () => {
  it('is left out, keeping its settings', () => {
    const s = songInARoom();
    const raw = heardRaw(s, true);
    expect(scheduleOf(raw).map((c) => c.file)).toEqual(['audio/vox.m4a']);
    expect(raw.tracks[0].room).toEqual({ ...s.tracks[0].room, on: false });
  });
});
