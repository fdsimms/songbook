import { describe, expect, it } from 'vitest';
import { DEFAULT_EFFECTS } from '../../src/core/effects';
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
} from '../../src/core/mixVersions';
import { MOST_VOLUME } from '../../src/core/volume';
import { songReverbLevelOf, songReverbWithLevel } from '../../src/core/songReverb';
import { songEchoLevelOf, songEchoWithLevel } from '../../src/core/songEcho';
import { addTrack, editSong, editTrack, newSong, newTrack, parseSong, serializeSong } from '../../src/core/song';
import type { Song } from '../../src/core/types';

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

  it('keeps no solo, clips, Clean up or pitch correction', () => {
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
    await lib.cleanPluginStates(s);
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
