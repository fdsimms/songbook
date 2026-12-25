import { describe, expect, it } from 'vitest';
import { ballOver, fillShape, lineLoop, shapeFor, shapeOf, shapeSound, tappedShape, withTap, type LineShape } from '../../src/core/lineShape';
import { newSong } from '../../src/core/song';
import type { Song } from '../../src/core/types';
import { demoSong } from '../../src/state/demo';

const NOW = new Date(2026, 11, 24, 12);
const songOf = (lines: string[]): Song => ({ ...newSong('Test', NOW), lyrics: lines.join('\n') });
const endOf = (song: Song, line: number) => song.lyrics.split('\n').slice(0, line + 1).join('\n').length;

describe('shapeFor', () => {
  const song = songOf(['[Verse 1]', '[G]Leave the porch light on', 'Home by morning', '', '[Chorus]', 'All the roads', '', '[Verse 2]', '', '', '']);

  it('is the same line of the last section with the same name', () => {
    expect(shapeFor(song, endOf(song, 8))).toMatchObject({ kind: 'shape', name: 'Verse 1', line: 1 });
  });

  it('moves on a line as each is written', () => {
    const next = songOf([...song.lyrics.split('\n').slice(0, 8), 'Keep the kettle warm', '']);
    const two = shapeFor(next, endOf(next, 9));
    expect(two).toMatchObject({ kind: 'shape', name: 'Verse 1', line: 2 });
    expect(two.kind === 'shape' && two.shape.blocks.length).toBe(4);
  });

  it('says how many lines there are to match once past them', () => {
    const long = songOf([...song.lyrics.split('\n').slice(0, 8), 'One line', 'Two lines', '']);
    expect(shapeFor(long, endOf(long, 10))).toEqual({ kind: 'past', name: 'Verse 1', lines: 2 });
  });

  it('matches a later section when there is none above, and says so when there is none at all', () => {
    const later = songOf(['[Verse 1]', '', '[Verse 2]', 'Leave the light on']);
    expect(shapeFor(later, endOf(later, 1))).toMatchObject({ kind: 'shape', name: 'Verse 2' });
    expect(shapeFor(song, endOf(song, 5))).toEqual({ kind: 'only', name: 'Chorus' });
  });

  it('has nothing for a heading, or above the first one', () => {
    expect(shapeFor(song, endOf(song, 7))).toEqual({ kind: 'none' });
    expect(shapeFor(songOf(['A line']), 3)).toEqual({ kind: 'none' });
  });
});

describe('shapeOf', () => {
  it('is a block a syllable, stressed or not, for a line nobody was heard singing', () => {
    const shape = shapeOf(songOf(['[Verse]', '[G]Leave the morning']), 1);
    expect(shape.blocks.map((b) => b.stress)).toEqual(['strong', 'weak', 'strong', 'weak']);
    expect(shape).toMatchObject({ span: 4, timed: false, from: null });
  });

  it('has the rhythm the line was sung in where it was heard', () => {
    const shape = shapeOf(demoSong(NOW), 1);
    expect(shape.timed).toBe(true);
    expect(shape.from).toBeCloseTo(6);
    expect(shape.blocks).toHaveLength(7);
    expect(shape.blocks[1].at).toBeCloseTo(0.5);
    expect(shape.span).toBeCloseTo(3.4);
  });
});

describe('lineLoop', () => {
  const meter = { bpm: 120, beatsPerBar: 4 };
  const sung = (from: number, span: number): LineShape => ({ blocks: [{ at: 0, length: span, stress: 'strong' }], span, timed: true, from });

  it('is the whole bars the line was sung in', () => {
    expect(lineLoop(meter, sung(4.5, 3), 'Verse 1')).toMatchObject({ start: 4, end: 8, name: 'Verse 1' });
    // A line that runs up to a bar line doesn't take in the bar after it.
    expect(lineLoop(meter, sung(4.5, 1.5), 'Verse 1')).toMatchObject({ start: 4, end: 6 });
    // One that starts before the bar takes in the bar it starts in.
    expect(lineLoop(meter, sung(3.75, 1.5), 'Verse 1')).toMatchObject({ start: 2, end: 6 });
  });

  it('has a little each side without a tempo, never before the start', () => {
    expect(lineLoop({ bpm: null, beatsPerBar: 4 }, sung(4, 3), 'Verse')).toMatchObject({ start: 3.5, end: 7.5 });
    expect(lineLoop({ bpm: null, beatsPerBar: 4 }, sung(0.2, 3), 'Verse')).toMatchObject({ start: 0 });
  });

  it('is nothing for a line nobody was heard singing, or a tapped rhythm', () => {
    expect(lineLoop(meter, shapeOf(songOf(['Leave the light']), 0), '')).toBeNull();
    expect(lineLoop(meter, tappedShape([0, 500])!, '')).toBeNull();
  });
});

