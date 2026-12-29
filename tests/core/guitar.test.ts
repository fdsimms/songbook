import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { effectOrderOf, pluginStep, withStepMovedTo } from '../../src/core/effectOrder';
import { DEFAULT_EFFECTS, ECHO_BEATS, effectsOf, parseEffects } from '../../src/core/effects';
import {
  GUITAR_SONG,
  ampPluginId,
  ampPluginOf,
  forGuitar,
  guitarChoices,
  guitarMix,
  isChanged,
  needsMaking,
  newGuitar,
  parseGuitar,
  pickedSound,
  savedSoundPicked,
  savedTrackId,
  serializeGuitar,
  songWithAmps,
  soundMix,
  soundSaved,
  trackOfSound,
  trackWithGuitar,
  ampSteps,
  withAmpPlugin,
  withNames,
  withSoundPutBack,
  withTinpanAmp,
  withTrack,
  withoutDeleted,
  type Guitar,
} from '../../src/core/guitar';
import { GUITAR_SOUNDS, GUITAR_TRACK } from '../../src/core/guitarSounds';
import { boostable } from '../../src/core/recordingInput';
import { soundFromTrack, soundNameProblem, type SavedSound } from '../../src/core/savedSounds';
import { newScrap, parseScrap, serializeScrap } from '../../src/core/scraps';
import { newTrack } from '../../src/core/song';
import { isStoredId } from '../../src/core/storedNames';
import { stripSteps } from '../../src/core/trackPanel';

const NOW = new Date(2026, 11, 29, 12);
const LATER = new Date(2026, 11, 30, 12);
const tonex = { type: 'aufx', subtype: 'TnX ', manufacturer: 'IKm/', name: 'TONEX', maker: 'IK Multimedia' };
const other = { type: 'aufx', subtype: 'Dly1', manufacturer: 'Abcd', name: 'Delay', maker: 'Someone' };
const guitar = newGuitar(NOW);
const pick = (g: Guitar, id: string): Guitar => ({ ...g, sound: GUITAR_TRACK + id });
const drive = (g: Guitar, to: number): Guitar => {
  const t = pickedSound(g);
  const e = effectsOf(t);
  return withTrack(g, t.id, { effects: { ...e, amp: { ...e.amp, drive: to } } });
};
const save = (g: Guitar, id: string, name: string, now = NOW): SavedSound => ({ ...soundFromTrack(pickedSound(g), id, name, now).sound, guitar: true });
let n = 0;
const newId = () => `n${++n}`;

describe('the sounds it comes with', () => {
  it('are settings the app can hold: reading them back changes nothing', () => {
    for (const s of GUITAR_SOUNDS) {
      expect(parseEffects(JSON.parse(JSON.stringify(s.effects)))).toEqual(s.effects);
      expect(s.effects.amp.on).toBe(true);
      if (s.effects.echo.on) expect(ECHO_BEATS).toContain(s.effects.echo.beats);
      expect(isStoredId(s.id)).toBe(true);
    }
  });

  it('each has a name and a color of its own', () => {
    expect(new Set(GUITAR_SOUNDS.map((s) => s.name)).size).toBe(GUITAR_SOUNDS.length);
    expect(new Set(GUITAR_SOUNDS.map((s) => s.color)).size).toBe(GUITAR_SOUNDS.length);
  });

  it("can't have their name taken by a saved sound", () => {
    expect(soundNameProblem('crunch', [])).toContain('comes with Tinpan'.replace('comes', 'come'));
    expect(soundNameProblem('My crunch', [])).toBeNull();
  });
});

