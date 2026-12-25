import { describe, expect, it } from 'vitest';
import { DEFAULT_EFFECTS } from '../../src/core/effects';
import { EMPTY_HISTORY, recordEdit, undo } from '../../src/core/history';
import { Library, MemoryFiles } from '../../src/core/library';
import { mergeConflict, mergeSong } from '../../src/core/merge';
import {
  currentMixVersion,
  deleteMixVersion,
  mixChanged,
  mixVersionsSummary,
  nextMixName,
  parseMixVersions,
  renameMixVersion,
  saveMixVersion,
  songMixOf,
  switchMixVersion,
  updateMixVersion,
  versionTunes,
} from '../../src/core/mixVersions';
import { placeTuned, tracksTuning, tuneStart, tuneWork, tunedFile, withStrength } from '../../src/core/tune';
import { MOST_VOLUME } from '../../src/core/volume';
import { songReverbLevelOf, songReverbWithLevel } from '../../src/core/songReverb';
import { songEchoLevelOf, songEchoWithLevel } from '../../src/core/songEcho';
import { addTake, addTrack, editSong, editTrack, newSong, newTrack, parseSong, serializeSong } from '../../src/core/song';
import type { Song, TakeNotes, TrackTune } from '../../src/core/types';
import { addRoom, setRoom } from '../../src/core/realRoom';
import { recordedRoom, songInARoom } from '../support/realRoom';

const T0 = new Date(2026, 11, 13, 12);
const T1 = new Date(2026, 11, 13, 12, 5);
const T2 = new Date(2026, 11, 13, 12, 6);

function song(): Song {
  let s = newSong('Porch Light', T0);
  const vocal = { ...newTrack('Vocal', T0), id: 'vox' };
  const guitar = { ...newTrack('Guitar', T0), id: 'gtr', volume: 0.8, pan: -0.3 };
  const ref = { ...newTrack('Original', T0), id: 'ref', reference: true as const };
  s = addTrack(addTrack(addTrack(s, vocal, T0), guitar, T0), ref, T0);
  return s;
}

const vocal = (s: Song) => s.tracks.find((t) => t.id === 'vox')!;

describe('saving a version', () => {
  it('keeps every track mix but a reference, and the song reverb and whole mix, as the current version', () => {
    let s = editTrack(song(), 'vox', { songReverbSend: 0.3, effects: { ...DEFAULT_EFFECTS, reverb: { ...DEFAULT_EFFECTS.reverb, on: true } } }, T0);
    s = editSong(s, { songReverb: { kind: 'hall', size: 0.5, length: 2 } as never }, T0);
    const saved = saveMixVersion(s, '  First mix ', T1);
    const v = currentMixVersion(saved)!;
    expect(v.name).toBe('First mix');
    expect(v.savedAt).toBe(T1.toISOString());
    expect(Object.keys(v.tracks)).toEqual(['vox', 'gtr']);
    expect(v.tracks.vox).toMatchObject({ volume: 1, pan: 0, muted: false, songReverbSend: 0.3 });
    expect(v.tracks.gtr).toEqual({ volume: 0.8, pan: -0.3, muted: false });
    expect(v.songReverb).toEqual(s.songReverb);
    expect(saved.updatedAt).toBe(T1.toISOString());
  });

  it('keeps no solo, clips or Clean up', () => {
    const s = { ...song(), tracks: song().tracks.map((t) => (t.id === 'vox' ? { ...t, solo: true, clean: { on: true, hiss: 2, hum: 60 as const } } : t)) };
    expect(Object.keys(songMixOf(s).tracks.vox)).toEqual(['volume', 'pan', 'muted']);
  });

  it('names a version Mix 1, Mix 2 and so on when left blank, past names in use', () => {
    let s = saveMixVersion(song(), '', T1);
    expect(currentMixVersion(s)!.name).toBe('Mix 1');
    s = saveMixVersion(s, 'mix 2', T1);
    expect(nextMixName(s)).toBe('Mix 3');
  });
});

