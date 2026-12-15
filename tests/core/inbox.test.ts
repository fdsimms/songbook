/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { inboxItems, takeName } from '../../src/core/inbox';
import { AUDIO_FILE } from '../../src/core/library';

describe('inboxItems', () => {
  it('pairs each recording with its details, newest first', () => {
    const items = inboxItems(['a.m4a', 'a.json', 'b.mp3', 'b.json', 'notes.txt'], {
      'a.json': JSON.stringify({ name: 'Kitchen idea.m4a', sharedAt: '2026-12-10T10:00:00.000Z' }),
      'b.json': JSON.stringify({ name: 'Bridge', sharedAt: '2026-12-11T10:00:00.000Z' }),
    });
    expect(items).toEqual([
      { id: 'b', file: 'b.mp3', name: 'Bridge', sharedAt: '2026-12-11T10:00:00.000Z', format: 'MP3', duration: null },
      { id: 'a', file: 'a.m4a', name: 'Kitchen idea', sharedAt: '2026-12-10T10:00:00.000Z', format: 'M4A', duration: null },
    ]);
  });

  it('still lists a recording whose details are missing or damaged', () => {
    expect(inboxItems(['c.wav', 'd.m4a'], { 'd.json': '{oops' }).map((i) => [i.id, i.name])).toEqual([
      ['c', 'Shared recording'],
      ['d', 'Shared recording'],
    ]);
  });
});

describe('takeName', () => {
  it('drops the extension', () => {
    expect(takeName(' New Recording 12.m4a ')).toBe('New Recording 12');
    expect(takeName('')).toBe('');
  });
});

describe('the share extension', () => {
  it('takes exactly the kinds of recording the app lists', () => {
    // A kind the extension saves but `AUDIO_FILE` leaves out would wait in the inbox where nobody sees it.
    const swift = readFileSync(new URL('../../targets/share/ShareViewController.swift', import.meta.url), 'utf8');
    const set = /audioExtensions: Set<String> = \[([^\]]*)\]/.exec(swift)?.[1];
    expect(set).toBeDefined();
    const shared = [...set!.matchAll(/"(\w+)"/g)].map((m) => m[1]).sort();
    const listed = /\(([^)]*)\)/.exec(AUDIO_FILE.source)![1].split('|').sort();
    expect(shared).toEqual(listed);
  });
});
