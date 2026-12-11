/// <reference types="node" />
/**
 * Screens and state never show an error's own text: they go through `failureText` or `errorDetail`
 * (src/core/failure.ts), which cut an Expo native error down to its reason. Reading `.message`
 * straight shows "Calling the 'mix' function has failed → Caused by: ..." on the screen.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '..');
const SCANNED = ['src/ui', 'src/app', 'src/state'].map((d) => join(ROOT, d));
const RAW = /\b(e|err|error)\??\.message\b|String\((e|err|error)\)/;

const sources = (dir: string) =>
  readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((f) => /\.tsx?$/.test(f))
    .map((f) => join(dir, f));

describe('error text in screens and state', () => {
  const files = SCANNED.flatMap(sources);

  it('scans the screens and state', () => {
    expect(files.some((f) => f.endsWith('useTransport.ts'))).toBe(true);
    expect(files.some((f) => f.endsWith('Songs.tsx'))).toBe(true);
  });

  it('matches what it is meant to catch', () => {
    expect(RAW.test("Alert.alert('Failed', e instanceof Error ? e.message : String(e));")).toBe(true);
    expect(RAW.test('setError(`Couldn\'t add it. ${err?.message}`);')).toBe(true);
    expect(RAW.test("setError(failureText(\"Couldn't add it.\", e));")).toBe(false);
    expect(RAW.test('setNote(result.message);')).toBe(false);
  });

  it('finds no raw error text', () => {
    const hits = files.flatMap((f) =>
      readFileSync(f, 'utf8')
        .split('\n')
        .flatMap((line, i) => (RAW.test(line) ? [`${relative(ROOT, f)}:${i + 1}`] : [])),
    );
    expect(hits).toEqual([]);
  });
});
