import { describe, expect, it } from 'vitest';
import { CHORD_STEPS, HOME_EACH, NOTE_STEPS, songChoices } from '../../src/core/ear';
import { ballAt, bassOf, isFlat, numberOf, numberOfStep, stairAt, stairsFor, STEP_BARS_HEIGHT, stepBars, STEPS_SHOWN, stepsShown, tileLines, wayHome, wayHomeTime, type Stair, type Stairs } from '../../src/core/earStairs';

const WIDTH = 326;
/** The width the card leaves on the narrowest phone. */
const NARROW = 254;
const bars = (s: Stairs) => s.steps.filter((x) => !x.floating);
const tiles = (s: Stairs) => s.steps.filter((x) => x.floating);
const step = (s: Stairs, label: string) => s.steps.find((x) => x.label === label)!;
const touch = (a: Stair, b: Stair) => a.x < b.x + b.width - 0.01 && b.x < a.x + a.width - 0.01 && a.y < b.y + b.height - 0.01 && b.y < a.y + a.height - 0.01;
/** Every set of answers the drills and the songs can ask for. */
const all: [string, 'notes' | 'chords', 'major' | 'minor', readonly string[]][] = [
  ...NOTE_STEPS.map((s) => [`notes: ${s.title}`, 'notes', s.scale, s.choices] as [string, 'notes', 'major', readonly string[]]),
  ...CHORD_STEPS.map((s) => [`chords: ${s.title}`, 'chords', s.scale, s.choices] as [string, 'chords', 'major', readonly string[]]),
  ...([['major', false], ['minor', false], ['major', true], ['minor', true]] as const).map(([scale, inversions]) => {
    const { inKey, outside } = songChoices({ scale, numbers: ['1', '1m', '2', '3', '6', 'b2', 'b2m', 'b7m', '7', '7dim', ...(inversions ? ['6m/1', '2m/4', '3m/5'] : [])] }, inversions);
    return [`songs in ${scale}${inversions ? ', with inversions' : ''}`, 'chords', scale, [...inKey, ...outside]] as [string, 'chords', 'major' | 'minor', readonly string[]];
  }),
];

describe('stairsFor', () => {
  it.each(all)('has one place for every answer, inside the staircase and clear of the others: %s', (_name, mode, scale, choices) => {
    for (const [width, snug] of [[WIDTH, false], [NARROW, false], [496, false], [WIDTH, true]] as const) {
      const s = stairsFor(mode, scale, choices, width, snug);
      expect([...new Set(s.steps.filter((x) => x.asked).map((x) => x.label))].sort()).toEqual([...choices].sort());
      for (const x of s.steps) {
        expect(x.x, x.label).toBeGreaterThanOrEqual(0);
        expect(x.x + x.width, x.label).toBeLessThanOrEqual(width + 0.01);
        expect(x.y, x.label).toBeGreaterThanOrEqual(0);
        for (const y of s.steps) if (x !== y) expect(touch(x, y), `${x.label} and ${y.label} at ${width}`).toBe(false);
      }
    }
  });

  it('stands taller the higher the note, with 1 at both ends', () => {
    const s = stairsFor('notes', 'major', ['1', '3', '5'], WIDTH, false);
    expect(bars(s).map((x) => x.label)).toEqual(['1', '2', '3', '4', '5', '6', '7', '1']);
    expect(bars(s).map((x) => x.height)).toEqual([...bars(s).map((x) => x.height)].sort((a, b) => a - b));
    expect(bars(s).every((x) => x.y + x.height === s.height)).toBe(true);
    // The 3 to 4 step is half the size of the 1 to 2 step, as it sounds.
    expect(step(s, '2').height - step(s, '1').height).toBe(2 * (step(s, '4').height - step(s, '3').height));
    expect(bars(s).filter((x) => x.asked).map((x) => x.label)).toEqual(['1', '3', '5', '1']);
  });

  it('floats a flat between its neighbors and a second chord over its own number', () => {
    const s = stairsFor('chords', 'major', ['1', '2m', '3m', '4', '5', '6m', 'b3', '4m', 'b6', 'b7'], WIDTH, false);
    expect(tiles(s).map((x) => x.label)).toEqual(['b3', '4m', 'b6', 'b7']);
    const middle = (x: Stair) => x.x + x.width / 2;
    expect(middle(step(s, '4m'))).toBeCloseTo(middle(step(s, '4')));
    expect(middle(step(s, 'b3'))).toBeCloseTo((middle(step(s, '2m')) + middle(step(s, '3m'))) / 2);
    expect(step(s, '4m').y + step(s, '4m').height).toBeLessThan(step(s, '4').y);
  });

  it('drops only the empty space over its highest step when snug', () => {
    const chords = stairsFor('chords', 'major', ['1', '2m', '3m', '4', '5', '6m'], WIDTH, true);
    expect(Math.min(...chords.steps.map((x) => x.y))).toBe(0);
    for (const [, mode, scale, choices] of all) {
      const [snug, roomy] = [true, false].map((x) => stairsFor(mode, scale, choices, WIDTH, x));
      expect(snug.height).toBeLessThanOrEqual(roomy.height);
      expect(snug.steps.map((x) => x.height)).toEqual(roomy.steps.map((x) => x.height));
    }
  });

  it('is as tall before its width is known', () => {
    for (const [, mode, scale, choices] of all) expect(stairsFor(mode, scale, choices, 0, false).height).toBe(stairsFor(mode, scale, choices, WIDTH, false).height);
  });
});

