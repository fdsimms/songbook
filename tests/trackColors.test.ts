import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SONG_COLORS } from '../src/core/songColor';

/**
 * A track's color can't be mistaken for what a knob does: yellow is left and right, light blue the song reverb and
 * green the song echo, on every track. Read from the source, since src/ui/theme.ts can't load here.
 */
const theme = readFileSync('src/ui/theme.ts', 'utf8');
const between = (start: string, end: string) => {
  const from = theme.indexOf(start);
  expect(from, start).toBeGreaterThan(-1);
  return theme.slice(from, theme.indexOf(end, from));
};
const named = (text: string, name: string) => new RegExp(`\\b${name}: '(#[0-9A-F]{6})'`).exec(text)![1];
const list = (text: string, name: string) => [...new RegExp(`\\b${name}: \\[([^\\]]*)\\]`).exec(text)![1].matchAll(/#[0-9A-F]{6}/g)].map((m) => m[0]);

const light = between('const light = {', '\n};');
const dark = between('const dark: typeof light = {', '\n};');
const tracks = between('export const trackColors = {', '\n};');
const block = list(tracks, 'block');
const onTrack = named(light, 'onTrack');
const knobs = (palette: string) => ['pan', 'reverb', 'echo'].map((k) => [k, named(palette, k)] as const);

const linear = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
const luminance = (hex: string) => {
  const [r, g, b] = linear(hex);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
/** How far apart two colors look, in OKLab times 100: under about 10 they read as versions of one color. */
const apart = (a: string, b: string) => {
  const lab = (hex: string) => {
    const [r, g, bl] = linear(hex);
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * bl);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * bl);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * bl);
    return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
  };
  const [x, y] = [lab(a), lab(b)];
  return 100 * Math.hypot(...x.map((v, i) => v - y[i]));
};

describe('track colors', () => {
  it('are as many as lines as they are as blocks', () => {
    expect(list(between('line: {', '},'), 'light')).toHaveLength(block.length);
    expect(list(between('line: {', '},'), 'dark')).toHaveLength(block.length);
  });

  it('carry dark ink that can be read', () => {
    for (const color of [...block, named(light, 'group')]) expect(contrast(onTrack, color), color).toBeGreaterThanOrEqual(4.5);
    expect(named(dark, 'onTrack')).toBe(onTrack);
  });

  it('carry white text as buttons in a light screen, and read as text on it', () => {
    for (const color of list(between('line: {', '},'), 'light')) expect(contrast(color, '#FFFFFF'), color).toBeGreaterThanOrEqual(4.5);
  });

  it("can be read on a song's tile and card too, which use its bright color", () => {
    for (const c of SONG_COLORS) expect(contrast(onTrack, c.dark), c.name).toBeGreaterThanOrEqual(4.5);
  });

  it('look different on tracks next to each other', () => {
    block.forEach((color, i) => expect(apart(color, block[(i + 1) % block.length]), `${i} and the next`).toBeGreaterThan(18));
  });

  it('are never the yellow, light blue or green of a knob', () => {
    for (const [name, knob] of knobs(dark)) for (const color of block) expect(apart(knob, color), `${name} and ${color}`).toBeGreaterThan(14);
  });

  it('show as thin marks on the page', () => {
    for (const color of list(between('line: {', '},'), 'light')) for (const on of ['bg', 'surface', 'fill']) expect(contrast(color, named(light, on)), `${color} on ${on}`).toBeGreaterThanOrEqual(3);
    for (const color of list(between('line: {', '},'), 'dark')) for (const on of ['bg', 'surface', 'fill']) expect(contrast(color, named(dark, on)), `${color} on ${on}`).toBeGreaterThanOrEqual(3);
  });
});

describe('number colors', () => {
  const numbers = between('export const numberColors = {', '\n};');
  const steps = list(numbers, 'block');

  it('are seven, that carry dark ink and look different next to each other, 7 and the 1 above it too', () => {
    expect(steps).toHaveLength(7);
    for (const color of steps) expect(contrast(onTrack, color), color).toBeGreaterThanOrEqual(4.5);
    steps.forEach((color, i) => expect(apart(color, steps[(i + 1) % 7]), `${i + 1} and the next`).toBeGreaterThan(17));
  });

  it('are never the yellow, light blue or green of a knob', () => {
    for (const [name, knob] of knobs(dark)) for (const color of steps) expect(apart(knob, color), `${name} and ${color}`).toBeGreaterThan(10);
  });

  it.each([['light', light], ['dark', dark]] as const)("show as a flat's outline in %s", (mode, palette) => {
    expect(list(numbers, mode)).toHaveLength(7);
    for (const color of list(numbers, mode)) for (const on of ['bg', 'surface']) expect(contrast(color, named(palette, on)), `${color} on ${on}`).toBeGreaterThanOrEqual(3);
  });
});

describe('knob colors', () => {
  it.each([['light', light], ['dark', dark]] as const)('show on a mixer strip and are far apart in %s', (_name, palette) => {
    const colors = knobs(palette);
    for (const [name, color] of colors) for (const on of ['bg', 'surface', 'fill']) expect(contrast(color, named(palette, on)), `${name} on ${on}`).toBeGreaterThanOrEqual(3);
    for (const [a, x] of colors) for (const [b, y] of colors) if (a !== b) expect(apart(x, y), `${a} and ${b}`).toBeGreaterThan(10);
  });
});

describe('section colors', () => {
  it('carry the same dark ink', () => {
    const sections = [...between('export const sectionColors = [', '];').matchAll(/#[0-9A-F]{6}/g)].map((m) => m[0]);
    for (const color of sections) expect(contrast(onTrack, color), color).toBeGreaterThanOrEqual(7);
  });
});
