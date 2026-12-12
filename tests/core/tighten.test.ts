import { describe, expect, it } from 'vitest';
import { addTake, addTrack, newSong, newTrack, replaceClipWith } from '../../src/core/song';
import { CUT_BEFORE, CUT_FADE, MIN_NOTE_GAP, noteOnsets, ONSET_BUCKET, rejoinTightened, strengthName, strengthOf, tightenClip, tightenedText, tightenHint } from '../../src/core/tighten';
import type { Clip } from '../../src/core/types';

const NOW = new Date(2026, 11, 12, 12);
const B = ONSET_BUCKET;

/** A take's loudness: a struck note at each of `notes` (take seconds), ringing down over 0.15 s, over a quiet room. */
function struck(seconds: number, notes: number[]): number[] {
  return Array.from({ length: Math.round(seconds / B) }, (_, i) => {
    let peak = 0.002;
    for (const t of [i * B, (i + 0.5) * B, (i + 1) * B - 1e-6]) for (const n of notes) if (t >= n) peak = Math.max(peak, 0.5 * Math.exp(-(t - n) / 0.15));
    return peak;
  });
}

const clipOf = (over: Partial<Clip> = {}): Clip => ({ id: 'c', takeId: 'g', start: 0, offset: 0, length: 4, ...over });
let n = 0;
const newId = () => `p${++n}`;

/** Where each piece's note lands on the timeline, for the pieces that start with one of `notes` (take seconds). */
function landings(clips: Clip[], notes: number[]): number[] {
  return notes.map((note) => {
    const piece = [...clips].reverse().find((c) => c.offset <= note && note < c.offset + c.length)!;
    return piece.start + (note - piece.offset);
  });
}

describe('noteOnsets', () => {
  it('finds where each struck note starts, within one bucket', () => {
    const notes = [0.506, 1.012, 1.517, 2.25];
    const found = noteOnsets(struck(3, notes), B, 0, 3);
    expect(found).toHaveLength(notes.length);
    found.forEach((t, i) => expect(Math.abs(t - notes[i])).toBeLessThanOrEqual(B));
  });

  it('counts the strings of one strum once, and a quiet room as nothing', () => {
    expect(noteOnsets(struck(2, [0.5, 0.52, 0.54]), B, 0, 2)).toHaveLength(1);
    expect(noteOnsets(struck(2, []), B, 0, 2)).toEqual([]);
    expect(noteOnsets(Array(400).fill(0), B, 0, 2)).toEqual([]);
  });

  it('looks only between from and to', () => {
    expect(noteOnsets(struck(3, [0.5, 1.5, 2.5]), B, 1, 2)).toHaveLength(1);
  });
});

describe('tightenClip', () => {
  // 120 BPM: a beat is 0.5 s and an eighth note 0.25 s.
  const notes = [0.27, 0.49, 0.77, 0.98, 1.26];
  const levels = struck(4, notes);
  const run = (strength: number, clip = clipOf(), beats = 0.5) => tightenClip({ clip, levels, bucket: B, bpm: 120, beats, strength, newId });

  it('at full strength puts every note on the nearest eighth note', () => {
    const r = run(1);
    expect(r.notes).toBe(5);
    expect(r.moved).toBe(5);
    // What comes before the first note stays where it was, as its own piece.
    expect(r.clips[0]).toMatchObject({ id: 'c', start: 0, offset: 0 });
    expect(r.clips).toHaveLength(6);
    landings(r.clips, notes).forEach((t, i) => expect(t).toBeCloseTo([0.25, 0.5, 0.75, 1, 1.25][i], 2));
    expect(r.furthest).toBeCloseTo(0.025, 2);
  });

  it('at a lower strength moves each note that part of the way', () => {
    const r = run(0.5);
    landings(r.clips, notes).forEach((t, i) => expect(t).toBeCloseTo((notes[i] + [0.25, 0.5, 0.75, 1, 1.25][i]) / 2, 2));
  });

  it('leaves no gap and plays no attack twice where two pieces meet', () => {
    const r = run(1);
    for (let i = 1; i < r.clips.length; i++) {
      const prev = r.clips[i - 1];
      const next = r.clips[i];
      // They overlap by exactly the crossfade.
      expect(prev.start + prev.length - next.start).toBeCloseTo(CUT_FADE, 6);
      expect(prev.fadeOut).toBe(CUT_FADE);
      expect(next.fadeIn).toBe(CUT_FADE);
      const note = notes[i - 1];
      // The piece before ends before this note's attack, and this one begins before it, after the last note.
      expect(prev.offset + prev.length).toBeLessThan(note);
      expect(next.offset).toBeLessThanOrEqual(note - CUT_BEFORE + 1e-9);
      if (i > 1) expect(next.offset).toBeGreaterThan(notes[i - 2]);
    }
  });

  it('fills the gap behind a note that moved later with the sound before it', () => {
    // The 0.49 note moves 10 ms later and the 0.27 note 20 ms earlier: its piece reaches 30 ms further back.
    const r = run(1);
    const piece = r.clips[2];
    expect(piece.offset).toBeCloseTo(0.49 - CUT_BEFORE - 0.03, 6);
  });

  it('keeps the clip with no cuts when the notes are already on the grid', () => {
    const onGrid = struck(4, [0.25, 0.5, 0.75]);
    const r = tightenClip({ clip: clipOf(), levels: onGrid, bucket: B, bpm: 120, beats: 0.5, strength: 1, newId });
    expect(r.moved).toBe(0);
    expect(r.clips).toEqual([clipOf()]);
  });

  it('keeps a note that would land on the one before it with that one', () => {
    // On the beat, 0.44 and 0.56 both go to 0.5: one piece for both.
    const close = struck(4, [0.44, 0.56, 1.03]);
    const r = tightenClip({ clip: clipOf(), levels: close, bucket: B, bpm: 120, beats: 1, strength: 1, newId });
    expect(r.notes).toBe(3);
    expect(r.clips).toHaveLength(3);
    expect(r.clips[2].offset).toBeGreaterThan(0.56 + MIN_NOTE_GAP);
  });

  it('counts the grid from the song start, not the clip start, and keeps the clip fades at its ends', () => {
    // The clip plays take time 1 to 4 from song time 2, so take time 1.27 plays at 2.27.
    const clip = clipOf({ start: 2, offset: 1, length: 3, fadeIn: 0.2, fadeOut: 0.5 });
    const late = struck(5, [1.27, 1.77]);
    const r = tightenClip({ clip, levels: late, bucket: B, bpm: 120, beats: 0.5, strength: 1, newId });
    landings(r.clips, [1.27, 1.77]).forEach((t, i) => expect(t).toBeCloseTo([2.25, 2.75][i], 2));
    expect(r.clips[0].fadeIn).toBe(0.2);
    expect(r.clips[r.clips.length - 1].fadeOut).toBe(0.5);
    expect(r.clips[r.clips.length - 1].offset + r.clips[r.clips.length - 1].length).toBeCloseTo(4, 6);
  });

  it('gives a clip that starts on its first note no piece before it, and never starts before the song', () => {
    const clip = clipOf({ start: 0, offset: 0.02, length: 2 });
    const early = struck(3, [0.03, 0.52]);
    const r = tightenClip({ clip, levels: early, bucket: B, bpm: 120, beats: 0.5, strength: 1, newId });
    expect(r.clips).toHaveLength(2);
    expect(r.clips[0].start).toBe(0);
    expect(r.clips[0].offset).toBeCloseTo(0.03, 6);
  });
});

