import { describe, expect, it } from 'vitest';
import { fromDb } from '../../src/core/loudness';
import {
  MOST_TIMES,
  ROOM_EXTRA,
  ROOM_LEAD,
  ROOM_RING,
  START_AMOUNT,
  aboutTime,
  addPass,
  addRoom,
  canHaveRoom,
  fileBoostDb,
  heardRoom,
  isRoomFile,
  lineUpAt,
  newRoom,
  nextRoomName,
  parseRoom,
  parseRooms,
  peakBetween,
  playBoostDb,
  playedAgain,
  removeRoom,
  renameRoom,
  roomControls,
  roomFile,
  roomFiles,
  roomIdOf,
  roomKeptText,
  roomLength,
  roomLevels,
  roomMatchDb,
  roomNote,
  roomOutputText,
  roomSchedule,
  roomSeconds,
  roomSettings,
  roomStretches,
  roomSummary,
  roomTimeText,
  setRoom,
  tooLoud,
} from '../../src/core/realRoom';
import { newSong, newTrack } from '../../src/core/song';
import { mixLength, recordedSchedule, scheduleOf } from '../../src/core/timeline';
import { tuneStart } from '../../src/core/tune';
import type { Clip, RecordedRoom, Song, Take, Track } from '../../src/core/types';

const NOW = new Date(2026, 11, 24, 12);
const LATER = new Date(2026, 11, 24, 13);

const take = (id: string, duration = 60): Take => ({ id, file: `audio/${id}.m4a`, name: id, duration, recordedAt: NOW.toISOString(), starred: false, note: '' });
const clip = (id: string, start: number, length: number, offset = 0, more: Partial<Clip> = {}): Clip => ({ id, takeId: 'vox', start, offset, length, ...more });
const pass = (n: number, start = 0.6, db = 0) => ({ file: roomFile('stair', n, 'm4a'), start, db });

/** A stairwell that `vox` was played in from 0 to 10. */
const stairwell = (more: Partial<RecordedRoom> = {}): RecordedRoom => ({
  id: 'stair',
  name: 'Stairwell',
  recordedAt: NOW.toISOString(),
  parts: [{ takeId: 'vox', from: 0, to: 10, at: 0, file: 'audio/vox.m4a', db: 0 }],
  ring: 3,
  passes: [pass(1), pass(2), pass(3)],
  ...more,
});

function songOf(clips: Clip[], more: Partial<Track> = {}): Song {
  const track: Track = { ...newTrack('Vocal', NOW), id: 'v', clips, rooms: [stairwell()], room: { on: true, amount: 0.5, times: 1, roomId: 'stair' }, ...more };
  return { ...newSong('Test', NOW), takes: [take('vox'), take('other')], tracks: [track] };
}
const track = (s: Song) => s.tracks[0];
const roomOf = (s: Song) => scheduleOf(s).filter((c) => isRoomFile(c.file));
const dryOf = (s: Song) => scheduleOf(s).filter((c) => !isRoomFile(c.file));

describe('how loud the track and its room are', () => {
  it('is all track at 0, all room at 1, and as loud in the middle', () => {
    expect(roomLevels(0)).toEqual({ dry: 1, wet: 0 });
    expect(roomLevels(1).wet).toBeCloseTo(1);
    expect(roomLevels(1).dry).toBeCloseTo(0);
    const { dry, wet } = roomLevels(0.5);
    expect(dry ** 2 + wet ** 2).toBeCloseTo(1);
    expect(roomLevels(7)).toEqual(roomLevels(1));
  });
});

