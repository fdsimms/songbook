import { describe, expect, it } from 'vitest';
import { howSaid, selectedWord } from '../../src/core/wordLookup';

describe('selectedWord', () => {
  const text = '[G]Leave the porch light [Em]on';
  it('is the one word a selection covers', () => {
    expect(selectedWord(text, text.indexOf('porch'), text.indexOf('porch') + 5)).toBe('porch');
    expect(selectedWord(text, text.indexOf('Leave') - 3, text.indexOf('Leave') + 5)).toBe('leave');
  });
  it('is null for nothing selected, several words or no word', () => {
    expect(selectedWord(text, 5, 5)).toBeNull();
    expect(selectedWord(text, text.indexOf('porch'), text.indexOf('light') + 5)).toBeNull();
    expect(selectedWord(text, 0, 3)).toBeNull();
  });
});

describe('howSaid', () => {
  it('counts syllables and names the stressed one', () => {
    expect(howSaid('tonight')).toBe('2 syllables, stressed on the second.');
    expect(howSaid('morning')).toBe('2 syllables, stressed on the first.');
    expect(howSaid('light')).toBe('1 syllable.');
  });
  it('guesses for a word it lacks', () => {
    expect(howSaid('blorptastic')).toMatch(/^About \d syllables\. Tinpan doesn't know/);
  });
  it('is null for no word', () => {
    expect(howSaid('')).toBeNull();
  });
});