describe('tileLines', () => {
  it('puts the kind of a 7th or a sus chord on a line of its own, and nothing else', () => {
    expect(['5⁷', '4maj7', '2m7', '1sus4', '1sus2'].map(tileLines)).toEqual([
      { number: '5', kind: '7' },
      { number: '4', kind: 'maj7' },
      { number: '2m', kind: '7' },
      { number: '1', kind: 'sus4' },
      { number: '1', kind: 'sus2' },
    ]);
    // A step's own number goes on the same blocks (`stepBars`), and 17 isn't a 1 with a 7.
    for (const x of ['1', 'b7', '6m', '7dim', '1/3', '17', '27']) expect(tileLines(x)).toEqual({ number: x, kind: null });
  });
});

describe('inversions', () => {
  it('stand over their own chord, one over the other', () => {
    const s = stairsFor('chords', 'major', CHORD_STEPS.find((x) => x.id === '1/5')!.choices, WIDTH, false);
    const middle = (label: string) => step(s, label).x + step(s, label).width / 2;
    for (const [label, chord] of [['1/3', '1'], ['1/5', '1'], ['4/6', '4'], ['5/7', '5']]) {
      expect(step(s, label).floating).toBe(true);
      expect(Math.abs(middle(label) - middle(chord)), label).toBeLessThan(1.5);
      expect(step(s, label).y + step(s, label).height, label).toBeLessThan(step(s, chord).y);
    }
    expect(step(s, '1/5').y).toBeLessThan(step(s, '1/3').y);
  });
});