describe('a track playing through its room', () => {
  it('plays each clip and the room of it, lined up under it and ringing on after', () => {
    const [dry, room, ...rest] = scheduleOf(songOf([clip('a', 4, 10)]));
    expect(rest).toEqual([]);
    expect(dry).toMatchObject({ trackId: 'v', file: 'audio/vox.m4a', start: 4, offset: 0, length: 10 });
    expect(room).toMatchObject({ trackId: 'v', file: 'rooms/stair-1.m4a', start: 4, offset: 0.6, length: 13, fadeOut: 1 });
    expect(dry.gain! ** 2 + room.gain! ** 2).toBeCloseTo(1);
  });

  it('plays the clips as they are while it is off, or with no room, or on a group', () => {
    const s = songOf([clip('a', 0, 10)]);
    const plain = recordedSchedule(s);
    expect(plain).toHaveLength(1);
    expect(scheduleOf(setRoom(s, 'v', { on: false }, NOW))).toEqual(plain);
    expect(scheduleOf(songOf([clip('a', 0, 10)], { rooms: undefined }))).toEqual(plain);
    expect(heardRoom({ ...track(s), isGroup: true })).toBeNull();
    expect(heardRoom({ ...track(s), reference: true })).toBeNull();
    expect(canHaveRoom(track(s))).toBe(true);
  });

  it('plays the time through that is picked, or the last there is', () => {
    const s = songOf([clip('a', 0, 10)]);
    expect(roomOf(setRoom(s, 'v', { times: 3 }, NOW))[0].file).toBe('rooms/stair-3.m4a');
    expect(roomOf(setRoom(s, 'v', { times: 5 }, NOW))[0].file).toBe('rooms/stair-3.m4a');
  });

  it('follows a clip that was moved, trimmed or split without recording the room again', () => {
    expect(roomOf(songOf([clip('a', 20, 10)]))[0]).toMatchObject({ start: 20, offset: 0.6 });
    const trimmed = roomOf(songOf([clip('a', 5, 4, 2)]))[0];
    expect(trimmed).toMatchObject({ start: 5, offset: 2.6 });
    // The take went on in the room, so the room stops a moment after the clip instead of ringing into the rest of it.
    expect(trimmed.length).toBeCloseTo(4.1);
    const split = roomOf(songOf([clip('a', 0, 4), clip('b', 4, 6, 4)]));
    expect(split).toHaveLength(2);
    // The two halves meet as one: nothing fades between them, and only the second rings on.
    expect(split[0]).toMatchObject({ start: 0, length: 4, fadeOut: 0 });
    expect(split[1]).toMatchObject({ start: 4, fadeIn: 0, length: 9 });
    expect(split[1].offset).toBeCloseTo(4.6);
  });

  it('leaves what the room has no recording of at full level', () => {
    // 10 to 14 of the take was never played there.
    const s = songOf([clip('a', 0, 14)]);
    const played = dryOf(s);
    expect(played).toHaveLength(2);
    expect(played[1]).toMatchObject({ start: 10, offset: 10, length: 4 });
    // The clip turned down, and the missing stretch played again to make up the rest.
    expect(played[0].gain! + played[1].gain!).toBeCloseTo(1);
    const other = songOf([{ ...clip('a', 0, 10), takeId: 'other' }]);
    expect(scheduleOf(other)).toEqual(recordedSchedule(other));
  });

  it("takes off again what it was turned up by, and keeps the clip's own volume", () => {
    const quiet = stairwell({ parts: [{ takeId: 'vox', from: 0, to: 10, at: 0, file: 'audio/vox.m4a', db: 6 }], passes: [pass(1, 0.6, 10)] });
    const s = songOf([clip('a', 0, 10, 0, { db: -4 })], { rooms: [quiet] });
    expect(roomOf(s)[0].gain).toBeCloseTo(fromDb(-4) * Math.SQRT1_2 * fromDb(4));
    expect(dryOf(s)[0].gain).toBeCloseTo(fromDb(-4) * Math.SQRT1_2);
  });

  it('fades the room out with a clip that fades out', () => {
    const s = songOf([clip('a', 0, 10, 0, { fadeOut: 2 })]);
    expect(roomOf(s)[0]).toMatchObject({ length: 10, fadeOut: 2 });
  });

  it('never asks a gain stage for nothing at either end of Amount', () => {
    for (const amount of [0, 1]) for (const c of scheduleOf(setRoom(songOf([clip('a', 0, 10)]), 'v', { amount }, NOW))) expect(c.gain ?? 1).toBeGreaterThan(0);
  });

  it('finds a stretch by where it was in what was played', () => {
    const two = stairwell({
      parts: [
        { takeId: 'vox', from: 0, to: 4, at: 0, file: 'audio/vox.m4a', db: 0 },
        { takeId: 'vox', from: 8, to: 10, at: 7, file: 'audio/vox.m4a', db: 0 },
      ],
    });
    const s = songOf([clip('a', 0, 4), clip('b', 30, 2, 8)], { rooms: [two] });
    expect(roomOf(s).map((c) => [c.start, c.length])).toEqual([[0, 7], [30, 5]]);
    expect(roomOf(s)[1].offset).toBeCloseTo(7.6);
  });

  it('makes the mix run on while the room rings', () => {
    const s = songOf([clip('a', 0, 10)]);
    expect(mixLength(s)).toBeCloseTo(13);
    expect(mixLength(setRoom(s, 'v', { on: false }, NOW))).toBeCloseTo(10);
  });
});

