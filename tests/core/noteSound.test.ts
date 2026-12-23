import { describe, expect, it } from 'vitest';
import { canClean } from '../../src/core/clean';
import { mergeSong } from '../../src/core/merge';
import {
  KEYS_TRACK_NAME,
  MAX_NOTE_SECONDS,
  addNotesFromTake,
  clearNotes,
  firstClipOf,
  heardNotesRefusal,
  notePlan,
  notesForClip,
  notesFromFrames,
  notesKey,
  notesPlaced,
  notesRefusal,
  noteTakeId,
  placeNotes,
  renderNotes,
  SOFT_KNEE,
  SOFT_TOP,
  softClip,
  velocityGain,
} from '../../src/core/noteSound';
import { DEFAULT_NOTE_VOICE, MOST_NOTES, newNoteTrack, parseNoteTrack, setNoteVoice, voiceOf } from '../../src/core/noteTrack';
import { hasSoundRow } from '../../src/core/trackPanel';
import { newSong, parseSong, removeTrack, serializeSong } from '../../src/core/song';
import { ANALYSIS_RATE, HOP, FRAME, LOWEST_NOTE, SYNTH_VOICES, hearTake, frameTime, noteFrequency } from '../../src/core/synth';
import { canTune } from '../../src/core/tune';
import { isAutomatic } from '../../src/core/jobs';
import { demoSong } from '../../src/state/demo';
import { isSweep } from '../../src/core/sweep';
import type { Note, Song, Take, Track } from '../../src/core/types';

const T0 = new Date(2026, 11, 11, 12);
const T1 = new Date(2026, 11, 11, 12, 5);
const RATE = 8000;

const note = (id: string, pitch: number, start: number, length = 0.5, velocity = 90): Note => ({ id, pitch, start, length, velocity });

function withNotes(notes: Note[], voice?: 'warm'): { song: Song; track: Track } {
  const base = newNoteTrack('Keys', T0);
  const track = { ...base, notes: { notes, ...(voice ? { voice } : {}) } };
  return { song: { ...newSong('Song', T0), tracks: [track] }, track };
}

describe('velocity', () => {
  it('is full at 127, quieter below it, and never silent', () => {
    expect(velocityGain(127)).toBe(1);
    expect(velocityGain(64)).toBeLessThan(velocityGain(100));
    expect(velocityGain(1)).toBeGreaterThan(0.01);
    expect(velocityGain(500)).toBe(1);
  });
});

describe('the plan', () => {
  it('has none for a track with no notes, or one that is not a note track', () => {
    expect(notePlan(withNotes([]).track, null)).toBeNull();
    expect(notePlan({ ...newNoteTrack('x', T0), notes: undefined }, null)).toBeNull();
  });

  it('ends a second after the last note so it can ring out, on the soft voice until one is chosen', () => {
    const plan = notePlan(withNotes([note('a', 60, 1, 2)]).track, null)!;
    expect(plan.seconds).toBe(4);
    expect(plan.voice).toBe(DEFAULT_NOTE_VOICE);
  });

  it('keys on what is heard: pitch, time, length, velocity and voice, but not ids', () => {
    const key = (notes: Note[], voice?: 'warm') => notePlan(withNotes(notes, voice).track, null)!.key;
    const base = key([note('a', 60, 0)]);
    expect(key([note('other-id', 60, 0)])).toBe(base);
    expect(key([note('a', 61, 0)])).not.toBe(base);
    expect(key([note('a', 60, 0.5)])).not.toBe(base);
    expect(key([note('a', 60, 0, 0.6)])).not.toBe(base);
    expect(key([note('a', 60, 0, 0.5, 91)])).not.toBe(base);
    expect(key([note('a', 60, 0)], 'warm')).not.toBe(base);
    expect(base.startsWith('n')).toBe(true);
  });

  it('refuses notes that go past ten minutes with a plain reason, and has no plan for them', () => {
    const { track } = withNotes([note('a', 60, MAX_NOTE_SECONDS - 0.5, 2)]);
    expect(notesRefusal(track)).toBe('Notes go up to 10 minutes. Keys goes on past that.');
    expect(notePlan(track, null)).toBeNull();
    expect(notesRefusal(withNotes([note('a', 60, 10)]).track)).toBeNull();
    // Right at the limit with the ring-out is still fine.
    expect(notePlan(withNotes([note('a', 60, MAX_NOTE_SECONDS - 2, 1)]).track, null)).not.toBeNull();
  });
});

