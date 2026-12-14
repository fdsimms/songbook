import { describe, expect, it } from 'vitest';
import { defaultSongColor, initialOf, isSongColorKey, mix, SONG_COLORS, songColorOf } from '../../src/core/songColor';

describe('defaultSongColor', () => {
  it('gives the same color for the same id every time', () => {
    expect(defaultSongColor('mabc123')).toBe(defaultSongColor('mabc123'));
  });

  it('spreads ids made a moment apart over several colors', () => {
    const ids = Array.from({ length: 30 }, (_, i) => `mj4k2x${i.toString(36)}`);
    expect(new Set(ids.map(defaultSongColor)).size).toBeGreaterThanOrEqual(6);
  });
});

describe('songColorOf', () => {
  it('uses the color picked for the song', () => {
    expect(songColorOf({ id: 'x', color: 'moss' }).key).toBe('moss');
  });

  it("falls back to the id's color when none was picked, or one no longer offered", () => {
    expect(songColorOf({ id: 'x' }).key).toBe(defaultSongColor('x'));
    expect(songColorOf({ id: 'x', color: 'chartreuse' }).key).toBe(defaultSongColor('x'));
  });
});

describe('the colors', () => {
  it('has ten, each with its own key', () => {
    expect(SONG_COLORS).toHaveLength(10);
    expect(new Set(SONG_COLORS.map((c) => c.key)).size).toBe(10);
    expect(isSongColorKey('ember')).toBe(true);
    expect(isSongColorKey('Ember')).toBe(false);
  });

  it('is dark enough for white text on every color', () => {
    // WCAG contrast of white on the color: at least 4.5 for text.
    const lum = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    for (const c of SONG_COLORS) expect(1.05 / (lum(c.light) + 0.05)).toBeGreaterThanOrEqual(4.5);
  });
});

describe('initialOf', () => {
  it('is the first letter of the title, capitalized, or a note for no title', () => {
    expect(initialOf('  kitchen light')).toBe('K');
    expect(initialOf('')).toBe('♪');
  });
});

describe('mix', () => {
  it('mixes two colors by the amount of the first', () => {
    expect(mix('#FFFFFF', '#000000', 1)).toBe('#FFFFFF');
    expect(mix('#FFFFFF', '#000000', 0)).toBe('#000000');
    expect(mix('#FF0000', '#0000FF', 0.5)).toBe('#800080');
  });

  it('refuses something that is not a color', () => {
    expect(() => mix('red', '#000000', 0.5)).toThrow();
  });
});