describe('what is played in the room', () => {
  it('is each stretch of a take once, with quiet after each', () => {
    const s = songOf([clip('a', 0, 4), clip('b', 10, 4), clip('c', 20, 5, 3), clip('d', 30, 2, 20), { ...clip('e', 40, 6), takeId: 'other' }]);
    const stretches = roomStretches(s, track(s));
    expect(stretches.map(({ takeId, from, to, at }) => ({ takeId, from, to, at }))).toEqual([
      { takeId: 'vox', from: 0, to: 8, at: 0 },
      { takeId: 'vox', from: 20, to: 22, at: 8 + ROOM_RING },
      { takeId: 'other', from: 0, to: 6, at: 10 + 2 * ROOM_RING },
    ]);
    expect(roomLength(stretches)).toBe(16 + 3 * ROOM_RING);
    expect(roomSeconds(stretches, 2)).toBe(2 * (ROOM_LEAD + 16 + 3 * ROOM_RING + ROOM_EXTRA));
    expect(roomLength([])).toBe(0);
  });

  it('is what the track plays now, tuned included', () => {
    const s = songOf([clip('a', 0, 10)], { tune: { ...tuneStart('G'), on: true }, tuned: { vox: { key: 'k', file: 'tuned/k.m4a' } } });
    expect(roomStretches(s, track(s))[0]).toMatchObject({ file: 'tuned/k.m4a', offset: 0 });
  });

  it('leaves out a clip whose take is gone, and an empty track', () => {
    expect(roomStretches(songOf([]), track(songOf([])))).toEqual([]);
    const s = songOf([{ ...clip('a', 0, 4), takeId: 'gone' }]);
    expect(roomStretches(s, track(s))).toEqual([]);
  });

  it('says how long that takes', () => {
    const s = songOf([clip('a', 0, 20)]);
    const stretches = roomStretches(s, track(s));
    expect(roomTimeText(stretches, 1)).toBe('Once through takes about 30 seconds.');
    expect(roomTimeText(stretches, 5)).toBe('5 times through takes about 2 minutes.');
    expect(aboutTime(2)).toBe('about 10 seconds');
    expect(aboutTime(58)).toBe('about 1 minute');
  });

  it('plays it a moment in, eased at both ends, and the next time from where it was heard', () => {
    const [a] = roomSchedule([{ at: 2, from: 1, to: 5, file: 'audio/vox.m4a', offset: 1, db: 6 }]);
    expect(a).toMatchObject({ start: ROOM_LEAD + 2, offset: 1, length: 4 });
    expect(a.gain).toBeCloseTo(fromDb(6));
    expect(a.fadeIn).toBeGreaterThan(0);
    expect(a.fadeOut).toBe(a.fadeIn);
    expect(playedAgain(pass(1), 13, 2)).toEqual({ at: 0, from: 0, to: 13, file: 'rooms/stair-1.m4a', offset: 0.6, db: 2 });
  });

  it('is turned up to just under full, and a silent stretch is nothing to play', () => {
    expect(playBoostDb(0)).toBeNull();
    expect(playBoostDb(1)!).toBeLessThanOrEqual(0);
    expect(playBoostDb(fromDb(-10))! - playBoostDb(1)!).toBeCloseTo(10);
    expect(peakBetween([0.1, 0.5, 0.2, 0.9], 1, 1, 3)).toBe(0.5);
    expect(peakBetween([], 1, 0, 3)).toBe(0);
  });
});

