import { describe, expect, it } from 'vitest';
import { mergeSong } from '../../src/core/merge';
import { demoSong } from '../../src/state/demo';
import { addTake, editTrack, newSong, parseSong, serializeSong, takeToNewTrack } from '../../src/core/song';
import {
  barCount,
  canTab,
  cellOf,
  eraseNote,
  noteIn,
  noteText,
  notesInBar,
  parseTab,
  pitchOf,
  showsTab,
  slotSeconds,
  slotsPerBar,
  startAt,
  stepCell,
  stringLetters,
  tabSummary,
  toggleTechnique,
  tuningOf,
  TUNINGS,
  writeFret,
  emptyTab,
} from '../../src/core/tab';
import type { Song, Take, TrackTab } from '../../src/core/types';

const T0 = new Date(2026, 11, 11, 12);
const T1 = new Date(2026, 11, 11, 12, 5);
const T2 = new Date(2026, 11, 11, 12, 6);

// 120 beats a minute in 4: a beat is 0.5 seconds, a bar 2, a slot (an eighth) 0.25.
const timed = (): Pick<Song, 'bpm' | 'beatsPerBar'> => ({ bpm: 120, beatsPerBar: 4 });

describe('the grid', () => {
  it('puts two slots on each beat, and one on each beat of a bar of more than 8', () => {
    expect(slotsPerBar({ beatsPerBar: 4 })).toBe(8);
    expect(slotsPerBar({ beatsPerBar: 6 })).toBe(12);
    expect(slotsPerBar({ beatsPerBar: 12 })).toBe(12);
    expect(slotsPerBar({ beatsPerBar: 16 })).toBe(16);
  });

  it('places a cell in seconds and finds it again', () => {
    expect(slotSeconds(timed())).toBe(0.25);
    expect(startAt(timed(), 2, 3)).toBe(4.75);
    expect(cellOf(timed(), 4.75)).toEqual({ bar: 2, slot: 3 });
  });

  it('finds the nearest slot, and carries a note just before a bar line into that bar', () => {
    expect(cellOf(timed(), 4.8)).toEqual({ bar: 2, slot: 3 });
    expect(cellOf(timed(), 1.95)).toEqual({ bar: 1, slot: 0 });
  });

  it('has no grid without a tempo', () => {
    const none = { bpm: null, beatsPerBar: 4 } as unknown as Pick<Song, 'bpm' | 'beatsPerBar'>;
    expect(slotSeconds(none)).toBe(0);
    expect(cellOf(none, 5)).toEqual({ bar: 0, slot: 0 });
    expect(writeFret(emptyTab(), none, 0, 0, 0, 3, T0)).toEqual(emptyTab());
  });

  it('steps across a bar line either way and stops at the start', () => {
    expect(stepCell({ beatsPerBar: 4 }, { bar: 0, slot: 7 }, 1)).toEqual({ bar: 1, slot: 0 });
    expect(stepCell({ beatsPerBar: 4 }, { bar: 1, slot: 0 }, -1)).toEqual({ bar: 0, slot: 7 });
    expect(stepCell({ beatsPerBar: 4 }, { bar: 0, slot: 0 }, -1)).toEqual({ bar: 0, slot: 0 });
  });
});

describe('writing', () => {
  it('writes a fret on the grid and replaces it in the same cell', () => {
    const a = writeFret(emptyTab(), timed(), 1, 2, 3, 2, T0);
    expect(a.notes).toHaveLength(1);
    expect(a.notes[0]).toMatchObject({ start: 2.5, string: 3, fret: 2 });
    const b = writeFret(a, timed(), 1, 2, 3, 5, T0);
    expect(b.notes).toHaveLength(1);
    expect(b.notes[0]).toMatchObject({ id: a.notes[0].id, fret: 5 });
  });

  it('keeps one note per string in a cell, so a chord is several', () => {
    let tab = emptyTab();
    tab = writeFret(tab, timed(), 0, 0, 0, 0, T0);
    tab = writeFret(tab, timed(), 0, 0, 1, 2, T0);
    tab = writeFret(tab, timed(), 0, 0, 2, 2, T0);
    expect(notesInBar(tab, timed(), 0).map((n) => n.string)).toEqual([0, 1, 2]);
    expect(new Set(tab.notes.map((n) => n.id)).size).toBe(3);
  });

  it('returns the same tab for a write that changes nothing', () => {
    const a = writeFret(emptyTab(), timed(), 0, 0, 0, 3, T0);
    expect(writeFret(a, timed(), 0, 0, 0, 3, T0)).toBe(a);
  });

  it('clamps a fret to the neck and refuses a string off it', () => {
    expect(writeFret(emptyTab(), timed(), 0, 0, 0, 40, T0).notes[0].fret).toBe(24);
    expect(writeFret(emptyTab(), timed(), 0, 0, 0, -3, T0).notes[0].fret).toBe(0);
    expect(writeFret(emptyTab(), timed(), 0, 0, 6, 3, T0).notes).toHaveLength(0);
  });

  it('writes a deadened note as an x with fret 0, and a fret over it clears that', () => {
    const a = writeFret(emptyTab(), timed(), 0, 0, 0, 'x', T0);
    expect(a.notes[0]).toMatchObject({ fret: 0, muted: true });
    expect(noteText(a.notes[0])).toBe('x');
    const b = writeFret(a, timed(), 0, 0, 0, 0, T0);
    expect(b.notes[0].muted).toBeUndefined();
  });

  it('erases a note, and leaves the tab as it was where there is none', () => {
    const a = writeFret(emptyTab(), timed(), 0, 1, 2, 4, T0);
    expect(eraseNote(a, timed(), 0, 1, 2).notes).toHaveLength(0);
    expect(eraseNote(a, timed(), 0, 2, 2)).toBe(a);
  });

  it('marks a technique on a note, takes it off when it is tapped again, and keeps it through a new fret', () => {
    const a = writeFret(emptyTab(), timed(), 0, 0, 3, 2, T0);
    const h = toggleTechnique(a, timed(), 0, 0, 3, 'hammer');
    expect(noteText(h.notes[0])).toBe('2h');
    expect(noteText(writeFret(h, timed(), 0, 0, 3, 4, T0).notes[0])).toBe('4h');
    expect(toggleTechnique(h, timed(), 0, 0, 3, 'hammer').notes[0].technique).toBeUndefined();
    expect(toggleTechnique(h, timed(), 0, 0, 3, 'slide').notes[0].technique).toBe('slide');
    expect(toggleTechnique(a, timed(), 1, 0, 3, 'bend')).toBe(a);
  });

  it('finds a note by its cell', () => {
    const a = writeFret(emptyTab(), timed(), 3, 5, 1, 7, T0);
    expect(noteIn(a, timed(), 3, 5, 1)?.fret).toBe(7);
    expect(noteIn(a, timed(), 3, 5, 2)).toBeUndefined();
    expect(noteIn(a, timed(), 3, 4, 1)).toBeUndefined();
  });
});

