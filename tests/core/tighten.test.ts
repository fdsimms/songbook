import { describe, expect, it } from 'vitest';
import { addTake, addTrack, newSong, newTrack, replaceClipWith } from '../../src/core/song';
import { CUT_BEFORE, CUT_FADE, gridName, gridSeconds, MIN_NOTE_GAP, nearestOnGrid, noteOnsets, swingApplies, tightenFiles, tightenInSong, type ClipTightening, ONSET_BUCKET, piecesIntact, rejoinTightened, strengthName, strengthReadout, strengthOf, tightenClip, tightenedText, tightenHint } from '../../src/core/tighten';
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

const RATE = 44100;

/** A recording's loudness as the engine reads it: the loudest sample of each bucket. */
function peaksOf(samples: Float32Array): number[] {
  const per = Math.round(B * RATE);
  const out: number[] = [];
  for (let i = 0; i < samples.length; i += per) {
    let peak = 0;
    for (let j = i; j < Math.min(samples.length, i + per); j++) peak = Math.max(peak, Math.abs(samples[j]));
    out.push(peak);
  }
  return out;
}

/** A low voice holding "ah" at `hz` from `from` seconds on: a pulse each cycle, ringing through a vowel's three resonances. */
function heldVowel(hz: number, seconds: number, from: number): Float32Array {
  const out = new Float32Array(Math.round(RATE * seconds));
  for (let t = from * RATE; t < out.length; t += RATE / hz) {
    const at = Math.round(t);
    for (const [at2, wide] of [[650, 80], [1100, 90], [2500, 120]]) {
      for (let i = 0; i < 2000 && at + i < out.length; i++) out[at + i] += Math.exp((-Math.PI * wide * i) / RATE) * Math.sin((2 * Math.PI * at2 * i) / RATE);
    }
  }
  const loudest = out.reduce((a, b) => Math.max(a, Math.abs(b)), 0);
  return out.map((v) => (v * 0.5) / loudest);
}

/** Bass notes at `hz`, one starting at each of `starts` (seconds) and dying away over a second and a half. */
function bassNotes(hz: number, seconds: number, starts: number[]): Float32Array {
  const out = new Float32Array(Math.round(RATE * seconds));
  starts.forEach((from, k) => {
    const to = Math.round((starts[k + 1] ?? seconds) * RATE);
    for (let i = Math.round(from * RATE); i < to; i++) {
      const t = i / RATE - from;
      let v = 0;
      for (let h = 1; h <= 8; h++) v += Math.sin(2 * Math.PI * hz * h * t + h * h * 0.7) / h;
      out[i] = 0.2 * v * Math.exp(-t / 1.5);
    }
  });
  return out;
}

describe('noteOnsets on low notes', () => {
  it('hears a held low note as one note, not one for every swing of its wave', () => {
    for (const hz of [85, 100, 130, 180]) {
      const found = noteOnsets(peaksOf(heldVowel(hz, 2.5, 0.5)), B, 0, 2.5);
      expect(found).toHaveLength(1);
      expect(Math.abs(found[0] - 0.5)).toBeLessThanOrEqual(B + 1e-9);
    }
    // Down to a bass's low E and a five-string's low B.
    for (const hz of [30.9, 41.2, 55, 98]) expect(noteOnsets(peaksOf(bassNotes(hz, 2.5, [0.5])), B, 0, 2.5)).toHaveLength(1);
  });

  it('still finds each note of a bass line', () => {
    const starts = [0.5, 1.02, 1.49, 2.01];
    const found = noteOnsets(peaksOf(bassNotes(41.2, 3, starts)), B, 0, 3);
    expect(found).toHaveLength(starts.length);
    found.forEach((t, i) => expect(Math.abs(t - starts[i])).toBeLessThanOrEqual(2 * B + 1e-9));
  });

  it('leaves a held low note in one piece', () => {
    const levels = peaksOf(heldVowel(100, 2.5, 0.5));
    const r = tightenClip({ clip: clipOf({ start: 0.03, length: 2.5 }), levels, bucket: B, bpm: 120, unit: 4, grid: 0.5, swing: 0, strength: 1, origin: 0, newId });
    expect(r.notes).toBe(1);
    expect(r.clips).toHaveLength(2);
  });
});

