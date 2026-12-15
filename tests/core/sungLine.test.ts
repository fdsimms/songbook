import { describe, expect, it } from 'vitest';
import { newSong } from '../../src/core/song';
import { sungLabel, whereSung } from '../../src/core/sungLine';
import type { Clip, HeardWord, Song, Take, Track } from '../../src/core/types';

const NOW = new Date(2026, 11, 15, 12);

/** Words one every half second from `from`, in the take's own time. */
const heard = (text: string, from: number): HeardWord[] => text.split(' ').map((w, i) => ({ text: w, at: from + i * 0.5, length: 0.4 }));
const take = (id: string, words?: HeardWord[]): Take => ({ id, file: `audio/${id}.m4a`, name: `Take ${id}`, duration: 60, recordedAt: NOW.toISOString(), starred: false, note: '', words });
const clip = (id: string, takeId: string, start: number, offset = 0, length = 30): Clip => ({ id, takeId, start, offset, length });
const track = (id: string, clips: Clip[], extra: Partial<Track> = {}): Track => ({ id, name: id, volume: 1, pan: 0, muted: false, solo: false, clips, ...extra });

const LYRICS = '[Verse 1]\nMorning light on the water\nI\'ve been waiting by the river all day\nOh';

function song(takes: Take[], tracks: Track[], extra: Partial<Song> = {}): Song {
  return { ...newSong('Song', NOW), lyrics: LYRICS, bpm: 120, beatsPerBar: 4, takes, tracks, ...extra };
}

describe('whereSung', () => {
  it('finds the clip that sang the line, in song time', () => {
    const s = song([take('3', heard("so I've been waiting by the river all day", 4))], [track('v', [clip('c', '3', 6, 2)])]);
    // "I've" is heard at 4.5 in the take, which the clip (offset 2) plays at 6 + 2.5.
    expect(whereSung(s, 2)).toEqual({ clipId: 'c', takeName: 'Take 3', at: 8.5 });
  });

  it('takes a line most of whose words were heard, misheard ones and all', () => {
    const s = song([take('3', heard('I been waiting by a liver all day', 0))], [track('v', [clip('c', '3', 0)])]);
    expect(whereSung(s, 2)?.clipId).toBe('c');
  });

  it('finds nothing for a heading, a one-word line, or a line no clip sings', () => {
    const s = song([take('3', heard("I've been waiting by the river all day", 0))], [track('v', [clip('c', '3', 0)])]);
    expect(whereSung(s, 0)).toBeNull();
    expect(whereSung(s, 3)).toBeNull();
    expect(whereSung(s, 1)).toBeNull();
    expect(whereSung(s, 9)).toBeNull();
  });

  it('leaves out words the clip trims off', () => {
    const s = song([take('3', heard("I've been waiting by the river all day", 10))], [track('v', [clip('c', '3', 0, 0, 10)])]);
    expect(whereSung(s, 2)).toBeNull();
  });

  it('skips a take never written down and a reference track, and picks the better match, then the earlier', () => {
    const good = take('good', heard("I've been waiting by the river all day", 0));
    const part = take('part', heard("I've been waiting by the sea", 0));
    const again = take('again', heard("I've been waiting by the river all day", 0));
    const s = song(
      [take('none'), good, part, again],
      [track('r', [clip('r1', 'good', 0)], { reference: true }), track('a', [clip('n', 'none', 0), clip('p', 'part', 0), clip('g', 'again', 20)]), track('b', [clip('k', 'good', 10)])],
    );
    expect(whereSung(s, 2)).toMatchObject({ clipId: 'k', at: 10 });
  });
});

describe('sungLabel', () => {
  it('names the bar, or the time without a tempo', () => {
    const sung = { clipId: 'c', takeName: 'Take 3', at: 8.5 };
    expect(sungLabel({ bpm: 120, beatsPerBar: 4 }, sung)).toBe('Take 3 sang this line at bar 5.');
    expect(sungLabel({ bpm: null, beatsPerBar: 4 }, sung)).toBe('Take 3 sang this line at 0:08.');
  });
});
