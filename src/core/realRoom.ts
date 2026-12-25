import { BOOST_PEAK_DB, SILENCE_DB, peakDb } from './boost';
import type { EffectControls } from './effectControls';
import { LATE_FADE_LEAST } from './fades';
import { newId } from './id';
import { fromDb, toDb } from './loudness';
import { LAG_WINDOW } from './songRemoval';
import { isInnerPath } from './storedNames';
import { MOST_CLIP_STAGE_DB, playedAudio, type ScheduledClip } from './timeline';
import type { OutputKind } from './output';
import type { Clip, RecordedRoom, RoomPart, RoomPass, Song, Take, Track, TrackRoom } from './types';

/**
 * Real room: a track played out loud in an actual place (a stairwell, a jar, a piano) and recorded there, mixed
 * back in with it. The phone plays what the track's clips play and records what comes back (src/state/realRoom.ts);
 * each time after the first plays the recording before it, so the room takes over a little more each time.
 *
 * A room is heard by scheduling each clip twice (`throughRoom`): the track itself, and the same stretch of the
 * room's recording lined up under it. Both then go through the track's effects, so Real room always comes first,
 * after Clean up and pitch correction. The engine only plays the files it's given.
 *
 * What's recorded is each stretch of a take the clips play (`roomStretches`), one after another with quiet after
 * each for the room to ring in, not the track as it's laid out in the song. So a clip moved, split or trimmed still
 * finds its part of the recording. What no part covers (a clip made longer since, a new take) plays without the
 * room, and the card says so (`roomNote`).
 *
 * The recordings can't be made again by the app, so nothing clears them but time, once nothing names them
 * (`Library.clearOldRooms`).
 */

/** The most times a track can go through a room. */
export const MOST_TIMES = 5;
/** Where Amount starts: mostly the room. */
export const START_AMOUNT = 0.8;
/** Seconds the room is left to ring after each stretch. */
export const ROOM_RING = 3;
/** Seconds of quiet before the first stretch, so nothing is played before the microphone is going. */
export const ROOM_LEAD = 0.5;
/** Seconds recorded past the last ring, for a sound that arrives late. */
export const ROOM_EXTRA = 0.5;

/** Where the ring starts to fade out, before it ends in silence. */
const RING_FADE = 1;
/** How long the room goes on past the end of a clip whose take went on playing in the room: enough not to cut off dead. */
const CUT_TAIL = 0.1;
/** A stretch of the room that starts or ends part way through a sound rises or falls over this. */
const EDGE = 0.01;
/** Sums of seconds are this close. */
const NEAR = 1e-3;
/** A stretch played in the room eases in and out over this, in seconds. */
const PLAY_EDGE = 0.005;
/** The least a clip can play that isn't in the room's recording before the card says so. */
const LEAST_MISSING = 0.05;
/** As good as silent, for the side of Amount that's all the way down: a clip's gain stage is never set to nothing. */
const SILENT_GAIN = 1e-4;

const FOLDER = 'rooms';

/** Whether a file a track plays is a room's recording. */
export function isRoomFile(file: string): boolean {
  return file.startsWith(`${FOLDER}/`);
}

/** Where a room's recording of time `n` (from 1) goes in the song's folder. */
export function roomFile(roomId: string, n: number, ext: string): string {
  return `${FOLDER}/${roomId}-${n}.${ext}`;
}

/** The room a file in `rooms/` was made for. */
export function roomIdOf(name: string): string {
  return name.replace(/-\d+\.\w+$/, '');
}

/** Every room recording the tracks name. */
export function roomFiles(tracks: readonly Pick<Track, 'rooms'>[]): Set<string> {
  return new Set(tracks.flatMap((t) => (t.rooms ?? []).flatMap((r) => r.passes.map((p) => p.file))));
}

/** Whether a track can be played in a room: not a group, which plays no recordings of its own, nor a reference. */
export function canHaveRoom(track: Pick<Track, 'isGroup' | 'reference'>): boolean {
  return !track.isGroup && !track.reference;
}

