/// <reference types="node" />
/**
 * A native function takes ten arguments at most. ExpoModulesCore turns the arguments into a tuple
 * (`Conversions.toTuple`), which stops at ten and rejects a call with more, at run time: the Swift
 * compiles and TypeScript sees nothing wrong, so every call simply fails on the phone. `export` once
 * had twelve, which took Share mix, stems, Merge tracks and Check the mix with it. Past a handful,
 * put the rest in one Record (`RenderRecord` in SongAudioModule.swift is the shape).
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '..');
const LIMIT = 10;

const swift = readdirSync(join(ROOT, 'modules'), { recursive: true, encoding: 'utf8' })
  .filter((f) => f.endsWith('.swift'))
  .map((f) => join(ROOT, 'modules', f));

/** Every `Function("name") { (a: A, b: B) ...` and `AsyncFunction(...)` in the source, with how many arguments its closure takes. */
export function nativeFunctions(source: string): { name: string; count: number }[] {
  const out: { name: string; count: number }[] = [];
  const start = /\b(?:Async)?Function\("(\w+)"\)\s*\{\s*(?:\[[^\]]*\]\s*)?\(/g;
  for (let m = start.exec(source); m; m = start.exec(source)) {
    // The closure's parameter list runs to the bracket that closes the one just opened.
    let depth = 1;
    let commas = 0;
    let any = false;
    for (let i = start.lastIndex; i < source.length && depth > 0; i++) {
      const ch = source[i];
      if (ch === '(' || ch === '[' || ch === '<') depth++;
      else if (ch === ')' || ch === ']' || ch === '>') depth--;
      else if (ch === ',' && depth === 1) commas++;
      else if (!/\s/.test(ch)) any = true;
    }
    out.push({ name: m[1], count: any ? commas + 1 : 0 });
  }
  return out;
}

describe('arguments of native functions', () => {
  it('scans the modules', () => {
    expect(swift.some((f) => f.endsWith('SongAudioModule.swift'))).toBe(true);
    expect(swift.some((f) => f.endsWith('SongFilesModule.swift'))).toBe(true);
  });

  it('counts what it is meant to count', () => {
    expect(nativeFunctions('Function("isRunning") { () -> Bool in')).toEqual([{ name: 'isRunning', count: 0 }]);
    expect(nativeFunctions('AsyncFunction("load") { (clips: [ClipRecord], mix: [String: Double], promise: Promise) in')).toEqual([{ name: 'load', count: 3 }]);
    expect(nativeFunctions('AsyncFunction("stop") { [weak self] (a: Int, b: (Int, Int) -> Void) in')).toEqual([{ name: 'stop', count: 2 }]);
  });

  it('finds the functions', () => {
    const all = swift.flatMap((f) => nativeFunctions(readFileSync(f, 'utf8')));
    expect(all.length).toBeGreaterThan(40);
    expect(all.find((f) => f.name === 'export')).toBeDefined();
  });

  it(`finds none that takes more than ${LIMIT}`, () => {
    const over = swift.flatMap((f) =>
      nativeFunctions(readFileSync(f, 'utf8'))
        .filter((fn) => fn.count > LIMIT)
        .map((fn) => `${relative(ROOT, f)}: ${fn.name} takes ${fn.count}`),
    );
    expect(over).toEqual([]);
  });
});