describe('tightenClip', () => {
  // 120 BPM: a beat is 0.5 s and an eighth note 0.25 s.
  const notes = [0.27, 0.49, 0.77, 0.98, 1.26];
  const levels = struck(4, notes);
  const run = (strength: number, clip = clipOf(), beats = 0.5) => tightenClip({ clip, levels, bucket: B, bpm: 120, unit: 4, grid: beats, swing: 0, strength, origin: 0, newId });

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

  it('keeps the clip\'s own volume on every piece', () => {
    const r = run(1, clipOf({ db: -3 }));
    expect(r.clips.length).toBeGreaterThan(1);
    expect(r.clips.every((c) => c.db === -3)).toBe(true);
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
    const r = tightenClip({ clip: clipOf(), levels: onGrid, bucket: B, bpm: 120, unit: 4, grid: 0.5, swing: 0, strength: 1, origin: 0, newId });
    expect(r.moved).toBe(0);
    expect(r.clips).toEqual([clipOf()]);
  });

  it('keeps a note that would land on the one before it with that one', () => {
    // On the beat, 0.44 and 0.56 both go to 0.5: one piece for both.
    const close = struck(4, [0.44, 0.56, 1.03]);
    const r = tightenClip({ clip: clipOf(), levels: close, bucket: B, bpm: 120, unit: 4, grid: 1, swing: 0, strength: 1, origin: 0, newId });
    expect(r.notes).toBe(3);
    expect(r.clips).toHaveLength(3);
    expect(r.clips[2].offset).toBeGreaterThan(0.56 + MIN_NOTE_GAP);
  });

  it('counts the grid from the song start, not the clip start, and keeps the clip fades at its ends', () => {
    // The clip plays take time 1 to 4 from song time 2, so take time 1.27 plays at 2.27.
    const clip = clipOf({ start: 2, offset: 1, length: 3, fadeIn: 0.2, fadeOut: 0.5 });
    const late = struck(5, [1.27, 1.77]);
    const r = tightenClip({ clip, levels: late, bucket: B, bpm: 120, unit: 4, grid: 0.5, swing: 0, strength: 1, origin: 0, newId });
    landings(r.clips, [1.27, 1.77]).forEach((t, i) => expect(t).toBeCloseTo([2.25, 2.75][i], 2));
    expect(r.clips[0].fadeIn).toBe(0.2);
    expect(r.clips[r.clips.length - 1].fadeOut).toBe(0.5);
    expect(r.clips[r.clips.length - 1].offset + r.clips[r.clips.length - 1].length).toBeCloseTo(4, 6);
  });

  it('never reaches back before the clip when its first note moves later: what is before the note moves with it', () => {
    // The first note is 0.12 s in and has 0.18 s to go: there isn't that much of the clip to fill the gap with.
    const late = struck(4, [0.12, 0.62, 1.1, 1.63]);
    const clip = clipOf({ start: 0.7, offset: 0, length: 3 });
    for (const strength of [0.6, 1]) {
      const r = tightenClip({ clip, levels: late, bucket: B, bpm: 120, unit: 4, grid: 1, swing: 0, strength, origin: 0, newId });
      expect(Math.min(...r.clips.map((c) => c.offset))).toBeGreaterThanOrEqual(0);
      expect(r.clips[0]).toMatchObject({ id: 'c', offset: 0 });
      expect(r.clips[0].start).toBeCloseTo(0.7 + 0.18 * strength, 2);
      expect(landings(r.clips, [0.12])[0]).toBeCloseTo(0.82 + 0.18 * strength, 2);
    }
    // Nor to what was trimmed off the front.
    const trimmed = tightenClip({ clip: clipOf({ start: 0.7, offset: 1, length: 2 }), levels: struck(4, [1.12, 1.62]), bucket: B, bpm: 120, unit: 4, grid: 1, swing: 0, strength: 1, origin: 0, newId });
    expect(trimmed.clips[0].offset).toBe(1);
  });

  it('gives a clip that starts on its first note no piece before it, and never starts before the song', () => {
    const clip = clipOf({ start: 0, offset: 0.02, length: 2 });
    const early = struck(3, [0.03, 0.52]);
    const r = tightenClip({ clip, levels: early, bucket: B, bpm: 120, unit: 4, grid: 0.5, swing: 0, strength: 1, origin: 0, newId });
    expect(r.clips).toHaveLength(2);
    expect(r.clips[0].start).toBe(0);
    expect(r.clips[0].offset).toBeCloseTo(0.03, 6);
  });
});