describe('keeping it', () => {
  it('reads back as it was', () => {
    const g = drive(pick({ ...guitar, input: 'irig', channels: { irig: 2 }, beat: 'rock', on: false }, 'lead'), 0.9);
    expect(parseGuitar(serializeGuitar(g), LATER)).toEqual(JSON.parse(serializeGuitar(g)));
  });

  it('starts fresh with nothing kept, or something damaged', () => {
    expect(parseGuitar(null, NOW).sound).toBe(GUITAR_SOUNDS[0].id);
    expect(parseGuitar('{"song":', NOW).song.tracks.length).toBe(GUITAR_SOUNDS.length);
    expect(parseGuitar('{}', NOW).song.id).toBe(GUITAR_SONG);
  });

  it('has every sound the app comes with, one added since it was kept included', () => {
    const g = { ...guitar, song: { ...guitar.song, tracks: guitar.song.tracks.filter((t) => !t.id.endsWith('surf')).reverse() } };
    expect(parseGuitar(serializeGuitar(g), NOW).song.tracks.map((t) => t.id)).toEqual(GUITAR_SOUNDS.map((s) => s.id));
  });

  it('drops a pick, a beat and a tempo it cannot use', () => {
    const g = parseGuitar(JSON.stringify({ ...guitar, sound: 'nope', beat: 'nope', song: { ...guitar.song, bpm: null } }), NOW);
    expect([g.sound, g.beat, g.song.bpm]).toEqual([GUITAR_SOUNDS[0].id, 'click', 100]);
  });
});

describe('changing a sound', () => {
  it('stays with it when another is picked, until it is put back', () => {
    const loud = drive(pick(guitar, 'crunch'), 1);
    const back = pick(pick(loud, 'clean'), 'crunch');
    expect(effectsOf(pickedSound(back)).amp.drive).toBe(1);
    expect(isChanged(back, pickedSound(back), [])).toBe(true);
    const put = withSoundPutBack(back, back.sound);
    expect(isChanged(put, pickedSound(put), [])).toBe(false);
    expect(pickedSound(put)).toEqual(pickedSound(pick(guitar, 'crunch')));
  });

  it('counts moving a card and adding a plugin as changes', () => {
    const t = pickedSound(guitar);
    const shown = stripSteps(t, new Set()).map((s) => s.step);
    const moved = withTrack(guitar, t.id, { effectOrder: withStepMovedTo(t, shown[0], shown.length - 1, shown) });
    expect(isChanged(moved, pickedSound(moved), [])).toBe(true);
    expect(isChanged(withAmpPlugin(guitar, tonex), pickedSound(withAmpPlugin(guitar, tonex)), [])).toBe(true);
  });
});