/** The room the track is set to, on or off: the newest one when that's gone, and null with none recorded. */
export function pickedRoom(track: Pick<Track, 'room' | 'rooms'>): RecordedRoom | null {
  const rooms = track.rooms ?? [];
  return rooms.find((r) => r.id === track.room?.roomId) ?? rooms[rooms.length - 1] ?? null;
}

/** Which time through plays: the one picked, or the last there is when the room has fewer. */
export function timesOf(track: Pick<Track, 'room' | 'rooms'>): number {
  return Math.min(Math.max(1, track.room?.times ?? 1), pickedRoom(track)?.passes.length ?? 1);
}

/** What the track plays through now; null while it's off or no room is recorded. */
export function heardRoom(track: Pick<Track, 'room' | 'rooms' | 'isGroup' | 'reference'>): { room: RecordedRoom; pass: RoomPass; amount: number } | null {
  const room = track.room?.on && canHaveRoom(track) ? pickedRoom(track) : null;
  const pass = room?.passes[timesOf(track) - 1];
  return room && pass ? { room, pass, amount: track.room!.amount } : null;
}

/** How loud the track and its room each play at `amount`: as loud together at either end as in the middle. */
export function roomLevels(amount: number): { dry: number; wet: number } {
  const a = (Math.min(1, Math.max(0, amount)) * Math.PI) / 2;
  return { dry: Math.cos(a), wet: Math.sin(a) };
}

// ==== What plays ====

/** One clip of a track as it plays without a room. */
export interface PlacedClip {
  clip: Clip;
  take: Pick<Take, 'id' | 'file'>;
  entry: ScheduledClip;
}

function withGain(entry: ScheduledClip, gain: number): ScheduledClip {
  const { gain: _gain, ...rest } = entry;
  const g = Math.min(fromDb(MOST_CLIP_STAGE_DB), Math.max(SILENT_GAIN, gain));
  return Math.abs(g - 1) < 1e-9 ? rest : { ...rest, gain: g };
}

interface Covered {
  part: RoomPart;
  from: number;
  to: number;
}

/** The stretches of the take `clip` plays that the room has, in order, none over another. */
function coveredBy(room: RecordedRoom, clip: Pick<Clip, 'takeId' | 'offset' | 'length'>): Covered[] {
  const out: Covered[] = [];
  let at = clip.offset;
  for (const part of room.parts.filter((p) => p.takeId === clip.takeId).sort((a, b) => a.from - b.from)) {
    const from = Math.max(at, part.from);
    const to = Math.min(clip.offset + clip.length, part.to);
    if (to - from <= NEAR) continue;
    out.push({ part, from, to });
    at = to;
  }
  return out;
}

/** The stretches of the take `clip` plays that `covered` leaves out. */
function missedBy(covered: readonly Covered[], clip: Pick<Clip, 'offset' | 'length'>): { from: number; to: number }[] {
  const out: { from: number; to: number }[] = [];
  let at = clip.offset;
  for (const c of [...covered, { from: clip.offset + clip.length, to: 0 }]) {
    if (c.from - at > NEAR) out.push({ from: at, to: c.from });
    at = c.to;
  }
  return out;
}

/** Whether `b` goes on exactly where `a` stops, in the song and in the take: a clip that was split. */
function goesOn(a: Clip, b: Clip): boolean {
  return a.takeId === b.takeId && Math.abs(a.start + a.length - b.start) < NEAR && Math.abs(a.offset + a.length - b.offset) < NEAR;
}

/**
 * A track's clips as they play through its room: each as it is, turned down as Amount says, and the room's recording
 * of it. What the room has no recording of stays at full level. Without a room, the clips as they are.
 *
 * The room goes on after a clip the way it did in the room, for as long as it was left to ring, unless the take went
 * on playing there: then it stops a moment after the clip. A clip that's faded out takes the room with it.
 */
