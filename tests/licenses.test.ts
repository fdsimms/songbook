/// <reference types="node" />
/** Settings, Licenses lists every font and package the app ships (scripts/build-licenses.mjs): each one's license asks for it. */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { LICENSES } from '../src/core/licensesData';

const ROOT = join(__dirname, '..');
const all = LICENSES.flatMap((g) => g.entries);

it('lists every font with the copyright line its file gives', () => {
  const files = readdirSync(join(ROOT, 'assets/fonts')).filter((f) => f.endsWith('-OFL.txt'));
  const fonts = readdirSync(join(ROOT, 'assets/fonts')).filter((f) => f.endsWith('.ttf')).map((f) => f.split('_')[0]);
  for (const font of new Set(fonts)) expect(files, `${font} has no license file`).toContain(`${font}-OFL.txt`);
  for (const f of files) expect(all.flatMap((e) => e.lines), f).toContain(readFileSync(join(ROOT, 'assets/fonts', f), 'utf8').split('\n')[0].trim());
});

it('lists every package the app depends on', () => {
  const names = Object.keys((JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as { dependencies: Record<string, string> }).dependencies);
  const listed = new Set(all.flatMap((e) => e.name.split(', ')));
  expect(names.filter((n) => !listed.has(n)), 'run node scripts/build-licenses.mjs').toEqual([]);
});

it('gives the text of each license', () => {
  for (const g of LICENSES) expect(g.text.join(' ').length, g.title).toBeGreaterThan(600);
});
