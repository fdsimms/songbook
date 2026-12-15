import { describe, expect, it } from 'vitest';
import { newSong, parseSong, serializeSong } from '../../src/core/song';
import { addDraft, draftLyrics, parseWords, transcriptLines, withTakeWords, wordsOnClip, WORDS_LEAST_PPS, type HeardWord } from '../../src/core/transcript';
import type { Take } from '../../src/core/types';

/** Words at a steady pace (0.3 s each with a 0.1 s gap), with `pauses` extra seconds before the word at each index. */
function words(text: string, pauses: Record<number, number> = {}): HeardWord[] {
  let t = 0;
  return text.split(' ').map((w, i) => {
    t += pauses[i] ?? 0;
    const word = { text: w, at: t, length: 0.3 };
    t += 0.4;
    return word;
  });
}

describe('transcriptLines', () => {
  it('starts a new line at a pause', () => {
    expect(transcriptLines(words('leave the porch light on for me', { 4: 1 }))).toEqual(['Leave the porch light', 'On for me']);
  });

  it('leaves a blank line at a long pause', () => {
    expect(transcriptLines(words('first verse here second verse now', { 3: 4 }))).toEqual(['First verse here', '', 'Second verse now']);
  });

  it('leaves a blank line at a long pause after a line a full stop ended', () => {
    expect(transcriptLines(words('first verse here. second verse now', { 3: 4 }))).toEqual(['First verse here.', '', 'Second verse now']);
  });

  it('ends a line at a full stop once it has a few words', () => {
    expect(transcriptLines(words('I came home. Oh. you were gone'))).toEqual(['I came home.', 'Oh. you were gone']);
  });

  it('breaks a long run of words', () => {
    const lines = transcriptLines(words('one two three four five six seven eight nine ten eleven twelve'));
    expect(lines).toEqual(['One two three four five six seven eight nine ten', 'Eleven twelve']);
  });

  it('is empty when nothing was heard', () => {
    expect(transcriptLines([])).toEqual([]);
    expect(transcriptLines([{ text: ' ', at: 0, length: 0.1 }])).toEqual([]);
  });
});

describe('adding the draft', () => {
  it('puts it under a heading naming the take, after the lyrics', () => {
    const draft = draftLyrics('Take 3', 'Line one\nLine two\n');
    expect(draft).toBe('[From Take 3]\nLine one\nLine two');
    expect(addDraft('[Verse]\nhello\n\n', draft)).toBe('[Verse]\nhello\n\n[From Take 3]\nLine one\nLine two\n');
    expect(addDraft('', draft)).toBe('[From Take 3]\nLine one\nLine two\n');
  });
});

const NOW = new Date(2026, 11, 15, 12);
const take = (extra: Partial<Take> = {}): Take => ({ id: 't1', file: 'audio/t1.m4a', name: 'Take 1', duration: 20, recordedAt: NOW.toISOString(), starred: false, note: '', ...extra });

describe('withTakeWords', () => {
  const song = { ...newSong('Song', NOW), takes: [take()] };

  it('keeps the words on the take, rounded, in time order, and reads them back from the file', () => {
    const heard: HeardWord[] = [
      { text: 'world', at: 1.23456, length: 0.4 },
      { text: 'hello', at: 0.5, length: 0.333333 },
    ];
    const next = withTakeWords(song, 't1', heard, NOW);
    expect(next.takes[0].words).toEqual([
      { text: 'hello', at: 0.5, length: 0.33 },
      { text: 'world', at: 1.23, length: 0.4 },
    ]);
    expect(parseSong(serializeSong(next)).takes[0].words).toEqual(next.takes[0].words);
  });

  it('replaces the words heard before', () => {
    const once = withTakeWords(song, 't1', [{ text: 'old', at: 1, length: 0.2 }], NOW);
    expect(withTakeWords(once, 't1', [{ text: 'new', at: 2, length: 0.2 }], NOW).takes[0].words).toEqual([{ text: 'new', at: 2, length: 0.2 }]);
  });

  it('changes nothing for a take that is gone, or when no word was heard', () => {
    expect(withTakeWords(song, 'gone', [{ text: 'hi', at: 1, length: 0.2 }], NOW)).toBe(song);
    expect(withTakeWords(song, 't1', [{ text: '  ', at: 1, length: 0.2 }], NOW)).toBe(song);
  });

  it('reads a take written before words were kept as having none', () => {
    expect(parseSong(serializeSong(song)).takes[0].words).toBeUndefined();
  });
});

describe('parseWords', () => {
  it('drops a word without text or a time', () => {
    expect(parseWords([{ text: 'ok', at: 1 }, { text: '', at: 2 }, { text: 'x' }, null, 'word'])).toEqual([{ text: 'ok', at: 1, length: 0 }]);
    expect(parseWords('nope')).toBeUndefined();
    expect(parseWords([])).toBeUndefined();
  });
});

describe('wordsOnClip', () => {
  const sung = take({ words: words('one two three four five six') });

  it('places the words the clip plays, from its trimmed start', () => {
    // Words at 0, 0.4, 0.8 ... ; the clip plays 0.4 to 1.6 of the take.
    expect(wordsOnClip(sung, { offset: 0.4, length: 1.2 }, 100, 1)).toEqual([
      { text: 'two', x: 0 },
      { text: 'three', x: 40 },
      { text: 'four', x: 80 },
    ]);
  });

  it('leaves out a word that would run into the one before', () => {
    // At 6 px a letter, "one" and its space end at 24 px, past "two" at 40 * 0.5 = 20 px.
    const placed = wordsOnClip(sung, { offset: 0, length: 20 }, 50, 6);
    expect(placed.map((w) => w.text)).toEqual(['one', 'three', 'five']);
  });

  it('shows nothing zoomed out, or for a take never written down', () => {
    expect(wordsOnClip(sung, { offset: 0, length: 20 }, WORDS_LEAST_PPS - 1, 1)).toEqual([]);
    expect(wordsOnClip(take(), { offset: 0, length: 20 }, 100, 1)).toEqual([]);
    expect(wordsOnClip(undefined, { offset: 0, length: 20 }, 100, 1)).toEqual([]);
  });
});