export function throughRoom(track: Track, placed: readonly PlacedClip[]): ScheduledClip[] {
  const heard = heardRoom(track);
  if (!heard) return placed.map((p) => p.entry);
  const { room, pass, amount } = heard;
  const { dry, wet } = roomLevels(amount);
  const out: ScheduledClip[] = [];
  for (const { clip, entry } of placed) {
    const covered = coveredBy(room, clip);
    if (covered.length === 0) {
      out.push(entry);
      continue;
    }
    const gain = entry.gain ?? 1;
    const start = clip.offset;
    const end = clip.offset + clip.length;
    const placedAt = (t: number) => entry.start + (t - start);
    out.push(withGain(entry, gain * dry));
    for (const m of missedBy(covered, clip)) {
      const length = m.to - m.from;
      const fadeIn = Math.min(length / 2, m.from - start < NEAR ? entry.fadeIn : EDGE);
      const fadeOut = Math.min(length / 2, end - m.to < NEAR ? entry.fadeOut : EDGE);
      out.push(withGain({ trackId: entry.trackId, file: entry.file, start: placedAt(m.from), offset: entry.offset + (m.from - start), length, fadeIn, fadeOut, ...shapesOf(entry) }, gain * (1 - dry)));
    }
    for (const c of covered) {
      const first = c.from - start < NEAR;
      const last = end - c.to < NEAR;
      const played = c.to - c.from;
      // Its own fade, or none where the clip before goes on into it, or just enough to start part way through a sound.
      const fadeIn = first && entry.fadeIn > 0 ? entry.fadeIn : c.from - c.part.from < NEAR || (first && (entry.lateFadeIn || placed.some((p) => goesOn(p.clip, clip)))) ? 0 : EDGE;
      let tail = 0;
      let fadeOut = 0;
      const faded = last && (!!entry.lateFadeOut || entry.fadeOut >= LATE_FADE_LEAST);
      if (faded) fadeOut = entry.fadeOut;
      else if (c.part.to - c.to < NEAR) {
        tail = room.ring;
        fadeOut = Math.min(RING_FADE, room.ring);
      } else if (!placed.some((p) => goesOn(clip, p.clip))) tail = fadeOut = CUT_TAIL;
      const length = played + tail;
      out.push(
        withGain(
          {
            trackId: entry.trackId,
            file: pass.file,
            start: placedAt(c.from),
            offset: pass.start + c.part.at + (c.from - c.part.from),
            length,
            fadeIn: Math.min(fadeIn, length),
            fadeOut: Math.min(fadeOut, length - Math.min(fadeIn, length)),
            ...(tail > 0 ? { ...(entry.fadeInShape ? { fadeInShape: entry.fadeInShape } : {}) } : shapesOf(entry)),
          },
          gain * wet * fromDb(pass.db - c.part.db),
        ),
      );
    }
  }
  return out;
}

const shapesOf = (e: ScheduledClip): Pick<ScheduledClip, 'fadeInShape' | 'fadeOutShape'> => ({ ...(e.fadeInShape ? { fadeInShape: e.fadeInShape } : {}), ...(e.fadeOutShape ? { fadeOutShape: e.fadeOutShape } : {}) });

// ==== Recording a room ====

/** A stretch of a take to play in the room, and where it is in the file it's played from. */
export interface RoomStretch extends Omit<RoomPart, 'db'> {
  offset: number;
}

/**
 * What to play in the room: each stretch of a take the track's clips play, once however many clips play it, one
 * after another with `ROOM_RING` seconds after each. From the files the track plays now, cleaned and tuned.
 */
export function roomStretches(song: Pick<Song, 'takes'>, track: Track): RoomStretch[] {
  const takes = new Map(song.takes.map((t) => [t.id, t]));
  const played = track.clips.flatMap((c) => {
    const take = takes.get(c.takeId);
    return take && c.length > 0 ? [{ takeId: c.takeId, from: c.offset, to: c.offset + c.length, ...playedAudio(track, take, c) }] : [];
  });
  const joined: Omit<RoomStretch, 'at'>[] = [];
  const order = [...new Set(played.map((p) => p.takeId))];
  for (const p of played.sort((a, b) => order.indexOf(a.takeId) - order.indexOf(b.takeId) || a.from - b.from)) {
    const last = joined[joined.length - 1];
    // A long take's cleaned copy holds only the parts played, so two stretches of it that touch may not in the file.
    const together = last && last.takeId === p.takeId && last.file === p.file && Math.abs(p.offset - p.from - (last.offset - last.from)) < NEAR;
    if (together && p.from <= last.to + NEAR) last.to = Math.max(last.to, p.to);
    else joined.push({ ...p });
  }
  let at = 0;
  return joined.map((p) => {
    const stretch = { ...p, at };
    at += p.to - p.from + ROOM_RING;
    return stretch;
  });
}

