import { describe, expect, it } from 'vitest';
import { diagramOf, editScrapPlay, fretsProblem, fretsText, parseFrets, playFacts, playLines, soundedText, standardShape, tapFret, tapString, withChord } from '../../src/core/scrapPlay';
import { newScrap, parseScrap, serializeScrap, songFromScrap } from '../../src/core/scraps';

const NOW = new Date(2026, 11, 18, 12);
const LATER = new Date(2026, 11, 18, 13);
const DROP_D = [2, 9, 2, 7, 11, 4];

describe('parseFrets', () => {
  it('reads six characters, with x for a string not played', () => {
    expect(parseFrets('x00230')).toEqual({ frets: [null, 0, 0, 2, 3, 0] });
    expect(parseFrets(' X00230 ')).toEqual({ frets: [null, 0, 0, 2, 3, 0] });
  });
  it('reads dashes or spaces for two-digit frets', () => {
    expect(parseFrets('x-9-11-11-9-x')).toEqual({ frets: [null, 9, 11, 11, 9, null] });
    expect(parseFrets('3 2 0 0 0 3')).toEqual({ frets: [3, 2, 0, 0, 0, 3] });
  });
  it('says nothing while blank and says why otherwise', () => {
    expect(parseFrets('  ')).toEqual({ problem: null });
    expect(parseFrets('x0023')).toEqual({ problem: expect.stringContaining('six strings') });
    expect(parseFrets('x0023q')).toEqual({ problem: expect.stringContaining('"q"') });
    expect(parseFrets('x-0-0-2-3-25')).toEqual({ problem: expect.stringContaining('"25"') });
  });
});

describe('fretsText', () => {
  it('round trips', () => {
    for (const t of ['x00230', '320003', 'x-9-11-11-9-x']) expect(fretsText((parseFrets(t) as { frets: (number | null)[] }).frets)).toBe(t);
  });
});

describe('fretsProblem and diagramOf', () => {
  it('needs a string played and frets within five', () => {
    expect(fretsProblem([null, null, null, null, null, null])).toMatch(/at least one/);
    expect(fretsProblem([null, 1, 0, 0, 0, 7])).toMatch(/7 apart/);
    expect(fretsProblem([null, 0, 0, 2, 3, 0])).toBeNull();
  });
  it('starts a shape at the nut unless a fret is past the fourth', () => {
    expect(diagramOf([null, 0, 0, 2, 3, 0]).baseFret).toBe(1);
    expect(diagramOf([null, 2, 4, 4, 3, 2]).baseFret).toBe(1);
    expect(diagramOf([null, 5, 7, 7, 6, 5]).baseFret).toBe(5);
  });
});

describe('soundedText', () => {
  it('names the notes in the tuning, with the capo on', () => {
    expect(soundedText([null, 0, 0, 2, 3, 0], DROP_D, 0)).toBe('A D A D E');
    expect(soundedText([0, 0, 0, 0, 0, 0], [4, 9, 2, 7, 11, 4], 2)).toBe('F# B E A C# F#');
  });
});

describe('standardShape', () => {
  it('finds the app’s own fingering', () => {
    expect(standardShape('G', 0, [4, 9, 2, 7, 11, 4])).toEqual({ frets: [3, 2, 0, 0, 0, 3] });
  });
  it('fingers the shape from the capo', () => {
    // A capo on 2 makes the written Bm the Am shape.
    expect(standardShape('Bm', 2, [4, 9, 2, 7, 11, 4])).toEqual({ frets: [null, 0, 2, 2, 1, 0] });
  });
  it('says why when there is none, or no name', () => {
    expect(standardShape('', 0, DROP_D)).toEqual({ problem: 'Name the chord first.' });
    expect(standardShape('Zzz', 0, DROP_D)).toEqual({ problem: expect.stringContaining('No standard shape for Zzz') });
  });
});

describe('tapping', () => {
  it('puts a finger on a fret and lifts it back to open', () => {
    const start = [null, null, null, null, null, null];
    const down = tapFret(start, 1, 2);
    expect(down[1]).toBe(2);
    expect(tapFret(down, 1, 2)[1]).toBe(0);
    expect(tapFret(down, 1, 3)[1]).toBe(3);
  });
  it('opens and mutes a string from above', () => {
    expect(tapString([null, 0, 3, null, null, null], 0)[0]).toBe(0);
    expect(tapString([null, 0, 3, null, null, null], 1)[1]).toBeNull();
    expect(tapString([null, 0, 3, null, null, null], 2)[2]).toBeNull();
  });
});

