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
    const { changes, copies } = withSavedSound(sound, newId, NOW);
    expect(changes.effects).toEqual(vocals.effects);
    const [a, b] = changes.plugins!;
    expect(a.id).not.toBe('p1');
    expect(changes.effectOrder).toEqual([`plugin:${a.id}`, 'eq', 'compression', `plugin:${b.id}`]);
    expect(copies).toEqual([{ from: 'plugins/p1.aupreset', to: a.state }]);
    expect(a.state).toMatch(new RegExp(`^plugins/${a.id}-`));
  });

  it('clears the order and plugins a track had, when the sound has none', () => {
    const plain = soundFromTrack(track({ effects: withSound(DEFAULT_EFFECTS, 'bass') }), 's2', 'Plain', NOW).sound;
    const { changes } = withSavedSound(plain, newId, NOW);
    expect(changes.plugins).toBeUndefined();
    expect(changes.effectOrder).toBeUndefined();
    expect('plugins' in changes).toBe(true);
  });

  it('is read back off the track it was picked on, but not once anything is changed', () => {
    const { changes } = withSavedSound(sound, newId, NOW);
    const picked = { ...track(), ...changes };
    expect(savedSoundOf(picked, [sound])).toBe(sound);
    expect(savedSoundOf({ ...picked, effects: { ...picked.effects!, gate: { on: true, below: -40 } } }, [sound])).toBeNull();
    expect(savedSoundOf({ ...picked, plugins: picked.plugins!.map((p) => ({ ...p, on: true })) }, [sound])).toBeNull();
    expect(savedSoundOf(track(), [sound])).toBeNull();
  });

  it('says what it set', () => {
    expect(savedSoundHint(sound, 'simple')).toBe('Every effect, the order they play in and the plugins are set from My lead vocal. Change them under Everything.');
    expect(savedSoundHint(sound, 'everything')).toBe('Every effect, the order they play in and the plugins are set from My lead vocal. Change them below.');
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
    const to = newSong('Two', NOW);
    await files.writeText(lib.path(from.id, 'plugins/p1-abc.aupreset'), 'settings');
    const { sound, copies } = soundFromTrack(vocals, 's1', 'My lead vocal', NOW);
    await lib.saveSound(sound, from.id, copies);
    expect(await lib.listSounds()).toEqual([sound]);
    expect(await files.readText('/songs/Sounds/s1/plugins/p1.aupreset')).toBe('settings');

    const picked = withSavedSound(sound, newId, NOW);
    await lib.copySoundFiles(sound.id, to.id, picked.copies);
    expect(await files.readText(lib.path(to.id, picked.changes.plugins![0].state!))).toBe('settings');

    await lib.renameSound({ ...sound, name: 'Lead' });
    expect((await lib.listSounds())[0].name).toBe('Lead');

    await lib.deleteSound(sound.id);
    expect(await lib.listSounds()).toEqual([]);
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
