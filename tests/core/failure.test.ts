import { describe, expect, it } from 'vitest';
import { errorDetail, failureText } from '../../src/core/failure';

describe('errorDetail', () => {
  it("cuts an Expo native error down to its last cause", () => {
    const e = new Error("Calling the 'mix' function has failed\n→ Caused by: The mix couldn't be made.");
    expect(errorDetail(e)).toBe("The mix couldn't be made.");
  });

  it('keeps only the innermost cause of a chain', () => {
    const e = new Error("Calling the 'write' function has failed\n→ Caused by: Couldn't write a/b\n→ Caused by: The disk is full.");
    expect(errorDetail(e)).toBe('The disk is full.');
  });

  it('puts the text on one line and ends it with a period', () => {
    expect(errorDetail(new Error('  no such\nfile  '))).toBe('no such file.');
    expect(errorDetail(new Error('Try again in a moment!'))).toBe('Try again in a moment!');
  });

  it('reads strings and other thrown values, and says nothing for none', () => {
    expect(errorDetail('Out of space')).toBe('Out of space.');
    expect(errorDetail(42)).toBe('42.');
    expect(errorDetail(undefined)).toBe('');
    expect(errorDetail(null)).toBe('');
    expect(errorDetail(new Error(''))).toBe('');
  });
});

describe('failureText', () => {
  it('says what failed, then the reason', () => {
    const e = new Error("Calling the 'record' function has failed\n→ Caused by: No microphone is available.");
    expect(failureText("Couldn't start recording.", e)).toBe("Couldn't start recording. No microphone is available.");
  });

  it('is only what failed when the error has no text', () => {
    expect(failureText("Couldn't make the song.", new Error(''))).toBe("Couldn't make the song.");
    expect(failureText("Couldn't make the song.", undefined)).toBe("Couldn't make the song.");
  });
});
