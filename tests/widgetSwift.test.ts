import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { fontFaces } from '../src/core/appearance';
import { mix, SONG_COLORS } from '../src/core/songColor';
import type { SongSummary } from '../src/core/types';
import { widgetJson, widgetWave } from '../src/core/widget';

/**
 * The Recent songs widget is Swift and keeps its own copy of the app's colors, its font's names and the shape of the
 * file the app writes for it. A mismatch draws the wrong color, the phone's own font or no songs, with no error.
 */
const swift = readFileSync('targets/widget/RecentSongs.swift', 'utf8');
const plugin = readFileSync('plugins/withWidgetExtension.js', 'utf8');
const fonts = readFileSync('plugins/lib/extensionFont.js', 'utf8');
const theme = readFileSync('src/ui/theme.ts', 'utf8');

const themeColor = (start: string, name: string) => {
  const from = theme.indexOf(start);
  expect(from, start).toBeGreaterThan(-1);
  return new RegExp(`\\b${name}: '(#[0-9A-F]{6})'`).exec(theme.slice(from, theme.indexOf('\n};', from)))![1];
};
const light = (name: string) => themeColor('const light = {', name);
const dark = (name: string) => themeColor('const dark: typeof light = {', name);
/** The colors on the line of the Swift palette that names `name`: dark, then light, for one that has both. */
const inSwift = (name: string) => [...(swift.split('\n').find((l) => new RegExp(`static (let|func) ${name}\\b`).test(l)) ?? '').matchAll(/0x([0-9A-F]{6})/g)].map((m) => `#${m[1]}`);

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

describe("the widget's colors", () => {
  it.each(['bg', 'ink', 'inkSoft', 'record'])("%s is the app's", (name) => {
    expect(inSwift(name)).toEqual([dark(name), light(name)]);
  });

  it("are the app's on a song's block", () => {
    expect(inSwift('onTrack')).toEqual([light('onTrack')]);
    expect(inSwift('recordOnTrack')).toEqual([dark('record')]);
    expect(SONG_COLORS.map((c) => c.dark)).toContain(inSwift('ember')[0]);
  });

  it("can be read under a song's title", () => {
    const strength = Number(/foregroundStyle\(onBlock\.opacity\(([0-9.]+)\)\)/.exec(swift)?.[1]);
    expect(strength).toBeGreaterThan(0);
    for (const { dark: block } of SONG_COLORS) {
      const [hi, lo] = [luminance(block), luminance(mix(light('onTrack'), block, strength))];
      expect((hi + 0.05) / (lo + 0.05), block).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe("the widget's font", () => {
  const named = [...swift.matchAll(/\.custom\("([^"]+)"/g)].map((m) => m[1]);

  it('is added to the widget for every face the widget names', () => {
    expect(named.length).toBeGreaterThan(0);
    const list = /const FONT_FILES = \[([^\]]*)\]/.exec(fonts)![1];
    expect(plugin).toContain('extensionFonts');
    expect(plugin).toContain('${fontsPlistEntry}');
    for (const name of named) {
      const file = fontFaces().find((f) => f.name === name)?.file;
      expect(file, name).toBeDefined();
      expect(list).toContain(`'${file}'`);
      expect(existsSync(`assets/fonts/${file}`)).toBe(true);
    }
  });
});

describe("the widget's file", () => {
  /** The stored properties of a Swift struct, and whether each may be missing. */
  const fields = (name: string) => {
    const from = swift.indexOf(`struct ${name}:`);
    return [...swift.slice(from, swift.indexOf('\n}', from)).matchAll(/^ {2}let (\w+): (.+)$/gm)].map((m) => m[1]);
  };
  const song = { id: '1', title: 'A', status: 'idea', color: 'ember', kind: 'original', artist: '', instrumental: false, latestTake: null, mix: null, takeCount: 0, trackCount: 0, updatedAt: '2026-12-01T10:00', firstLine: 'B', lyricLines: [], tags: [] } satisfies SongSummary;
  const written = JSON.parse(widgetJson([song], widgetWave([0.2, 0.9, 0.4]))) as { songs: object[]; wave: object };

  it('has every field the widget reads', () => {
    expect(fields('RecentSong').sort()).toEqual(Object.keys(written.songs[0]).sort());
    expect(fields('RecentWave').sort()).toEqual(Object.keys(written.wave).sort());
    for (const field of fields('RecentFile')) expect(written).toHaveProperty(field);
  });
});
