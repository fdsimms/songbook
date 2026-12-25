import { describe, expect, it } from 'vitest';
import { DONE_EACH, NOTE_STEPS } from '../../src/core/ear';
import { BURST, burstPieces, doneMoves, doneTime, GLOW, glowAt, hopAt, JUMP, jumpAt, LAND, lightAt, movesTime, pieceAt, RISE, RIPPLE_EACH, rippleOf } from '../../src/core/earCheer';
import { stairsFor } from '../../src/core/earStairs';
import { seeded } from '../../src/core/synth';

const WIDTH = 326;

describe('a jump', () => {
  it('goes up, settles, and starts and ends where it stood', () => {
    expect(jumpAt(-1)).toBe(0);
    expect(jumpAt(0)).toBe(0);
    expect(jumpAt(JUMP)).toBe(0);
    expect(jumpAt(JUMP * 0.34)).toBeCloseTo(1);
    const all = Array.from({ length: 200 }, (_, i) => jumpAt((i / 200) * JUMP));
    expect(Math.max(...all)).toBeLessThanOrEqual(1);
    // No jerk: never more than a small part of the rise from one frame to the next.
    for (let i = 1; i < all.length; i++) expect(Math.abs(all[i] - all[i - 1])).toBeLessThan(0.05);
  });
});

describe('rippleOf', () => {
  it('starts at the right answer and reaches the bars further off later and lower', () => {
    const s = stairsFor('chords', 'major', ['1', '4', '5'], WIDTH, false);
    const moves = rippleOf(s, '4');
    expect(moves[3]).toEqual({ delay: 0, rise: RISE });
    expect(moves.map((m) => Math.round(m.delay / RIPPLE_EACH))).toEqual([3, 2, 1, 0, 1, 2, 3]);
    expect(moves[0].rise).toBeLessThan(moves[2].rise);
    expect(moves[2].rise).toBeLessThan(RISE);
  });

  it('starts at both 1s of the scale', () => {
    const moves = rippleOf(stairsFor('notes', 'major', ['1', '3', '5'], WIDTH, false), '1');
    expect(moves.map((m) => Math.round(m.delay / RIPPLE_EACH))).toEqual([0, 1, 2, 3, 3, 2, 1, 0]);
  });

  it('takes in the flats floating over the stairs, and keeps still before the width is known', () => {
    const s = stairsFor('notes', 'major', NOTE_STEPS.find((x) => x.id === 'b2')!.choices, WIDTH, false);
    const flat = s.steps.findIndex((x) => x.label === 'b3');
    expect(rippleOf(s, 'b3')[flat]).toEqual({ delay: 0, rise: RISE });
    expect(rippleOf(s, '3')[flat].delay).toBeCloseTo(RIPPLE_EACH / 2);
    const early = rippleOf(stairsFor('chords', 'major', ['1'], 0, false), '1');
    expect(early.every((m) => Number.isFinite(m.delay) && Number.isFinite(m.rise))).toBe(true);
  });

  it('is over once every bar is still and dark, which is where Reduce Motion goes straight to', () => {
    const moves = rippleOf(stairsFor('notes', 'major', ['1', '3', '5'], WIDTH, false), '5');
    const end = movesTime(moves);
    for (const m of moves) {
      expect(jumpAt(end - m.delay)).toBe(0);
      expect(glowAt(end - m.delay)).toBe(0);
    }
    expect(glowAt(GLOW / 3)).toBe(1);
  });
});

describe('a finished step', () => {
  it('jumps, and the next one dips as the ball lands on it', () => {
    expect(doneMoves(7, 0)).toEqual([{ delay: 0, rise: RISE }, { delay: LAND, rise: -6 }, null, null, null, null, null]);
    const last = doneMoves(7, 6);
    expect(last[6]).toEqual({ delay: LAND, rise: RISE });
    expect(last[0]!.delay).toBeCloseTo(LAND + 6 * RIPPLE_EACH);
  });

  it('has the ball come down on the next step as the chord sounds, and stay there', () => {
    const from = { x: 20, y: 150 };
    const to = { x: 70, y: 130 };
    expect(hopAt(from, to, 0).opacity).toBe(0);
    expect(hopAt(from, to, 0.22)).toEqual({ ...from, opacity: 1 });
    expect(hopAt(from, to, LAND).x).toBeCloseTo(to.x);
    expect(hopAt(from, to, LAND).y).toBeCloseTo(to.y);
    expect(hopAt(from, to, 9).y).toBeCloseTo(to.y);
    // Over both on the way.
    expect(hopAt(from, to, (0.24 + LAND) / 2).y).toBeLessThan(to.y);
    expect(Math.abs(LAND - 4 * DONE_EACH)).toBeLessThan(0.05);
  });

  it('ends with everything still, the blocks gone and the next step lit', () => {
    for (const count of [7, 8]) {
      const end = doneTime(count);
      for (let done = 0; done < count; done++) for (const m of doneMoves(count, done)) if (m) expect(jumpAt(end - m.delay)).toBe(0);
      for (const p of burstPieces(26, seeded(1))) expect(pieceAt(p, end - LAND).opacity).toBeCloseTo(0);
      expect(lightAt(end - LAND)).toBe(1);
    }
    expect(lightAt(-0.1)).toBe(0);
  });

  it('throws the blocks up and lets them fall', () => {
    const pieces = burstPieces(26, seeded(2));
    expect(pieces).toHaveLength(26);
    expect(new Set(pieces.map((p) => p.color)).size).toBe(7);
    expect(pieceAt(pieces[13], 0).opacity).toBe(0);
    expect(pieceAt(pieces[13], 0.15).y).toBeLessThan(0);
    expect(pieceAt(pieces[13], BURST - 0.01).y).toBeGreaterThan(pieceAt(pieces[13], 0.5).y);
  });
});