describe('a scrap with play details', () => {
  const base = newScrap('porch light', [], NOW);
  it('has none until set, and standard tuning and no capo are none', () => {
    const next = editScrapPlay(base, { tuning: [4, 9, 2, 7, 11, 4], capo: 0 }, LATER);
    expect('tuning' in next || 'capo' in next).toBe(false);
  });
  it('keeps what is set through the file', () => {
    const chords = withChord([], 0, { name: ' Dsus2 ', frets: [null, 0, 0, 2, 3, 0] });
    const set = editScrapPlay(base, { tuning: DROP_D, capo: 2, key: ' Bm ', bpm: 92, howTo: ' Fingerpicked ', chords }, LATER);
    expect(set).toMatchObject({ tuning: DROP_D, capo: 2, key: 'Bm', bpm: 92, howTo: 'Fingerpicked', chords: [{ name: 'Dsus2' }], updatedAt: LATER.toISOString() });
    expect(parseScrap(serializeScrap(set))).toEqual(set);
  });
  it('clears a field with null or blank', () => {
    const set = editScrapPlay(base, { key: 'Bm', howTo: 'x', chords: withChord([], 0, { name: 'D', frets: [null, null, 0, 2, 3, 2] }) }, LATER);
    const cleared = editScrapPlay(set, { key: null, howTo: ' ', chords: [] }, LATER);
    expect(cleared.key).toBeUndefined();
    expect(cleared.howTo).toBeUndefined();
    expect(cleared.chords).toBeUndefined();
  });
  it('drops what a hand-edited file got wrong', () => {
    const raw = { ...base, tuning: [1, 2], capo: 40, key: 7, bpm: 5000, chords: [{ name: 'D', frets: [1, 2] }, { name: '', frets: [0, 0, 0, 0, 0, 0] }, { name: 'Em', frets: [0, 2, 2, 0, 0, 0] }] };
    const read = parseScrap(JSON.stringify(raw));
    expect(read.tuning).toBeUndefined();
    expect(read.capo).toBe(11);
    expect(read.key).toBeUndefined();
    expect(read.bpm).toBeUndefined();
    expect(read.chords).toEqual([{ name: 'Em', frets: [0, 2, 2, 0, 0, 0] }]);
  });
  it('replaces a chord by place and adds past the end', () => {
    const one = withChord([], 0, { name: 'D', frets: [null, null, 0, 2, 3, 2] });
    expect(withChord(one, 0, { name: 'Dm', frets: [null, null, 0, 2, 3, 1] }).map((c) => c.name)).toEqual(['Dm']);
    expect(withChord(one, 5, { name: 'G', frets: [3, 2, 0, 0, 0, 3] }).map((c) => c.name)).toEqual(['D', 'G']);
  });
  it('says what is set, a fact a line', () => {
    const set = editScrapPlay(base, { tuning: DROP_D, capo: 2, key: 'Bm', bpm: 92, chords: withChord(withChord([], 0, { name: 'Dsus2', frets: [null, 0, 0, 2, 3, 0] }), 1, { name: 'Bm', frets: [null, 2, 4, 4, 3, 2] }) }, LATER);
    expect(playLines(set)).toEqual(['Drop D tuning', 'Capo 2', 'Key of Bm', '92 bpm', 'Dsus2, Bm']);
    expect(playFacts(set)).toEqual(['Drop D tuning', 'Capo 2', 'Key of Bm', '92 bpm']);
    expect(playLines(base)).toEqual([]);
  });
});

describe('songFromScrap', () => {
  it('carries the tuning, capo, key, tempo and note, for words or a recording', () => {
    const set = editScrapPlay(newScrap('porch light', [], NOW), { tuning: DROP_D, capo: 2, key: 'Bm', bpm: 92, howTo: 'Fingerpicked' }, LATER);
    const song = songFromScrap(set, 'Name', NOW);
    expect(song).toMatchObject({ tuning: DROP_D, capo: 2, key: 'Bm', bpm: 92, notes: 'Fingerpicked', lyrics: 'porch light' });
    const recorded = songFromScrap({ ...set, audio: 'a.m4a', duration: 5 }, 'Name', NOW);
    expect(recorded).toMatchObject({ tuning: DROP_D, capo: 2, key: 'Bm', bpm: 92, notes: 'Fingerpicked', title: 'porch light' });
  });
  it('leaves a plain scrap’s song as it was', () => {
    const song = songFromScrap(newScrap('porch light', [], NOW), 'Name', NOW);
    expect(song.tuning).toBeUndefined();
    expect(song.capo).toBeUndefined();
    expect(song.bpm).toBeNull();
    expect(song.notes).toBe('');
  });
});
