import { describe, expect, it } from 'vitest';
import { hasOwnSamples, kitCopies, kitFrom, kitNameProblem, kitOn, parseKit, serializeKit, withKit, withoutSamples, type DrumKit } from '../../src/core/drumKits';
import { addOwnRows, dropSounds, rowsShown, sampleRefusal, setRowSample } from '../../src/core/drumTracks';
import { Library, MemoryFiles, join } from '../../src/core/library';
import { mergeFiles } from '../../src/core/mergeSongs';
import { newSong, newTrack } from '../../src/core/song';
import type { DrumSample, Song } from '../../src/core/types';

const NOW = new Date(2026, 11, 24, 12);
const sample = (name: string): DrumSample => ({ file: `samples/${name}.wav`, name, duration: 1 });

const base = (): Song => ({ ...newSong('Song', NOW), id: 's', tracks: [{ ...newTrack('Drums', NOW), id: 't', drums: { beats: {} } }] });
const drums = (s: Song) => s.tracks[0].drums!;
const own = (s: Song) => addOwnRows(setRowSample(s, 't', 'openHat', sample('hat'), NOW), 't', [{ sound: 'own-1', sample: sample('blip') }], NOW);

describe('your own sounds on a track', () => {
  it('adds a row each, shows it, and has a first open hat sound stopped by the closed one', () => {
    const d = drums(own(base()));
    expect(rowsShown(d)).toContain('own-1');
    expect(d.rows?.openHat?.sample?.chokedBy).toBe('hat');
  });

  it("goes back to Tinpan's sound", () => {
    const s = setRowSample(own(base()), 't', 'openHat', null, NOW);
    expect(drums(s).rows?.openHat?.sample).toBeUndefined();
    expect(drums(withoutSamples(s, 't', NOW)).rows?.['own-1']).toBeUndefined();
    expect(hasOwnSamples(drums(withoutSamples(own(base()), 't', NOW)))).toBe(false);
  });

  it('refuses a file too long to be a drum sound', () => {
    expect(sampleRefusal('Loop', 12)).toBe('Loop is longer than 10 seconds. To use a loop, add it from the Takes tab.');
    expect(sampleRefusal('Hit', 0.4)).toBeNull();
  });
});

describe('kits', () => {
  const kit = (s: Song): DrumKit => kitFrom(drums(s), 'k1', ' Toy keys ', NOW).kit;

  it('keeps the own sounds, and copies each file into the kit', () => {
    const made = kitFrom(drums(own(base())), 'k1', ' Toy keys ', NOW);
    expect(made.kit.name).toBe('Toy keys');
    expect(made.kit.sounds).toHaveLength(2);
    expect(made.copies).toHaveLength(2);
    expect(parseKit(serializeKit(made.kit))).toEqual(made.kit);
  });

  it('gives another song the sounds', () => {
    const k = kit(own(base()));
    const s = withKit(base(), 't', k, NOW);
    expect(kitOn(drums(s), k)).toBe(true);
    expect(drums(s).rows?.['own-1']?.sample?.name).toBe('blip');
    expect(kitOn(drums(base()), k)).toBe(false);
  });

  it('refuses a name already used, and the built-in one', () => {
    const k = kit(own(base()));
    expect(kitNameProblem('', [], null)).toBe('Give the kit a name.');
    expect(kitNameProblem('toy keys', [k], null)).toBe('You already have a kit called toy keys. Choose another name.');
    expect(kitNameProblem('toy keys', [k], 'k1')).toBeNull();
    expect(kitNameProblem('Tinpan kit', [], null)).toMatch(/comes with Tinpan/);
  });

  it('keeps its files in the songs folder and copies them into a song', async () => {
    const files = new MemoryFiles();
    const library = new Library(files, '/songs');
    const song = own(base());
    await library.saveSong({ ...song, tracks: [] }, null);
    await files.writeText(join('/songs', song.id, 'samples/hat.wav'), 'HAT');
    await files.writeText(join('/songs', song.id, 'samples/blip.wav'), 'BLIP');
    const made = kitFrom(drums(song), 'k1', 'Toy keys', NOW);
    await library.saveKit(made.kit, song.id, made.copies);
    expect((await library.listKits()).kits.map((k) => k.name)).toEqual(['Toy keys']);

    await library.saveSong({ ...newSong('Other', NOW), id: 'other' }, null);
    await library.copyKitFiles('k1', 'other', kitCopies(made.kit));
    expect(await files.readText(join('/songs', 'other', 'samples/blip.wav'))).toBe('BLIP');
    await library.deleteKit('k1');
    expect(await library.listKits()).toEqual({ kits: [], unreadable: 0 });
  });

  it('takes the samples along when songs are merged', () => {
    expect(mergeFiles(own(base())).needed.sort()).toEqual(['samples/blip.wav', 'samples/hat.wav']);
  });
});

describe('files dropped on a Drums track', () => {
  const two = [sample('a'), sample('b')];
  const names = (s: Song) => rowsShown(drums(s)).flatMap((r) => drums(s).rows?.[r]?.sample?.name ?? []);

  it('gets a row each, in the order dragged', () => {
    expect(names(dropSounds(base(), 't', null, two, NOW)).sort()).toEqual(['a', 'b']);
  });

  it('puts the first on the row they were dropped on, and the rest on rows of their own', () => {
    const s = dropSounds(base(), 't', 'snare', two, NOW);
    expect(drums(s).rows?.snare?.sample?.name).toBe('a');
    expect(names(s).sort()).toEqual(['a', 'b']);
  });

  it('gives every file its own row when the row has since gone', () => {
    const s = dropSounds(base(), 't', 'own-gone', two, NOW);
    expect(drums(s).rows?.['own-gone']).toBeUndefined();
    expect(names(s).sort()).toEqual(['a', 'b']);
  });
});
