import { hash, withoutUnusedMade } from './drums';
import { INSTRUMENT_TAIL, instrumentKey, instrumentOf } from './instruments';
import { madePlaced, madeTake, rebindMade } from './madeClips';
import { MOST_NOTES, newNoteTrack, notesEnd, setNoteVoice, sortNotes, tidyNote, voiceOf, MIN_NOTE_LENGTH } from './noteTrack';
import { addTrack } from './song';
import { isStruck, Struck } from './struck';
import { isSweep, Sweep } from './sweep';
import { LOWEST_NOTE, OUTPUT_RATE, finishVersion, frameTime, lowPass, noteFrequency, playNotes, voiceShape, voiceWave, warmSteps, WARM_PHASES, type SynthVoice } from './synth';
import { beatKey, type NativeBeat } from './songBeat';
import type { Clip, Note, Song, Take, Track, TrackPlugin } from './types';
import { newId } from './id';

/**
 * Hearing a note track, and making one from a recording. A note track's sound is made here, in
 * TypeScript, from its notes and its synth voice (src/core/synth.ts, the voices a synth version plays on):
 * the whole track is made into one take (`renderNotes`), which the engine writes as it writes a synth
 * version (`writeAudio`) and plays like any other clip, so effects, volume lines, ducking, groups and
 * Share mix work on it unchanged. The take is marked `made`, which means "made from the track, not
 * recorded": it is kept out of Takes, dropped when no clip plays it (`withoutUnusedMade`) and kept in the
 * song's `drums/` folder like a Drums track's.
 *
 * On an instrument from another app (src/core/instruments.ts) the engine plays the same notes through it into
 * the file instead, and everything after that is the same.
 *
 * What it's made from is summed up by `notesKey`: the same notes (at the millisecond) on the same voice or instrument
 * make the same key, the take's id and its file's name come from it, and a track is up to date when its
 * clip plays that take (`notesPlaced`). src/state/useNoteSound.ts makes it again whenever that changes.
 * Note ids are not in the key, and the song's tempo only for an instrument, whose arpeggiator or echo may keep
 * to it (src/core/songBeat.ts): nothing else changes what is heard.
 */

/** The longest a note track is made, as long as Drums: ten minutes of float samples is about 100 MB to hand the engine. */
export const MAX_NOTE_SECONDS = 600;

/** Left on after the last note so its release rings out (the longest voice release is 0.6 s). */
const TAIL = 1;

/** Bumped when the sound of a voice or the loudness of a note changes, so every note track is made again. */
const SOUND_VERSION = 2;

/** How loud one note at full velocity is, leaving room for chords and low-passing. */
export const PER_NOTE = 0.3;

/**
 * Where the sum of the notes starts to be rounded off (`softClip`): below it every sample is left as it is,
 * so a note or two is never touched, and a dense chord is rounded off instead of clipping. The same for a
 * note track and the live synth (and Synth.swift's `knee`), so a note is as loud played live as played back,
 * whatever else is in the track.
 */
export const SOFT_KNEE = 0.6;

/** The loudest a sample gets after `softClip`, however many notes sound at once (Synth.swift's `top`). */
export const SOFT_TOP = 0.98;

/** About how many samples are made between two breaks for the screen to draw (a quarter of a second of one note). */
const PIECE = 11025;

/**
 * One sample of the summed notes, rounded off past `SOFT_KNEE` so it never goes past `SOFT_TOP`: unchanged
 * below the knee, and bending smoothly from there (the curve leaves the knee at the same slope, so there's no
 * corner to hear). Applied sample by sample, never by looking at the whole track, so one loud moment doesn't
 * turn the rest down. Mirrored by Synth.swift's `softClip`.
 */
export function softClip(x: number): number {
  const a = Math.abs(x);
  if (a <= SOFT_KNEE) return x;
  const room = SOFT_TOP - SOFT_KNEE;
  const y = SOFT_KNEE + room * Math.tanh((a - SOFT_KNEE) / room);
  return x < 0 ? -y : y;
}