describe('strings and pitch', () => {
  it('names the strings lowest first with the highest E small', () => {
    expect(stringLetters(TUNINGS[0])).toEqual(['E', 'A', 'D', 'G', 'B', 'e']);
    expect(stringLetters(TUNINGS.find((t) => t.id === 'dropD')!)).toEqual(['D', 'A', 'D', 'G', 'B', 'e']);
    expect(stringLetters(TUNINGS.find((t) => t.id === 'dadgad')!)).toEqual(['D', 'A', 'D', 'G', 'A', 'D']);
  });

  it('adds the capo to the fret, and has no pitch for a deadened note', () => {
    const std = tuningOf(undefined);
    expect(pitchOf(std, { string: 0, fret: 0 }, 0)).toBe(40);
    expect(pitchOf(std, { string: 5, fret: 3 }, 2)).toBe(69);
    expect(pitchOf(std, { string: 0, fret: 0, muted: true }, 0)).toBeNull();
  });

  it('falls back to standard for a tuning it does not know', () => {
    expect(tuningOf({ tab: { on: true, tuning: 'nope', notes: [] } }).id).toBe('standard');
  });

  it('gives every tuning six strings, lowest first', () => {
    for (const t of TUNINGS) {
      expect(t.open).toHaveLength(6);
      expect(t.open[0]).toBeLessThan(t.open[1]);
    }
  });
});

describe('the tab on a track', () => {
  const song = (): Song => takeToNewTrack(addTake(newSong('Song', T0), take('a'), T0), 'a', T0);
  function take(id: string): Take {
    return { id, file: `audio/${id}.m4a`, name: id, duration: 8, recordedAt: T0.toISOString(), starred: false, note: '' };
  }

  it('is for a track of recordings only', () => {
    expect(canTab({})).toBe(true);
    expect(canTab({ drums: {} as never })).toBe(false);
    expect(canTab({ notes: { notes: [] } })).toBe(false);
    expect(canTab({ reference: true })).toBe(false);
  });

  it('shows its row only while it is on', () => {
    const s = song();
    expect(showsTab(s.tracks[0])).toBe(false);
    expect(showsTab(editTrack(s, s.tracks[0].id, { tab: { on: true, notes: [] } }, T1).tracks[0])).toBe(true);
    expect(showsTab(editTrack(s, s.tracks[0].id, { tab: { on: false, notes: [] } }, T1).tracks[0])).toBe(false);
  });

  it('counts bars up to the last note and the end of what plays', () => {
    const s = { ...song(), bpm: 120, beatsPerBar: 4 };
    s.tracks[0].clips = [{ id: 'c', takeId: 'a', start: 0, offset: 0, length: 8 }];
    expect(barCount(s, undefined)).toBe(4);
    expect(barCount(s, writeFret(emptyTab(), s, 9, 0, 0, 1, T0))).toBe(10);
    expect(barCount({ ...s, bpm: null as unknown as number }, undefined)).toBe(1);
  });

  it('says what is written while the section is shut', () => {
    expect(tabSummary({})).toBe('None written');
    expect(tabSummary({ tab: { on: true, notes: [] } })).toBe('Shown, no notes yet');
    const one = writeFret(emptyTab(), timed(), 0, 0, 0, 0, T0);
    expect(tabSummary({ tab: { ...one, on: false } })).toBe('1 note');
    expect(tabSummary({ tab: { ...one, on: true } })).toBe('1 note, shown on the Tracks tab');
  });

  it('survives being saved and loaded', () => {
    const s = song();
    const tab: TrackTab = writeFret({ on: true, tuning: 'dropD', notes: [] }, { ...timed() }, 0, 0, 0, 0, T0);
    const saved = editTrack(s, s.tracks[0].id, { tab }, T1);
    expect(parseSong(serializeSong(saved)).tracks[0].tab).toEqual(tab);
  });
});

