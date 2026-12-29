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
import { EngineTakenError, stillOwned, takeEngine } from '../src/state/engineOwner';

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

describe('recording', () => {
  const RECORDS = /\bengine\??\.record(Inputs)?\(/;
  const recorders = SCANNED.flatMap(sources).filter((f) => RECORDS.test(readFileSync(f, 'utf8')));

  it('is found in the files that do it', () => {
    expect(recorders.map((f) => relative(ROOT, f)).sort()).toEqual(['src/state/measure.ts', 'src/state/realRoom.ts', 'src/state/useGuitarPlay.ts', 'src/state/useScraps.ts', 'src/state/useTransport.ts']);
  });

  it('is stopped and saved by whoever started it when something else takes the engine', () => {
    // Without this the screen goes on saying it's recording, and the recording goes to whatever took the engine.
    expect(recorders.filter((f) => !readFileSync(f, 'utf8').includes('onEngineTaken(owner')).map((f) => relative(ROOT, f))).toEqual([]);
  });

  it('is tried again on a new engine when the engine will not start', () => {
    for (const f of recorders) {
      const text = readFileSync(f, 'utf8');
      // Each start of the engine to record is inside a `startingFresh(...)`, or in `startRecord`, whose every call is.
      const lines = text.split('\n');
      const starts = lines.flatMap((l, i) => (/\b(engine\??\.record(Inputs)?|startRecord)\(/.test(l) && !/startedInputs|labels: \[\]/.test(l) ? [i] : []));
      expect(starts.length, f).toBeGreaterThan(0);
      for (const i of starts) expect(lines.slice(Math.max(0, i - 16), i + 1).join('\n'), `${relative(ROOT, f)}:${i + 1}`).toContain('startingFresh(');
    }
  });
});

describe('a start that waited while something else took the engine', () => {
  it('is stopped before it can load or play over it', () => {
    const list = {};
    const recording = {};
    takeEngine(list);
    expect(() => stillOwned(list)).not.toThrow();
    takeEngine(recording);
    expect(() => stillOwned(list)).toThrow(EngineTakenError);
    expect(() => stillOwned(recording)).not.toThrow();
  });

  it('is checked straight before every play in the shared playback steps', () => {
    const lines = readFileSync(join(ROOT, 'src/state/playback.ts'), 'utf8').split('\n');
    const plays = lines.flatMap((l, i) => (/engine\.play\(/.test(l) ? [i] : []));
    expect(plays.length).toBeGreaterThan(0);
    for (const i of plays) expect(lines[i - 1]).toContain('stillOwned(owner);');
  });
});
