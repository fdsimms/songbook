import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { fontFaces } from '../src/core/appearance';
import { SONG_COLORS } from '../src/core/songColor';
import type { SongSummary } from '../src/core/types';
import { shareSongsJson } from '../src/core/widget';

/**
 * The card the share sheet opens is Swift and keeps its own copy of the app's colors, its font's names and the shape of
 * the list of songs the app writes for it. A mismatch draws the wrong color, the phone's own font or no songs, with no
 * error.
 */
const swift = readFileSync('targets/share/ShareViewController.swift', 'utf8');
const plugin = readFileSync('plugins/withShareExtension.js', 'utf8');
const fonts = readFileSync('plugins/lib/extensionFont.js', 'utf8');
const theme = readFileSync('src/ui/theme.ts', 'utf8');

const themeColor = (start: string, name: string) => {
  const from = theme.indexOf(start);
  expect(from, start).toBeGreaterThan(-1);
  return new RegExp(`\\b${name}: '(#[0-9A-F]{6})'`).exec(theme.slice(from, theme.indexOf('\n};', from)))![1];
};
const light = (name: string) => themeColor('const light = {', name);
const dark = (name: string) => themeColor('const dark: typeof light = {', name);
/** The colors on the line that names `name`: dark, then light, for one that has both. */
const inSwift = (name: string) => [...(swift.split('\n').find((l) => l.includes(`static let ${name} =`)) ?? '').matchAll(/0x([0-9A-F]{6})/g)].map((m) => `#${m[1]}`);

describe("the share card's colors", () => {
  // What the card calls each, and the app's name for it.
  it.each([
    ['fill', 'fill'],
    ['ink', 'ink'],
    ['inkSoft', 'inkSoft'],
    ['accent', 'ink'],
    ['onAccent', 'bg'],
  ])("%s is the app's %s", (card, app) => {
    expect(inSwift(card)).toEqual([dark(app), light(app)]);
  });

  it("are the app's behind it: white, and a step up from the page in the dark", () => {
    expect(inSwift('paper')).toEqual([dark('surface'), light('bg')]);
  });

  it("are the app's on a block", () => {
    expect(inSwift('onTrack')).toEqual([light('onTrack')]);
    expect(SONG_COLORS.map((c) => c.dark)).toContain(inSwift('ember')[0]);
  });
});

describe("the share card's font", () => {
  const named = [...swift.matchAll(/"(FamiljenGrotesk-\w+)"/g)].map((m) => m[1]);

  it('is added to the extension for every face the card names', () => {
    expect(named).toHaveLength(2);
    const list = /const FONT_FILES = \[([^\]]*)\]/.exec(fonts)![1];
    for (const name of named) {
      const file = fontFaces().find((f) => f.name === name)?.file;
      expect(file, name).toBeDefined();
      expect(list).toContain(`'${file}'`);
      expect(existsSync(`assets/fonts/${file}`)).toBe(true);
    }
    expect(plugin).toContain('extensionFonts');
    expect(plugin).toContain('${fontsPlistEntry}');
  });
});

describe("the share card's songs", () => {
  it('are read from the fields the app writes', () => {
    const struct = /private struct OfferedSong: Decodable \{([\s\S]*?)\n {2}\}/.exec(swift)![1];
    const fields = [...struct.matchAll(/let (\w+): String\??/g)].map((m) => m[1]);
    const song = { id: 's1', title: 'Porch Light', color: 'plum', modifiedAt: '2026-12-01T10:00' } as unknown as SongSummary;
    const written = JSON.parse(shareSongsJson([song])) as { songs: Record<string, string>[] };
    expect(written.songs.map((s) => Object.keys(s).sort())).toEqual([fields.sort()]);
  });
});