describe('switching', () => {
  it('plays the version: its fields, and fields it lacks cleared', () => {
    const first = saveMixVersion(song(), 'First mix', T1);
    let s = editTrack(first, 'vox', { volume: 1.4, songReverbSend: 0.5, muted: true }, T1);
    s = editSong(s, { wholeMix: { eq: DEFAULT_EFFECTS.eq, saturation: DEFAULT_EFFECTS.saturation, glue: { on: true, amount: 0.5 }, width: DEFAULT_EFFECTS.width } }, T1);
    s = saveMixVersion(s, 'Louder vocal', T1);
    const firstId = first.mixVersion!;
    const back = switchMixVersion(s, firstId, T2);
    expect(vocal(back)).toMatchObject({ volume: 1, muted: false });
    expect(vocal(back)).not.toHaveProperty('songReverbSend');
    expect(back).not.toHaveProperty('wholeMix');
    expect(back.mixVersion).toBe(firstId);
    expect(mixChanged(back, currentMixVersion(back)!)).toBe(false);
    const again = switchMixVersion(back, s.mixVersion!, T2);
    expect(vocal(again)).toMatchObject({ volume: 1.4, muted: true, songReverbSend: 0.5 });
    expect(again.wholeMix?.glue.on).toBe(true);
  });

  it('leaves a track added since, and the clips, alone', () => {
    const saved = saveMixVersion(song(), 'First mix', T1);
    const bass = { ...newTrack('Bass', T1), id: 'bass', volume: 0.5 };
    const withBass = addTrack(editTrack(saved, 'vox', { volume: 0.2 }, T1), bass, T1);
    const s = { ...withBass, tracks: withBass.tracks.map((t) => (t.id === 'vox' ? { ...t, clips: [{ id: 'c1', takeId: 'a', start: 0, offset: 0, length: 2 }] } : t)) };
    const back = switchMixVersion(s, saved.mixVersion!, T2);
    expect(back.tracks.find((t) => t.id === 'bass')!.volume).toBe(0.5);
    expect(vocal(back).volume).toBe(1);
    expect(vocal(back).clips).toHaveLength(1);
    expect(switchMixVersion(s, 'gone', T2)).toBe(s);
  });
});

describe('changed since saved', () => {
  it('notices a track mix, a new track, the song reverb or the whole mix changing', () => {
    const s = saveMixVersion(song(), 'First mix', T1);
    const v = currentMixVersion(s)!;
    expect(mixChanged(s, v)).toBe(false);
    expect(mixChanged(editTrack(s, 'gtr', { pan: 0.5 }, T1), v)).toBe(true);
    expect(mixChanged(addTrack(s, newTrack('Bass', T1), T1), v)).toBe(true);
    expect(mixChanged(editSong(s, { wholeMix: { eq: DEFAULT_EFFECTS.eq, saturation: DEFAULT_EFFECTS.saturation, glue: { on: true, amount: 0.5 }, width: DEFAULT_EFFECTS.width } }, T1), v)).toBe(true);
    // The song reverb's and echo's volumes are part of the mix, and switching back brings them back.
    const quieter = editSong(editSong(s, { songReverb: songReverbWithLevel(s, 0.5) }, T1), { songEcho: songEchoWithLevel(s, 0.25) }, T1);
    expect(mixChanged(quieter, v)).toBe(true);
    const back = switchMixVersion(quieter, v.id, T2);
    expect(songReverbLevelOf(back)).toBe(1);
    expect(songEchoLevelOf(back)).toBe(1);
    // Solo is for listening, and a deleted track can't be heard.
    expect(mixChanged(editTrack(s, 'gtr', { solo: true }, T1), v)).toBe(false);
    expect(mixChanged({ ...s, tracks: s.tracks.filter((t) => t.id !== 'gtr') }, v)).toBe(false);
  });

  it('reads the same after a round trip through the file', () => {
    const s = saveMixVersion(editTrack(song(), 'vox', { songReverbSend: 0.3, volumeLine: { on: true, points: [{ at: 1, db: -3 }] } }, T0), 'First mix', T1);
    const back = parseSong(serializeSong(s));
    expect(back.mixVersions).toEqual(s.mixVersions);
    expect(back.mixVersion).toBe(s.mixVersion);
    expect(mixChanged(back, currentMixVersion(back)!)).toBe(false);
  });
});

