import { describe, expect, it } from 'vitest';
import { newDrumTrack } from '../../src/core/drums';
import { dryTracks, renderDry } from '../../src/core/dryTracks';
import { madeTake } from '../../src/core/madeClips';
import { newNoteTrack } from '../../src/core/noteTrack';
import { addTrack, newSong, newTrack } from '../../src/core/song';
import type { Clip, Song, Track } from '../../src/core/types';
import { wavFile } from '../../src/core/wav';

const NOW = new Date(2026, 11, 30, 12);
const RATE = 8000;
const LAST = 'Effects, volume and pan from the song are left out.';
const base: Song = { ...newSong('Overworld', NOW), bpm: 120, beatsPerBar: 4 };
const withTracks = (...tracks: Track[]) => tracks.reduce((s, t) => addTrack(s, t, NOW), base);
const keys = (changes: Partial<Track> = {}): Track => ({ ...newNoteTrack('Melody', NOW), notes: { notes: [{ id: 'n', pitch: 60, start: 1, length: 2, velocity: 100 }] }, ...changes });
const clip = (id: string, start: number, length: number, more: Partial<Clip> = {}): Clip => ({ id, takeId: 'made', start, offset: start, length, ...more });
const loudest = (x: Float32Array, from: number, to: number) => x.subarray(Math.round(from * RATE), Math.round(to * RATE)).reduce((m, v) => Math.max(m, Math.abs(v)), 0);

describe('Keys and Drums tracks without the engine', () => {
  it('makes a file for each, from the start of the song', () => {
    const { tracks, leftOut } = dryTracks(withTracks(keys(), newDrumTrack(base, NOW)));
    expect(tracks.map((t) => t.name)).toEqual(['Overworld - 01 Melody', 'Overworld - 02 Drums']);
    expect(leftOut).toEqual([LAST]);
    const [melody] = renderDry(tracks[0], RATE);
    expect(loudest(melody, 0, 0.99)).toBe(0);
    expect(loudest(melody, 1.2, 2.8)).toBeGreaterThan(0.05);
    const [drums] = renderDry(tracks[1], RATE);
    expect(loudest(drums, 0, 0.2)).toBeGreaterThan(0.05);
    // The song's eight bars and the ring-out, without the bars the app's file runs on for.
    expect(drums.length).toBe(17 * RATE);
  });

  it("plays only where the track's clips do, with their fades", () => {
    const track = keys({ clips: [clip('a', 1.5, 0.5), clip('b', 2.2, 0.6, { fadeIn: 0.4, fadeInShape: 'straight' })] });
    const made = madeTake('made', 'drums/made.wav', 'Notes', 3.5, 3.5, NOW);
    const [out] = renderDry(dryTracks({ ...withTracks(track), takes: [made] }).tracks[0], RATE);
    expect(loudest(out, 1, 1.49)).toBe(0);
    expect(loudest(out, 1.5, 2)).toBeGreaterThan(0.05);
    expect(loudest(out, 2.01, 2.19)).toBe(0);
    expect(loudest(out, 2.2, 2.25)).toBeLessThan(loudest(out, 2.6, 2.8) / 4);
  });

  it('says what it leaves out', () => {
    const app = { id: 'i', type: 'aumu', subtype: 'pian', manufacturer: 'Hllw', name: 'Grand', maker: 'Hollow Audio', on: true };
    const guitar = { ...newTrack('Guitar', NOW), clips: [clip('g', 0, 4)] };
    const drums = newDrumTrack(base, NOW);
    const sample = { file: 'samples/a.wav', name: 'Clang', duration: 0.5 };
    const { tracks, leftOut } = dryTracks(
      withTracks(guitar, keys({ name: 'Piano', notes: { ...keys().notes!, instrument: app } }), keys({ name: 'Blank', notes: { notes: [] } }), keys({ muted: true }), { ...drums, drums: { ...drums.drums!, rows: { snare: { sample } } } }),
    );
    expect(tracks.map((t) => t.name)).toEqual(['Overworld - 01 Melody', 'Overworld - 02 Drums']);
    expect(leftOut).toEqual([
      'Piano is left out. It plays on Grand, an instrument from another app.',
      'Blank is left out. It has no notes.',
      'Drums plays without your own sounds: Snare.',
      'Recordings are left out: Guitar.',
      'Muted in the song, but written all the same: Melody.',
      LAST,
    ]);
  });

  it('says why drums could not be made', () => {
    const { tracks, leftOut } = dryTracks({ ...withTracks(newDrumTrack(base, NOW)), bpm: null });
    expect(tracks).toEqual([]);
    expect(leftOut).toEqual(['Drums is left out. Drums need a tempo.']);
  });
});

describe('a WAV file', () => {
  it('is 24-bit, its channels side by side, and holds a sample past full scale there', () => {
    const bytes = wavFile([Float32Array.of(0, 1), Float32Array.of(-1, 2)], 44100);
    const view = new DataView(bytes.buffer);
    expect(String.fromCharCode(...bytes.slice(0, 4), ...bytes.slice(8, 16), ...bytes.slice(36, 40))).toBe('RIFFWAVEfmt data');
    expect([view.getUint32(4, true), view.getUint16(20, true), view.getUint16(22, true), view.getUint32(24, true), view.getUint32(28, true), view.getUint16(32, true), view.getUint16(34, true), view.getUint32(40, true)]).toEqual([48, 1, 2, 44100, 264600, 6, 24, 12]);
    expect([...bytes.slice(44)]).toEqual([0, 0, 0, 1, 0, 0x80, 0xff, 0xff, 0x7f, 0xff, 0xff, 0x7f]);
    // One odd-length channel is padded, and its length leaves the pad out.
    const odd = wavFile([Float32Array.of(0)], 44100);
    expect([odd.length, new DataView(odd.buffer).getUint32(40, true)]).toEqual([48, 3]);
  });
});
