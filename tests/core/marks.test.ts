import { describe, expect, it } from 'vitest';
import { addMark, editMark, marksInClip, marksInFile, marksInPasses, newMark, removeMark, markTime } from '../../src/core/marks';
import { mergeSong } from '../../src/core/merge';
import { addTake, newSong, parseSong, serializeSong } from '../../src/core/song';
import { splitPasses } from '../../src/core/loop';
import type { Song, Take } from '../../src/core/types';

const NOW = new Date(2026, 11, 11, 12);
const LATER = new Date(2026, 11, 11, 12, 5);

function take(id: string, duration = 60): Take {
  return { id, file: `audio/${id}.m4a`, name: id, duration, recordedAt: NOW.toISOString(), starred: false, note: '' };
}

function song(): Song {
  return addTake(newSong('Song', NOW), take('a'), NOW);
}

describe('marks on a take', () => {
  it('adds them in time order, kept inside the take', () => {
    let s = addMark(song(), 'a', { id: 'm2', at: 42, text: 'great line' }, LATER);
    s = addMark(s, 'a', { id: 'm1', at: 3, text: '' }, LATER);
    s = addMark(s, 'a', { id: 'm3', at: 99, text: 'end' }, LATER);
    expect(s.takes[0].marks).toEqual([
      { id: 'm1', at: 3, text: '' },
      { id: 'm2', at: 42, text: 'great line' },
      { id: 'm3', at: 60, text: 'end' },
    ]);
    expect(s.updatedAt).toBe(LATER.toISOString());
  });

  it('edits and removes one, and a take with none has no marks key', () => {
    let s = addMark(song(), 'a', { id: 'm', at: 1, text: '' }, NOW);
    s = editMark(s, 'a', 'm', 'flat here', NOW);
    expect(s.takes[0].marks?.[0].text).toBe('flat here');
    s = removeMark(s, 'a', 'm', NOW);
    expect('marks' in s.takes[0]).toBe(false);
  });

  it('never starts before the take', () => {
    expect(newMark(-0.2, NOW).at).toBe(0);
  });

  it('reads back from the file, and an older file without marks reads the same', () => {
    const s = addMark(song(), 'a', { id: 'm', at: 5, text: 'yes' }, NOW);
    expect(parseSong(serializeSong(s)).takes[0].marks).toEqual([{ id: 'm', at: 5, text: 'yes' }]);
    expect('marks' in parseSong(serializeSong(song())).takes[0]).toBe(false);
  });

  it('keeps marks made on two devices at once', () => {
    const base = song();
    const phone = addMark(base, 'a', { id: 'p', at: 10, text: 'phone' }, LATER);
    const mac = addMark(base, 'a', { id: 'm', at: 5, text: 'mac' }, LATER);
    expect(mergeSong(base, phone, mac).takes[0].marks?.map((m) => m.id)).toEqual(['m', 'p']);
    const removed = removeMark(phone, 'a', 'p', LATER);
    expect('marks' in mergeSong(phone, removed, phone).takes[0]).toBe(false);
  });
});

describe('marksInClip', () => {
  it('places the marks inside a clip on the timeline', () => {
    const t = { ...take('a'), marks: [{ id: 'x', at: 2, text: '' }, { id: 'y', at: 12, text: 'good' }, { id: 'z', at: 40, text: '' }] };
    const clip = { id: 'c', takeId: 'a', start: 100, offset: 10, length: 20 };
    expect(marksInClip(clip, t).map((m) => [m.mark.id, m.time])).toEqual([['y', 102]]);
    expect(marksInClip(clip, undefined)).toEqual([]);
  });
});

describe('marks made while recording', () => {
  it('lands where the moment is in the file', () => {
    expect(marksInFile([5, 0.1, 200], 0.3, 100)).toEqual([4.7, 0, 100]);
  });

  it('goes to the pass it was made in', () => {
    const loop = { start: 10, end: 18 };
    // Recording from the count-in at 6, with the first sample performed at 6.
    const pieces = splitPasses({ firstSampleAt: 6, duration: 22, delay: 0, loop });
    expect(pieces.length).toBe(3);
    // File time 5 is in pass 1 (which holds the count-in), 13 in pass 2, 21.5 in pass 3.
    expect(marksInPasses([5, 13, 21.5], pieces)).toEqual([
      { piece: 0, at: 5 },
      { piece: 1, at: 1 },
      { piece: 2, at: 1.5 },
    ]);
  });
});

describe('markTime', () => {
  it('puts a mark the set number of seconds before the tap', () => {
    expect(markTime(12, 2)).toBe(10);
    expect(markTime(12, 0)).toBe(12);
  });
  it('never goes before the start of the recording', () => {
    expect(markTime(1, 5)).toBe(0);
  });
});