describe('placing the sound, and noticing it is stale', () => {
  it('is placed as the only clip from the start, playing a take no recording list shows', () => {
    const { song, track } = withNotes([note('a', 60, 0)]);
    const plan = notePlan(track, null)!;
    expect(notesPlaced(song, track, plan)).toBe(false);
    const placed = placeNotes(song, track.id, plan, 'drums/x.m4a', T1);
    const t = placed.tracks[0];
    expect(t.clips).toEqual([{ id: `${noteTakeId(plan.key)}-clip`, takeId: noteTakeId(plan.key), start: 0, offset: 0, length: plan.seconds }]);
    expect(placed.takes[0]).toMatchObject({ id: noteTakeId(plan.key), file: 'drums/x.m4a', made: true, duration: plan.seconds });
    expect(notesPlaced(placed, t, plan)).toBe(true);
  });

  it('is stale once the notes or the voice change, and the old sound is dropped when the new one is placed', () => {
    const { song, track } = withNotes([note('a', 60, 0)]);
    const placed = placeNotes(song, track.id, notePlan(track, null)!, 'drums/a.m4a', T1);
    const moved = { ...placed, tracks: [{ ...placed.tracks[0], notes: { notes: [note('a', 62, 0)] } }] };
    expect(notesPlaced(moved, moved.tracks[0], notePlan(moved.tracks[0], null)!)).toBe(false);
    const again = placeNotes(moved, track.id, notePlan(moved.tracks[0], null)!, 'drums/b.m4a', T1);
    expect(again.takes.map((t) => t.file)).toEqual(['drums/b.m4a']);
    const voiced = setNoteVoice(again, track.id, 'bright', T1);
    expect(notesPlaced(voiced, voiced.tracks[0], notePlan(voiced.tracks[0], null)!)).toBe(false);
  });

  it('is stale when a clip no longer plays the sound where it is in the song, and not when one is only trimmed', () => {
    const { song, track } = withNotes([note('a', 60, 0)]);
    const plan = notePlan(track, null)!;
    const placed = placeNotes(song, track.id, plan, 'drums/a.m4a', T1);
    const clip = placed.tracks[0].clips[0];
    expect(notesPlaced(placed, { ...placed.tracks[0], clips: [{ ...clip, start: 1 }] }, plan)).toBe(false);
    expect(notesPlaced(placed, { ...placed.tracks[0], clips: [{ ...clip, length: 1 }] }, plan)).toBe(true);
    expect(notesPlaced(placed, { ...placed.tracks[0], clips: [] }, plan)).toBe(false);
  });

  it('keeps an existing take of the same sound, with the file found here', () => {
    const { song, track } = withNotes([note('a', 60, 0)]);
    const plan = notePlan(track, null)!;
    const once = placeNotes(song, track.id, plan, 'drums/a.m4a', T1);
    const twice = placeNotes(once, track.id, plan, 'drums/a.caf', T1);
    expect(twice.takes).toHaveLength(1);
    expect(twice.takes[0].file).toBe('drums/a.caf');
  });

  it('does nothing for a track that is not a note track', () => {
    const song = { ...newSong('S', T0), tracks: [{ ...newNoteTrack('x', T0), notes: undefined }] };
    const plan = notePlan(withNotes([note('a', 60, 0)]).track, null)!;
    expect(placeNotes(song, song.tracks[0].id, plan, 'f', T1)).toBe(song);
  });

  it('takes the sound off when there is nothing to play, keeping the notes', () => {
    const { song, track } = withNotes([note('a', 60, 0)]);
    const placed = placeNotes(song, track.id, notePlan(track, null)!, 'drums/a.m4a', T1);
    const emptied = { ...placed, tracks: [{ ...placed.tracks[0], notes: { notes: [] } }] };
    const cleared = clearNotes(emptied, track.id, T1);
    expect(cleared.tracks[0].clips).toEqual([]);
    expect(cleared.takes).toEqual([]);
    expect(clearNotes(cleared, track.id, T1)).toBe(cleared);
  });

  it('goes with the track when it is deleted', () => {
    const { song, track } = withNotes([note('a', 60, 0)]);
    const placed = placeNotes(song, track.id, notePlan(track, null)!, 'drums/a.m4a', T1);
    expect(removeTrack(placed, track.id, T1).takes).toEqual([]);
  });

  it('is the same take on two devices, so a merge keeps one', () => {
    const { song, track } = withNotes([note('a', 60, 0)]);
    const plan = notePlan(track, null)!;
    const mine = placeNotes(song, track.id, plan, 'drums/a.m4a', T1);
    const theirs = placeNotes(song, track.id, plan, 'drums/a.m4a', T1);
    expect(mergeSong(song, mine, theirs).takes).toHaveLength(1);
  });

  it('reads back from the song file with its voice', () => {
    const { song, track } = withNotes([note('a', 60, 0)], 'warm');
    const placed = placeNotes(song, track.id, notePlan(track, null)!, 'drums/a.m4a', T1);
    const back = parseSong(serializeSong(placed));
    expect(back.tracks[0].notes?.voice).toBe('warm');
    expect(back.takes[0].made).toBe(true);
  });
});

