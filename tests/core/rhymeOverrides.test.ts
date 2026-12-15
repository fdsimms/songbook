import { describe, expect, it } from 'vitest';
import { mergeSong } from '../../src/core/merge';
import { overrideFor, rhymeCandidates, rhymeLineKey, setRhymeOverride } from '../../src/core/rhymeOverrides';
import { rhymeScheme } from '../../src/core/rhymeScheme';
import { editSong, newSong, parseSong, serializeSong } from '../../src/core/song';
import { recordEdit, EMPTY_HISTORY, undo } from '../../src/core/history';

const NOW = new Date(2026, 11, 11, 12);
const LYRICS = ['[Verse]', '[G]I walk the line', 'Beneath the moon', 'It will be fine', '', '[Chorus]', 'Under the sun'].join('\n');

function song() {
  return editSong(newSong('A', NOW), { lyrics: LYRICS }, NOW);
}

describe('rhyme corrections', () => {
  it('lists the other sung lines of the same section', () => {
    expect(rhymeCandidates(LYRICS, 2)).toEqual([1, 3]);
    expect(rhymeCandidates(LYRICS, 6)).toEqual([]);
    expect(rhymeCandidates(LYRICS, 0)).toEqual([]);
    expect(rhymeCandidates(LYRICS, 4)).toEqual([]);
  });

  it('sets, reads and clears a correction, and drops one for a line that is gone', () => {
    let s = setRhymeOverride(song(), 2, 1, NOW);
    expect(overrideFor(s, 'Beneath the moon')).toEqual({ id: 'Beneath the moon', line: 'Beneath the moon', with: rhymeLineKey('[G]I walk the line') });
    expect(rhymeScheme(s.lyrics, s.rhymeOverrides!)).toEqual([null, 'A', 'A', 'A', null, null, null]);
    s = setRhymeOverride(s, 2, null, NOW);
    expect(overrideFor(s, 'Beneath the moon')?.with).toBeNull();
    s = editSong(s, { lyrics: s.lyrics.replace('Beneath the moon', 'Beneath the sky') }, NOW);
    expect(rhymeScheme(s.lyrics, s.rhymeOverrides!)).toEqual([null, 'A', null, 'A', null, null, null]);
    s = setRhymeOverride(s, 1, undefined, NOW);
    expect(s.rhymeOverrides).toBeUndefined();
  });

  it('refuses a target outside the section, and a line that is not sung', () => {
    const s = song();
    expect(setRhymeOverride(s, 2, 6, NOW)).toBe(s);
    expect(setRhymeOverride(s, 0, 1, NOW)).toBe(s);
    expect(setRhymeOverride(s, 4, null, NOW)).toBe(s);
  });

  it('survives saving and loading', () => {
    const s = setRhymeOverride(song(), 2, 3, NOW);
    expect(parseSong(serializeSong(s))).toEqual(s);
  });

  it('merges by line: both devices corrections kept, the same line takes ours, a removal sticks', () => {
    const base = song();
    const ours = setRhymeOverride(base, 2, 3, NOW);
    const theirs = setRhymeOverride(base, 1, null, NOW);
    const merged = mergeSong(base, ours, theirs);
    expect(merged.rhymeOverrides?.map((o) => o.line).sort()).toEqual(['Beneath the moon', 'I walk the line']);
    const both = mergeSong(base, setRhymeOverride(base, 2, 3, NOW), setRhymeOverride(base, 2, null, NOW));
    expect(both.rhymeOverrides).toHaveLength(1);
    expect(both.rhymeOverrides![0].with).toBe('It will be fine');
    const cleared = mergeSong(ours, ours, setRhymeOverride(ours, 2, undefined, NOW));
    expect(cleared.rhymeOverrides).toBeUndefined();
  });

  it('can be undone like any other change', () => {
    const before = song();
    const after = setRhymeOverride(before, 2, 1, NOW);
    const h = recordEdit(EMPTY_HISTORY, before, after, 0);
    expect(undo(h, after, NOW)!.song.rhymeOverrides).toBeUndefined();
  });
});