describe('tightenedText', () => {
  it('says how far the notes moved, or why none did', () => {
    expect(tightenedText({ notes: 16, moved: 16, furthest: 0.0312 }, 'eighth note')).toBe('Moved 16 notes. The furthest moved 31 ms. Undo, at the top of the screen, puts the clip back as it was.');
    expect(tightenedText({ notes: 3, moved: 1, furthest: 0.0002 }, 'beat')).toMatch(/^Moved 1 note\. The furthest moved 1 ms\./);
    expect(tightenedText({ notes: 3, moved: 0, furthest: 0 }, 'beat')).toBe('The notes in this clip are already on the nearest beat.');
    expect(tightenedText({ notes: 0, moved: 0, furthest: 0 }, 'beat')).toMatch(/^Couldn't find where the notes start/);
  });

  it('names a strength, and says how far it moves the notes', () => {
    expect([0.25, 0.6, 0.95, 1].map(strengthName)).toEqual(['Light', 'Medium', 'Medium', 'Full']);
    expect([0.1, 0.62, 0.98, 2].map(strengthOf)).toEqual([0.25, 0.6, 1, 1]);
    expect(tightenHint(0.6, 'eighth note')).toBe('Cuts the clip where each note starts and moves each one part of the way to the nearest eighth note.');
    expect(tightenHint(1, 'beat')).toBe('Cuts the clip where each note starts and moves each one all the way to the nearest beat.');
  });
});

describe('replaceClipWith', () => {
  it('puts the pieces where the clip was in its track', () => {
    let s = newSong('Porch Light', NOW);
    s = addTake(s, { id: 'g', file: 'audio/g.m4a', name: 'Guitar', duration: 10, recordedAt: NOW.toISOString(), starred: false, note: '' }, NOW);
    s = addTrack(s, { ...newTrack('Guitar', NOW), id: 'gt', clips: [clipOf({ id: 'a', length: 1 }), clipOf({ id: 'b', start: 2 }), clipOf({ id: 'z', start: 6 })] }, NOW);
    const out = replaceClipWith(s, 'b', [clipOf({ id: 'b', start: 2, length: 1 }), clipOf({ id: 'b2', start: 3, offset: 1, length: 3 })], NOW);
    expect(out.tracks[0].clips.map((c) => c.id)).toEqual(['a', 'b', 'b2', 'z']);
  });
});

describe('rejoinTightened', () => {
  function tightened() {
    let s = newSong('Porch Light', NOW);
    s = addTake(s, { id: 'g', file: 'audio/g.m4a', name: 'Guitar', duration: 10, recordedAt: NOW.toISOString(), starred: false, note: '' }, NOW);
    const original = clipOf();
    s = addTrack(s, { ...newTrack('Guitar', NOW), id: 'gt', clips: [clipOf({ id: 'a', start: 5, length: 1 }), original] }, NOW);
    const r = tightenClip({ clip: original, levels: struck(4, [0.27, 0.49, 0.77]), bucket: B, bpm: 120, beats: 0.5, strength: 1, newId });
    return { song: replaceClipWith(s, 'c', r.clips, NOW), original, pieces: r.clips };
  }

  it('puts the clip back as it was, where it was, for tightening again', () => {
    const { song, original, pieces } = tightened();
    expect(song.tracks[0].clips).toHaveLength(1 + pieces.length);
    const back = rejoinTightened(song, original, pieces, NOW)!;
    expect(back.tracks[0].clips).toEqual([clipOf({ id: 'a', start: 5, length: 1 }), original]);
  });

  it("leaves the pieces alone once one of them was moved", () => {
    const { song, original, pieces } = tightened();
    const moved = replaceClipWith(song, pieces[2].id, [{ ...pieces[2], start: pieces[2].start + 0.1 }], NOW);
    expect(rejoinTightened(moved, original, pieces, NOW)).toBeNull();
    expect(rejoinTightened(replaceClipWith(song, pieces[1].id, [], NOW), original, pieces, NOW)).toBeNull();
  });
});
