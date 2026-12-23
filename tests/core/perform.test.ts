import { describe, expect, it } from 'vitest';
import { carriedScroll, DEFAULT_PERFORM_SIZE, fitScroll, nudgeScroll, nudgeSize, pageTurn, PERFORM_SIZES, playedFacts, pointsASecond, SCROLL_SPEEDS, scrollLabel, setScrollSpeed, speedOfPoints, TURN_GUARD_MS } from '../../src/core/perform';
import { editSong, newSong, parseSong, serializeSong } from '../../src/core/song';

describe('nudgeSize', () => {
  it('steps through the sizes and stops at either end', () => {
    expect(nudgeSize(1.4, 1)).toBe(1.7);
    expect(nudgeSize(1.4, -1)).toBe(1.2);
    expect(nudgeSize(PERFORM_SIZES[0], -1)).toBe(PERFORM_SIZES[0]);
    expect(nudgeSize(9, 1)).toBe(PERFORM_SIZES[PERFORM_SIZES.length - 1]);
  });
});

describe('nudgeScroll', () => {
  it('steps from off up to the fastest and back', () => {
    expect(nudgeScroll(0, 1)).toBe(SCROLL_SPEEDS[1]);
    expect(nudgeScroll(SCROLL_SPEEDS[1], -1)).toBe(0);
    expect(nudgeScroll(0, -1)).toBe(0);
    expect(nudgeScroll(60, 1)).toBe(60);
  });

  it('goes to the next step from a fitted speed between two', () => {
    expect(nudgeScroll(12.3, 1)).toBe(15);
    expect(nudgeScroll(12.3, -1)).toBe(10);
  });
});

describe('scrollLabel', () => {
  it('says off, or the nearest step', () => {
    expect(scrollLabel(0)).toBe('Off');
    expect(scrollLabel(6)).toBe('1 of 8');
    expect(scrollLabel(14)).toBe('3 of 8');
  });
});

describe('fitScroll', () => {
  it('gets to the end as the song does', () => {
    expect(fitScroll(2000, 800, 240)).toBe(5);
    expect(fitScroll(2000, 800, 240, 20)).toBeCloseTo(1200 / 220);
  });

  it('is nothing when it all fits or there is no length', () => {
    expect(fitScroll(700, 800, 240)).toBeNull();
    expect(fitScroll(2000, 800, 0)).toBeNull();
    expect(fitScroll(2000, 800, 10, 20)).toBeNull();
  });
});

describe('carriedScroll', () => {
  it('keeps the speed set on the song before, fitted ones too', () => {
    expect(carriedScroll('15')).toBe(15);
    expect(carriedScroll('12.5')).toBe(12.5);
  });
  it('is off for nothing carried or anything that is not a speed', () => {
    for (const raw of [undefined, '', 'fast', '-3', 'NaN', 'Infinity']) expect(carriedScroll(raw), String(raw)).toBe(0);
    expect(carriedScroll('100000')).toBe(SCROLL_SPEEDS[SCROLL_SPEEDS.length - 1] * 4);
  });
});

describe("a song's own scroll speed", () => {
  const song = newSong('Porch Light', new Date(2026, 11, 23, 12));

  it('is kept with the song, and is not an edit to it', () => {
    const set = setScrollSpeed(song, 15.004);
    expect(set.scrollSpeed).toBe(15);
    expect(set.updatedAt).toBe(song.updatedAt);
    expect(parseSong(serializeSong(set)).scrollSpeed).toBe(15);
    expect(setScrollSpeed(set, 15)).toBe(set);
    expect(setScrollSpeed(set, 0).scrollSpeed).toBe(0);
    expect(parseSong(JSON.stringify({ ...song, scrollSpeed: 'fast' }))).not.toHaveProperty('scrollSpeed');
  });

  it('moves the same lines whatever size they are', () => {
    expect(pointsASecond(15, DEFAULT_PERFORM_SIZE)).toBeCloseTo(15);
    expect(pointsASecond(14, 2.8)).toBeCloseTo(28);
    expect(speedOfPoints(pointsASecond(21, 2), 2)).toBeCloseTo(21);
  });
});

describe('pageTurn', () => {
  // 1000 points of words with 100 of blank room under them, in a 400 point view.
  const at = (offset: number, since = 5000) => ({ offset, view: 400, content: 1000, blank: 100, since });

  it('goes most of a screen at a time and stops at the ends', () => {
    expect(pageTurn(at(0), 1)).toBe(320);
    expect(pageTurn(at(320), 1)).toBe(600);
    expect(pageTurn(at(100), -1)).toBe(0);
  });

  it('goes to the next song once the last line shows, and to the one before from the top', () => {
    expect(pageTurn(at(500), 1)).toBe('next');
    expect(pageTurn(at(600), 1)).toBe('next');
    expect(pageTurn(at(0), -1)).toBe('previous');
    expect(pageTurn({ offset: 0, view: 900, content: 500, blank: 100, since: 5000 }, 1)).toBe('next');
  });

  it('takes a held pedal as one press', () => {
    expect(pageTurn(at(600, TURN_GUARD_MS - 1), 1)).toBeNull();
    expect(pageTurn(at(0, 50), -1)).toBeNull();
    expect(pageTurn(at(320, 50), 1)).toBe(600);
  });
});

describe('playedFacts', () => {
  const song = editSong(newSong('Porch Light', new Date(2026, 11, 23, 12)), { key: 'G', capo: 2, bpm: 92, kind: 'cover', artist: 'Someone' }, new Date(2026, 11, 23, 13));

  it('says what the song is played in', () => {
    expect(playedFacts(song, {}).map((f) => f.text)).toEqual(['Key of G', 'Capo 2', '92 BPM']);
    expect(playedFacts(song, {}).some((f) => f.changed)).toBe(false);
  });

  it('marks what the setlist changes, a capo taken off included', () => {
    expect(playedFacts(song, { key: 'A', capo: 0 })).toEqual([
      { text: 'Key of A', changed: true },
      { text: 'No capo', changed: true },
      { text: '92 BPM', changed: false },
    ]);
  });
});
