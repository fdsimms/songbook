import { describe, expect, it } from 'vitest';
import { addDraft, draftLyrics, transcriptLines, type HeardWord } from '../../src/core/transcript';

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