describe('merging', () => {
  function base(): Song {
    const t: Take = { id: 'a', file: 'audio/a.m4a', name: 'a', duration: 8, recordedAt: T0.toISOString(), starred: false, note: '' };
    const s = takeToNewTrack(addTake({ ...newSong('Song', T0), bpm: 120, beatsPerBar: 4 }, t, T0), 'a', T0);
    return editTrack(s, s.tracks[0].id, { tab: { on: true, notes: [] } }, T0);
  }
  const write = (s: Song, bar: number, slot: number, string: number, fret: number, at: Date): Song => {
    const tab = s.tracks[0].tab!;
    return editTrack(s, s.tracks[0].id, { tab: writeFret(tab, s, bar, slot, string, fret, at) }, at);
  };

  it('keeps notes written on both devices', () => {
    const b = base();
    const mac = write(b, 0, 0, 0, 3, T1);
    const phone = write(b, 1, 0, 2, 5, T2);
    const merged = mergeSong(b, mac, phone);
    expect(merged.tracks[0].tab!.notes.map((n) => n.fret).sort()).toEqual([3, 5]);
    expect(merged.tracks[0].tab!.notes.map((n) => n.start)).toEqual([0, 2]);
  });

  it('keeps a note changed on one device and a note added on the other, and drops one erased on either', () => {
    const b = write(write(base(), 0, 0, 0, 3, T0), 0, 1, 1, 2, new Date(T0.getTime() + 1));
    const mac = write(b, 0, 0, 0, 7, T1);
    const phone = editTrack(b, b.tracks[0].id, { tab: eraseNote(b.tracks[0].tab!, b, 0, 1, 1) }, T2);
    const merged = mergeSong(b, mac, phone);
    expect(merged.tracks[0].tab!.notes.map((n) => n.fret)).toEqual([7]);
  });

  it('takes the other side whole when only one has a tab', () => {
    const b = takeToNewTrack(addTake(newSong('Song', T0), { id: 'a', file: 'audio/a.m4a', name: 'a', duration: 8, recordedAt: T0.toISOString(), starred: false, note: '' }, T0), 'a', T0);
    const phone = editTrack(b, b.tracks[0].id, { tab: { on: true, notes: [] } }, T2);
    expect(mergeSong(b, b, phone).tracks[0].tab).toEqual({ on: true, notes: [] });
  });
});

describe('loading', () => {
  it('drops a note it cannot place and puts the rest in range', () => {
    const tab = parseTab({
      on: true,
      tuning: 'dropD',
      notes: [
        { id: 'a', start: 1, string: 2, fret: 99 },
        { id: 'a', start: 2, string: 2, fret: 1 },
        { id: 'b', start: -4, string: 0, fret: 3, muted: true, technique: 'slide' },
        { id: 'c', start: 1, string: 9, fret: 1 },
        { id: 'd', start: 'x', string: 1, fret: 1 },
        { start: 1, string: 1, fret: 1 },
        { id: 'e', start: 3, string: 1, fret: 2, technique: 'whammy' },
      ],
    });
    expect(tab).toEqual({
      on: true,
      tuning: 'dropD',
      notes: [
        { id: 'b', start: 0, string: 0, fret: 0, muted: true, technique: 'slide' },
        { id: 'a', start: 1, string: 2, fret: 24 },
        { id: 'e', start: 3, string: 1, fret: 2 },
      ],
    });
  });

  it('reads no tab from nothing, and standard tuning as no key', () => {
    expect(parseTab(undefined)).toBeNull();
    expect(parseTab('x')).toBeNull();
    expect(parseTab({ on: false, tuning: 'standard', notes: 5 })).toEqual({ on: false, notes: [] });
    expect(parseTab({ on: true, tuning: 'banjo', notes: [] })).toEqual({ on: true, notes: [] });
  });
});

describe('the sample song', () => {
  it('has a tab on its guitar, on the grid and in range', () => {
    const song = demoSong(T0);
    const tab = song.tracks.find((t) => t.name === 'Guitar')!.tab!;
    expect(tab.on).toBe(true);
    expect(tab.notes.length).toBeGreaterThan(10);
    for (const n of tab.notes) {
      const at = cellOf(song, n.start);
      expect(startAt(song, at.bar, at.slot)).toBeCloseTo(n.start, 9);
      expect(n.string).toBeGreaterThanOrEqual(0);
      expect(n.string).toBeLessThan(6);
    }
    expect(notesInBar(tab, song, 0).map((n) => n.fret)).toEqual([3, 2, 0, 0, 0, 3]);
  });
});
