import { describe, expect, it } from 'vitest';
import { addTrack, newSong, newTrack } from '../../src/core/song';
import { SONG_PART_LIMIT, songParts } from '../../src/core/songSearch';
import type { Song, Take } from '../../src/core/types';

const now = new Date(2026, 11, 15, 12);
const take = (id: string, name: string, note = ''): Take => ({ id, file: `audio/${id}.m4a`, name, duration: 30, recordedAt: '2026-12-15T12:00', starred: false, note });

function porchLight(): Song {
  let song = newSong('Porch Light', now);
  song = addTrack(song, { ...newTrack('Vocals', now), id: 'vox' }, now);
  song = addTrack(song, { ...newTrack('Chorus harmony', now), id: 'harm' }, now);
  return {
    ...song,
    sections: [
      { id: 'v1', name: 'Verse', start: 0, end: 32 },
      { id: 'c1', name: 'Chorus', start: 32, end: 64.5 },
    ],
    takes: [take('t1', 'Chorus idea'), take('t2', 'Run-through', 'the chorus drags'), take('t3', 'Chorus, slower')],
    workOn: [
      { id: 'w1', text: 'Chorus comes in late', addedAt: '2026-12-14T10:00' },
      { id: 'w2', text: 'Chorus lyric in line 2', addedAt: '2026-12-14T10:00', fixedAt: '2026-12-15T09:00' },
    ],
  };
}

const ids = (query: string, song = porchLight(), limit?: number) => songParts(query, song, null, limit).map((p) => p.id);

describe('songParts', () => {
  it('finds a section first, with where it is in the song', () => {
    const [first] = songParts('chorus', porchLight(), null);
    expect(first).toEqual({ id: 'section:c1', kind: 'section', title: 'Chorus', subtitle: '0:32 to 1:04', target: { tab: 'layers', open: { kind: 'section', id: 'c1' } } });
  });

  it('then the tracks, the takes newest first and what to work on, a take\'s note below its name, and last the Chorus effect on each track', () => {
    expect(ids('chorus', porchLight(), 10)).toEqual(['section:c1', 'track:harm', 'take:t3', 'take:t1', 'workOn:w1', 'take:t2', 'control:vox:chorus', 'control:harm:chorus']);
  });

  it('leaves out what was fixed', () => {
    expect(ids('lyric', porchLight(), 10)).not.toContain('workOn:w2');
  });

  it('keeps to the limit', () => {
    expect(ids('chorus')).toHaveLength(SONG_PART_LIMIT);
  });

  it('opens a take on Takes and a track on the Tracks tab', () => {
    expect(songParts('vocals', porchLight(), null)[0].target).toEqual({ tab: 'layers', open: { kind: 'track', id: 'vox' } });
    expect(songParts('run-through', porchLight(), null)[0].target).toEqual({ tab: 'takes', take: 't2' });
  });

  it('finds the song\'s panels by their other words', () => {
    expect(ids('mastering')).toEqual(['panel:wholeMix']);
    expect(ids('bpm')).toEqual(['panel:details']);
    // The lyrics font is on the Lyrics tab, not in Song details.
    expect(ids('font')).toEqual(['panel:lyricsFont']);
    expect(songParts('reverb', porchLight(), null)[0].target).toEqual({ tab: 'layers', open: { kind: 'songReverb' } });
  });

  it('names the font control for what the song has', () => {
    expect(songParts('font', porchLight(), null)[0].title).toBe('Lyrics font');
    const instrumental = { ...porchLight(), instrumental: true as const };
    expect(songParts('font', instrumental, null)[0].title).toBe('Chart font');
    expect(songParts('lyrics font', instrumental, null)[0].id).toBe('panel:lyricsFont');
  });

  it('waits for two letters', () => {
    expect(ids('c')).toEqual([]);
  });
});

describe("songParts and a track's effects", () => {
  it('puts the picked track\'s effect first, under its name, opening that effect alone', () => {
    const [first] = songParts('compress', porchLight(), 'vox');
    expect(first).toEqual({ id: 'control:vox:compression', kind: 'control', title: 'Compression', subtitle: 'Off', target: { tab: 'layers', open: { kind: 'effect', track: 'vox', effect: 'compression' } }, context: 'Vocals' });
  });

  it('opens the whole mix for Glue', () => {
    expect(songParts('glue', porchLight(), null)[0].target).toEqual({ tab: 'layers', open: { kind: 'wholeMix' } });
  });
});
