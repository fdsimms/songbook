import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  INSTRUMENT_TAIL,
  asInstrument,
  auditionPhrase,
  editInstrument,
  instrumentChoices,
  instrumentEvents,
  instrumentNotice,
  instrumentOf,
  soundNameOf,
  keysSoundOf,
  liveInstrumentNotice,
  pickedNow,
  presetPicked,
  setNoteInstrument,
} from '../../src/core/instruments';
import { mergeSong } from '../../src/core/merge';
import { mergeFiles } from '../../src/core/mergeSongs';
import { MAX_NOTE_SECONDS, notePlan, notesPlaced, notesRefusal, placeNotes } from '../../src/core/noteSound';
import { newNoteTrack, setNoteVoice, voiceOf } from '../../src/core/noteTrack';
import { pluginStateFiles, type PluginInfo } from '../../src/core/plugins';
import { newSong, parseSong, serializeSong } from '../../src/core/song';
import { SYNTH_VOICE_LABEL } from '../../src/core/synth';
import type { Note, Song } from '../../src/core/types';

const NOW = new Date(2026, 11, 23, 12);
const info = (name: string, maker: string, subtype: string, manufacturer = 'Hllw', type = 'aumu'): PluginInfo => ({ type, subtype, manufacturer, name, maker });
const FIELD = info('Field Electric', 'Hollow Audio', 'fldE');
const GLASS = info('Glasshouse', 'Moss Pedals', 'glss', 'Moss');
const note = (id: string, pitch: number, start: number, length: number, velocity = 90): Note => ({ id, pitch, start, length, velocity });

const keys = (notes: Note[] = [note('a', 60, 1, 0.5)]): Song => ({ ...newSong('Song', NOW), tracks: [{ ...newNoteTrack('Keys', NOW), id: 'k', notes: { notes, voice: 'piano' } }] });
const on = (song: Song, i: PluginInfo = FIELD, id = 'i1') => setNoteInstrument(song, 'k', asInstrument(i, song.tracks[0].notes?.instrument, id), NOW);

describe('the instrument picked in the Sound list', () => {
  const picked = asInstrument(FIELD, undefined, 'i1');
  const set = (state: string, preset?: string) => ({ ...picked, state, ...(preset ? { preset } : {}) });

  it('has the settings the track has for it now, not the ones it was picked with', () => {
    const song = editInstrument(on(keys()), 'k', (now) => now && { ...now, state: 'plugins/i1-x.aupreset', preset: 'Suitcase' }, NOW);
    expect(pickedNow(picked, instrumentOf(song.tracks[0]))).toMatchObject({ state: 'plugins/i1-x.aupreset', preset: 'Suitcase' });
  });

  it('is the one picked until the track is on it, and none once a Tinpan sound is picked', () => {
    expect(pickedNow(picked, null)).toBe(picked);
    expect(pickedNow(picked, asInstrument(GLASS, undefined, 'i2'))).toBe(picked);
    expect(pickedNow(null, picked)).toBeNull();
  });

  it('is heard when one of its presets is picked', () => {
    expect(presetPicked(picked, set('a', 'Suitcase'))).toBe(true);
    expect(presetPicked(set('a', 'Suitcase'), set('b', 'Dyno'))).toBe(true);
    // Back to the preset after its controls were changed.
    expect(presetPicked(set('b'), set('c', 'Suitcase'))).toBe(true);
  });

  it("isn't when its settings are saved as a preset, its controls are closed, or another instrument is picked", () => {
    expect(presetPicked(set('a'), set('a', 'Mine'))).toBe(false);
    expect(presetPicked(set('a', 'Suitcase'), set('b', 'Suitcase'))).toBe(false);
    expect(presetPicked(set('a', 'Suitcase'), set('b'))).toBe(false);
    expect(presetPicked(null, set('a', 'Suitcase'))).toBe(false);
    expect(presetPicked(set('a'), { ...asInstrument(GLASS, undefined, 'i2'), state: 'b', preset: 'Suitcase' })).toBe(false);
  });
});

