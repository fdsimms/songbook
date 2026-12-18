/// <reference types="node" />
/**
 * Corners, text sizes, gaps, line widths, letter spacing, shadows and a pressed or unavailable control's fade come from the
 * scales in src/ui/theme.ts (`radius`, `size`, `space`, `stroke`, `tracking`, `shadow`, `dim`), never a number or a token nudged by a point written in a screen.
 * Corners that are nearly the same (5 here, 6 there) and gaps of "8 + 2" are what make a screen look slightly off
 * without anyone being able to say why. A circle or a capsule is `radius.pill`, which is drawn as half the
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
  // A size picked by a condition: each side is a token too.
  /\bfontSize: [^,}]*\? ?\(?\d/,
  // A token nudged by a point or two; a two-digit offset is a layout's arithmetic, not a gap.
  /\b(space|size|radius)\.[a-z]+ ?[+-] ?\d(?![\d.])/,
  // A gap, padding or margin under 20 written as a number: 1 (a hairline's nudge) and 0 are fine.
  /\b(gap|rowGap|columnGap|padding[A-Za-z]*|margin[A-Za-z]*): ?-?([2-9]|1\d)(?![\d.])/,
  /\bborder[A-Za-z]*Width: ?(1\.5|[2-9])\b/,
  // A width picked by a condition: each side is `stroke` too.
  /\bborder[A-Za-z]*Width: [^,}]*[?:] ?(1\.5|[2-9])\b/,
  /\bletterSpacing: ?-?\d/,
  /\bshadowColor:/,
  // A control's pressed or unavailable look is `dim`, so every button fades the same amount.
  /\b(pressed|disabled|off|running)( &&[^?:]{0,20})? \? ?0\.\d+ ?:/,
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
    expect(loose('fontSize: size.small + 1,')).toBe(true);
    expect(loose('borderRadius: radius.sm - 2,')).toBe(true);
    expect(loose('fontSize: big ? 22 : 18,')).toBe(true);
    expect(loose('gap: 2,')).toBe(true);
    expect(loose('paddingHorizontal: 6,')).toBe(true);
    expect(loose('marginTop: -5,')).toBe(true);
    expect(loose('borderWidth: 1.5,')).toBe(true);
    expect(loose('borderWidth: 2,')).toBe(true);
    expect(loose('borderWidth: selected ? 2 : 1,')).toBe(true);
    expect(loose('borderWidth: over ? stroke.ring : 1.5,')).toBe(true);
    expect(loose('borderWidth: selected ? stroke.ring : 0,')).toBe(false);
    expect(loose('letterSpacing: -0.5,')).toBe(true);
    expect(loose("shadowColor: '#000',")).toBe(true);
    expect(loose('opacity: pressed ? 0.6 : 1,')).toBe(true);
    expect(loose('opacity: disabled && !row.playing ? 0.5 : 1,')).toBe(true);
    expect(loose('opacity: pressed ? dim.pressed : 1,')).toBe(false);
    expect(loose('transform: [{ scale: pressed && !disabled ? 0.97 : 1 }],')).toBe(true);
    expect(loose('gap: space.xxs,')).toBe(false);
    expect(loose('marginTop: 1,')).toBe(false);
    expect(loose('borderWidth: 1,')).toBe(false);
    expect(loose('paddingLeft: 52,')).toBe(false);
    expect(loose('fontSize: big ? size.clock : size.heading,')).toBe(false);
    expect(loose('borderRadius: radius.pill,')).toBe(false);
    expect(loose('borderRadius: DOT / 2,')).toBe(false);
    expect(loose('fontSize: size.small * scale,')).toBe(false);
    expect(loose('top: insets.top + space.sm + 48,')).toBe(false);
    expect(loose('paddingLeft: space.sm - PLAYING_EDGE,')).toBe(false);
  });

  it('finds no corner, text size, gap, line width, letter spacing or shadow written as a number', () => {
    const hits = files.flatMap((f) =>
      readFileSync(f, 'utf8')
        .split('\n')
        .flatMap((line, i) => (loose(line) ? [`${relative(ROOT, f)}:${i + 1}`] : [])),
    );
    expect(hits).toEqual([]);
  });

  // A JSX attribute in quotes is taken as written, so fallback="\u2713" draws those six characters on the web.
  it('writes no escaped character in a quoted JSX attribute', () => {
    const escaped = /="[^"]*\\u[0-9a-fA-F]{4}/;
    expect(escaped.test('<Icon fallback="\\u2713" />')).toBe(true);
    expect(escaped.test("<Icon fallback={'\\u2713'} />")).toBe(false);
    const hits = files.flatMap((f) =>
      readFileSync(f, 'utf8')
        .split('\n')
        .flatMap((line, i) => (f.endsWith('.tsx') && escaped.test(line) ? [`${relative(ROOT, f)}:${i + 1}`] : [])),
    );
    expect(hits).toEqual([]);
  });
});
