import { describe, expect, it } from 'vitest';
import { placeChordAt } from '../../src/core/chordDrop';

describe('placeChordAt', () => {
  it('puts a chord before the word at that offset', () => {
    expect(placeChordAt('Hello there', 0, 6, 'C')).toBe('Hello [C]there');
    expect(placeChordAt('Hello there', 0, 0, 'G')).toBe('[G]Hello there');
  });

  it('counts only the words, not the chords already in the line', () => {
    expect(placeChordAt('[G]Hello there friend', 0, 12, 'D')).toBe('[G]Hello there [D]friend');
  });

  it('replaces the chord already standing on that word', () => {
    expect(placeChordAt('[G]Hello there', 0, 0, 'Em')).toBe('[Em]Hello there');
    expect(placeChordAt('Hello [C]there', 0, 6, 'Am')).toBe('Hello [Am]there');
  });

  it('lands inside a word where a chord already splits it', () => {
    expect(placeChordAt('Hel[C]lo', 0, 3, 'G')).toBe('Hel[G]lo');
    expect(placeChordAt('Hel[C]lo', 0, 1, 'G')).toBe('H[G]el[C]lo');
  });

  it('leaves a section heading in the text alone', () => {
    expect(placeChordAt('[Chorus] is here', 0, 9, 'G')).toBe('[Chorus] [G]is here');
  });

  it('changes only the line it is told to', () => {
    expect(placeChordAt('One\nTwo\nThree', 1, 0, 'G')).toBe('One\n[G]Two\nThree');
  });

  it('does nothing when the line or offset is not there', () => {
    expect(placeChordAt('One', 3, 0, 'G')).toBe('One');
    expect(placeChordAt('One', 0, 9, 'G')).toBe('One');
    expect(placeChordAt('One', 0, -1, 'G')).toBe('One');
  });
});
