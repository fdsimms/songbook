import { describe, expect, it } from 'vitest';
import { mergeConflict, mergeSong } from '../../src/core/merge';
import { newSong, parseSong, serializeSong } from '../../src/core/song';
import type { Song } from '../../src/core/types';
import { addWorkItem, fixedWorkItems, openWorkItems, removeWorkItem, setWorkItemFixed } from '../../src/core/workOn';

const NOW = new Date(2026, 11, 9, 21);
const LATER = new Date(2026, 11, 10, 9);
const LATEST = new Date(2026, 11, 11, 18);

function song(): Song {
  return newSong('Porch Light', NOW);
}

describe('the To work on list', () => {
  it('adds trimmed items and ignores an empty one', () => {
    const s = addWorkItem(song(), '  Rushed the second chorus  ', LATER);
    expect(s.workOn).toEqual([{ id: expect.any(String), text: 'Rushed the second chorus', addedAt: LATER.toISOString() }]);
    expect(s.updatedAt).toBe(LATER.toISOString());
    expect(addWorkItem(s, '   ', LATEST)).toBe(s);
  });

  it('lists open ones newest first and fixed ones most recently fixed first', () => {
    let s = addWorkItem(song(), 'Words in verse 2', NOW);
    s = addWorkItem(s, 'Rushed the chorus', LATER);
    s = addWorkItem(s, 'Capo on 2', LATER);
    const [capo, rushed, words] = openWorkItems(s);
    expect([capo.text, rushed.text, words.text]).toEqual(['Capo on 2', 'Rushed the chorus', 'Words in verse 2']);
    s = setWorkItemFixed(s, words.id, true, LATER);
    s = setWorkItemFixed(s, capo.id, true, LATEST);
    expect(openWorkItems(s).map((x) => x.text)).toEqual(['Rushed the chorus']);
    expect(fixedWorkItems(s).map((x) => [x.text, x.fixedAt])).toEqual([
      ['Capo on 2', LATEST.toISOString()],
      ['Words in verse 2', LATER.toISOString()],
    ]);
  });

  it('puts a fixed one back, and leaves the song alone when nothing changes', () => {
    let s = addWorkItem(song(), 'Rushed the chorus', NOW);
    const id = s.workOn![0].id;
    expect(setWorkItemFixed(s, id, false, LATER)).toBe(s);
    s = setWorkItemFixed(s, id, true, LATER);
    expect(setWorkItemFixed(s, id, true, LATEST)).toBe(s);
    s = setWorkItemFixed(s, id, false, LATEST);
    expect('fixedAt' in s.workOn![0]).toBe(false);
    expect(setWorkItemFixed(s, 'nope', true, LATEST)).toBe(s);
  });

  it('removes one, and a song with none has no workOn key', () => {
    let s = addWorkItem(song(), 'Rushed the chorus', NOW);
    s = removeWorkItem(s, s.workOn![0].id, LATER);
    expect('workOn' in s).toBe(false);
    expect(s.updatedAt).toBe(LATER.toISOString());
  });

  it('survives saving and reading back, and drops items with no id or words', () => {
    let s = addWorkItem(song(), 'Rushed the chorus', NOW);
    s = setWorkItemFixed(addWorkItem(s, 'Words in verse 2', NOW), s.workOn![0].id, true, LATER);
    expect(parseSong(serializeSong(s))).toEqual(s);
    const raw = JSON.parse(serializeSong(song()));
    raw.workOn = [{ id: 'a', text: '  ' }, { text: 'no id' }, { id: 'b', text: 'Count it in' }];
    expect(parseSong(JSON.stringify(raw)).workOn).toEqual([{ id: 'b', text: 'Count it in', addedAt: song().createdAt }]);
  });
});

describe('merging the list from two devices', () => {
  const base = addWorkItem(song(), 'Rushed the chorus', NOW);
  const id = base.workOn![0].id;

  it('keeps items added on both, and a check-off from either side', () => {
    const ours = addWorkItem(base, 'Words in verse 2', LATER);
    const theirs = setWorkItemFixed(addWorkItem(base, 'Capo on 2', LATEST), id, true, LATEST);
    const merged = mergeSong(base, ours, theirs);
    expect(merged.workOn!.map((x) => x.text)).toEqual(['Rushed the chorus', 'Words in verse 2', 'Capo on 2']);
    expect(merged.workOn![0].fixedAt).toBe(LATEST.toISOString());
  });

  it('takes one away when either side removed it', () => {
    const merged = mergeSong(base, removeWorkItem(base, id, LATER), base);
    expect('workOn' in merged).toBe(false);
  });

  it('keeps both sides’ items in a conflict', () => {
    const a = addWorkItem(song(), 'From the phone', LATER);
    const b = addWorkItem(song(), 'From the Mac', LATEST);
    expect(mergeConflict(a, b).workOn!.map((x) => x.text).sort()).toEqual(['From the Mac', 'From the phone']);
  });
});
