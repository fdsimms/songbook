import { describe, expect, it } from 'vitest';
import { fromDb } from '../../src/core/loudness';
import {
  albumFiles,
  barPosition,
  changesPreview,
  CROSSFADE_SECONDS,
  DEFAULT_MASTERING,
  editMastering,
  GAP_SECONDS,
  masteringOf,
  mergeMastering,
  overlapAfter,
  parseMastering,
  PREVIEW_SECONDS,
  renderLengths,
  songOutcome,
  songPlan,
  songTarget,
  trackFileName,
  TRIM_MAX,
  TRIM_MIN,
  wholeAlbum,
  type AlbumMastering,
  type AlbumSong,
  type Piece,
} from '../../src/core/albumMaster';
import { newAlbum, mergeAlbum, parseAlbum, serializeAlbum } from '../../src/core/album';
import { planGainDb, type MixMeasure } from '../../src/core/mixdown';

const NOW = new Date(2026, 11, 11, 12);

/** A measure of steady sound at `lufs` for 10 seconds, its loudest sample at `peakDb`. */
function measure(lufs: number, peakDb: number): MixMeasure {
  return { peak: fromDb(peakDb), truePeak: fromDb(peakDb), blocks: Array.from({ length: 100 }, () => Math.pow(10, (lufs + 0.691) / 10)) };
}

const mastering = (changes: Partial<AlbumMastering> = {}): AlbumMastering => ({ ...DEFAULT_MASTERING, ...changes });

/** Every piece of the files, flattened to where each second of each song lands: [song, from, to, file, at]. */
const spans = (pieces: Piece[]) => pieces.map((p) => [p.song, p.from, p.from + p.length, p.at]);

describe('the mastering setting', () => {
  it('starts at streaming loudness with a gap, and an album without one reads as that', () => {
    expect(masteringOf(newAlbum(NOW))).toEqual({ loudness: 'streaming', trims: {}, between: 'gap' });
  });

  it('keeps trims in range and whole, and drops a trim back at 0', () => {
    let m = editMastering(DEFAULT_MASTERING, { trim: { songId: 'a', db: 10 } });
    expect(m.trims).toEqual({ a: TRIM_MAX });
    m = editMastering(m, { trim: { songId: 'b', db: -2.4 } });
    expect(m.trims).toEqual({ a: TRIM_MAX, b: -2 });
    m = editMastering(m, { trim: { songId: 'a', db: 0 } });
    expect(m.trims).toEqual({ b: -2 });
    expect(editMastering(m, { trim: { songId: 'c', db: -40 } }).trims.c).toBe(TRIM_MIN);
  });

  it('reads back what was saved, and the defaults for anything unreadable', () => {
    const album = { ...newAlbum(NOW), mastering: mastering({ loudness: 'loud', trims: { a: -2 }, between: 'crossfade' }) };
    expect(parseAlbum(serializeAlbum(album))).toEqual(album);
    expect(parseAlbum(serializeAlbum(newAlbum(NOW)))).not.toHaveProperty('mastering');
    expect(parseMastering({ loudness: 'blasting', trims: { a: 'x', b: 2, c: 0 }, between: 9 })).toEqual({ loudness: 'streaming', trims: { b: 2 }, between: 'gap' });
    expect(parseMastering('no')).toBeUndefined();
  });

  it('merges each choice and each trim from whichever device changed it', () => {
    const base = mastering({ trims: { a: -1 } });
    const ours = mastering({ loudness: 'loud', trims: { a: -1, b: 2 } });
    const theirs = mastering({ between: 'crossfade', trims: { a: -3 } });
    expect(mergeMastering(base, ours, theirs)).toEqual({ loudness: 'loud', between: 'crossfade', trims: { a: -3, b: 2 } });
    expect(mergeMastering(undefined, undefined, undefined)).toBeUndefined();
    expect(mergeMastering(undefined, undefined, theirs)).toEqual(theirs);
  });

  it('is merged with the rest of the album', () => {
    const base = newAlbum(NOW);
    const ours = { ...base, name: 'Porch Songs' };
    const theirs = { ...base, mastering: mastering({ between: 'none' }) };
    expect(mergeAlbum(base, ours, theirs)).toMatchObject({ name: 'Porch Songs', mastering: { between: 'none' } });
  });
});

describe('how loud each song comes out', () => {
  it('aims at the album loudness plus the song trim, and leaves trims out as mixed', () => {
    const m = mastering({ trims: { ballad: -2 } });
    expect(songTarget(m, 'rocker')).toBe(-14);
    expect(songTarget(m, 'ballad')).toBe(-16);
    expect(songTarget({ ...m, loudness: 'asis' }, 'ballad')).toBeNull();
    expect(planGainDb(songPlan(m, 'ballad', measure(-21, -8)))).toBeCloseTo(5);
  });

  it('says how loud a song was mixed, how loud it comes out and how hard it is held down', () => {
    const m = mastering({ loudness: 'loud' });
    const quiet = songOutcome(m, 'a', measure(-16.4, -2));
    expect(quiet.mixed).toBeCloseTo(-16.4);
    expect(quiet.out).toBeCloseTo(-9);
    expect(quiet.limited).toBeCloseTo(6.4);
    expect(quiet.squashed).toBe(true);
    const fine = songOutcome(mastering(), 'a', measure(-15, -6));
    expect(fine).toMatchObject({ limited: 0, squashed: false });
    expect(fine.out).toBeCloseTo(-14);
  });

  it("can't say how loud a silent song is", () => {
    expect(songOutcome(mastering(), 'a', { peak: 0, truePeak: 0, blocks: [] })).toMatchObject({ mixed: null, out: null, squashed: false });
  });

  it('puts loudness on the bars from -24 to -6 LUFS', () => {
    expect(barPosition(-24)).toBe(0);
    expect(barPosition(-15)).toBeCloseTo(0.5);
    expect(barPosition(0)).toBe(1);
    expect(barPosition(-40)).toBe(0);
  });
});