describe('tightenedText', () => {
  it('says how far the notes moved, or why none did', () => {
    expect(tightenedText({ notes: 16, moved: 16, furthest: 0.0312, clips: 1 }, 'eighth note', false)).toBe('Moved 16 notes. The furthest moved 31 ms. Undo, at the top of the screen, puts the clip back as it was.');
    expect(tightenedText({ notes: 3, moved: 1, furthest: 0.0002, clips: 1 }, 'beat', false)).toMatch(/^Moved 1 note\. The furthest moved 1 ms\./);
    expect(tightenedText({ notes: 3, moved: 0, furthest: 0, clips: 0 }, 'beat', false)).toBe('The notes in this clip are already on the nearest beat.');
    expect(tightenedText({ notes: 0, moved: 0, furthest: 0, clips: 0 }, 'beat', false)).toMatch(/^Couldn't find where the notes start/);
  });

  it('names a strength, and says how far it moves the notes', () => {
    expect([0.25, 0.6, 0.95, 1].map(strengthName)).toEqual(['Light', 'Medium', 'Medium', 'Full']);
    expect([0.25, 0.6, 1].map(strengthReadout)).toEqual(['Light, 25%', 'Medium, 60%', 'Full, 100%']);
    expect([0.1, 0.62, 0.98, 2].map(strengthOf)).toEqual([0.25, 0.6, 1, 1]);
    expect(tightenHint(0.6, 'eighth note', null)).toBe('Cuts the clip where each note starts and moves each one part of the way to the nearest eighth note.');
    expect(tightenHint(1, 'beat', null)).toBe('Cuts the clip where each note starts and moves each one all the way to the nearest beat.');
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
    const r = tightenClip({ clip: original, levels: struck(4, [0.27, 0.49, 0.77]), bucket: B, bpm: 120, unit: 4, grid: 0.5, swing: 0, strength: 1, origin: 0, newId });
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

describe('swing and triplets', () => {
  it('puts every second grid point late by the swing, as a drum beat swings', () => {
    // Eighth notes at 120 BPM are 0.25 s apart: with 30% swing the off-beats are at 0.325, 0.825...
    expect(nearestOnGrid(0.31, 0.25, 0.3, 0)).toBeCloseTo(0.325, 9);
    expect(nearestOnGrid(0.52, 0.25, 0.3, 0)).toBeCloseTo(0.5, 9);
    expect(nearestOnGrid(0.8, 0.25, 0.3, 0)).toBeCloseTo(0.825, 9);
    expect(nearestOnGrid(0.8, 0.25, 0, 0)).toBeCloseTo(0.75, 9);
    // Counted from bar 1: with bar 1 at 0.1 s, the swung off-beat after it is at 0.1 + 0.325.
    expect(nearestOnGrid(0.41, 0.25, 0.3, 0.1)).toBeCloseTo(0.425, 9);
  });

  it('pulls a shuffle to its swing rather than straight', () => {
    const notes = [0.51, 0.84, 1.02, 1.31];
    const levels = struck(3, notes);
    const swung = tightenClip({ clip: clipOf(), levels, bucket: B, bpm: 120, unit: 4, grid: 0.5, swing: 0.3, strength: 1, origin: 0, newId });
    landings(swung.clips, notes).forEach((t, i) => expect(t).toBeCloseTo([0.5, 0.825, 1, 1.325][i], 2));
  });

  it('divides a beat in three for triplets, and never swings a beat or a triplet', () => {
    const notes = [0.51, 0.68, 0.82, 1.01];
    const levels = struck(3, notes);
    const r = tightenClip({ clip: clipOf(), levels, bucket: B, bpm: 120, unit: 4, grid: 1 / 3, swing: 0.3, strength: 1, origin: 0, newId });
    landings(r.clips, notes).forEach((t, i) => expect(t).toBeCloseTo([0.5, 0.5 + 1 / 6, 0.5 + 2 / 6, 1][i], 2));
    expect([1, 0.5, 1 / 3, 0.25].map(swingApplies)).toEqual([false, true, false, true]);
    expect(gridName(0.5, 0.3)).toBe('swung eighth note');
    expect(gridName(0.5, 0.01)).toBe('eighth note');
    expect(gridName(1 / 3, 0.3)).toBe('eighth-note triplet');
  });

  it('pulls toward real note values in 6/8 and 2/2, a beat being the note the tempo counts', () => {
    // 6/8 at 120: an eighth note is a beat, half a second.
    expect(gridSeconds(120, 8, 0.5)).toBeCloseTo(0.5);
    expect(gridSeconds(120, 8, 0.25)).toBeCloseTo(0.25);
    expect(gridSeconds(120, 8, 1)).toBeCloseTo(0.5);
    // 2/2 at 120: a half note is a beat, so an eighth note is a quarter of one.
    expect(gridSeconds(120, 2, 0.5)).toBeCloseTo(0.125);
    expect(gridSeconds(120, 2, 1)).toBeCloseTo(0.5);
    // 4/4 as it always was.
    expect(gridSeconds(120, 4, 0.25)).toBeCloseTo(0.125);
    // Toward eighth notes in 6/8: 1.3 goes to 1.5, where a sixteenth-note grid would take it to 1.25.
    const notes = [0.55, 1.3];
    const r = tightenClip({ clip: clipOf(), levels: struck(3, notes), bucket: B, bpm: 120, unit: 8, grid: 0.5, swing: 0, strength: 1, origin: 0, newId });
    landings(r.clips, notes).forEach((t, i) => expect(t).toBeCloseTo([0.5, 1.5][i], 2));
  });
});

describe('piecesIntact', () => {
  const pieces: Clip[] = [clipOf({ id: 'a', length: 1, db: -3, fadeOut: 0.01 }), clipOf({ id: 'b', start: 1, offset: 1, length: 1, db: -3, fadeIn: 0.01 })];
  const songWith = (clips: Clip[]) => addTrack(newSong('Porch Light', NOW), { ...newTrack('Guitar', NOW), id: 'gt', clips }, NOW);

  it("still holds once a save or a reload has listed a clip's fields in another order", () => {
    // What a merge or `parseSong` gives back: the same clip, `db` after the fades.
    const reordered = pieces.map(({ id, takeId, start, offset, length, db, ...fades }): Clip => ({ id, takeId, start, offset, length, ...fades, db }));
    expect(JSON.stringify(reordered)).not.toBe(JSON.stringify(pieces));
    expect(piecesIntact(songWith(reordered), pieces)).toBe(true);
  });

  it("doesn't hold once a piece was moved, trimmed, faded or removed", () => {
    expect(piecesIntact(songWith(pieces), pieces)).toBe(true);
    expect(piecesIntact(songWith([{ ...pieces[0], start: 0.1 }, pieces[1]]), pieces)).toBe(false);
    expect(piecesIntact(songWith([pieces[0], { ...pieces[1], length: 0.5 }]), pieces)).toBe(false);
    expect(piecesIntact(songWith([pieces[0], { ...pieces[1], fadeOut: 0.2 }]), pieces)).toBe(false);
    const { db: _db, ...quiet } = pieces[0];
    expect(piecesIntact(songWith([quiet, pieces[1]]), pieces)).toBe(false);
    expect(piecesIntact(songWith([pieces[0]]), pieces)).toBe(false);
  });
});

describe('tightenInSong', () => {
  // A Guitar with two clips of one take: take time 0 to 2 at song time 0, and take time 4 to 6 at song time 4.
  const notes = [0.27, 0.49, 0.77, 4.27, 4.49, 4.77];
  const levels = { 'audio/g.m4a': struck(8, notes) };
  function song() {
    let s = newSong('Porch Light', NOW);
    s = addTake(s, { id: 'g', file: 'audio/g.m4a', name: 'Guitar', duration: 8, recordedAt: NOW.toISOString(), starred: false, note: '' }, NOW);
    return addTrack(s, { ...newTrack('Guitar', NOW), id: 'gt', clips: [clipOf({ id: 'v', length: 2 }), clipOf({ id: 'k', start: 4, offset: 4, length: 2 })] }, NOW);
  }
  const run = (s: ReturnType<typeof song>, clipId: string, whole: boolean, made: ClipTightening[] = [], strength = 1) =>
    tightenInSong({ song: s, clipId, whole, made, levels, bpm: 120, grid: 0.5, swing: 0, strength, newId, now: NOW })!;

  it('reads the recordings of the clip, or of every clip on its track', () => {
    expect(tightenFiles(song(), 'v', false)).toEqual(['audio/g.m4a']);
    expect(tightenFiles(song(), 'v', true)).toEqual(['audio/g.m4a']);
    expect(tightenFiles(song(), 'gone', true)).toEqual([]);
  });

  it('tightens one clip, or every clip on the track', () => {
    const one = run(song(), 'v', false);
    expect(one.result).toMatchObject({ clips: 1, moved: 3 });
    expect(one.song.tracks[0].clips.filter((c) => c.id === 'k')).toHaveLength(1);
    const all = run(song(), 'v', true);
    expect(all.result).toMatchObject({ clips: 2, moved: 6, notes: 6 });
    expect(all.made).toHaveLength(2);
    landings(all.song.tracks[0].clips, notes).forEach((t, i) => expect(t).toBeCloseTo([0.25, 0.5, 0.75, 4.25, 4.5, 4.75][i], 2));
  });

  it('starts over from the clips as they were when pressed again', () => {
    const first = run(song(), 'v', true);
    const again = run(first.song, 'v', true, first.made, 0.5);
    expect(again.made).toHaveLength(2);
    landings(again.song.tracks[0].clips, notes).forEach((t, i) => expect(t).toBeCloseTo((notes[i] + [0.25, 0.5, 0.75, 4.25, 4.5, 4.75][i]) / 2, 2));
    expect(again.song.tracks[0].clips).toHaveLength(first.song.tracks[0].clips.length);
    // Back to one clip only: the other clip's pieces stay as they are.
    const single = run(first.song, 'v', false, first.made, 0.5);
    expect(single.made).toHaveLength(2);
    expect(single.song.tracks[0].clips.filter((c) => c.start >= 4)).toEqual(first.song.tracks[0].clips.filter((c) => c.start >= 4));
  });

  it("leaves a clip whose recording wasn't read as it is", () => {
    const r = tightenInSong({ song: song(), clipId: 'v', whole: true, made: [], levels: {}, bpm: 120, grid: 0.5, swing: 0, strength: 1, newId, now: NOW })!;
    expect(r.result).toMatchObject({ clips: 0, notes: 0 });
    expect(r.song.tracks[0].clips.map((c) => c.id)).toEqual(['v', 'k']);
  });

  it('says how many clips moved for a track', () => {
    expect(tightenedText({ notes: 6, moved: 6, furthest: 0.03, clips: 2 }, 'eighth note', true)).toBe('Moved 6 notes in 2 clips. The furthest moved 30 ms. Undo, at the top of the screen, puts the track back as it was.');
    expect(tightenedText({ notes: 0, moved: 0, furthest: 0, clips: 0 }, 'beat', true)).toMatch(/^Couldn't find where the notes start on this track\./);
    expect(tightenHint(1, 'beat', 'Guitar')).toBe('Cuts every clip on the Guitar track where each note starts and moves each one all the way to the nearest beat.');
  });
});