/** How long everything played in the room takes, with the last ring, in seconds. */
export function roomLength(stretches: readonly Pick<RoomStretch, 'at' | 'from' | 'to'>[]): number {
  const last = stretches[stretches.length - 1];
  return last ? last.at + (last.to - last.from) + ROOM_RING : 0;
}

/** How long recording the room takes, in seconds, for `times` times through. */
export function roomSeconds(stretches: readonly RoomStretch[], times: number): number {
  return times * (ROOM_LEAD + roomLength(stretches) + ROOM_EXTRA);
}

/** "about 40 seconds", "about 2 minutes". */
export function aboutTime(seconds: number): string {
  if (seconds <= 55) return `about ${Math.max(10, Math.ceil(seconds / 10) * 10)} seconds`;
  const minutes = Math.max(1, Math.round(seconds / 60));
  return `about ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`;
}

/** "Once through takes about 40 seconds.", "5 times through takes about 2 minutes." */
export function roomTimeText(stretches: readonly RoomStretch[], times: number): string {
  return `${times === 1 ? 'Once' : `${times} times`} through takes ${aboutTime(roomSeconds(stretches, times))}.`;
}

/** How far to turn a stretch up to play it as loud as it goes without distorting, in dB, from its loudest sample (0 to 1); null when it's silent. */
export function playBoostDb(peak: number): number | null {
  const db = peakDb(peak);
  return db < SILENCE_DB ? null : Math.min(MOST_CLIP_STAGE_DB, BOOST_PEAK_DB - db);
}

/** What's played for one time through: a stretch of a file from `offset`, `at` seconds in, turned up by `db`. */
export type RoomPlay = Pick<RoomStretch, 'at' | 'from' | 'to' | 'file' | 'offset'> & { db: number };

/** The time through after `pass`: everything it recorded, from where what was played starts to be heard. */
export function playedAgain(pass: RoomPass, length: number, db: number): RoomPlay {
  return { at: 0, from: 0, to: length, file: pass.file, offset: pass.start, db };
}

/** What's played as the engine schedules it, `ROOM_LEAD` seconds in, each stretch easing in and out so it doesn't click. */
export function roomSchedule(plays: readonly RoomPlay[]): ScheduledClip[] {
  return plays.map((p) => {
    const length = p.to - p.from;
    const fade = Math.min(PLAY_EDGE, length / 2);
    return { trackId: 'take', file: p.file, start: ROOM_LEAD + p.at, offset: p.offset, length, fadeIn: fade, fadeOut: fade, gain: fromDb(p.db) };
  });
}

/** The loudest of a file's levels (one every `bucket` seconds) between two places in it. */
export function peakBetween(levels: readonly number[], bucket: number, from: number, to: number): number {
  let peak = 0;
  for (let i = Math.max(0, Math.floor(from / bucket)); i < Math.min(levels.length, Math.ceil(to / bucket)); i++) peak = Math.max(peak, levels[i]);
  return peak;
}

/** The rate recordings are read at to line them up: room for every pitch `findLag` compares. */
export const LINE_UP_RATE = 22050;
/** How many stretches are compared at most: the loudest, since the quiet ones are mostly the room's own noise. */
const LINE_UP_WINDOWS = 6;
/** Seconds of each. */
export const LINE_UP_SECONDS = LAG_WINDOW / LINE_UP_RATE;

/** Where in what was played (seconds) to compare it with the recording: the loudest moments of `stretches`, from their files' levels. */
export function lineUpAt(stretches: readonly RoomPlay[], levels: Readonly<Record<string, readonly number[]>>, bucket: number): number[] {
  const windows: { at: number; energy: number }[] = [];
  for (const s of stretches) {
    const length = s.to - s.from;
    for (let into = 0; into === 0 || into + LINE_UP_SECONDS / 2 < length; into += LINE_UP_SECONDS) {
      let energy = 0;
      const first = Math.floor((s.offset + into) / bucket);
      const last = Math.ceil((s.offset + Math.min(length, into + LINE_UP_SECONDS)) / bucket);
      for (let i = first; i < last; i++) energy += ((levels[s.file]?.[i] ?? 0) * fromDb(s.db)) ** 2;
      if (energy > 0) windows.push({ at: s.at + into, energy });
    }
  }
  return windows
    .sort((a, b) => b.energy - a.energy)
    .slice(0, LINE_UP_WINDOWS)
    .map((w) => w.at)
    .sort((a, b) => a - b);
}