describe('update, rename and delete', () => {
  it('updates a version with the mix as it is now, keeping its name', () => {
    const s = saveMixVersion(song(), 'First mix', T1);
    const changed = editTrack(s, 'vox', { volume: 0.5 }, T1);
    const updated = updateMixVersion(changed, s.mixVersion!, T2);
    expect(currentMixVersion(updated)).toMatchObject({ name: 'First mix', savedAt: T2.toISOString() });
    expect(mixChanged(updated, currentMixVersion(updated)!)).toBe(false);
  });

  it('renames, refusing a blank name', () => {
    const s = saveMixVersion(song(), 'First mix', T1);
    expect(currentMixVersion(renameMixVersion(s, s.mixVersion!, ' Dry ', T2))!.name).toBe('Dry');
    expect(renameMixVersion(s, s.mixVersion!, '  ', T2)).toBe(s);
  });

  it('deletes, leaving the mix as it is and no current version', () => {
    const s = saveMixVersion(editTrack(song(), 'vox', { volume: 0.5 }, T0), 'First mix', T1);
    const gone = deleteMixVersion(s, s.mixVersion!, T2);
    expect(gone).not.toHaveProperty('mixVersions');
    expect(gone).not.toHaveProperty('mixVersion');
    expect(vocal(gone).volume).toBe(0.5);
    const two = saveMixVersion(s, 'Second', T1);
    expect(deleteMixVersion(two, s.mixVersion!, T2).mixVersion).toBe(two.mixVersion);
  });
});

describe('song file', () => {
  it('reads what it can of damaged versions', () => {
    expect(parseMixVersions('nope')).toBeUndefined();
    expect(parseMixVersions([{ id: 'a', name: '' }, { name: 'x' }])).toBeUndefined();
    const [v] = parseMixVersions([{ id: 'a', name: 'Dry', tracks: { vox: { volume: 99, pan: -4, muted: 'yes' } } }, { id: 'a', name: 'Again' }])!;
    expect(v).toEqual({ id: 'a', name: 'Dry', savedAt: new Date(0).toISOString(), tracks: { vox: { volume: MOST_VOLUME, pan: -1, muted: false } } });
  });
});

describe('two devices', () => {
  it('keeps versions saved on both, and the newer save of one updated on both', () => {
    const base = saveMixVersion(song(), 'First mix', T0);
    const id = base.mixVersion!;
    const ours = saveMixVersion(updateMixVersion(editTrack(base, 'vox', { volume: 0.5 }, T1), id, T1), 'Ours', T1);
    const theirs = saveMixVersion(updateMixVersion(editTrack(base, 'vox', { volume: 0.7 }, T2), id, T2), 'Theirs', T2);
    const merged = mergeSong(base, ours, theirs);
    expect(merged.mixVersions!.map((v) => v.name)).toEqual(['First mix', 'Ours', 'Theirs']);
    expect(merged.mixVersions![0].tracks.vox.volume).toBe(0.7);
    expect(mergeConflict(ours, theirs).mixVersions!.map((v) => v.name).sort()).toEqual(['First mix', 'Ours', 'Theirs']);
  });
});

describe('plugin settings', () => {
  it('keeps the settings files a version holds when the song is opened', async () => {
    const files = new MemoryFiles();
    const lib = new Library(files, '/songs');
    const plugin = (state: string) => [{ id: 'p1', component: { type: 'aufx', subtype: 'dist', manufacturer: 'acme' }, name: 'Amp', on: true, state }] as never;
    let s = await lib.saveSong(editTrack(song(), 'gtr', { plugins: plugin('plugins/p1-old.aupreset') }, T0), null);
    s = saveMixVersion(s, 'First mix', T1);
    s = editTrack(s, 'gtr', { plugins: plugin('plugins/p1-new.aupreset') }, T1);
    for (const f of ['p1-old', 'p1-new', 'p1-stale']) await files.writeText(lib.path(s.id, `plugins/${f}.aupreset`), 'x');
    await lib.cleanPluginStates(s, new Date(T1.getTime() + 31 * 86_400_000));
    expect(await files.exists(lib.path(s.id, 'plugins/p1-old.aupreset'))).toBe(true);
    expect(await files.exists(lib.path(s.id, 'plugins/p1-new.aupreset'))).toBe(true);
    expect(await files.exists(lib.path(s.id, 'plugins/p1-stale.aupreset'))).toBe(false);
  });
});

describe('mixVersionsSummary', () => {
  it('names the version playing, says when it changed since saved, and counts them otherwise', () => {
    expect(mixVersionsSummary(song())).toBe('None saved');
    const saved = saveMixVersion(song(), 'First mix', T1);
    expect(mixVersionsSummary(saved)).toBe('First mix');
    expect(mixVersionsSummary(editTrack(saved, 'vox', { volume: 0.5 }, T2))).toBe('First mix (changed since saved)');
    expect(mixVersionsSummary({ ...saved, mixVersion: undefined })).toBe('1 saved');
  });
});

