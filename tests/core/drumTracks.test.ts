import { describe, expect, it } from 'vitest';
import { drumPlan, parseDrums } from '../../src/core/drums';
import { editRow, hasHits, moveRowOut, removeRow, rowsShown, rowsToAdd, separate808, setDrumInstrument, setTinpanKit, strandedBass } from '../../src/core/drumTracks';
import { newSong, newTrack } from '../../src/core/song';
import type { Drums, Song, TrackPlugin } from '../../src/core/types';

const NOW = new Date(2026, 11, 22, 12);
const APP: TrackPlugin = { id: 'app1', type: 'aumu', subtype: 'drum', manufacturer: 'Test', name: 'Test Drums', maker: 'Test', on: true };
const BEATS: Drums['beats'] = { other: { swing: 0, steps: { kick: [1, 0, 0, 0, 2], snare: [0, 0, 0, 0, 1], bass: [6] }, moreBars: [{ snare: [1] }], fill: { snare: [2], tom: [1] } } };
const song = (drums: Partial<Drums> = {}): Song => ({ ...newSong('T', NOW), bpm: 120, tracks: [{ ...newTrack('Drums', NOW), id: 'd', drums: { beats: BEATS, ...drums } }, { ...newTrack('Pad', NOW), id: 'p', duck: { on: true, under: 'd', db: 6, onHits: true, sound: 'snare' } }] });
const drumsOf = (s: Song, id = 'd') => s.tracks.find((t) => t.id === id)!.drums!;

describe('rows', () => {
  it('starts with six, always shows one with hits, and offers the rest', () => {
    expect(rowsShown({ beats: {} })).toEqual(['kick', 'snare', 'clap', 'hat', 'openHat', 'tom']);
    expect(rowsToAdd({ beats: {} })).toEqual(['crash', 'tambourine', 'shaker', 'sleighBells']);
    expect(rowsShown({ beats: BEATS, rows: { tom: { shown: false }, clap: { shown: false } } })).toEqual(['kick', 'snare', 'hat', 'openHat', 'tom']);
    expect(rowsShown({ beats: { x: { swing: 0, steps: { shaker: [1] } } } })).toContain('shaker');
  });

  it('takes a row out with its hits in every beat, bar and fill, and nothing else', () => {
    const out = drumsOf(removeRow(song({ rows: { snare: { db: 3 } } }), 'd', 'snare', NOW));
    expect(hasHits(out, 'snare')).toBe(false);
    expect(hasHits(out, 'kick')).toBe(true);
    expect(out.beats.other.fill).toEqual({ tom: [1] });
    expect(out.rows).toEqual({ snare: { shown: false } });
    expect(rowsToAdd(out)).toContain('snare');
  });

  it('leaves the song as it is when a setting is what it was', () => {
    const s = song();
    expect(editRow(s, 'd', 'kick', { db: 0, note: 36 }, NOW)).toBe(s);
    expect(drumsOf(editRow(s, 'd', 'kick', { note: 35 }, NOW)).rows).toEqual({ kick: { note: 35 } });
  });

  it('reads back what it writes', () => {
    const d = drumsOf(editRow(song({ instrument: APP }), 'd', 'hat', { db: -4.5, note: 44, muted: true }, NOW));
    expect(parseDrums(JSON.parse(JSON.stringify(d)))).toEqual(d);
  });
});

describe('moving a row to its own track', () => {
  it('moves every hit, keeps its settings, and takes the duck on it along', () => {
    const made = moveRowOut(song({ instrument: APP, rows: { snare: { db: 3, note: 40 } } }), 'd', 'snare', NOW)!;
    const out = made.song;
    expect(out.tracks.map((t) => t.name)).toEqual(['Drums', 'Snare', 'Pad']);
    expect(hasHits(drumsOf(out), 'snare')).toBe(false);
    expect(rowsShown(drumsOf(out, made.track.id))).toEqual(['snare']);
    expect(drumsOf(out, made.track.id).rows?.snare).toMatchObject({ db: 3, note: 40 });
    expect(drumsOf(out, made.track.id).instrument).toMatchObject({ name: 'Test Drums', on: true });
    expect(drumsOf(out, made.track.id).instrument!.id).not.toBe('app1');
    expect(out.tracks[2].duck?.under).toBe(made.track.id);
  });

  it('plays the same hits between the two tracks as before', () => {
    const before = song();
    const made = moveRowOut(before, 'd', 'snare', NOW)!;
    const hits = (s: Song, id: string) => drumPlan(s, s.tracks.find((t) => t.id === id)!)!.hits;
    const both = [...hits(made.song, 'd'), ...hits(made.song, made.track.id)];
    expect(both).toHaveLength(hits(before, 'd').length);
  });

  it("won't take the only row", () => {
    const one = song({ beats: { other: { swing: 0, steps: { kick: [1] } } }, rows: { snare: { shown: false }, clap: { shown: false }, hat: { shown: false }, openHat: { shown: false }, tom: { shown: false } } });
    expect(moveRowOut(one, 'd', 'kick', NOW)).toBeNull();
  });
});

describe("playing on another app's drums", () => {
  it('moves the 808 to a track of its own with its sound, and leaves the beats alone', () => {
    const { song: out, bassTrack } = setDrumInstrument(song({ bassDrive: 0.5, bassSlide: 'long' }), 'd', APP, NOW);
    expect(bassTrack).toBe('808');
    const bass = out.tracks.find((t) => t.name === '808')!;
    expect(bass.drums).toMatchObject({ bassDrive: 0.5, bassSlide: 'long' });
    expect(bass.drums!.instrument).toBeUndefined();
    expect(bass.drums!.beats.other.steps).toEqual({ bass: [6] });
    expect(drumsOf(out).beats.other.steps).toEqual({ kick: BEATS.other.steps.kick, snare: BEATS.other.steps.snare });
    expect(strandedBass(drumsOf(out))).toBe(false);
    expect(drumPlan(out, bass)!.bass.length).toBeGreaterThan(0);
  });

  it('has nothing to move without an 808', () => {
    const s = song({ beats: { other: { swing: 0, steps: { kick: [1] } } } });
    expect(separate808(s, 'd', NOW)).toBeNull();
    expect(setDrumInstrument(s, 'd', APP, NOW).bassTrack).toBeNull();
  });

  it('goes back to the kit and keeps the app for next time', () => {
    const on = setDrumInstrument(song(), 'd', APP, NOW).song;
    const kit = setTinpanKit(on, 'd', NOW);
    expect(drumsOf(kit).instrument).toMatchObject({ id: 'app1', on: false });
    expect(drumPlan(kit, kit.tracks[0])!.instrument).toBeNull();
  });
});
