/// <reference types="node" />
/**
 * Spotlight finds settings through `SETTINGS_INDEX` (src/core/settingsIndex.ts). A row added to the
 * Settings screen without an entry there can't be found, and an entry for a row that was renamed or
 * taken out leads nowhere, so this reads the screen's source and holds the two together.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SETTINGS_INDEX } from '../src/core/settingsIndex';

const ROOT = join(__dirname, '..');
const FILES = [
  'src/ui/screens/Settings.tsx',
  'src/ui/RecordingGroup.tsx',
  'src/ui/SharingGroup.tsx',
  'src/ui/AboutGroup.tsx',
  'src/ui/screens/MicrophoneSettings.tsx',
  'src/ui/InterfaceInputs.tsx',
  'src/ui/screens/DelaySettings.tsx',
  // The output names DelaySettings lists.
  'src/core/output.ts',
  'src/ui/screens/FontSettings.tsx',
];
const source = FILES.map((f) => readFileSync(join(ROOT, f), 'utf8')).join('\n');

/** A Row's or Group's title written out, a control's label laid out as body text, and the output names. */
function shownOnScreen(): { rows: string[]; groups: string[] } {
  const rows = [...source.matchAll(/<Row\b[^>]*?\btitle="([^"]+)"/gs)].map((m) => m[1]);
  rows.push(...[...source.matchAll(/fontSize: size\.body[^}]*\}\}>([^<{]+)<\/Text>/g)].map((m) => m[1].trim()));
  const outputs = source.match(/const OUTPUT_LABEL[^}]*\}/s)?.[0] ?? '';
  rows.push(...[...outputs.matchAll(/:\s*'([^']+)'/g)].map((m) => m[1]));
  const groups = [...source.matchAll(/<(?:Help)?Group\b[^>]*?\btitle="([^"]+)"/gs)].map((m) => m[1]);
  return { rows, groups };
}

describe('the settings index', () => {
  const { rows, groups } = shownOnScreen();

  it('reads the screen', () => {
    expect(rows).toContain('Keep songs in iCloud Drive');
    expect(rows).toContain('Light or dark');
    expect(rows).toContain('Bluetooth headphones');
    expect(rows).toContain('AirPlay');
    expect(groups).toContain('Recording');
    expect(rows).toContain('Mix loudness');
    expect(rows).toContain('Lyrics font');
  });

  it('has an entry for every row on the screen', () => {
    const titles = new Set(SETTINGS_INDEX.map((e) => e.title));
    expect(rows.filter((r) => !titles.has(r))).toEqual([]);
  });

  it('names only rows and groups the screen has', () => {
    expect(SETTINGS_INDEX.filter((e) => !source.includes(e.shown ?? e.title)).map((e) => e.id)).toEqual([]);
    expect(SETTINGS_INDEX.filter((e) => e.group !== null && !groups.includes(e.group)).map((e) => e.id)).toEqual([]);
  });

  it('can scroll Settings to the group of every entry that opens it', () => {
    const anchored = [...source.matchAll(/anchor\('([^']+)'\)/g)].map((m) => m[1]);
    expect(SETTINGS_INDEX.filter((e) => !e.route && e.group !== null && !anchored.includes(e.group)).map((e) => e.id)).toEqual([]);
  });

  it('gives each entry its own id', () => {
    const ids = SETTINGS_INDEX.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