describe('a saved sound', () => {
  const tweaked = drive(pick(guitar, 'lead'), 0.4);
  const sound = save(tweaked, 'abc', 'Solo');

  it('is picked once saved, and the one it was made from goes back', () => {
    const g = soundSaved(tweaked, pickedSound(tweaked), sound);
    expect(g.sound).toBe(savedTrackId('abc'));
    expect(effectsOf(pickedSound(g)).amp.drive).toBe(0.4);
    expect(isChanged(g, pickedSound(g), [sound])).toBe(false);
    const lead = pick(g, 'lead');
    expect(isChanged(lead, pickedSound(lead), [])).toBe(false);
    expect(needsMaking(g, sound)).toBe(false);
  });

  it('is changed by a knob, and saved again over itself', () => {
    const g = drive(soundSaved(tweaked, pickedSound(tweaked), sound), 0.7);
    expect(isChanged(g, pickedSound(g), [sound])).toBe(true);
    const again = save(g, 'abc', 'Solo', LATER);
    const kept = soundSaved(g, pickedSound(g), again);
    expect(isChanged(kept, pickedSound(kept), [again])).toBe(false);
    expect(kept.song.tracks.filter((t) => t.id === savedTrackId('abc')).length).toBe(1);
  });

  it('is made again when it was saved again on another device', () => {
    const g = savedSoundPicked(guitar, sound, newId, NOW).guitar;
    expect(needsMaking(g, sound)).toBe(false);
    expect(needsMaking(g, { ...sound, savedAt: LATER.toISOString() })).toBe(true);
  });

  it('goes when it is deleted, and another is picked in its place', () => {
    const g = soundSaved(tweaked, pickedSound(tweaked), sound);
    const without = withoutDeleted(g, []);
    expect(without.sound).toBe(GUITAR_SOUNDS[0].id);
    expect(without.song.tracks.length).toBe(GUITAR_SOUNDS.length);
    expect(without.from).toEqual({});
    expect(withoutDeleted(g, [sound])).toBe(g);
  });

  it('takes the name it was given on another device', () => {
    const g = soundSaved(tweaked, pickedSound(tweaked), sound);
    const named = withNames(g, [{ ...sound, name: 'Last chorus' }]);
    expect(pickedSound(named).name).toBe('Last chorus');
    expect(isChanged(named, pickedSound(named), [{ ...sound, name: 'Last chorus' }])).toBe(false);
    expect(withNames(g, [sound])).toBe(g);
    // One that hasn't been read keeps the name it had.
    expect(withNames(g, [])).toBe(g);
  });

  it("is offered after the app's own when it's a guitar's, by name", () => {
    const voice: SavedSound = { id: 'v', name: 'Voice 2', savedAt: '', effects: DEFAULT_EFFECTS };
    const dry: SavedSound = { ...voice, id: 'd', name: 'Dry', guitar: true };
    expect(forGuitar(voice)).toBe(false);
    const names = guitarChoices([voice, sound, dry]).map((c) => c.name);
    expect(names).toEqual([...GUITAR_SOUNDS.map((s) => s.name), 'Dry', 'Solo']);
  });

  it("keeps its plugins' settings, copied to files of the guitar's own", () => {
    const amped = withAmpPlugin(guitar, tonex);
    const set = withTrack(amped, amped.sound, { plugins: [{ ...ampPluginOf(pickedSound(amped))!, state: 'plugins/a.aupreset' }] });
    const made = soundFromTrack(pickedSound(set), 'tnx', 'Marshall', NOW);
    expect(made.copies).toHaveLength(1);
    const { guitar: g, copies } = savedSoundPicked(guitar, made.sound, newId, LATER);
    const p = ampPluginOf(pickedSound(g))!;
    expect(copies).toEqual([{ from: made.copies[0].to, to: p.state }]);
    // The same id as in every other sound, so the engine keeps the one it has open.
    expect(p.id).toBe(ampPluginId(tonex));
    expect(isChanged(g, pickedSound(g), [made.sound])).toBe(false);
    const turned = withTrack(g, g.sound, { plugins: [{ ...p, state: 'plugins/b.aupreset' }] });
    expect(isChanged(turned, pickedSound(turned), [made.sound])).toBe(true);
  });
});

describe('a plugin as the amp', () => {
  it("plays at the very place of Tinpan's, which is off", () => {
    const g = withAmpPlugin(guitar, tonex);
    const t = pickedSound(g);
    const id = ampPluginId(tonex);
    expect(isStoredId(id)).toBe(true);
    expect(effectsOf(t).amp.on).toBe(false);
    expect(effectOrderOf(t).indexOf(pluginStep(id))).toBe(effectOrderOf(t).indexOf('amp') - 1);
    expect(guitarMix(g).plugins!.map((p) => p.id)).toEqual([id]);
  });

  it('keeps that place when other cards are moved, and leaves other plugins alone', () => {
    const g = withAmpPlugin(withTrack(pick(guitar, 'ambient'), GUITAR_TRACK + 'ambient', { plugins: [{ ...other, id: 'p1', on: true }] }), tonex);
    const t = pickedSound(g);
    const shown = stripSteps(t, new Set()).map((s) => s.step).filter((s) => s !== pluginStep(ampPluginId(tonex)));
    const moved = effectOrderOf({ ...t, effectOrder: withStepMovedTo(t, shown[shown.length - 1], 0, shown) });
    expect(moved.indexOf(pluginStep(ampPluginId(tonex)))).toBe(moved.indexOf('amp') - 1);
    expect(withTinpanAmp(g).song.tracks.find((x) => x.id === t.id)!.plugins!.map((p) => p.id)).toEqual(['p1']);
  });

  it("goes back to Tinpan's as it was, and remembers the plugin's settings for next time", () => {
    const amped = withAmpPlugin(guitar, tonex);
    const set = withTrack(amped, amped.sound, { plugins: [{ ...ampPluginOf(pickedSound(amped))!, state: 'plugins/a.aupreset', preset: 'Twin' }] });
    const back = withTinpanAmp(set);
    expect(isChanged(back, pickedSound(back), [])).toBe(false);
    // Kept for another sound too, and not cleared out as unused meanwhile.
    expect(songWithAmps(back).tracks.flatMap((t) => t.plugins ?? []).map((p) => p.state)).toEqual(['plugins/a.aupreset']);
    const lead = withAmpPlugin(pick(back, 'lead'), tonex);
    expect(ampPluginOf(pickedSound(lead))).toMatchObject({ state: 'plugins/a.aupreset', preset: 'Twin', on: true });
  });

  it('takes the place of another plugin', () => {
    const g = withAmpPlugin(withAmpPlugin(guitar, tonex), other);
    expect(pickedSound(g).plugins!.map((p) => p.name)).toEqual(['Delay']);
    expect(g.amps.map((a) => a.name)).toEqual(['TONEX']);
  });

  it('is kept when the sound is read back from its file', () => {
    const g = withAmpPlugin(guitar, tonex);
    expect(ampPluginOf(pickedSound(parseGuitar(serializeGuitar(g), NOW)))?.amp).toBe(true);
  });
});