describe('the voice', () => {
  it('is kept only when it is not the default, and bad ones are ignored', () => {
    const { song, track } = withNotes([note('a', 60, 0)]);
    const warm = setNoteVoice(song, track.id, 'warm', T1);
    expect(voiceOf(warm.tracks[0])).toBe('warm');
    expect(setNoteVoice(warm, track.id, 'warm', T1)).toBe(warm);
    expect('voice' in setNoteVoice(warm, track.id, DEFAULT_NOTE_VOICE, T1).tracks[0].notes!).toBe(false);
    expect(parseNoteTrack({ notes: [], voice: 'warm' })?.voice).toBe('warm');
    expect(parseNoteTrack({ notes: [], voice: 'nonsense' })).toEqual({ notes: [] });
    expect(parseNoteTrack({ notes: [], voice: DEFAULT_NOTE_VOICE })).toEqual({ notes: [] });
  });

  it('does nothing for a track with no notes', () => {
    const song = { ...newSong('S', T0), tracks: [{ ...newNoteTrack('x', T0), notes: undefined }] };
    expect(setNoteVoice(song, song.tracks[0].id, 'warm', T1)).toBe(song);
  });

  it('merges: a voice chosen on one device and notes added on another are both kept', () => {
    const { song, track } = withNotes([note('a', 60, 0)]);
    const mine = setNoteVoice(song, track.id, 'bright', T1);
    const theirs = { ...song, tracks: [{ ...song.tracks[0], notes: { notes: [note('a', 60, 0), note('b', 62, 1)] } }] };
    const merged = mergeSong(song, mine, theirs).tracks[0].notes!;
    expect(merged.voice).toBe('bright');
    expect(merged.notes.map((n) => n.id)).toEqual(['a', 'b']);
  });
});