describe('the instruments offered', () => {
  it("are other apps' instruments, each once, by name: not effects, Apple's or Tinpan's own synth", () => {
    const list = [GLASS, FIELD, FIELD, info('AUSampler', 'Apple', 'samp', 'appl'), info('Tinpan synth', 'Tinpan', 'syth', 'Tinp'), info('Crunchbox', 'Hollow Audio', 'crbx', 'Hllw', 'aufx')];
    expect(instrumentChoices(list).map((p) => p.name)).toEqual(['Field Electric', 'Glasshouse']);
  });
});

describe("a Keys track's instrument", () => {
  it('takes the place of the synth sound, which is kept under it', () => {
    const song = on(keys());
    expect(instrumentOf(song.tracks[0])).toEqual({ ...FIELD, id: 'i1', on: true });
    expect(soundNameOf(song.tracks[0])).toBe(FIELD.name);
    expect(keysSoundOf(song.tracks[0])).toEqual({ voice: 'piano', instrument: { ...FIELD, id: 'i1', on: true } });
  });

  it('is switched off by picking a synth sound, the same one it had included, and comes back with its settings', () => {
    let song = editInstrument(on(keys()), 'k', (now) => now && { ...now, state: 'plugins/i1-x.aupreset', preset: 'Suitcase' }, NOW);
    song = setNoteVoice(song, 'k', 'piano', NOW);
    expect(instrumentOf(song.tracks[0])).toBeNull();
    expect(soundNameOf(song.tracks[0])).toBe(SYNTH_VOICE_LABEL[voiceOf(song.tracks[0])]);
    expect(voiceOf(song.tracks[0])).toBe('piano');
    song = on(song, FIELD, 'i2');
    expect(instrumentOf(song.tracks[0])).toMatchObject({ id: 'i1', state: 'plugins/i1-x.aupreset', preset: 'Suitcase', on: true });
    song = on(song, GLASS, 'i3');
    expect(instrumentOf(song.tracks[0])).toEqual({ ...GLASS, id: 'i3', on: true });
  });

  it('is not put on a track with no notes, and changing nothing changes nothing', () => {
    const song = on(keys());
    expect(on(song)).toBe(song);
    const audio = { ...song, tracks: [{ ...song.tracks[0], notes: undefined }] };
    expect(on(audio)).toBe(audio);
  });

  it('reads back from the song file, and one that names no audio unit is dropped', () => {
    const song = on(keys());
    expect(parseSong(serializeSong(song))?.tracks[0].notes).toEqual(song.tracks[0].notes);
    const bad = serializeSong(song).replace('"fldE"', '"too long"');
    expect(parseSong(bad)?.tracks[0].notes?.instrument).toBeUndefined();
  });

  it('keeps its settings file while it is picked or only switched off, and takes it to a merged song', () => {
    const song = editInstrument(on(keys()), 'k', (now) => now && { ...now, state: 'plugins/i1-x.aupreset' }, NOW);
    expect([...pluginStateFiles(song.tracks)]).toEqual(['plugins/i1-x.aupreset']);
    expect([...pluginStateFiles(setNoteVoice(song, 'k', 'soft', NOW).tracks)]).toEqual(['plugins/i1-x.aupreset']);
    expect(mergeFiles(song).needed).toContain('plugins/i1-x.aupreset');
  });

  it('merges with notes added on the other device', () => {
    const base = keys();
    const theirs = { ...base, tracks: [{ ...base.tracks[0], notes: { ...base.tracks[0].notes!, notes: [...base.tracks[0].notes!.notes, note('b', 64, 2, 1)] } }] };
    const merged = mergeSong(base, on(base), theirs).tracks[0];
    expect(instrumentOf(merged)?.name).toBe('Field Electric');
    expect(merged.notes?.notes.map((n) => n.id)).toEqual(['a', 'b']);
  });
});