describe('stepBars', () => {
  it('takes no more room than the key, a little taller each step, with room over the last for the ball', () => {
    for (const [mode, steps] of [['notes', NOTE_STEPS], ['chords', CHORD_STEPS]] as const) {
      for (const x of steps) expect(STEP_BARS_HEIGHT).toBeLessThan(stairsFor(mode, x.scale, x.choices, NARROW, false).height);
      const count = stepsShown(steps.length, 0).length;
      const s = stepBars(count, NARROW);
      expect(s).toHaveLength(count);
      // Wide enough for the check on a finished one.
      expect(s[0].width).toBeGreaterThan(14);
      expect(s[s.length - 1].x + s[s.length - 1].width).toBeCloseTo(NARROW);
      expect(s.every((x) => Math.abs(x.y + x.height - STEP_BARS_HEIGHT) < 0.01)).toBe(true);
      for (let i = 1; i < s.length; i++) expect(s[i].height).toBeGreaterThan(s[i - 1].height);
      expect(s[s.length - 1].y).toBeGreaterThanOrEqual(16);
    }
  });

  it('shows the steps around the one just finished, always with the next one', () => {
    expect(stepsShown(21, 0)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(stepsShown(21, 10)).toEqual([7, 8, 9, 10, 11, 12, 13, 14]);
    expect(stepsShown(21, 20)).toEqual([13, 14, 15, 16, 17, 18, 19, 20]);
    expect(stepsShown(3, 1)).toEqual([0, 1, 2]);
    for (let count = 1; count <= 30; count++)
      for (let done = 0; done < count; done++) {
        const shown = stepsShown(count, done);
        expect(shown).toHaveLength(Math.min(STEPS_SHOWN, count));
        expect(shown).toContain(done);
        expect(shown).toContain(Math.min(count - 1, done + 1));
      }
  });

  it('colors an eighth step as 1 again', () => {
    expect([0, 6, 7].map(numberOfStep)).toEqual(['1', '7', '1']);
  });
});

describe('stairAt', () => {
  const s = stairsFor('notes', 'major', ['1', '3', '5'], WIDTH, false);
  const at = (label: string, dx = 0) => [step(s, label).x + step(s, label).width / 2 + dx, s.height - 20] as const;

  it('gives the step under the finger', () => {
    expect(stairAt(s, ...at('3'))?.label).toBe('3');
    // The 1 at the top, not the one at the bottom: they answer alike but sound an octave apart.
    expect(stairAt(s, WIDTH - 4, s.height - 100)).toMatchObject({ label: '1', semitones: 12 });
  });

  it('gives the nearer step in a gap and just over a bar', () => {
    const three = step(s, '3');
    expect(stairAt(stairsFor('notes', 'major', ['2', '3'], WIDTH, false), three.x - 2, s.height - 20)?.label).toBe('3');
    expect(stairAt(s, three.x + 10, three.y - 15)?.label).toBe('3');
  });

  it("is nothing on a step that isn't an answer, or away from them all", () => {
    expect(stairAt(s, ...at('2'))).toBeNull();
    expect(stairAt(s, 10, 10)).toBeNull();
  });
});

describe('the way home', () => {
  const s = stairsFor('notes', 'major', NOTE_STEPS.find((x) => x.id === 'b2')!.choices, WIDTH, false);

  it('lands on each step a note passes, down to the low 1 or up to the high one', () => {
    const down = wayHome(s, '4', 'major');
    expect(down).toHaveLength(4);
    expect(down[3].x).toBeLessThan(down[0].x);
    const up = wayHome(s, 'b6', 'major');
    expect(up).toHaveLength(4);
    expect(up[0].y).toBe(step(s, 'b6').y);
    expect(up[3].x).toBeGreaterThan(up[0].x);
    expect(wayHome(s, '1', 'major')).toHaveLength(1);
  });

  it('puts the ball on each step as its note sounds, over the line between them on the way', () => {
    const way = wayHome(s, '3', 'major');
    expect(ballAt(way, 0, false)).toEqual(way[0]);
    expect(ballAt(way, HOME_EACH, false)).toEqual(way[1]);
    expect(ballAt(way, wayHomeTime(way), false)).toEqual(way[2]);
    expect(ballAt(way, 60, false)).toEqual(way[2]);
    const hop = ballAt(way, HOME_EACH * 0.725, false);
    expect(hop.x).toBeCloseTo((way[0].x + way[1].x) / 2);
    expect(hop.y).toBeLessThan(Math.min(way[0].y, way[1].y));
    expect(ballAt(way, HOME_EACH * 0.725, true)).toEqual(way[0]);
  });
});

describe('numbers', () => {
  it("are a chord's root's, flat or not", () => {
    expect(['1', 'b3', '6m', '2dim', 'b7', '5/7'].map(numberOf)).toEqual([1, 3, 6, 2, 7, 5]);
    expect(['1', '5/7', '4m/b6'].map(bassOf)).toEqual([null, '7', 'b6']);
    expect(['1', 'b3', '6m'].map(isFlat)).toEqual([false, true, false]);
  });
});
