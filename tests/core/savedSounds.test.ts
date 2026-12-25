import { describe, expect, it } from 'vitest';
import { DEFAULT_EFFECTS } from '../../src/core/effects';
import { Library, MemoryFiles, join } from '../../src/core/library';
import {
  parseSavedSound,
  savedSoundHint,
  savedSoundOf,
  serializeSavedSound,
  soundFromTrack,
  soundNameProblem,
  sortedSounds,
  withSavedSound,
  type SavedSound,
} from '../../src/core/savedSounds';
import { newSong } from '../../src/core/song';
import { withSound } from '../../src/core/sounds';
import { tuneStart } from '../../src/core/tune';
import type { Track, TrackPlugin } from '../../src/core/types';

const NOW = new Date(2026, 11, 15, 12);
let n = 0;
const newId = () => `id${++n}`;

const amp = (id: string, extra: Partial<TrackPlugin> = {}): TrackPlugin => ({ id, type: 'aufx', subtype: 'tube', manufacturer: 'Acme', name: 'Tube Amp', maker: 'Acme', on: true, ...extra });
const track = (extra: Partial<Track> = {}): Track => ({ id: 't', name: 'Vocals', volume: 1, pan: 0, muted: false, solo: false, clips: [], ...extra });

const vocals = track({
  effects: { ...withSound(DEFAULT_EFFECTS, 'voice'), deEsser: { on: true, amount: 0.6, at: 6000 } },
  plugins: [amp('p1', { state: 'plugins/p1-abc.aupreset' }), amp('p2', { on: false })],
  effectOrder: ['plugin:p1', 'eq', 'compression', 'plugin:p2'],
});

describe('soundFromTrack', () => {
  it('keeps every effect, the order and the plugins, and copies each plugin setting into the sound', () => {
    const { sound, copies } = soundFromTrack(vocals, 's1', '  My lead vocal ', NOW);
    expect(sound.name).toBe('My lead vocal');
    expect(sound.effects).toEqual(vocals.effects);
    expect(sound.effectOrder).toEqual(vocals.effectOrder);
    expect(sound.plugins?.[0].state).toBe('plugins/p1.aupreset');
    expect(sound.plugins?.[1].state).toBeUndefined();
    expect(copies).toEqual([{ from: 'plugins/p1-abc.aupreset', to: 'plugins/p1.aupreset' }]);
  });

  it('reads back from its file as it was saved', () => {
    const { sound } = soundFromTrack(vocals, 's1', 'My lead vocal', NOW);
    expect(parseSavedSound(serializeSavedSound(sound))).toEqual(sound);
    expect(parseSavedSound('{nope')).toBeNull();
    expect(parseSavedSound(JSON.stringify({ id: 's', name: '  ' }))).toBeNull();
  });
});

describe('withSavedSound', () => {
  const { sound } = soundFromTrack(vocals, 's1', 'My lead vocal', NOW);

  it('replaces the effects, gives the plugins new ids and keeps the order pointing at them', () => {
    const { changes, copies } = withSavedSound(sound, track(), 'C', newId, NOW);
    expect(changes.effects).toEqual(vocals.effects);
    const [a, b] = changes.plugins!;
    expect(a.id).not.toBe('p1');
    expect(changes.effectOrder).toEqual([`plugin:${a.id}`, 'eq', 'compression', `plugin:${b.id}`]);
    expect(copies).toEqual([{ from: 'plugins/p1.aupreset', to: a.state }]);
    expect(a.state).toMatch(new RegExp(`^plugins/${a.id}-`));
  });

  it('clears the order and plugins a track had, when the sound has none', () => {
    const plain = soundFromTrack(track({ effects: withSound(DEFAULT_EFFECTS, 'bass') }), 's2', 'Plain', NOW).sound;
    const { changes } = withSavedSound(plain, track(), 'C', newId, NOW);
    expect(changes.plugins).toBeUndefined();
    expect(changes.effectOrder).toBeUndefined();
    expect('plugins' in changes).toBe(true);
  });

  it('is read back off the track it was picked on, but not once anything is changed', () => {
    const { changes } = withSavedSound(sound, track(), 'C', newId, NOW);
    const picked = { ...track(), ...changes };
    expect(savedSoundOf(picked, [sound])).toBe(sound);
    expect(savedSoundOf({ ...picked, effects: { ...picked.effects!, gate: { on: true, below: -40 } } }, [sound])).toBeNull();
    expect(savedSoundOf({ ...picked, plugins: picked.plugins!.map((p) => ({ ...p, on: true })) }, [sound])).toBeNull();
    expect(savedSoundOf(track(), [sound])).toBeNull();
  });

  it('says what it set', () => {
    expect(savedSoundHint(sound)).toBe('Every effect, the order they play in, the plugins and pitch correction are set from My lead vocal. Change them below.');
    expect(savedSoundHint({ ...sound, tune: undefined })).toBe('Every effect, the order they play in and the plugins are set from My lead vocal. Change them below.');
  });
});