describe('pitch correction', () => {
  /** Pitch correction in G major at a Strength, on or off. */
  const tune = (strength: number, on = true): TrackTune => ({ ...withStrength(tuneStart('G'), strength), on });
  const ROBOT = 4;
  const NATURAL = 0;
  const handNotes: Record<string, TakeNotes> = { a: { edits: [{ start: 1, end: 1.5, to: 69, drift: 0, vibrato: 2 }], splits: [] } };
  /** The song with a take on the vocal, its pitch correction `t` (none when absent), and notes changed by hand. */
  function tuned(t: TrackTune | undefined): Song {
    const s = addTake(song(), { id: 'a', file: 'audio/a.m4a', name: 'Take 1', duration: 10, recordedAt: T0.toISOString(), starred: false, note: '' }, T0);
    return { ...s, tracks: s.tracks.map((x) => (x.id === 'vox' ? { ...x, clips: [{ id: 'c1', takeId: 'a', start: 0, offset: 0, length: 4 }], ...(t ? { tune: t } : {}) } : x)) };
  }
  const withTune = (s: Song, t: TrackTune) => editTrack(s, 'vox', { tune: t }, T1);

  it('keeps how it sounds, on or off, but not the notes changed by hand or whether they show', () => {
    const v = currentMixVersion(saveMixVersion(tuned({ ...tune(ROBOT), notes: handNotes, showNotes: true }), 'Robot', T1))!;
    expect(v.keepsTune).toBe(true);
    expect(v.tracks.vox.tune).toEqual(tune(ROBOT));
    expect(currentMixVersion(saveMixVersion(tuned(tune(ROBOT, false)), 'Off', T1))!.tracks.vox.tune).toEqual(tune(ROBOT, false));
    // A track that never had it keeps none, and a reference never has it.
    expect(currentMixVersion(saveMixVersion(tuned(undefined), 'None', T1))!.tracks.vox).not.toHaveProperty('tune');
  });

  it('switching plays the version\'s Robot or Natural, on or off, and keeps the notes changed since', () => {
    const robot = saveMixVersion(tuned(tune(ROBOT)), 'Robot', T1);
    const natural = saveMixVersion(withTune(robot, tune(NATURAL, false)), 'Natural off', T1);
    // Notes changed by hand after both were saved.
    const edited = withTune(natural, { ...tune(NATURAL, false), notes: handNotes, showNotes: true });
    const back = switchMixVersion(edited, robot.mixVersion!, T2);
    expect(vocal(back).tune).toEqual({ ...tune(ROBOT), notes: handNotes, showNotes: true });
    expect(mixChanged(back, currentMixVersion(back)!)).toBe(false);
    const again = switchMixVersion(back, natural.mixVersion!, T2);
    expect(vocal(again).tune).toEqual({ ...tune(NATURAL, false), notes: handNotes, showNotes: true });
  });

  it('a version saved with none turns it off, keeping its settings and changed notes', () => {
    const none = saveMixVersion(tuned(undefined), 'Dry', T1);
    const s = withTune(none, { ...tune(ROBOT), notes: handNotes });
    expect(mixChanged(s, currentMixVersion(s)!)).toBe(true);
    const back = switchMixVersion(s, none.mixVersion!, T2);
    expect(vocal(back).tune).toEqual({ ...tune(ROBOT, false), notes: handNotes });
    // None and off are heard the same.
    expect(mixChanged(back, currentMixVersion(back)!)).toBe(false);
    // A track that still has none is left with none.
    expect(vocal(switchMixVersion(withTune(none, tune(ROBOT)), none.mixVersion!, T2)).tune?.on).toBe(false);
    expect(vocal(switchMixVersion(none, none.mixVersion!, T2))).not.toHaveProperty('tune');
  });

  it('a version saved before versions kept it leaves pitch correction alone, until it is saved again', () => {
    // As a file written before this change has it: no keepsTune, no tune on any track.
    const s0 = saveMixVersion(tuned(tune(NATURAL)), 'Old', T1);
    const raw = JSON.parse(serializeSong(s0));
    for (const v of raw.mixVersions) {
      delete v.keepsTune;
      for (const t of Object.values(v.tracks) as Record<string, unknown>[]) delete t.tune;
    }
    const old = parseSong(JSON.stringify(raw));
    const v = currentMixVersion(old)!;
    expect(v).not.toHaveProperty('keepsTune');
    expect(v.tracks.vox).not.toHaveProperty('tune');
    const robot = withTune(old, tune(ROBOT));
    expect(mixChanged(robot, v)).toBe(false);
    expect(vocal(switchMixVersion(robot, v.id, T2)).tune).toEqual(tune(ROBOT));
    // Saving over it keeps pitch correction from then on.
    const updated = updateMixVersion(editTrack(robot, 'gtr', { pan: 0.5 }, T2), v.id, T2);
    expect(currentMixVersion(updated)).toMatchObject({ keepsTune: true, tracks: { vox: { tune: tune(ROBOT) } } });
  });

  it('counts as a change, and Save changes, Revert to saved and undo all include it', () => {
    const saved = saveMixVersion(tuned(tune(NATURAL)), 'Natural', T1);
    const id = saved.mixVersion!;
    const robot = withTune(saved, tune(ROBOT));
    expect(mixChanged(robot, currentMixVersion(robot)!)).toBe(true);
    expect(mixChanged(withTune(saved, tune(NATURAL, false)), currentMixVersion(saved)!)).toBe(true);
    // A change to the notes changed by hand, or to whether they show, isn't a change to the mix.
    expect(mixChanged(withTune(saved, { ...tune(NATURAL), notes: handNotes, showNotes: true }), currentMixVersion(saved)!)).toBe(false);
    // Revert to saved.
    expect(vocal(switchMixVersion(robot, id, T2)).tune).toEqual(tune(NATURAL));
    // Save changes.
    const kept = updateMixVersion(robot, id, T2);
    expect(currentMixVersion(kept)!.tracks.vox.tune).toEqual(tune(ROBOT));
    expect(mixChanged(kept, currentMixVersion(kept)!)).toBe(false);
    // Undo after a switch puts the pitch correction back.
    const other = saveMixVersion(robot, 'Robot', T1);
    const switched = switchMixVersion(other, id, T2);
    const undone = undo(recordEdit(EMPTY_HISTORY, other, switched, T2.getTime()), switched, T2)!;
    expect(vocal(undone.song).tune).toEqual(tune(ROBOT));
    expect(undone.song.mixVersion).toBe(other.mixVersion);
  });

  it('reads the same after a round trip through the file, and reads damaged settings as the start', () => {
    const s = saveMixVersion(tuned({ ...tune(ROBOT), notes: handNotes }), 'Robot', T1);
    const back = parseSong(serializeSong(s));
    expect(back.mixVersions).toEqual(s.mixVersions);
    expect(mixChanged(back, currentMixVersion(back)!)).toBe(false);
    const [v] = parseMixVersions([{ id: 'a', name: 'Odd', keepsTune: 'yes', tracks: { vox: { tune: { on: true, scale: 'nope', strength: 9, notes: handNotes } } } }])!;
    expect(v).not.toHaveProperty('keepsTune');
    expect(v.tracks.vox.tune).toMatchObject({ on: true, scale: tuneStart('').scale, strength: 4 });
    expect(v.tracks.vox.tune).not.toHaveProperty('notes');
  });

  it('says a track is still tuning after a switch until its takes are tuned the version\'s way', () => {
    const robot = saveMixVersion(tuned(tune(ROBOT)), 'Robot', T1);
    const placed = (s: Song) => {
      const [w] = tuneWork(s, vocal(s));
      return placeTuned(s, 'vox', 'a', { key: w.key, file: tunedFile(w.key, 'm4a') }, T2);
    };
    const natural = saveMixVersion(placed(withTune(placed(robot), tune(NATURAL))), 'Natural', T1);
    expect(tracksTuning(natural)).toEqual([]);
    const back = switchMixVersion(natural, robot.mixVersion!, T2);
    expect(tracksTuning(back).map((t) => t.id)).toEqual(['vox']);
    expect(tracksTuning(placed(back))).toEqual([]);
  });

  it('keeps the tuned copies a version would play when the song is opened', async () => {
    const files = new MemoryFiles();
    const lib = new Library(files, '/songs');
    let s = await lib.saveSong(tuned({ ...tune(ROBOT), notes: handNotes }), null);
    s = saveMixVersion(s, 'Robot', T1);
    const [{ key: robotKey }] = versionTunes(s);
    // The track now plays Natural, tuned with the same changed notes.
    s = withTune(s, { ...tune(NATURAL), notes: handNotes });
    const [w] = tuneWork(s, vocal(s));
    s = placeTuned(s, 'vox', 'a', { key: w.key, file: tunedFile(w.key, 'm4a') }, T2);
    expect(robotKey).not.toBe(w.key);
    // A version with it off has nothing tuned to keep.
    expect(versionTunes(saveMixVersion(withTune(s, { ...tune(ROBOT, false), notes: handNotes }), 'Off', T2))).toEqual(versionTunes(s));
    for (const f of [tunedFile(robotKey, 'caf'), tunedFile(w.key, 'm4a'), 'tuned/stale.m4a']) await files.writeText(lib.path(s.id, f), 'x');
    await lib.cleanTuned(s);
    expect(await files.exists(lib.path(s.id, tunedFile(robotKey, 'caf')))).toBe(true);
    expect(await files.exists(lib.path(s.id, tunedFile(w.key, 'm4a')))).toBe(true);
    expect(await files.exists(lib.path(s.id, 'tuned/stale.m4a'))).toBe(false);
  });

  it('two devices: whether a version keeps it goes with the mix that wins', () => {
    // Base as an old device left it; ours saves over it with pitch correction, theirs renames it.
    const s0 = saveMixVersion(tuned(tune(NATURAL)), 'Old', T0);
    const base = { ...s0, mixVersions: s0.mixVersions!.map(({ keepsTune: _k, ...v }) => ({ ...v, tracks: { vox: { volume: 1, pan: 0, muted: false } } })) };
    const id = base.mixVersion!;
    const ours = updateMixVersion(withTune(base, tune(ROBOT)), id, T1);
    const theirs = renameMixVersion(base, id, 'Renamed', T2);
    const [v] = mergeSong(base, ours, theirs).mixVersions!;
    expect(v).toMatchObject({ name: 'Renamed', keepsTune: true, tracks: { vox: { tune: tune(ROBOT) } } });
    const [w] = mergeSong(base, theirs, ours).mixVersions!;
    expect(w).toMatchObject({ name: 'Renamed', keepsTune: true });
  });
});