/** A note's loudness for its velocity, 1 to 127: 127 is full, and a soft note is still heard. */
export function velocityGain(velocity: number): number {
  return Math.pow(Math.min(127, Math.max(1, velocity)) / 127, 0.75);
}

// ==== What a note track plays ====

/** How long the track's sound goes on after its last note, to ring out. */
const tailOf = (track: Pick<Track, 'notes'>): number => (instrumentOf(track) ? INSTRUMENT_TAIL : TAIL);

/** Why the note track can't be made into sound, or null when it can. */
export function notesRefusal(track: Pick<Track, 'name' | 'notes'>): string | null {
  const notes = track.notes?.notes ?? [];
  if (notesEnd(notes) + tailOf(track) > MAX_NOTE_SECONDS) return `Notes go up to ${MAX_NOTE_SECONDS / 60} minutes. ${track.name} goes on past that.`;
  return null;
}

/** What a note track is made from, worked out once. */
export interface NotePlan {
  notes: Note[];
  voice: SynthVoice;
  /** The instrument from another app that plays them in place of `voice`, or null. */
  instrument: TrackPlugin | null;
  /** How long the file is: the last note's end and a while to ring out (`tailOf`). */
  seconds: number;
  key: string;
  /** The song's tempo and beat, for the instrument. */
  beat: NativeBeat | null;
}

/** The plan for `track`'s sound, or null when it has no notes or can't be made (`notesRefusal`). */
export function notePlan(track: Track, beat: NativeBeat | null): NotePlan | null {
  const notes = track.notes?.notes ?? [];
  if (!track.notes || notes.length === 0 || notesRefusal(track)) return null;
  const voice = voiceOf(track);
  const instrument = instrumentOf(track);
  const seconds = Math.ceil((notesEnd(notes) + tailOf(track)) * 1000) / 1000;
  return { notes: [...notes], voice, instrument, seconds, beat, key: notesKey(notes, voice, instrument, seconds, beat) };
}

/** A short name for exactly this sound: the notes to the millisecond, the voice or the instrument and its settings, and the sound's version. */
export function notesKey(notes: readonly Note[], voice: SynthVoice, instrument: TrackPlugin | null, seconds: number, beat: NativeBeat | null): string {
  let text = `v${SOUND_VERSION};${instrument ? `${instrumentKey(instrument)};${beatKey(beat)}` : voice};${Math.round(seconds * 1000)};`;
  for (const n of notes) text += `${Math.round(n.start * 1000)}:${Math.round(n.length * 1000)}:${n.pitch}:${n.velocity};`;
  // The `n` apart from a drums key, since both are kept in the same folder.
  return `n${hash(text, 0x811c9dc5)}${hash(text, 0x01000193)}`;
}

/** The take a key's sound is: its id, from the key, so two devices making the same sound make one take. */
export function noteTakeId(key: string): string {
  return `notes-${key}`;
}

/** Whether `track` plays the sound `plan` describes: every clip a window onto it (`madePlaced`). */
export function notesPlaced(song: Pick<Song, 'takes'>, track: Track, plan: NotePlan): boolean {
  return madePlaced(song, track, noteTakeId(plan.key), plan.seconds);
}

/** Puts the sound `plan` describes, made into `file`, on its track: its clips keep where they are and play it (`rebindMade`), and a track with none plays all of it. Sounds no track plays any more are dropped. */
export function placeNotes(song: Song, trackId: string, plan: NotePlan, file: string, now: Date): Song {
  const track = song.tracks.find((t) => t.id === trackId && t.notes);
  if (!track) return song;
  const take = madeTake(noteTakeId(plan.key), file, 'Notes', plan.seconds, plan.seconds, now);
  // Already there (made on the other device, or undone back to): it keeps its id, with the file found here.
  const takes = song.takes.some((t) => t.id === take.id) ? song.takes.map((t) => (t.id === take.id ? { ...t, file, played: plan.seconds } : t)) : [...song.takes, take];
  const clips = rebindMade(song, track, take.id, plan.seconds);
  const tracks = song.tracks.map((t) => (t.id === trackId ? { ...t, clips } : t));
  return withoutUnusedMade({ ...song, takes, tracks, updatedAt: now.toISOString() });
}

