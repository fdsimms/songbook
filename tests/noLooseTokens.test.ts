/// <reference types="node" />
/**
 * Corners, text sizes and small gaps come from the scales in src/ui/theme.ts (`radius`, `size`, `space`), never a number
 * written in a screen. Corners that are nearly the same (5 here, 6 there) and gaps of "8 + 2" are what make a screen look
 * slightly off without anyone being able to say why. A circle or a capsule is `radius.pill`, which is drawn as half the
 * view's own size; a value worked out from a size (`DOT / 2`) is fine, as is an offset past another element (`space.sm + 48`).
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '..');
const SCANNED = ['src/ui', 'src/app'].map((d) => join(ROOT, d));
const LOOSE = [
  /\bborderRadius: ?\(?\d/,
  /\bfontSize: ?\(?\d/,
  // A token nudged by a point or two; a two-digit offset is a layout's arithmetic, not a gap.
  /\bspace\.[a-z]+ ?[+-] ?\d(?![\d.])/,
];
const loose = (line: string) => LOOSE.some((r) => r.test(line));

const sources = (dir: string) =>
  readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((f) => /\.tsx?$/.test(f) && !f.endsWith('theme.ts'))
    .map((f) => join(dir, f));

describe('design tokens in screens', () => {
  const files = SCANNED.flatMap(sources);

  it('scans the screens', () => {
    expect(files.some((f) => f.endsWith('kit.tsx'))).toBe(true);
    expect(files.some((f) => f.endsWith('LayersPane.tsx'))).toBe(true);
  });

  it('matches what it is meant to catch', () => {
    expect(loose('style={{ borderRadius: 6 }}')).toBe(true);
    expect(loose('borderRadius: 1.5,')).toBe(true);
    expect(loose('<Text style={{ fontSize: 11 }}>')).toBe(true);
    expect(loose('gap: space.xs + 2,')).toBe(true);
    expect(loose('paddingLeft: space.sm - 3,')).toBe(true);
    expect(loose('borderRadius: radius.pill,')).toBe(false);
    expect(loose('borderRadius: DOT / 2,')).toBe(false);
    expect(loose('fontSize: size.small * scale,')).toBe(false);
    expect(loose('top: insets.top + space.sm + 48,')).toBe(false);
    expect(loose('paddingLeft: space.sm - PLAYING_EDGE,')).toBe(false);
  });

  it('finds no corner, text size or nudged gap written as a number', () => {
    const hits = files.flatMap((f) =>
      readFileSync(f, 'utf8')
        .split('\n')
        .flatMap((line, i) => (loose(line) ? [`${relative(ROOT, f)}:${i + 1}`] : [])),
    );
    expect(hits).toEqual([]);
  });
});