describe('what comes back', () => {
  it('is lined up by the loudest moments of what was played, in order', () => {
    const levels = { 'audio/vox.m4a': Array.from({ length: 600 }, (_, i) => (i >= 300 && i < 400 ? 0.9 : 0.01)) };
    const at = lineUpAt([{ at: 0, from: 0, to: 60, file: 'audio/vox.m4a', offset: 0, db: 0 }], levels, 0.1);
    expect(at.length).toBeGreaterThan(0);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(at.some((t) => t >= 28 && t < 40)).toBe(true);
    expect(lineUpAt([{ at: 0, from: 0, to: 60, file: 'audio/silent.m4a', offset: 0, db: 0 }], {}, 0.1)).toEqual([]);
  });

  it('is turned up to be as loud as what was played, by peaks when it is too short to measure', () => {
    expect(roomMatchDb({ lufs: -20, peak: 1 }, { lufs: -34, peak: 0.1 })).toBeCloseTo(14);
    expect(roomMatchDb({ lufs: -Infinity, peak: 1 }, { lufs: -34, peak: 0.1 })).toBeCloseTo(20);
    expect(roomMatchDb({ lufs: -Infinity, peak: 0 }, { lufs: -Infinity, peak: 0 })).toBe(0);
    expect(roomMatchDb({ lufs: 0, peak: 1 }, { lufs: -100, peak: 0 })).toBe(60);
  });

  it('has its file turned up only when it is too quiet for a clip to be, and never past full', () => {
    expect(fileBoostDb(8, 0.1)).toBe(0);
    expect(fileBoostDb(20, fromDb(-40))).toBe(20);
    expect(fileBoostDb(30, fromDb(-10))).toBeLessThan(10);
    expect(fileBoostDb(30, 1)).toBe(0);
  });

  it('says when it was too loud, and what was kept', () => {
    expect(tooLoud(1)).toBe(true);
    expect(tooLoud(0.8)).toBe(false);
    expect([0, 1, 3].map(roomKeptText)).toEqual(['Nothing was kept.', 'The first time through is kept.', 'The first 3 times through are kept.']);
  });
});

describe('changing it', () => {
  const s = songOf([clip('a', 0, 10)]);
  const jar = newRoom('Glass jar', stairwell().parts, 'jar', { file: 'rooms/jar-1.m4a', start: 0.5, db: 0 }, LATER);

  it('adds a room without playing through it, on a track with none or one', () => {
    const bare = songOf([clip('a', 0, 10)], { rooms: undefined, room: undefined });
    const first = addRoom(bare, 'v', jar, LATER);
    expect(track(first).rooms).toEqual([jar]);
    expect(track(first).room).toBeUndefined();
    expect(scheduleOf(first)).toEqual(scheduleOf(bare));
    const second = addRoom(s, 'v', jar, LATER);
    expect(scheduleOf(second)).toEqual(scheduleOf(s));
    expect(second.updatedAt).toBe(LATER.toISOString());
    expect(addRoom(s, 'gone', jar, LATER)).toBe(s);
  });

  it('adds a time through to the room it is of, and none to one deleted meanwhile', () => {
    const more = addPass(addRoom(s, 'v', jar, LATER), 'v', 'jar', { file: 'rooms/jar-2.m4a', start: 0.5, db: 0 }, LATER);
    expect(track(more).rooms!.map((r) => r.passes.length)).toEqual([3, 2]);
    expect(addPass(s, 'v', 'jar', pass(1), LATER)).toBe(s);
    let full = s;
    for (let n = 4; n < 9; n++) full = addPass(full, 'v', 'stair', pass(n), LATER);
    expect(track(full).rooms![0].passes).toHaveLength(MOST_TIMES);
  });

  it('starts at the amount it says, and changes nothing with no room', () => {
    const bare = songOf([clip('a', 0, 10)], { rooms: undefined, room: undefined });
    expect(setRoom(bare, 'v', { on: true }, NOW)).toBe(bare);
    expect(roomSettings(track(bare))).toBeNull();
    expect(roomSettings(track(addRoom(bare, 'v', jar, NOW)))).toEqual({ on: false, amount: START_AMOUNT, times: 1, roomId: 'jar' });
  });

  it('renames, and keeps the name when none is typed', () => {
    expect(track(renameRoom(s, 'v', 'stair', ' Hallway ', LATER)).rooms![0].name).toBe('Hallway');
    expect(renameRoom(s, 'v', 'stair', '  ', LATER)).toBe(s);
  });

  it('plays the newest left when the one it plays is deleted, and goes with the last', () => {
    const two = addRoom(s, 'v', jar, LATER);
    const left = track(removeRoom(two, 'v', 'stair', LATER));
    expect(left.room).toEqual({ on: true, amount: 0.5, times: 1, roomId: 'jar' });
    expect(track(removeRoom(two, 'v', 'jar', LATER)).room?.roomId).toBe('stair');
    const none = track(removeRoom(s, 'v', 'stair', LATER));
    expect(none).not.toHaveProperty('rooms');
    expect(none).not.toHaveProperty('room');
  });

  it('names a room nobody named, past names in use', () => {
    expect(nextRoomName({})).toBe('Room 1');
    expect(nextRoomName({ rooms: [stairwell({ name: 'room 2' })] })).toBe('Room 3');
  });
});