/** A note track with nothing to play (no notes, or too long, `notesRefusal`): the sound it had is out of date, so it's taken off. The notes are kept. */
export function clearNotes(song: Song, trackId: string, now: Date): Song {
  if (!song.tracks.some((t) => t.id === trackId && t.notes && t.clips.length > 0)) return song;
  const tracks = song.tracks.map((t) => (t.id === trackId ? { ...t, clips: [] } : t));
  return withoutUnusedMade({ ...song, tracks, updatedAt: now.toISOString() });
}

// ==== Making the sound ====

/**
 * `notes` played on `voice` as `seconds` of mono audio at `rate`. Each note comes up over the voice's
 * attack (never more than half the note, so a short note still reaches its level), holds, and falls away
 * over the voice's release after it ends, so no note starts or stops with a click. A struck voice fades
 * while it's held too (src/core/struck.ts), and a noise sweep takes the note's length (src/core/sweep.ts). Its loudness is its
 * velocity (`velocityGain`), the same wherever it is in the track: a dense chord elsewhere is rounded off
 * where it plays (`softClip`), never by turning the whole track down. Yields how far along it is, 0 to 1, every so often.
 */
export function* renderNotes(notes: readonly Note[], voice: SynthVoice, seconds: number, rate = OUTPUT_RATE): Generator<number, Float32Array> {
  const out = new Float32Array(Math.max(0, Math.round(seconds * rate)));
  const shape = voiceShape(voice);
  const release = Math.max(1, Math.round(shape.release * rate));
  // A struck note's or a sweep's next samples, worked out a block at a time.
  const block = new Float64Array(isStruck(voice) || isSweep(voice) ? 1024 : 0);
  let worked = 0;
  for (let i = 0; i < notes.length; i++) {
    const n = notes[i];
    const start = Math.round(n.start * rate);
    if (start >= out.length) continue;
    const body = Math.max(1, Math.round(n.length * rate));
    const attack = Math.max(1, Math.round(Math.min(shape.attack, n.length / 2) * rate));
    const end = Math.min(out.length, start + body + release);
    const dt = noteFrequency(n.pitch) / rate;
    const warm = warmSteps(dt);
    let [p0, p1, p2] = WARM_PHASES;
    const gain = PER_NOTE * velocityGain(n.velocity);
    const envelope = (k: number) => (k < attack ? k / attack : k < body ? 1 : 1 - (k - body) / release);
    if (isStruck(voice) || isSweep(voice)) {
      const made = isStruck(voice) ? new Struck(voice, noteFrequency(n.pitch), n.velocity, rate) : new Sweep(voice, n.pitch, body, rate);
      for (let from = start; from < end; from += block.length) {
        const count = Math.min(block.length, end - from);
        made.fill(block, count);
        for (let b = 0; b < count; b++) out[from + b] += block[b] * envelope(from + b - start) * gain;
      }
    } else for (let s = start; s < end; s++) {
      const env = envelope(s - start);
      out[s] += voiceWave(voice, p0, p1, p2, dt, warm.low, warm.high) * env * gain;
      p0 += dt;
      if (p0 >= 1) p0 -= 1;
      if (voice === 'warm') {
        p1 += warm.low;
        if (p1 >= 1) p1 -= 1;
        p2 += warm.high;
        if (p2 >= 1) p2 -= 1;
      }
    }
    worked += end - start;
    if (worked >= PIECE) {
      worked = 0;
      yield (i / notes.length) * 0.9;
    }
  }
  if (shape.lowPass > 0) lowPass(out, shape.lowPass, rate);
  for (let i = 0; i < out.length; i++) out[i] = softClip(out[i]);
  yield 1;
  return out;
}

/**
 * A synth version: the notes `hearTake` heard played on `voice`, as `playNotes` plays them, and for a struck
 * voice as the notes a Keys track made from the same take would have, each hit once and left to fade. Null
 * when there are no notes.
 */
