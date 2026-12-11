import { describe, expect, it } from 'vitest';
import {
  APP_FONTS,
  DEFAULT_APPEARANCE,
  fontFaces,
  launchFont,
  lyricsFontOf,
  normalizeFontWeight,
  parseAppearance,
  resolveFontFace,
  textScale,
  togglePoolFont,
} from '../../src/core/appearance';

describe('parseAppearance', () => {
  it('gives the defaults for nothing', () => {
    expect(parseAppearance({})).toEqual(DEFAULT_APPEARANCE);
    expect(DEFAULT_APPEARANCE.font).toBe('familjen');
  });

  it('keeps what was chosen', () => {
    const a = parseAppearance({ theme: 'dark', font: 'inter', randomFont: true, fontPool: ['lora', 'inter'], lyricsFont: 'courier', textSize: 'larger' });
    // The pool comes back in the list's order.
    expect(a).toEqual({ theme: 'dark', font: 'inter', randomFont: true, fontPool: ['inter', 'lora'], lyricsFont: 'courier', textSize: 'larger' });
  });

  it('drops what is no longer offered, and never leaves the pool empty', () => {
    const a = parseAppearance({ theme: 'sepia', font: 'comic', fontPool: ['comic'], lyricsFont: 'wingdings', textSize: 'huge' });
    expect(a).toEqual(DEFAULT_APPEARANCE);
  });

  it('keeps a lyrics-only font out of the app font and the pool', () => {
    const a = parseAppearance({ font: 'caveat', fontPool: ['caveat', 'inter'] });
    expect(a.font).toBe('familjen');
    expect(a.fontPool).toEqual(['inter']);
    expect(APP_FONTS.some((f) => f.id === 'caveat')).toBe(false);
  });
});

describe('launchFont', () => {
  it('is the chosen font when random is off', () => {
    expect(launchFont({ font: 'lora', randomFont: false, fontPool: ['inter', 'space'] }, () => 0.9)).toBe('lora');
  });

  it('picks from the pool when random is on', () => {
    const s = { font: 'lora' as const, randomFont: true, fontPool: ['inter' as const, 'space' as const] };
    expect(launchFont(s, () => 0)).toBe('inter');
    expect(launchFont(s, () => 0.99)).toBe('space');
  });
});

describe('togglePoolFont', () => {
  it('adds in the list order and removes', () => {
    expect(togglePoolFont(['lora'], 'inter')).toEqual(['inter', 'lora']);
    expect(togglePoolFont(['inter', 'lora'], 'inter')).toEqual(['lora']);
  });

  it("won't remove the last one", () => {
    expect(togglePoolFont(['lora'], 'lora')).toEqual(['lora']);
  });
});

describe('lyricsFontOf', () => {
  it("is the app's font unless the lyrics have their own", () => {
    expect(lyricsFontOf({ lyricsFont: 'app' }, 'space')).toBe('space');
    expect(lyricsFontOf({ lyricsFont: 'caveat' }, 'space')).toBe('caveat');
  });
});

describe('resolveFontFace', () => {
  it('names the face for the weight', () => {
    expect(resolveFontFace('familjen', undefined)).toBe('FamiljenGrotesk-Regular');
    expect(resolveFontFace('familjen', '500')).toBe('FamiljenGrotesk-Regular');
    expect(resolveFontFace('inter', '600')).toBe('Inter-SemiBold');
    expect(resolveFontFace('serif', 'bold')).toBe('SourceSerif4-Bold');
  });

  it("uses the nearest heavier face when the family hasn't the weight", () => {
    expect(resolveFontFace('courier', '600')).toBe('CourierPrime-Bold');
  });

  it('is nothing for the system font', () => {
    expect(resolveFontFace('system', '700')).toBeUndefined();
  });
});

describe('normalizeFontWeight', () => {
  it('snaps onto regular, semibold and bold', () => {
    expect([undefined, 'normal', '300', '500', '600', 650, 'bold', '900'].map(normalizeFontWeight)).toEqual([400, 400, 400, 400, 600, 600, 700, 700]);
  });
});

describe('fontFaces', () => {
  it('lists a file for every face a font can resolve to', () => {
    const names = new Set(fontFaces().map((f) => f.name));
    for (const f of ['familjen', 'inter', 'nunito', 'manrope', 'space', 'serif', 'lora', 'caveat', 'courier'] as const) {
      for (const w of ['400', '600', '700']) expect(names.has(resolveFontFace(f, w)!)).toBe(true);
    }
    expect(fontFaces()).toContainEqual({ name: 'CourierPrime-Bold', file: 'CourierPrime_700Bold.ttf' });
  });
});

describe('textScale', () => {
  it('grows by step', () => {
    expect(['default', 'large', 'larger', 'largest'].map((s) => textScale(s as never))).toEqual([1, 1.15, 1.3, 1.5]);
  });
});