describe("the track's sound on an instrument", () => {
  it('is made again when the instrument or its settings change, and rings on longer', () => {
    const song = on(keys());
    const plan = notePlan(song.tracks[0], null)!;
    expect(plan.instrument?.name).toBe('Field Electric');
    expect(plan.seconds).toBeCloseTo(1.5 + INSTRUMENT_TAIL, 3);
    const placed = placeNotes(song, 'k', plan, 'drums/x.m4a', NOW);
    expect(notesPlaced(placed, placed.tracks[0], plan)).toBe(true);
    const keyOf = (s: Song) => notePlan(s.tracks[0], null)!.key;
    const tweaked = editInstrument(song, 'k', (now) => now && { ...now, state: 'plugins/i1-y.aupreset' }, NOW);
    expect(new Set([keyOf(song), keyOf(tweaked), keyOf(on(song, GLASS, 'i9')), keyOf(keys())]).size).toBe(4);
    // Named differently, or picked afresh, it sounds the same.
    expect(keyOf(editInstrument(song, 'k', (now) => now && { ...now, id: 'other', preset: 'Named' }, NOW))).toBe(keyOf(song));
  });

  it('counts the longer ring toward the longest a track can be', () => {
    const late = keys([note('a', 60, MAX_NOTE_SECONDS - 3, 0.5)]);
    expect(notesRefusal(late.tracks[0])).toBeNull();
    expect(notesRefusal(on(late).tracks[0])).toContain('Notes go up to 10 minutes');
  });
});

describe('the MIDI that plays the notes', () => {
  const messages = (notes: Note[]) => {
    const flat = instrumentEvents(notes);
    return Array.from({ length: flat.length / 4 }, (_, i) => flat.slice(i * 4, i * 4 + 4));
  };

  it('starts and stops each note, in time order', () => {
    expect(messages([note('b', 64, 1, 1, 50), note('a', 60, 0.5, 1)])).toEqual([[0.5, 0x90, 60, 90], [1, 0x90, 64, 50], [1.5, 0x80, 60, 0], [2, 0x80, 64, 0]]);
  });

  it('lets a held key go before it is struck again, and never cuts the second one with the first one\'s end', () => {
    expect(messages([note('a', 60, 0, 2), note('b', 60, 1, 3)])).toEqual([[0, 0x90, 60, 90], [1, 0x80, 60, 0], [1, 0x90, 60, 90], [4, 0x80, 60, 0]]);
  });

  it('ends one note before the next starts where they meet, and plays the same key at the same moment once', () => {
    expect(messages([note('a', 60, 0, 1), note('b', 60, 1, 1)]).map((m) => m[1])).toEqual([0x90, 0x80, 0x90, 0x80]);
    expect(messages([note('a', 60, 0, 1), note('b', 60, 0, 2)])).toHaveLength(2);
    expect(instrumentEvents([])).toEqual([]);
  });
});

describe('what plays while its controls are open', () => {
  it('is the first of the notes from the first one on, cut at eight seconds, and round again after a gap', () => {
    const phrase = auditionPhrase([note('a', 60, 10, 1), note('b', 64, 17, 5), note('c', 67, 18.5, 1)]);
    expect(phrase.notes).toEqual([{ pitch: 60, velocity: 90, start: 0, length: 1 }, { pitch: 64, velocity: 90, start: 7, length: 1 }]);
    expect(phrase.seconds).toBeCloseTo(8.6);
  });

  it('is middle C with no notes', () => {
    expect(auditionPhrase([]).notes.map((n) => n.pitch)).toEqual([60]);
  });
});

describe('what the screens say', () => {
  it('when it is missing or would not open, and nothing when it plays', () => {
    expect(instrumentNotice(FIELD, { kind: 'missing' }, 'iPhone', 'notes')).toBe("Field Electric isn't installed on this iPhone. The track plays as it last sounded. To hear changes to its notes, install Field Electric or pick another sound.");
    expect(instrumentNotice(FIELD, { kind: 'failed', reason: 'It said: no.' }, 'Mac', 'notes')).toBe("Couldn't open Field Electric. The track plays as it last sounded. It said: no.");
    expect(instrumentNotice(FIELD, { kind: 'missing' }, 'Mac', 'beats')).toContain('To hear changes to its beats, install');
    expect(instrumentNotice(FIELD, { kind: 'ready' }, 'Mac', 'beats')).toBeNull();
    expect(liveInstrumentNotice(FIELD, { kind: 'missing' }, 'Piano', 'iPad')).toBe("Field Electric isn't installed on this iPad, so the keys play Piano.");
    expect(liveInstrumentNotice(FIELD, { kind: 'ready' }, 'Piano', 'iPad')).toBeNull();
  });
});

describe('the Swift side', () => {
  it('knows an instrument by the same type', () => {
    const swift = readFileSync(join(__dirname, '../../modules/song-audio/ios/Plugins.swift'), 'utf8');
    expect(swift).toContain(`p.type == "${FIELD.type}"`);
  });
});