export function* playHeard(frames: Float32Array[], voice: SynthVoice, duration: number, rate = OUTPUT_RATE): Generator<number, Float32Array | null> {
  if (!isStruck(voice) && !isSweep(voice)) return yield* playNotes(frames, voice, duration, rate);
  const out = yield* renderNotes(notesFromFrames(frames, new Date(0)), voice, duration, rate);
  return finishVersion(out, rate) ? out : null;
}

// ==== Notes from a take ====

/**
 * The notes in what `hearTake` heard (src/core/synth.ts, either mode: the same finding a synth version
 * plays), one note for each unbroken run of a pitch. A note starts where its first frame is centered and
 * ends where the frame after its last would be, as `playNotes` ramps the level between frame centers. Its
 * velocity is the run's average level, in the loudness `velocityGain` gives back. Times are from the start
 * of the take.
 */
export function notesFromFrames(frames: readonly Float32Array[], now: Date): Note[] {
  const width = frames[0]?.length ?? 0;
  const out: Note[] = [];
  for (let k = 0; k < width; k++) {
    let from = -1;
    let sum = 0;
    for (let j = 0; j <= frames.length; j++) {
      const level = j < frames.length ? frames[j][k] : 0;
      if (level > 0) {
        if (from < 0) {
          from = j;
          sum = 0;
        }
        sum += level;
      } else if (from >= 0) {
        const mean = sum / (j - from);
        const start = frameTime(from);
        out.push(tidyNote({ id: newId(now), pitch: LOWEST_NOTE + k, start, length: Math.max(MIN_NOTE_LENGTH, frameTime(j) - start), velocity: Math.round(127 * Math.pow(Math.min(1, mean), 0.8)) }));
        from = -1;
      }
    }
  }
  return sortNotes(out);
}

/** Why heard notes can't be kept as a track, or null when they can: no notes at all, or more than a track holds. */
export function heardNotesRefusal(notes: readonly Note[], takeName: string): string | null {
  if (notes.length === 0) return `No notes were heard in ${takeName}.`;
  if (notes.length > MOST_NOTES) return `${takeName} has more notes than a track can hold. Try One note at a time.`;
  return null;
}

/** The take's first clip in the song (the earliest start), or null when no track plays it. */
export function firstClipOf(song: Pick<Song, 'tracks'>, takeId: string): Clip | null {
  let first: Clip | null = null;
  for (const t of song.tracks) for (const c of t.clips) if (c.takeId === takeId && (!first || c.start < first.start)) first = c;
  return first;
}

/**
 * Notes from a take placed where `clip` plays it: only the part the clip plays, moved to where the clip
 * is in the song, so the new track lines up with the track the take is on.
 */
export function notesForClip(notes: readonly Note[], clip: Pick<Clip, 'start' | 'offset' | 'length'>): Note[] {
  const from = clip.offset;
  const to = clip.offset + clip.length;
  const shift = clip.start - clip.offset;
  const out: Note[] = [];
  for (const n of notes) {
    const start = Math.max(n.start, from);
    const end = Math.min(n.start + n.length, to);
    if (end - start < MIN_NOTE_LENGTH) continue;
    out.push(tidyNote({ ...n, start: start + shift, length: end - start }));
  }
  return sortNotes(out);
}

/** The name a track made from a take starts with. */
export const KEYS_TRACK_NAME = 'Keys';

/**
 * Adds a new note track, named Keys, holding `heard` (notes from `notesFromFrames`, from the start of
 * `take`) on `voice`. Where a track plays the take, the notes go where it plays them (`notesForClip`);
 * a take no track plays gives notes from its own start. Unchanged when no note is left to keep.
 */
export function addNotesFromTake(song: Song, take: Pick<Take, 'id'>, heard: readonly Note[], voice: SynthVoice, now: Date): Song {
  const clip = firstClipOf(song, take.id);
  const notes = clip ? notesForClip(heard, clip) : [...heard];
  if (notes.length === 0) return song;
  const track = newNoteTrack(KEYS_TRACK_NAME, now);
  const added = addTrack(song, { ...track, notes: { notes } }, now);
  return setNoteVoice(added, track.id, voice, now);
}