const SONGS: AlbumSong[] = [
  { title: 'Porch Light', length: 100 },
  { title: 'Kettle Song', length: 80 },
  { title: 'Highway 9', length: 120 },
];

describe('the files', () => {
  it('numbers the files so they sort in track order', () => {
    expect(trackFileName(1, 'Porch Light')).toBe('01 Porch Light');
    expect(trackFileName(12, 'What/Now?')).toBe('12 What-Now-');
  });

  it('with no gap, is each song as it is', () => {
    const files = albumFiles(SONGS, 'none');
    expect(files.map((f) => [f.name, f.length])).toEqual([
      ['01 Porch Light', 100],
      ['02 Kettle Song', 80],
      ['03 Highway 9', 120],
    ]);
    expect(files.map((f) => spans(f.pieces))).toEqual([[[0, 0, 100, 0]], [[1, 0, 80, 0]], [[2, 0, 120, 0]]]);
  });

  it('with a gap, adds silence after each song but the last', () => {
    expect(albumFiles(SONGS, 'gap').map((f) => f.length)).toEqual([100 + GAP_SECONDS, 80 + GAP_SECONDS, 120]);
  });

  it('with a crossfade, ends each file with the next song fading in, and starts the next file after it', () => {
    const [first, second, third] = albumFiles(SONGS, 'crossfade');
    const X = CROSSFADE_SECONDS;
    expect(first.length).toBe(100);
    expect(spans(first.pieces)).toEqual([
      [0, 0, 100, 0],
      [1, 0, X, 100 - X],
    ]);
    expect(first.pieces.map((p) => [p.fadeIn, p.fadeOut])).toEqual([
      [0, X],
      [X, 0],
    ]);
    // Played back to back, every second of each song is heard once.
    expect(spans(second.pieces)).toEqual([
      [1, X, 80, 0],
      [2, 0, X, 80 - 2 * X],
    ]);
    expect(second.length).toBe(80 - X);
    expect(spans(third.pieces)).toEqual([[2, X, 120, 0]]);
    expect(third.length).toBe(120 - X);
    expect(third.pieces[0].fadeOut).toBe(0);
  });

  it('never crossfades past half of a short song', () => {
    expect(overlapAfter([{ title: 'a', length: 100 }, { title: 'b', length: 4 }], 0, 'crossfade')).toBe(2);
    expect(overlapAfter(SONGS, 2, 'crossfade')).toBe(0);
    expect(overlapAfter(SONGS, 0, 'gap')).toBe(0);
  });

  it('makes the whole album one file that plays as the song files do back to back', () => {
    for (const between of ['none', 'gap', 'crossfade'] as const) {
      const whole = wholeAlbum('Porch Songs', SONGS, between);
      const files = albumFiles(SONGS, between);
      expect(whole.length).toBeCloseTo(files.reduce((sum, f) => sum + f.length, 0));
      expect(whole.name).toBe('Porch Songs');
    }
    const crossfaded = wholeAlbum('Porch Songs', SONGS, 'crossfade');
    expect(crossfaded.pieces.map((p) => [p.at, p.fadeIn, p.fadeOut])).toEqual([
      [0, 0, 3],
      [97, 3, 3],
      [174, 3, 0],
    ]);
    expect(wholeAlbum('Porch Songs', SONGS, 'gap').pieces.map((p) => p.at)).toEqual([0, 102, 184]);
  });

  it('previews each change: the end of a song into the start of the next, as the album plays it', () => {
    const preview = changesPreview(SONGS, 'gap')!;
    const P = PREVIEW_SECONDS;
    expect(spans(preview.pieces)).toEqual([
      [0, 100 - P, 100, 0],
      [1, 0, P, P + GAP_SECONDS],
      [1, 80 - P, 80, 2 * P + GAP_SECONDS + 1],
      [2, 0, P, 3 * P + 2 * GAP_SECONDS + 1],
    ]);
    expect(preview.length).toBe(4 * P + 2 * GAP_SECONDS + 1);
    const crossfaded = changesPreview(SONGS, 'crossfade')!;
    // The fading part plays too, the two songs over each other.
    expect(spans(crossfaded.pieces).slice(0, 2)).toEqual([
      [0, 100 - 3 - P, 100, 0],
      [1, 0, 3 + P, P],
    ]);
    expect(changesPreview(SONGS.slice(0, 1), 'gap')).toBeNull();
  });

  it('renders each song from its start as far as the files use it', () => {
    const preview = changesPreview(SONGS, 'gap')!;
    expect([...renderLengths([preview]).entries()]).toEqual([
      [0, 100],
      [1, 80],
      [2, PREVIEW_SECONDS],
    ]);
    expect(renderLengths(albumFiles(SONGS, 'crossfade')).get(2)).toBe(120);
  });
});