describe('shapeSound', () => {
  it('plays a note a tap, each done before the next', () => {
    const { tones, duration } = shapeSound(tappedShape([1000, 1500, 1750])!);
    expect(tones.map((t) => t.at)).toEqual([0, 0.5, 0.75]);
    expect(tones[0].at + tones[0].length).toBeLessThan(tones[1].at);
    expect(duration).toBeGreaterThan(1);
  });
});

describe('a tapped rhythm', () => {
  it('has a block a tap, as long as the gap after it, and the last as long as the usual gap', () => {
    const shape = tappedShape([1000, 1500, 1750, 2250])!;
    expect(shape.blocks.map((b) => b.at)).toEqual([0, 0.5, 0.75, 1.25]);
    expect(shape.blocks.map((b) => b.length)).toEqual([0.5, 0.25, 0.5, 0.5]);
    expect(shape).toMatchObject({ span: 1.75, timed: true, from: null });
  });

  it('needs two taps, and takes a touch that lands twice for one', () => {
    expect(tappedShape([1000])).toBeNull();
    expect(withTap([1000], 1020)).toEqual([1000]);
    expect(withTap([1000], 1200)).toEqual([1000, 1200]);
  });
});

describe('fillShape', () => {
  const shape = shapeOf(songOf(['[Verse]', 'Leave the morning']), 1);

  it('counts down to the end of the line, and past it', () => {
    expect(fillShape(shape, '')).toMatchObject({ filled: 0, text: '4 syllables to fill.' });
    expect(fillShape(shape, 'Keep the')).toMatchObject({ filled: 2, text: '2 to go.' });
    expect(fillShape(shape, 'Keep the kettle')).toMatchObject({ filled: 4, off: [], text: 'It fits.' });
    expect(fillShape(shape, 'Keep the kettle on')).toMatchObject({ filled: 4, text: '1 too many.' });
  });

  it('leaves chords out of the count', () => {
    expect(fillShape(shape, '[G]Keep the [Em]kettle').text).toBe('It fits.');
  });

  it('points at a word stressed on another syllable than the tune is', () => {
    // "again" is stressed on its second syllable, "morning" on its first.
    expect(fillShape(shape, 'Leave the again')).toMatchObject({ off: [2, 3], text: 'The stress in "again" doesn\'t line up.' });
  });

  it('never says a tapped rhythm is stressed wrong, since its stresses are not known', () => {
    expect(fillShape(tappedShape([0, 300, 600, 900])!, 'Leave the again')).toMatchObject({ off: [], text: 'It fits.' });
  });
});

describe('ballOver', () => {
  const shape: LineShape = tappedShape([0, 1000, 3000])!;

  it('lands on the middle of each block as its syllable starts', () => {
    expect(ballOver(shape, 0)).toMatchObject({ lift: 0, block: 0 });
    expect(ballOver(shape, 0)!.x).toBeCloseTo(0.5 / shape.span);
    expect(ballOver(shape, 1)).toMatchObject({ lift: 0, block: 1 });
    expect(ballOver(shape, 1)!.x).toBeCloseTo(2 / shape.span);
  });

  it('hops from one to the next, highest half way, after resting through a long one', () => {
    expect(ballOver(shape, 0.5)!.lift).toBeGreaterThan(0.5);
    expect(ballOver(shape, 1.2)).toMatchObject({ lift: 0, block: 1 });
  });

  it('is gone before the line and after it, and has nothing to land on without a rhythm', () => {
    expect(ballOver(shape, -0.1)).toBeNull();
    expect(ballOver(shape, shape.span)).toBeNull();
    expect(ballOver(shapeOf(songOf(['[Verse]', 'Leave']), 1), 0)).toBeNull();
  });
});
