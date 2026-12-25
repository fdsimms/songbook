import { describe, expect, it } from 'vitest';
import { DEFAULT_EFFECTS } from '../../src/core/effects';
import { DEFAULT_EQ } from '../../src/core/eq';
import { pluginStep } from '../../src/core/effectOrder';
import { mixerStrips, stripEffects, tracksViewFor, type MixerStrip } from '../../src/core/mixer';
import { DEFAULT_WHOLE_MIX } from '../../src/core/wholeMix';
import { newSong } from '../../src/core/song';
import type { Song, Track } from '../../src/core/types';
import { songInARoom } from '../support/realRoom';

const NOW = new Date(2026, 11, 15, 12);

function track(id: string, extra: Partial<Track> = {}): Track {
  return { id, name: id, volume: 1, pan: 0, muted: false, solo: false, clips: [], ...extra };
}
function song(tracks: Track[], extra: Partial<Song> = {}): Song {
  return { ...newSong('Porch Light', NOW), tracks, ...extra };
}
const kinds = (strips: MixerStrip[]) => strips.map((s) => (s.kind === 'track' ? s.track.id : s.kind));

describe('the strips', () => {
  it('has none without tracks, since there is nothing to mix', () => {
    expect(mixerStrips(song([]))).toEqual([]);
  });

  it('lists the tracks as the timeline does, a group before its tracks, then the song reverb, song echo and whole mix', () => {
    const s = song([track('gtr'), track('har', { group: 'bv' }), track('dbl', { group: 'bv' }), track('bv', { isGroup: true })]);
    const strips = mixerStrips(s);
    expect(kinds(strips)).toEqual(['gtr', 'bv', 'har', 'dbl', 'songReverb', 'songEcho', 'wholeMix']);
    const har = strips.find((x) => x.kind === 'track' && x.track.id === 'har');
    // Its color goes by its place in the song, as its clips' do.
    expect(har).toMatchObject({ index: 1, group: { id: 'bv' } });
    expect(strips[0]).toMatchObject({ index: 0, group: null });
  });

  it('names who sends to the song reverb and echo, and how much, leaving out a reference', () => {
    const s = song([
      track('gtr', { name: 'Guitar', songReverbSend: 0.2 }),
      track('vox', { name: 'Vocal', songReverbSend: 0.35, songEchoSend: 0.15 }),
      track('keys', { name: 'Keys', sendLine: { on: true, points: [{ at: 0, value: 0.5 }] } }),
      track('ref', { name: 'Original', reference: true, songReverbSend: 0.5 }),
    ]);
    const strips = mixerStrips(s);
    expect(strips.find((x) => x.kind === 'songReverb')).toMatchObject({
      kind: 'songReverb',
      on: true,
      from: [
        { id: 'gtr', name: 'Guitar', amount: '20%' },
        { id: 'vox', name: 'Vocal', amount: '35%' },
        { id: 'keys', name: 'Keys', amount: 'Follows the line' },
      ],
    });
    expect(strips.find((x) => x.kind === 'songEcho')).toMatchObject({ kind: 'songEcho', on: true, from: [{ id: 'vox', name: 'Vocal', amount: '15%' }] });
  });

  it("names what's on the whole mix", () => {
    const s = song([track('gtr')], { wholeMix: { ...DEFAULT_WHOLE_MIX, eq: { ...DEFAULT_EQ, on: true }, glue: { on: true, amount: 0.2 } } });
    expect(mixerStrips(s).at(-1)).toEqual({ kind: 'wholeMix', effects: ['EQ', 'Glue'] });
  });
});

describe("a track's effects on its strip", () => {
  it('names what is on in the order it plays; an effect opens alone, a plugin opens the panel', () => {
    const t = track('gtr', {
      effects: { ...DEFAULT_EFFECTS, eq: { ...DEFAULT_EFFECTS.eq, on: true }, compression: { ...DEFAULT_EFFECTS.compression, on: true } },
      plugins: [{ id: 'p1', type: 'aufx', subtype: 'crbx', manufacturer: 'Hllw', name: 'Crunchbox', maker: 'Hollow Audio', on: true }],
      effectOrder: ['eq', pluginStep('p1'), 'compression'],
    });
    expect(stripEffects(t)).toEqual([
      { name: 'EQ', effect: 'eq' },
      { name: 'Crunchbox', effect: null },
      { name: 'Compression', effect: 'compression' },
    ]);
  });

  it('puts pitch correction first, opening the panel, and names nothing when nothing is on', () => {
    expect(stripEffects(track('vox'))).toEqual([]);
    expect(stripEffects(track('vox', { tune: { on: true } as Track['tune'] }))).toEqual([{ name: 'Pitch correction', effect: null }]);
  });
});

describe('tracksViewFor', () => {
  it('switches to the mixer for its strips and buttons, and to the timeline for clips, sections and bars', () => {
    for (const kind of ['songReverb', 'songEcho', 'wholeMix', 'compare', 'mixVersions', 'mixCheck']) expect(tracksViewFor(kind, 'timeline')).toBe('mixer');
    for (const kind of ['clip', 'clips', 'section', 'bars']) expect(tracksViewFor(kind, 'mixer')).toBe('timeline');
  });

  it('stays in either view for a track, its effects or merging it, which both show', () => {
    for (const kind of ['track', 'effect', 'merge']) {
      expect(tracksViewFor(kind, 'mixer')).toBe('mixer');
      expect(tracksViewFor(kind, 'timeline')).toBe('timeline');
    }
  });
});

describe('the song reverb and song echo strips', () => {
  it('say what each is set to, with Off first while it is off', () => {
    const base = { ...newSong('Porch Light', NOW), bpm: 120, tracks: [track('vox', { songReverbSend: 0.3 })] };
    const [reverb, echo] = mixerStrips({ ...base, songEcho: { on: false, beats: 0.75, repeats: 0.35, tone: 0.5 } }).filter((s) => s.kind === 'songReverb' || s.kind === 'songEcho');
    expect(reverb).toMatchObject({ kind: 'songReverb', on: true, settings: ['Hall', '2.4 s'] });
    expect(echo).toMatchObject({ kind: 'songEcho', on: false });
    expect((echo as { settings: string[] }).settings[0]).toBe('Off');
    expect((echo as { settings: string[] }).settings).toHaveLength(3);
  });
});

describe('Real room on a strip', () => {
  it('comes after pitch correction and before the effects, and opens alone', () => {
    const t = { ...songInARoom({ tune: { on: true } as Track['tune'], effects: { ...DEFAULT_EFFECTS, eq: { ...DEFAULT_EFFECTS.eq, on: true } } }).tracks[0] };
    expect(stripEffects(t)).toEqual([{ name: 'Pitch correction', effect: null }, { name: 'Real room', effect: 'room' }, { name: 'EQ', effect: 'eq' }]);
    expect(stripEffects({ ...t, room: { ...t.room!, on: false } }).map((e) => e.name)).not.toContain('Real room');
  });
});
