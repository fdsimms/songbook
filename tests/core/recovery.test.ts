import { describe, expect, it } from 'vitest';
import { leftRecordings, noteFileOf, parseNote, recoveredFile, serializeNote, strayOffer, whereLeft } from '../../src/core/recovery';

const NOW = new Date(2026, 11, 3, 10, 0);

describe('the note kept beside a recording', () => {
  it('is named after the recording, wherever it is', () => {
    expect(noteFileOf('/tmp/take-AB-1.caf')).toBe('/tmp/take-AB-1.json');
  });

  it('reads back what was written', () => {
    expect(parseNote(serializeNote({ kind: 'song', songId: 'abc' }, NOW))).toEqual({ version: 1, target: { kind: 'song', songId: 'abc' }, startedAt: NOW.toISOString() });
    expect(parseNote(serializeNote({ kind: 'scraps' }, NOW))?.target).toEqual({ kind: 'scraps' });
  });

  it('is nothing when it is missing, cut off or about no song', () => {
    expect(parseNote(null)).toBeNull();
    expect(parseNote('{"version":1,"tar')).toBeNull();
    expect(parseNote('{"version":2,"target":{"kind":"scraps"},"startedAt":"x"}')).toBeNull();
    expect(parseNote(serializeNote({ kind: 'song', songId: '' }, NOW))).toBeNull();
  });
});

describe('which files left in the temporary folder are recordings to keep', () => {
  it('takes the engine’s own recordings and nothing else', () => {
    const { recordings } = leftRecordings(['take-A-1.caf', 'take-B.m4a', 'pass-1.m4a', 'synth-2.m4a', 'Exports', 'take-C.wav']);
    expect(recordings.map((r) => r.audio).sort()).toEqual(['take-A-1.caf', 'take-B.m4a']);
  });

  it('pairs a recording with its note', () => {
    const { recordings, strayNotes } = leftRecordings(['take-A.caf', 'take-A.json', 'take-B.caf']);
    expect(recordings.find((r) => r.audio === 'take-A.caf')?.note).toBe('take-A.json');
    expect(recordings.find((r) => r.audio === 'take-B.caf')?.note).toBeNull();
    expect(strayNotes).toEqual([]);
  });

  it('keeps the .caf over an .m4a the conversion may not have finished', () => {
    const { recordings } = leftRecordings(['take-A.m4a', 'take-A.caf']);
    expect(recordings).toEqual([{ audio: 'take-A.caf', superseded: ['take-A.m4a'], note: null }]);
  });

  it('lists a note with no recording as one to delete', () => {
    expect(leftRecordings(['take-A.json', 'notes.json']).strayNotes).toEqual(['take-A.json']);
  });
});

describe('where a left recording goes', () => {
  const song = parseNote(serializeNote({ kind: 'song', songId: 's1' }, NOW));
  it('is its song while the song is there', () => {
    expect(whereLeft(song, true)).toEqual({ kind: 'song', songId: 's1' });
  });
  it('is the rummage bin without a note, for a scrap, or when the song is gone', () => {
    expect(whereLeft(null, false)).toEqual({ kind: 'scraps' });
    expect(whereLeft(parseNote(serializeNote({ kind: 'scraps' }, NOW)), true)).toEqual({ kind: 'scraps' });
    expect(whereLeft(song, false)).toEqual({ kind: 'scraps' });
  });
});

describe('what the song screen offers', () => {
  it('says a recording was kept when every one is a recovered one', () => {
    expect(strayOffer([recoveredFile('a', 'caf')])).toEqual({ text: 'The app closed while you were recording, but 1 recording was kept.', button: 'Add it back' });
    expect(strayOffer([recoveredFile('a', 'caf'), recoveredFile('b', 'm4a')]).text).toBe('The app closed while you were recording, but 2 recordings were kept.');
  });
  it('keeps the usual wording for other files, mixed in or alone', () => {
    expect(strayOffer(['audio/x.m4a']).text).toBe("1 recording in this song's folder isn't in its list.");
    expect(strayOffer([recoveredFile('a', 'caf'), 'audio/x.m4a']).text).toBe("2 recordings in this song's folder aren't in its list.");
  });
});