describe('guitarMix', () => {
  it("is the picked sound's effects under its own track, at the tab's tempo", () => {
    const mix = guitarMix(pick(guitar, 'lead'));
    expect(mix.trackId).toBe(`${GUITAR_TRACK}lead`);
    expect(mix.ampOn).toBe(true);
    const slow = guitarMix(pick({ ...guitar, song: { ...guitar.song, bpm: 50 } }, 'lead'));
    expect(slow.echoTime).toBeCloseTo(mix.echoTime * 2, 5);
  });
});

describe('a recording of it', () => {
  it("goes on a new track with its sound, each plugin's settings copied straight from the guitar's folder", () => {
    const amped = withAmpPlugin(guitar, tonex);
    const g = withTrack(amped, amped.sound, { plugins: [{ ...ampPluginOf(pickedSound(amped))!, state: 'plugins/a.aupreset' }] });
    let n = 0;
    const { track, copies } = trackWithGuitar(g, { ...newTrack('Track 2', NOW), id: 't2' }, '', () => `n${++n}`, NOW);
    expect(track).toMatchObject({ id: 't2', name: 'Track 2', volume: 1 });
    expect(effectsOf(track)).toEqual(effectsOf(pickedSound(g)));
    expect(copies.map((c) => c.from)).toEqual(['plugins/a.aupreset']);
    expect(track.plugins!.map((p) => p.state)).toEqual(copies.map((c) => c.to));
    // The song's own, not the one every sound on the Guitar tab shares.
    expect(track.plugins![0].id).toBe('n1');
  });

  it('kept as a scrap plays back through the same sound, read from its file', () => {
    const lead = pickedSound(pick(guitar, 'lead'));
    const { sound } = soundFromTrack(lead, 'snd', 'Lead', NOW);
    const scrap = parseScrap(serializeScrap({ ...newScrap('', [], NOW, { file: 'a.m4a', duration: 3 }), sound, bpm: 100 }));
    const { trackId, ...heard } = soundMix(trackOfSound(scrap.sound!), 'take', { bpm: scrap.bpm!, beatsPerBar: 4 });
    const { trackId: _own, ...played } = guitarMix(pick(guitar, 'lead'));
    expect(trackId).toBe('take');
    expect(heard).toEqual(played);
  });

  it("isn't turned up: the amp would distort it more than it did", () => {
    expect(boostable({ path: 'a.m4a' })).toBe(true);
    expect(boostable({ path: 'a.m4a', guitar: true })).toBe(false);
  });
});

describe('the engine', () => {
  it("knows the guitar's tracks from a song's the same as here (Guitar.swift's `prefix`)", () => {
    const swift = readFileSync(join(__dirname, '../../modules/song-audio/ios/Guitar.swift'), 'utf8');
    expect(/static let prefix = "([^"]*)"/.exec(swift)?.[1]).toBe(GUITAR_TRACK);
  });
});