describe('rendering', () => {
  const run = (notes: Note[], voice: (typeof SYNTH_VOICES)[number], seconds: number) => {
    const g = renderNotes(notes, voice, seconds, RATE);
    let step = g.next();
    while (!step.done) step = g.next();
    return step.value;
  };
  const peak = (a: Float32Array, from = 0, to = a.length) => {
    let p = 0;
    for (let i = from; i < to; i++) p = Math.max(p, Math.abs(a[i]));
    return p;
  };

  it('makes the length asked for, silent before the first note and after the release', () => {
    const out = run([note('a', 69, 1, 0.5)], 'bright', 3);
    expect(out.length).toBe(3 * RATE);
    expect(peak(out, 0, RATE - 1)).toBe(0);
    expect(peak(out, RATE + 1000, Math.round(1.5 * RATE))).toBeGreaterThan(0.1);
    expect(peak(out, Math.round(1.5 * RATE + 0.1 * RATE) + 1)).toBe(0);
  });

  it('starts and ends every note at silence, so no voice clicks', () => {
    for (const voice of SYNTH_VOICES) {
      const out = run([note('a', 60, 0.2, 0.3)], voice, 2);
      expect(Math.abs(out[Math.round(0.2 * RATE)])).toBeLessThan(0.01);
      expect(Math.abs(out[out.length - 1])).toBeLessThan(0.001);
      // Noise is nothing but steps between samples.
      if (isSweep(voice)) continue;
      // No step between neighboring samples anywhere near a click (a full-scale jump).
      let jump = 0;
      for (let i = 1; i < out.length; i++) jump = Math.max(jump, Math.abs(out[i] - out[i - 1]));
      expect(jump).toBeLessThan(0.35);
    }
  });

  it('lets a note shorter than the voice attack still reach its level', () => {
    const out = run([note('a', 69, 0, 0.1)], 'warm', 2);
    expect(peak(out)).toBeGreaterThan(0.05);
  });

  it('plays a louder velocity louder', () => {
    const soft = peak(run([note('a', 69, 0, 0.5, 30)], 'soft', 2));
    const loud = peak(run([note('a', 69, 0, 0.5, 120)], 'soft', 2));
    expect(loud).toBeGreaterThan(soft * 1.8);
  });

  it('plays the same note the same however many other notes are on the track', () => {
    const alone = run([note('a', 69, 0, 0.5)], 'soft', 4);
    const withLater = run([note('a', 69, 0, 0.5), note('b', 72, 2, 0.5, 127)], 'soft', 4);
    for (let i = 0; i < 2 * RATE; i += 97) expect(withLater[i]).toBeCloseTo(alone[i], 6);
  });

  it('keeps a lone note as loud when a dense chord comes later in the track', () => {
    // A note at bar 1 and a five-note chord at bar 2: the chord used to turn the whole track down.
    for (const voice of SYNTH_VOICES) {
      const alone = run([note('a', 60, 0, 1, 127)], voice, 5);
      const chord = [60, 64, 67, 72, 76].map((p, i) => note(`c${i}`, p, 2, 1, 127));
      const withChord = run([note('a', 60, 0, 1, 127), ...chord], voice, 5);
      for (let i = 0; i < 2 * RATE; i++) expect(withChord[i]).toBe(alone[i]);
    }
  });

  it('leaves a sample under the knee as it is and rounds off one past it, never past the top', () => {
    expect(softClip(0.3)).toBe(0.3);
    expect(softClip(-SOFT_KNEE)).toBe(-SOFT_KNEE);
    expect(softClip(0.8)).toBeLessThan(0.8);
    expect(softClip(0.8)).toBeGreaterThan(SOFT_KNEE);
    expect(softClip(-0.8)).toBe(-softClip(0.8));
    expect(softClip(50)).toBeLessThanOrEqual(SOFT_TOP);
    // No corner at the knee: just past it, the slope is still about 1.
    expect((softClip(SOFT_KNEE + 1e-4) - SOFT_KNEE) / 1e-4).toBeCloseTo(1, 3);
  });

  it('keeps a dense chord under the ceiling, and every voice finite', () => {
    const chord = Array.from({ length: 24 }, (_, i) => note(`n${i}`, 40 + i * 2, 0, 1, 127));
    for (const voice of SYNTH_VOICES) {
      const out = run(chord, voice, 2);
      expect(peak(out)).toBeLessThanOrEqual(SOFT_TOP + 1e-6);
      expect(peak(out)).toBeGreaterThan(0.3);
      expect(out.every(Number.isFinite)).toBe(true);
    }
  });

  it('ignores a note that starts past the end, and cuts one that runs past it', () => {
    const out = run([note('a', 69, 5, 1), note('b', 69, 0.9, 5)], 'bright', 1);
    expect(out.length).toBe(RATE);
    expect(peak(out, Math.round(0.9 * RATE))).toBeGreaterThan(0);
  });

  it('reports progress rising to 1 and breaks up long work', () => {
    const notes = Array.from({ length: 40 }, (_, i) => note(`n${i}`, 50 + (i % 12), i * 0.5, 0.5));
    const g = renderNotes(notes, 'bright', 22, RATE);
    const seen: number[] = [];
    let step = g.next();
    while (!step.done) {
      seen.push(step.value);
      step = g.next();
    }
    expect(seen.length).toBeGreaterThan(3);
    expect(seen[seen.length - 1]).toBe(1);
    expect([...seen].sort((a, b) => a - b)).toEqual(seen);
  });
});

