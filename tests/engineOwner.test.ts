/// <reference types="node" />
/**
 * Everything that plays or records on the engine says so first with `takeEngine`
 * (src/state/engineOwner.ts). A song can go on playing after its screen is closed, and only the one
 * that started what is playing may stop it: something that plays without taking the engine leaves the
 * bar and the lock screen showing a song that is no longer playing.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '..');
const SCANNED = ['src/ui', 'src/app', 'src/state'].map((d) => join(ROOT, d));
const STARTS = /\b(engine|SongAudio)\??\.(play|record)\(/;

const sources = (dir: string) =>
  readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((f) => /\.tsx?$/.test(f))
    .map((f) => join(dir, f));

describe('taking the engine before playing', () => {
  const files = SCANNED.flatMap(sources);

  it('matches what it is meant to catch', () => {
    expect(STARTS.test('await engine.play(0, [], segments);')).toBe(true);
    expect(STARTS.test("await engine.record(0, clicks, false, [], '');")).toBe(true);
    expect(STARTS.test('await transport.playSong();')).toBe(false);
  });

  it('finds the files that start the engine', () => {
    expect(files.filter((f) => STARTS.test(readFileSync(f, 'utf8'))).some((f) => f.endsWith('useTransport.ts'))).toBe(true);
  });

  it('finds every one of them taking the engine', () => {
    const missing = files.filter((f) => {
      const text = readFileSync(f, 'utf8');
      return STARTS.test(text) && !text.includes('takeEngine(');
    });
    expect(missing.map((f) => relative(ROOT, f))).toEqual([]);
  });
});