describe('Real room in a version', () => {
  const room = (s: Song) => s.tracks[0].room;

  it('is kept as which room and how, and put back on switching', () => {
    const saved = saveMixVersion(songInARoom(), 'Stairs', T0);
    const [v] = saved.mixVersions!;
    expect(v).toMatchObject({ keepsRoom: true, tracks: { v: { room: { on: true, amount: 0.5, times: 1, roomId: 'stair' } } } });
    expect(v.tracks.v).not.toHaveProperty('rooms');
    expect(mixChanged(saved, v)).toBe(false);
    const louder = setRoom(saved, 'v', { amount: 0.9, times: 3 }, T1);
    expect(mixChanged(louder, v)).toBe(true);
    expect(room(switchMixVersion(louder, v.id, T2))).toEqual({ on: true, amount: 0.5, times: 1, roomId: 'stair' });
  });

  it('is turned off by a version with none, and rooms recorded since stay', () => {
    const none = saveMixVersion(songInARoom({ room: undefined }), 'Dry', T0);
    const [v] = none.mixVersions!;
    expect(mixChanged(setRoom(none, 'v', { on: false }, T1), v)).toBe(false);
    const since = addRoom(setRoom(none, 'v', { on: true }, T1), 'v', recordedRoom('jar'), T1);
    expect(mixChanged(since, v)).toBe(true);
    const back = switchMixVersion(since, v.id, T2);
    expect(room(back)?.on).toBe(false);
    expect(back.tracks[0].rooms).toHaveLength(2);
  });

  it('is left alone by a version from before versions kept it, and read back from a file', () => {
    const saved = saveMixVersion(songInARoom(), 'Stairs', T0);
    const read = parseSong(serializeSong(saved));
    expect(read.mixVersions).toEqual(saved.mixVersions);
    const old = { ...saved, mixVersions: saved.mixVersions!.map(({ keepsRoom: _k, ...v }) => ({ ...v, tracks: { v: { volume: 1, pan: 0, muted: false } } })) };
    expect(mixChanged(old, old.mixVersions[0])).toBe(false);
    expect(room(switchMixVersion(old, old.mixVersions[0].id, T1))).toEqual(room(saved));
  });
});
