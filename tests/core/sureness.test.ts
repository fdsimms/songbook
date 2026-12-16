import { describe, expect, it } from 'vitest';
import { mergeSong } from '../../src/core/merge';
import { editSong, newSong, parseSong, serializeSong } from '../../src/core/song';
import { EMPTY_HISTORY, recordEdit, undo } from '../../src/core/history';
import { isNotSureYet, notSureYetLines, setSureness, surenessFor, surenessKey, surenessLevels } from '../../src/core/sureness';

const NOW = new Date(2026, 11, 11, 12);
const LYRICS = ['[Verse]', '[G]I walk the line', 'Beneath the moon', '[D] [A]', '', '[Chorus]', 'Under the sun'].join('\n');

function song() {
  return editSong(newSong('A', NOW), { lyrics: LYRICS }, NOW);
}

describe('line sureness', () => {
  it('files a mark under the line without its chords', () => {
    expect(surenessKey('[G]I walk the line ')).toBe('I walk the line');
    const s = setSureness(song(), 1, 'unsure', NOW);
    expect(s.sureness).toEqual([{ id: 'I walk the line', line: 'I walk the line', level: 'unsure' }]);
    expect(surenessFor(s, '[Am]I walk the line')).toBe('unsure');
    expect(surenessFor(s, 'Beneath the moon')).toBeNull();
  });

  it('changes and clears a mark, and a cleared last mark leaves no field behind', () => {
    let s = setSureness(song(), 1, 'placeholder', NOW);
    s = setSureness(s, 1, 'done', NOW);
    expect(s.sureness).toHaveLength(1);
    expect(surenessFor(s, 'I walk the line')).toBe('done');
    s = setSureness(s, 1, null, NOW);
    expect(s.sureness).toBeUndefined();
  });

  it('leaves the song as it is when nothing would change', () => {
    const s = setSureness(song(), 1, 'done', NOW);
    expect(setSureness(s, 1, 'done', NOW)).toBe(s);
    const plain = song();
    expect(setSureness(plain, 1, null, NOW)).toBe(plain);
  });

  it('marks only sung lines: not a heading, a chord-only line or a blank one', () => {
    const s = song();
    for (const i of [0, 3, 4, 5, 99]) expect(setSureness(s, i, 'done', NOW)).toBe(s);
  });

  it('follows its line when lines above change, and stops applying once the line is reworded', () => {
    let s = setSureness(song(), 6, 'done', NOW);
    s = editSong(s, { lyrics: ['[Intro]', 'A new first line', ...LYRICS.split('\n')].join('\n') }, NOW);
    expect(surenessFor(s, 'Under the sun')).toBe('done');
    s = editSong(s, { lyrics: s.lyrics.replace('Under the sun', 'Under the moon') }, NOW);
    expect(surenessFor(s, 'Under the moon')).toBeNull();
  });

  it('drops marks for lines that are gone the next time a line is marked', () => {
    let s = setSureness(song(), 1, 'done', NOW);
    s = editSong(s, { lyrics: s.lyrics.replace('I walk the line', 'I walk the road') }, NOW);
    expect(s.sureness).toHaveLength(1);
    s = setSureness(s, 2, 'unsure', NOW);
    expect(s.sureness?.map((m) => m.line)).toEqual(['Beneath the moon']);
  });

  it('lists every sung line in order, and those still being worked on', () => {
    let s = setSureness(song(), 1, 'done', NOW);
    s = setSureness(s, 2, 'placeholder', NOW);
    expect(surenessLevels(s)).toEqual(['done', 'placeholder', null]);
    expect([...notSureYetLines(s)]).toEqual([2]);
    s = setSureness(s, 6, 'unsure', NOW);
    expect([...notSureYetLines(s)]).toEqual([2, 6]);
    expect(isNotSureYet('mostly')).toBe(false);
    expect(isNotSureYet(null)).toBe(false);
  });

  it('survives saving and loading, and a level it does not know is dropped', () => {
    const s = setSureness(setSureness(song(), 1, 'mostly', NOW), 2, 'placeholder', NOW);
    expect(parseSong(serializeSong(s))).toEqual(s);
    const raw = JSON.parse(serializeSong(s));
    raw.sureness.push({ id: 'x', line: 'Under the sun', level: 'perfect' });
    expect(parseSong(JSON.stringify(raw)).sureness).toHaveLength(2);
  });

  it('merges by line: both devices marks kept, the same line takes ours, a removal sticks', () => {
    const base = song();
    const ours = setSureness(base, 1, 'done', NOW);
    const theirs = setSureness(base, 2, 'unsure', NOW);
    expect(mergeSong(base, ours, theirs).sureness?.map((m) => m.line).sort()).toEqual(['Beneath the moon', 'I walk the line']);
    const both = mergeSong(base, setSureness(base, 1, 'done', NOW), setSureness(base, 1, 'unsure', NOW));
    expect(both.sureness).toHaveLength(1);
    expect(both.sureness![0].level).toBe('done');
    const cleared = mergeSong(ours, ours, setSureness(ours, 1, null, NOW));
    expect(cleared.sureness).toBeUndefined();
  });

  it('can be undone like any other change', () => {
    const before = song();
    const after = setSureness(before, 1, 'unsure', NOW);
    const h = recordEdit(EMPTY_HISTORY, before, after, 0);
    expect(undo(h, after, NOW)!.song.sureness).toBeUndefined();
  });
});