/**
 * How far to turn a room's recording up to be as loud as what was played, in dB, from how loud each is (LUFS), or
 * from their loudest samples when they're too short to measure.
 */
export function roomMatchDb(played: { lufs: number; peak: number }, heard: { lufs: number; peak: number }): number {
  const db = Number.isFinite(played.lufs) && Number.isFinite(heard.lufs) ? played.lufs - heard.lufs : toDb(played.peak) - toDb(heard.peak);
  return Number.isFinite(db) ? Math.min(60, Math.max(-24, db)) : 0;
}

/** Past this many dB there's little left of what a clip's gain stage can do (`MOST_CLIP_STAGE_DB`) for the clip's own volume. */
const LEAVE_FOR_CLIPS = 12;

/** How far to turn the recording's file itself up before it's kept, in dB: only a quiet one, and never so far it would clip. 0 for as it is. */
export function fileBoostDb(matchDb: number, peak: number): number {
  if (matchDb <= LEAVE_FOR_CLIPS) return 0;
  return Math.max(0, Math.min(matchDb, BOOST_PEAK_DB - toDb(peak)));
}

/** A dB kept with a song: to a tenth. */
export const storedDb = (db: number): number => Math.round(db * 10) / 10 + 0;

/** Louder than this (0 to 1), the microphone was as good as overloaded. */
const OVERLOADED = 0.99;

/** Whether a recording whose loudest sample is `peak` was too loud for the microphone. */
export const tooLoud = (peak: number): boolean => peak >= OVERLOADED;

/** What was kept of a room when it didn't get through all `of` times: "The first 2 times through are kept." */
export function roomKeptText(n: number): string {
  if (n === 0) return 'Nothing was kept.';
  return n === 1 ? 'The first time through is kept.' : `The first ${n} times through are kept.`;
}

// ==== What the card says ====

/** Its name everywhere it's shown. */
export const REAL_ROOM = 'Real room';

const pct = (v: number) => `${Math.round(v * 100)}%`;

/** What's on Real room's card: Amount, and which time through plays where the room was recorded more than once. */
export function roomControls(settings: TrackRoom, recorded: number): EffectControls<TrackRoom> {
  const amount = (v: number) => ({ ...settings, amount: Math.round(v * 100) / 100 });
  return {
    knobs: [{ id: 'amount', label: 'Amount', value: settings.amount, min: 0, max: 1, from: 0, shown: pct, typed: 'percent', set: amount, reset: () => amount(START_AMOUNT) }],
    choices:
      recorded > 1
        ? [
            {
              id: 'times',
              label: 'Times through',
              about: 'Each time through played the recording before it back into the room, so the room takes over a little more each time.',
              options: Array.from({ length: recorded }, (_, i) => ({ value: String(i + 1), label: String(i + 1) })),
              value: String(settings.times),
              set: (times) => ({ ...settings, times: Number(times) }),
            },
          ]
        : [],
  };
}

/** What to know about where the sound goes before recording a room; null on the device's own speaker. */
export function roomOutputText(output: OutputKind): string | null {
  switch (output) {
    case 'speaker':
      return null;
    case 'wired':
    case 'bluetooth':
      return "The sound goes to headphones or a Bluetooth speaker now. A speaker in the room works. For headphones, disconnect them first, or the microphone won't hear anything.";
    case 'airplay':
      return "The sound goes to an AirPlay speaker now. It has to be in the room with the microphone.";
    default:
      return "The sound goes out of something plugged in now. It has to play from a speaker in the room with the microphone.";
  }
}