describe('a saved sound and pitch correction', () => {
  const tuned = { ...track(), tune: { ...tuneStart('G'), on: true, strength: 3, speed: 3, amount: 4 } };

  it('keeps how it pulls, not the key, and reads it back from its file', () => {
    const { sound } = soundFromTrack(tuned, 's3', 'Tuned lead', NOW);
    expect(sound.tune).toEqual({ on: true, detailed: tuned.tune.detailed, strength: 3, speed: 3, amount: 4 });
    expect(parseSavedSound(serializeSavedSound(sound))?.tune).toEqual(sound.tune);
    // A track with none saves it off, so picking the sound turns it off.
    expect(soundFromTrack(track(), 's4', 'Plain', NOW).sound.tune).toEqual(expect.objectContaining({ on: false }));
  });

  it("turns it on with the sound's settings in the track's own key, or the song's when it has none", () => {
    const { sound } = soundFromTrack(tuned, 's3', 'Tuned lead', NOW);
    const fresh = withSavedSound(sound, track(), 'Am', newId, NOW).changes.tune!;
    expect(fresh).toMatchObject({ on: true, strength: 3, speed: 3, amount: 4, ...{ tonic: tuneStart('Am').tonic, scale: tuneStart('Am').scale } });
    const own = { ...track(), tune: { ...tuneStart('E'), on: false, notes: {} } };
    expect(withSavedSound(sound, own, 'Am', newId, NOW).changes.tune).toMatchObject({ on: true, tonic: tuneStart('E').tonic, notes: {} });
  });

  it('turns it off from a sound saved without it, and leaves it alone from an older sound', () => {
    const plain = soundFromTrack(track(), 's4', 'Plain', NOW).sound;
    expect(withSavedSound(plain, tuned, 'G', newId, NOW).changes.tune).toMatchObject({ on: false, strength: tuned.tune.strength });
    expect('tune' in withSavedSound(plain, track(), 'G', newId, NOW).changes).toBe(false);
    expect('tune' in withSavedSound({ ...plain, tune: undefined }, tuned, 'G', newId, NOW).changes).toBe(false);
  });

  it('is read back off the track only while pitch correction is the same', () => {
    const { sound } = soundFromTrack(tuned, 's3', 'Tuned lead', NOW);
    const picked = { ...track(), ...withSavedSound(sound, track(), 'G', newId, NOW).changes };
    expect(savedSoundOf(picked, [sound])).toBe(sound);
    expect(savedSoundOf({ ...picked, tune: { ...picked.tune!, on: false } }, [sound])).toBeNull();
  });
});

describe('soundNameProblem', () => {
  const mine: SavedSound[] = [{ id: 'a', name: 'Warm keys', savedAt: NOW.toISOString(), effects: DEFAULT_EFFECTS }];
  it('refuses a blank name, a built-in one and one already used, but not the sound being renamed', () => {
    expect(soundNameProblem(' ', mine)).toBe('Give the sound a name.');
    expect(soundNameProblem('voice', mine)).toBe('voice is one of the sounds that come with Tinpan. Choose another name.');
    expect(soundNameProblem('As recorded', mine)).toContain('come with Tinpan');
    expect(soundNameProblem('warm KEYS', mine)).toBe('You already have a sound called warm KEYS. Choose another name.');
    expect(soundNameProblem('Warm keys', mine, 'a')).toBeNull();
    expect(soundNameProblem('My lead vocal', mine)).toBeNull();
  });

  it('lists by name', () => {
    const at = NOW.toISOString();
    expect(sortedSounds([{ id: '1', name: 'b', savedAt: at, effects: DEFAULT_EFFECTS }, { id: '2', name: 'A', savedAt: at, effects: DEFAULT_EFFECTS }]).map((s) => s.name)).toEqual(['A', 'b']);
  });
});

describe('Library saved sounds', () => {
  it('saves a sound with its plugin settings, puts them in another song, and deletes it', async () => {
    const files = new MemoryFiles();
    const lib = new Library(files, '/songs');
    const from = newSong('One', NOW);
    const to = await lib.saveSong(newSong('Two', NOW), null);
    await files.writeText(lib.path(from.id, 'plugins/p1-abc.aupreset'), 'settings');
    const { sound, copies } = soundFromTrack(vocals, 's1', 'My lead vocal', NOW);
    await lib.saveSound(sound, from.id, copies);
    expect(await lib.listSounds()).toEqual({ sounds: [sound], unreadable: 0 });
    expect(await files.readText('/songs/Sounds/s1/plugins/p1.aupreset')).toBe('settings');

    const picked = withSavedSound(sound, track(), 'C', newId, NOW);
    await lib.copySoundFiles(sound.id, to.id, picked.copies);
    expect(await files.readText(lib.path(to.id, picked.changes.plugins![0].state!))).toBe('settings');

    await lib.renameSound({ ...sound, name: 'Lead' });
    expect((await lib.listSounds()).sounds[0].name).toBe('Lead');

    await lib.deleteSound(sound.id);
    expect(await lib.listSounds()).toEqual({ sounds: [], unreadable: 0 });
    expect(await files.exists('/songs/Sounds/s1')).toBe(false);
  });

  it("isn't taken for a song", async () => {
    const files = new MemoryFiles();
    const lib = new Library(files, '/songs');
    await files.writeText(join('/songs', 'Sounds', 's.json'), '{}');
    await files.makeDir(join('/songs', 'Sounds', 's'));
    const listed = await lib.listSongs({ repair: false });
    expect(listed.songs).toEqual([]);
    expect(listed.unreadable).toBe(0);
  });
});