describe('notes from frames', () => {
  const frames = (n: number) => Array.from({ length: n }, () => new Float32Array(69));

  it('makes one note for an unbroken run of a pitch, from where its first frame is to where the one after its last would be', () => {
    const f = frames(20);
    for (let j = 4; j < 10; j++) f[j][69 - LOWEST_NOTE] = 1;
    const notes = notesFromFrames(f, T0);
    expect(notes).toHaveLength(1);
    expect(notes[0].pitch).toBe(69);
    expect(notes[0].start).toBeCloseTo(frameTime(4), 9);
    expect(notes[0].length).toBeCloseTo(frameTime(10) - frameTime(4), 9);
    expect(notes[0].velocity).toBe(127);
  });

  it('makes two notes for a pitch heard twice, and one each for a chord, in time order', () => {
    const f = frames(30);
    for (const j of [2, 3, 4, 20, 21, 22]) f[j][60 - LOWEST_NOTE] = 0.5;
    for (let j = 2; j < 5; j++) f[j][64 - LOWEST_NOTE] = 0.5;
    const notes = notesFromFrames(f, T0);
    expect(notes.map((n) => [n.pitch, Math.round(n.start * 100)])).toEqual([
      [60, Math.round(frameTime(2) * 100)],
      [64, Math.round(frameTime(2) * 100)],
      [60, Math.round(frameTime(20) * 100)],
    ]);
    expect(new Set(notes.map((n) => n.id)).size).toBe(3);
    // A softer level is a softer velocity, never 0.
    expect(notes[0].velocity).toBeGreaterThan(1);
    expect(notes[0].velocity).toBeLessThan(127);
  });

  it('closes a note still sounding in the last frame', () => {
    const f = frames(5);
    f[3][0] = 1;
    f[4][0] = 1;
    const notes = notesFromFrames(f, T0);
    expect(notes).toHaveLength(1);
    expect(notes[0].pitch).toBe(LOWEST_NOTE);
    expect(notes[0].length).toBeGreaterThan(0.02);
  });

  it('has no notes for silence or for no frames', () => {
    expect(notesFromFrames(frames(10), T0)).toEqual([]);
    expect(notesFromFrames([], T0)).toEqual([]);
  });

  it('finds the notes the synth version would play in a recording', () => {
    // A4 for a second, a second of silence, then E4 for a second: each with a few harmonics, as an instrument has.
    const s = new Float32Array(3 * ANALYSIS_RATE);
    const tone = (midi: number, from: number) => {
      const f = noteFrequency(midi);
      for (let i = 0; i < ANALYSIS_RATE; i++) for (let h = 1; h <= 4; h++) s[from * ANALYSIS_RATE + i] += (0.2 / h) * Math.sin((2 * Math.PI * f * h * i) / ANALYSIS_RATE);
    };
    tone(69, 0);
    tone(64, 2);
    const g = hearTake(s, ANALYSIS_RATE, 'melody');
    let step = g.next();
    while (!step.done) step = g.next();
    const notes = notesFromFrames(step.value, T0);
    expect(notes.map((n) => n.pitch)).toEqual([69, 64]);
    expect(notes[0].start).toBeLessThan(0.2);
    expect(notes[0].start + notes[0].length).toBeGreaterThan(0.85);
    expect(notes[0].start + notes[0].length).toBeLessThan(1.2);
    expect(notes[1].start).toBeGreaterThan(1.9);
    expect(HOP).toBeLessThan(FRAME);
  });

  it('refuses no notes and too many with a reason that says what to do', () => {
    expect(heardNotesRefusal([], 'Take 1')).toBe('No notes were heard in Take 1.');
    expect(heardNotesRefusal(Array.from({ length: MOST_NOTES + 1 }, (_, i) => note(`n${i}`, 60, i)), 'Take 1')).toContain('Try One note at a time');
    expect(heardNotesRefusal([note('a', 60, 0)], 'Take 1')).toBeNull();
  });
});