/** The name a new room gets when none is typed: "Room 1", "Room 2" and so on, past any already used. */
export function nextRoomName(track: Pick<Track, 'rooms'>): string {
  const used = new Set((track.rooms ?? []).map((r) => r.name.trim().toLowerCase()));
  for (let n = (track.rooms?.length ?? 0) + 1; ; n++) if (!used.has(`room ${n}`)) return `Room ${n}`;
}

/** What the card adds when the room isn't of what the track plays now; null when it is, or none is recorded. */
export function roomNote(song: Pick<Song, 'takes'>, track: Track): string | null {
  const room = pickedRoom(track);
  if (!room) return null;
  const takes = new Map(song.takes.map((t) => [t.id, t]));
  let has = false;
  let missing = false;
  let changed = false;
  for (const clip of track.clips) {
    const take = takes.get(clip.takeId);
    if (!take || clip.length <= 0) continue;
    const covered = coveredBy(room, clip);
    if (covered.length > 0) has = true;
    if (missedBy(covered, clip).some((m) => m.to - m.from > LEAST_MISSING)) missing = true;
    if (covered.length > 0 && covered.some((c) => c.part.file !== playedAudio(track, take, clip).file)) changed = true;
  }
  if (missing && !has) return `What ${track.name} plays has changed since this room was recorded, so you hear it without the room. Record the room again to hear it there.`;
  if (missing) return `Some of what ${track.name} plays isn't in this room, so you hear that part without it. Record the room again to add it.`;
  if (changed) return `Clean up or Pitch correction has changed since this room was recorded. You hear the room as it was before. Record it again to match.`;
  return null;
}

/** What Real room is set to, for its card while it's shut and the mixer. */
export function roomSummary(track: Pick<Track, 'room' | 'rooms'>): string {
  const room = pickedRoom(track);
  if (!room) return 'No room recorded yet';
  if (!track.room?.on) return 'Off';
  const times = timesOf(track);
  return `${room.name}, ${times === 1 ? 'once' : `${times} times`} through, ${pct(track.room.amount)}`;
}

// ==== Changing it ====

const touched = (song: Song, now: Date): Song => ({ ...song, updatedAt: now.toISOString() });
const onTrack = (song: Song, trackId: string, now: Date, fn: (t: Track) => Track): Song => touched({ ...song, tracks: song.tracks.map((t) => (t.id === trackId ? fn(t) : t)) }, now);

/** Real room's settings as the card shows them, on or off; null with no room recorded. */
export function roomSettings(track: Pick<Track, 'room' | 'rooms'>): TrackRoom | null {
  const room = pickedRoom(track);
  return room ? { on: track.room?.on ?? false, amount: track.room?.amount ?? START_AMOUNT, times: timesOf(track), roomId: room.id } : null;
}

/** The song with some of a track's Real room settings changed. Unchanged with no room recorded. */
export function setRoom(song: Song, trackId: string, changes: Partial<TrackRoom>, now: Date): Song {
  const settings = song.tracks.find((t) => t.id === trackId);
  const was = settings ? roomSettings(settings) : null;
  return was ? onTrack(song, trackId, now, (t) => ({ ...t, room: { ...was, ...changes } })) : song;
}

/** A new room, with the first time through it. */
export function newRoom(name: string, parts: RoomPart[], id: string, pass: RoomPass, now: Date): RecordedRoom {
  return { id, name, recordedAt: now.toISOString(), parts, ring: ROOM_RING, passes: [pass] };
}

/**
 * The song with `room` in a track's list. It isn't played through until it's picked (`setRoom`), so recording one goes
 * in like a take does, outside undo, and playing through it is the step that's undone. Unchanged when the track is gone.
 */
export function addRoom(song: Song, trackId: string, room: RecordedRoom, now: Date): Song {
  const track = song.tracks.find((t) => t.id === trackId);
  // The room a track is set to is named, or the newest would be taken for it (`pickedRoom`).
  const was = track ? roomSettings(track) : null;
  return track ? onTrack(song, trackId, now, (t) => ({ ...t, rooms: [...(t.rooms ?? []), room], ...(was ? { room: was } : {}) })) : song;
}

