import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * Small gray text has to be readable: 4.5 to 1 is the usual minimum (WCAG). Read from the source, since
 * src/ui/theme.ts can't load here. The share extension is Swift and keeps its own copy of the grays.
 */
const theme = readFileSync('src/ui/theme.ts', 'utf8');
const swift = readFileSync('targets/share/ShareViewController.swift', 'utf8');

const colorsIn = (start: string, end: string): Record<string, string> => {
  const from = theme.indexOf(start);
  expect(from).toBeGreaterThan(-1);
  return Object.fromEntries([...theme.slice(from, theme.indexOf(end, from)).matchAll(/(\w+): '(#[0-9A-F]{6})'/g)].map((m) => [m[1], m[2]]));
};
const light = colorsIn('const light = {', '\n};');
const dark = colorsIn('const dark: typeof light = {', '\n};');
const darkPane: Record<string, string> = { ...dark, bg: dark.pane, ...colorsIn('const darkPane', '};') };

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe('a control with no words on it', () => {
  it.each([['light', light], ['dark', dark], ['a docked panel in dark', darkPane]] as const)('has an edge with a contrast of 3 or more in %s', (_name, c) => {
    for (const on of ['bg', 'surface', 'fill', 'pane', 'player']) expect(contrast(c.controlEdge, c[on]), `controlEdge on ${on}`).toBeGreaterThanOrEqual(3);
  });
});

describe('gray text', () => {
  it.each([['light', light], ['dark', dark], ['a docked panel in dark', darkPane]] as const)('has a contrast of 4.5 or more in %s', (_name, c) => {
    for (const ink of ['inkSoft', 'inkFaint']) {
      for (const on of ['bg', 'surface', 'fill', 'pane', 'player']) expect(contrast(c[ink], c[on]), `${ink} on ${on}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('is the same in the share extension', () => {
    for (const ink of ['inkSoft', 'inkFaint']) {
      const line = swift.split('\n').find((l) => l.includes(`let ${ink} =`)) ?? '';
      expect([...line.matchAll(/0x([0-9A-F]{6})/g)].map((m) => `#${m[1]}`)).toEqual([dark[ink], light[ink]]);
    }
  });
});