describe('a new Keys track from a take', () => {
  const take: Take = { id: 'tk', file: 'audio/tk.m4a', name: 'Take 1', duration: 20, recordedAt: T0.toISOString(), starred: false, note: '' };
  const heard = [note('a', 60, 1, 2), note('b', 64, 5, 2), note('c', 67, 15, 2)];

  it('puts the notes from the take start on a Keys track with the voice chosen, when no track plays it', () => {
    const song = { ...newSong('S', T0), takes: [take] };
    const out = addNotesFromTake(song, take, heard, 'warm', T1);
    expect(out.tracks).toHaveLength(1);
    expect(out.tracks[0].name).toBe(KEYS_TRACK_NAME);
    expect(out.tracks[0].notes?.voice).toBe('warm');
    expect(out.tracks[0].notes?.notes.map((n) => n.start)).toEqual([1, 5, 15]);
    expect(out.tracks[0].clips).toEqual([]);
    expect(out.tracks[0].drums).toBeUndefined();
  });

  it('leaves the default voice as no key, so the file reads the same as one that never chose', () => {
    const out = addNotesFromTake({ ...newSong('S', T0), takes: [take] }, take, heard, DEFAULT_NOTE_VOICE, T1);
    expect(out.tracks[0].notes).toEqual({ notes: expect.any(Array) });
    expect('voice' in out.tracks[0].notes!).toBe(false);
  });

  it('lines the notes up with where a track plays the take, only the part it plays', () => {
    const player: Track = { ...newNoteTrack('Guitar', T0), notes: undefined, clips: [{ id: 'c1', takeId: 'tk', start: 10, offset: 4, length: 6 }] };
    const song = { ...newSong('S', T0), takes: [take], tracks: [player] };
    expect(firstClipOf(song, 'tk')?.id).toBe('c1');
    const out = addNotesFromTake(song, take, heard, 'soft', T1);
    const notes = out.tracks[1].notes!.notes;
    // The note at 1 to 3 is before the clip; 5 to 7 moves to 11 to 13; 15 to 17 is after the clip's end at 10.
    expect(notes.map((n) => [n.pitch, n.start, n.length])).toEqual([[64, 11, 2]]);
  });

  it('cuts a note that runs across the edge of the clip', () => {
    const cut = notesForClip([note('a', 60, 3, 3)], { start: 0, offset: 4, length: 10 });
    expect(cut).toEqual([{ id: 'a', pitch: 60, start: 0, length: 2, velocity: 90 }]);
    expect(notesForClip([note('a', 60, 0, 1)], { start: 0, offset: 4, length: 10 })).toEqual([]);
  });

  it('adds nothing when no note is left in the clip', () => {
    const player: Track = { ...newNoteTrack('Guitar', T0), notes: undefined, clips: [{ id: 'c1', takeId: 'tk', start: 0, offset: 8, length: 2 }] };
    const song = { ...newSong('S', T0), takes: [take], tracks: [player] };
    expect(addNotesFromTake(song, take, [note('a', 60, 1, 1)], 'soft', T1)).toBe(song);
  });

  it('hears the same notes the key says: made again, same key', () => {
    const song = { ...newSong('S', T0), takes: [take] };
    const a = addNotesFromTake(song, take, heard, 'soft', T1).tracks[0];
    const b = addNotesFromTake(song, take, heard.map((n, i) => ({ ...n, id: `x${i}` })), 'soft', T1).tracks[0];
    expect(notesKey(a.notes!.notes, 'soft', null, 20, null)).toBe(notesKey(b.notes!.notes, 'soft', null, 20, null));
  });
});

describe('what a note track cannot do', () => {
  const notes = withNotes([note('a', 60, 0)]).track;
  it('is not cleaned, tuned or offered starting sounds', () => {
    expect(canClean(notes)).toBe(false);
    expect(canTune(notes)).toBe(false);
    expect(hasSoundRow(notes)).toBe(false);
    expect(canClean({ ...notes, notes: undefined })).toBe(true);
  });

  it('is made again by itself, so it leaves no entry in Activity when it works', () => {
    expect(isAutomatic('notes')).toBe(true);
    expect(isAutomatic('findNotes')).toBe(false);
  });
});

describe('the sample song', () => {
  it('has a note track whose sound is placed, so the web preview shows it', () => {
    const song = demoSong(T0);
    const track = song.tracks.find((t) => t.notes);
    expect(track).toBeDefined();
    expect(track!.notes!.voice).toBe('electricPiano');
    const plan = notePlan(track!, null)!;
    expect(notesPlaced(song, track!, plan)).toBe(true);
    expect(song.tracks.map((t) => t.id)).toEqual([...new Set(song.tracks.map((t) => t.id))]);
  });
});
