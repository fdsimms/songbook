import { describe, expect, it } from 'vitest';
import { editSong, newSong, parseSong } from '../../src/core/song';
import { myTime, parseStreamReference, theirTime } from '../../src/core/streamReference';

const ref = { id: '123', title: 'Harbor Lights', artist: 'Someone', mineAt: 30, theirsAt: 48 };

describe('lining up with an Apple Music reference', () => {
  it('maps the marked moment onto the other', () => {
    expect(theirTime(ref, 30)).toBe(48);
    expect(myTime(ref, 48)).toBe(30);
  });
  it('keeps the offset on either side of it', () => {
    expect(theirTime(ref, 40)).toBe(58);
    expect(myTime(ref, 40)).toBe(22);
  });
  it('never goes before the start of either', () => {
    expect(theirTime({ mineAt: 20, theirsAt: 5 }, 3)).toBe(0);
    expect(myTime(ref, 2)).toBe(0);
  });
});

describe('parseStreamReference', () => {
  it('reads one back', () => {
    expect(parseStreamReference(ref)).toEqual(ref);
  });
  it('starts both at 0 when the places are missing or unusable', () => {
    expect(parseStreamReference({ id: '1', title: 'A', mineAt: -4, theirsAt: 'x' })).toMatchObject({ mineAt: 0, theirsAt: 0 });
  });
  it('is nothing without an id or a title', () => {
    expect(parseStreamReference({ title: 'A' })).toBeUndefined();
    expect(parseStreamReference(null)).toBeUndefined();
  });
});

describe('on a song', () => {
  const now = new Date('2026-01-02T03:04:05Z');
  it('survives a save and a read, and removing it leaves no field', () => {
    const song = editSong(newSong('Test', now), { streamReference: ref }, now);
    expect(parseSong(JSON.stringify(song)).streamReference).toEqual(ref);
    expect('streamReference' in editSong(song, { streamReference: undefined }, now)).toBe(false);
  });
});
