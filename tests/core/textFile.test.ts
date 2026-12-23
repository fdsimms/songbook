import { describe, expect, it } from 'vitest';
import { decodeText } from '../../src/core/textFile';

const bytes = (...b: number[]) => new Uint8Array(b);

describe('decodeText', () => {
  it('reads UTF-8, with or without its mark', () => {
    const text = 'Café ♭ 日本 🎸\nLa';
    const utf8 = new TextEncoder().encode(text);
    expect(decodeText(utf8)).toBe(text);
    expect(decodeText(bytes(0xef, 0xbb, 0xbf, ...utf8))).toBe(text);
    expect(decodeText(bytes())).toBe('');
  });

  it('reads UTF-16 either way round', () => {
    expect(decodeText(bytes(0xff, 0xfe, 0x47, 0x00, 0x6d, 0x26))).toBe('G♭'.replace('♭', '\u266d'));
    expect(decodeText(bytes(0xfe, 0xff, 0x00, 0x47))).toBe('G');
  });

  it('reads the old Windows encoding, curly quotes included', () => {
    expect(decodeText(bytes(0x49, 0x92, 0x6c, 0x6c, 0x20, 0x63, 0x61, 0x66, 0xe9))).toBe('I’ll café');
  });

  it('refuses a file that is not text', () => {
    expect(() => decodeText(bytes(0x50, 0x4b, 0x03, 0x04, 0x00, 0x00))).toThrow('no text in it');
  });
});
