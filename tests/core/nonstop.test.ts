import { describe, expect, it } from 'vitest';
import { linesWritten, onlyAdded, secondsLeft } from '../../src/core/nonstop';

describe('onlyAdded', () => {
  it('takes what is typed, at the end or in the middle', () => {
    expect(onlyAdded('', 'I')).toBe('I');
    expect(onlyAdded('I went', 'I went\n')).toBe('I went\n');
    expect(onlyAdded('I home', 'I went home')).toBe('I went home');
  });

  it('refuses anything taken out', () => {
    expect(onlyAdded('I went', 'I wen')).toBe('I went');
    expect(onlyAdded('I went home', '')).toBe('I went home');
    expect(onlyAdded('I went home', 'I home')).toBe('I went home');
  });

  it('refuses writing over words, even with as many letters or more', () => {
    expect(onlyAdded('I went home', 'X went home')).toBe('I went home');
    expect(onlyAdded('I went home', 'something else entirely')).toBe('I went home');
  });

  it('lets the keyboard put right the word being written', () => {
    expect(onlyAdded('I went teh', 'I went the ')).toBe('I went the ');
    expect(onlyAdded('dont', "don't ")).toBe("don't ");
    expect(onlyAdded('I went home', 'I went by')).toBe('I went home');
  });
});

describe('the timer', () => {
  it('counts whole seconds down to nothing', () => {
    expect(secondsLeft(180_000, 0)).toBe(180);
    expect(secondsLeft(180_000, 179_001)).toBe(1);
    expect(secondsLeft(180_000, 200_000)).toBe(0);
  });

  it('gives back the lines written, each once', () => {
    expect(linesWritten(' One \n\nTwo\nOne\n')).toEqual(['One', 'Two']);
  });
});
