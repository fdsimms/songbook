/// <reference types="node" />
/**
 * No file in the repo holds a merge's conflict markers. A merge chained into `git add -A && git commit`
 * commits them when it stops on a conflict, and the build then breaks somewhere far from the merge
 * (CLAUDE.md, "Merge `origin/main` into your branch"). Scans what git tracks, so a stray file in the
 * working tree doesn't count and a committed one does.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '..');
const MARKER = /^(<{7}|>{7})( |$)|^={7}$/m;
const TEXT = /\.(tsx?|jsx?|mjs|cjs|json|md|swift|ya?ml|sh|css|html|podspec)$/;

const tracked = execFileSync('git', ['ls-files'], { cwd: ROOT, encoding: 'utf8' })
  .split('\n')
  .filter((f) => TEXT.test(f) && !f.endsWith('package-lock.json'));

describe('conflict markers', () => {
  it('scans the source', () => {
    expect(tracked).toContain('CLAUDE.md');
    expect(tracked.some((f) => f.startsWith('modules/') && f.endsWith('.swift'))).toBe(true);
  });

  it('matches what it is meant to catch', () => {
    expect(MARKER.test('a\n<<<<<<< HEAD\nb')).toBe(true);
    expect(MARKER.test('a\n=======\nb')).toBe(true);
    expect(MARKER.test('a\n>>>>>>> origin/main\nb')).toBe(true);
    expect(MARKER.test('// ==== Numbers ====')).toBe(false);
  });

  it('finds none in a tracked file', () => {
    const found = tracked.filter((f) => MARKER.test(readFileSync(join(ROOT, f), 'utf8')));
    expect(found).toEqual([]);
  });
});