/** The song with one more time through a room. Unchanged when the room has been taken back meanwhile. */
export function addPass(song: Song, trackId: string, roomId: string, pass: RoomPass, now: Date): Song {
  if (!song.tracks.some((t) => t.id === trackId && t.rooms?.some((r) => r.id === roomId))) return song;
  return onTrack(song, trackId, now, (t) => ({ ...t, rooms: t.rooms!.map((r) => (r.id === roomId ? { ...r, passes: [...r.passes, pass].slice(0, MOST_TIMES) } : r)) }));
}

export function renameRoom(song: Song, trackId: string, roomId: string, name: string, now: Date): Song {
  if (!name.trim()) return song;
  return onTrack(song, trackId, now, (t) => ({ ...t, rooms: t.rooms?.map((r) => (r.id === roomId ? { ...r, name: name.trim() } : r)) }));
}

/** The song without a room. Its files stay a while, for undo and the other device (`Library.clearOldRooms`). With the last one Real room goes too. */
export function removeRoom(song: Song, trackId: string, roomId: string, now: Date): Song {
  return onTrack(song, trackId, now, (t) => {
    const { rooms, room, ...rest } = t;
    const left = (rooms ?? []).filter((r) => r.id !== roomId);
    if (left.length === 0) return rest;
    return { ...rest, rooms: left, ...(room ? { room: room.roomId === roomId ? { ...room, roomId: left[left.length - 1].id, times: 1 } : room } : {}) };
  });
}

/** An id for a room about to be recorded: its files are named by it. */
export const newRoomId = (now: Date): string => newId(now);

/** How long a room's files (and a stretched clip's, src/core/stretchedTakes.ts) are kept once nothing names them, in days: another device's song file may still be on its way. */
export const KEEP_ROOM_DAYS = 30;

// ==== Reading a song file ====

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** A track's Real room settings as read from a song file, or null for none. */
export function parseRoom(raw: unknown): TrackRoom | null {
  const r = obj(raw);
  if (typeof r.roomId !== 'string' || !r.roomId) return null;
  return {
    on: r.on === true,
    amount: Math.min(1, Math.max(0, num(r.amount) ?? START_AMOUNT)),
    times: Math.min(MOST_TIMES, Math.max(1, Math.round(num(r.times) ?? 1))),
    roomId: r.roomId,
  };
}

function parsePart(raw: unknown): RoomPart | null {
  const p = obj(raw);
  const [from, to, at] = [num(p.from), num(p.to), num(p.at)];
  if (typeof p.takeId !== 'string' || !p.takeId || from === null || to === null || at === null || from < 0 || to <= from || at < 0) return null;
  return { takeId: p.takeId, from, to, at, file: typeof p.file === 'string' ? p.file : '', db: num(p.db) ?? 0 };
}

function parsePass(raw: unknown): RoomPass | null {
  const p = obj(raw);
  const start = num(p.start);
  if (typeof p.file !== 'string' || !isRoomFile(p.file) || !isInnerPath(p.file) || start === null || start < 0) return null;
  return { file: p.file, start, db: num(p.db) ?? 0 };
}

/** A track's recorded rooms as read from a song file: only ones with something played and something recorded; null for none. */
export function parseRooms(raw: unknown): RecordedRoom[] | null {
  if (!Array.isArray(raw)) return null;
  const out: RecordedRoom[] = [];
  for (const item of raw) {
    const r = obj(item);
    if (typeof r.id !== 'string' || !r.id || out.some((x) => x.id === r.id)) continue;
    const parts = (Array.isArray(r.parts) ? r.parts : []).map(parsePart).filter((p): p is RoomPart => p !== null);
    // In order, so one that can't be read ends them there rather than passing off the third time through as the second.
    const passes: RoomPass[] = [];
    for (const p of Array.isArray(r.passes) ? r.passes.slice(0, MOST_TIMES) : []) {
      const pass = parsePass(p);
      if (!pass) break;
      passes.push(pass);
    }
    if (parts.length === 0 || passes.length === 0) continue;
    out.push({ id: r.id, name: typeof r.name === 'string' && r.name.trim() ? r.name.trim() : `Room ${out.length + 1}`, recordedAt: typeof r.recordedAt === 'string' ? r.recordedAt : new Date(0).toISOString(), parts, ring: Math.max(0, num(r.ring) ?? ROOM_RING), passes });
  }
  return out.length > 0 ? out : null;
}