describe('what the card says', () => {
  const s = songOf([clip('a', 0, 10)]);

  it('says what is set', () => {
    expect(roomSummary(track(s))).toBe('Stairwell, once through, 50%');
    expect(roomSummary(track(setRoom(s, 'v', { times: 3, amount: 0.8 }, NOW)))).toBe('Stairwell, 3 times through, 80%');
    expect(roomSummary(track(setRoom(s, 'v', { on: false }, NOW)))).toBe('Off');
    expect(roomSummary({})).toBe('No room recorded yet');
  });

  it('offers only the times through that were recorded', () => {
    const settings = roomSettings(track(s))!;
    const { knobs, choices } = roomControls(settings, 3);
    expect(knobs[0]).toMatchObject({ label: 'Amount', value: 0.5 });
    expect(knobs[0].set(0.333)).toMatchObject({ amount: 0.33 });
    expect(choices[0].options.map((o) => o.label)).toEqual(['1', '2', '3']);
    expect(choices[0].set('2')).toMatchObject({ times: 2 });
    expect(roomControls(settings, 1).choices).toEqual([]);
  });

  it('says when what plays was never in the room', () => {
    expect(roomNote(s, track(s))).toBeNull();
    const longer = songOf([clip('a', 0, 14)]);
    expect(roomNote(longer, track(longer))).toContain("isn't in this room");
    const other = songOf([{ ...clip('a', 0, 10), takeId: 'other' }]);
    expect(roomNote(other, track(other))).toContain('has changed since this room was recorded');
    const tuned = songOf([clip('a', 0, 10)], { rooms: [stairwell({ parts: [{ ...stairwell().parts[0], file: 'tuned/x.m4a' }] })] });
    expect(roomNote(tuned, track(tuned))).toContain('Clean up or Pitch correction has changed');
    expect(roomNote(s, { ...track(s), rooms: undefined })).toBeNull();
  });

  it('warns when the sound goes somewhere other than the speaker', () => {
    expect(roomOutputText('speaker')).toBeNull();
    for (const kind of ['wired', 'bluetooth', 'airplay', 'other'] as const) expect(roomOutputText(kind)).toBeTruthy();
  });
});

describe('its files', () => {
  it('are named by the room and the time through', () => {
    expect(roomFile('abc-1', 2, 'm4a')).toBe('rooms/abc-1-2.m4a');
    expect(roomIdOf('abc-1-2.m4a')).toBe('abc-1');
    expect(isRoomFile('rooms/abc-1.m4a')).toBe(true);
    expect(isRoomFile('audio/abc-1.m4a')).toBe(false);
    expect([...roomFiles([{ rooms: [stairwell()] }, {}])]).toEqual(['rooms/stair-1.m4a', 'rooms/stair-2.m4a', 'rooms/stair-3.m4a']);
  });
});

describe('reading a song file', () => {
  it('reads back what was saved', () => {
    const t = track(songOf([]));
    expect(parseRoom(JSON.parse(JSON.stringify(t.room)))).toEqual(t.room);
    expect(parseRooms(JSON.parse(JSON.stringify(t.rooms)))).toEqual(t.rooms);
    expect(parseRoom(undefined)).toBeNull();
    expect(parseRooms(undefined)).toBeNull();
  });

  it('holds settings to what they can be', () => {
    expect(parseRoom({ on: 'yes', amount: 4, times: 99, roomId: 'a' })).toEqual({ on: false, amount: 1, times: MOST_TIMES, roomId: 'a' });
    expect(parseRoom({ on: true })).toBeNull();
  });

  it('drops a room with nothing in it, a file outside the rooms folder, and one listed twice', () => {
    const good = stairwell();
    expect(parseRooms([good, good])).toHaveLength(1);
    expect(parseRooms([{ ...good, parts: [] }])).toBeNull();
    expect(parseRooms([{ ...good, passes: [{ file: 'rooms/../../x.m4a', start: 0, db: 0 }] }])).toBeNull();
    expect(parseRooms([{ ...good, passes: [{ file: 'audio/vox.m4a', start: 0, db: 0 }] }])).toBeNull();
    // A time through that can't be read ends them there: the third isn't the second.
    expect(parseRooms([{ ...good, passes: [pass(1), { file: 7 }, pass(3)] }])![0].passes).toEqual([pass(1)]);
  });
});
