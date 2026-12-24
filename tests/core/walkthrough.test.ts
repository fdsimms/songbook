import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, parseSettings } from '../../src/core/library';
import { PICTURE, WALKTHROUGH_STEPS, bounceHeight, pictureFit, pictureLevels, recorded, stepAt, stepCount } from '../../src/core/walkthrough';

describe('walkthrough steps', () => {
  it('goes from an idea to a shared mix, in order', () => {
    expect(WALKTHROUGH_STEPS.map((s) => s.id)).toEqual(['idea', 'song', 'lyrics', 'take', 'layer', 'share']);
  });

  it('names the button each step means, as the app labels it', () => {
    expect(WALKTHROUGH_STEPS.map((s) => s.button)).toEqual(['Record an idea', 'New song', 'Lyrics', 'Record a take', 'Add audio track', 'Share']);
  });

  it('keeps every line short and follows the copy rules', () => {
    for (const s of WALKTHROUGH_STEPS) {
      for (const t of [s.title, s.button, s.where, s.text]) {
        expect(t).not.toMatch(/—|–/);
        expect(t).not.toMatch(/ · /);
        expect(t.trim()).toBe(t);
      }
      expect(s.title.length).toBeLessThanOrEqual(32);
      expect(s.text.length).toBeLessThanOrEqual(260);
    }
  });

  it('keeps the index inside the list and counts from 1', () => {
    expect(stepAt(-3).id).toBe('idea');
    expect(stepAt(99).id).toBe('share');
    expect(stepCount(0)).toBe('Step 1 of 6');
    expect(stepCount(5)).toBe('Step 6 of 6');
    expect(stepCount(40)).toBe('Step 6 of 6');
  });
});

describe("a step's picture", () => {
  it('has a color no other step has', () => {
    expect(new Set(WALKTHROUGH_STEPS.map((s) => s.color)).size).toBe(WALKTHROUGH_STEPS.length);
  });

  it('fits the page over the words, whole, and leaves them half of it', () => {
    // An iPhone 14, an SE and an iPhone with Display Zoom on, less the page's edges and buttons.
    for (const page of [{ width: 342, height: 590 }, { width: 327, height: 480 }, { width: 272, height: 380 }]) {
      const { scale, beside } = pictureFit(page);
      expect(beside).toBe(false);
      expect(PICTURE.width * scale).toBeLessThanOrEqual(page.width);
      expect(PICTURE.height * scale).toBeLessThanOrEqual(page.height / 2);
      expect(scale).toBeGreaterThan(0.6);
    }
  });

  it('goes beside the words on a phone turned sideways', () => {
    const page = { width: 672, height: 250 };
    const { scale, beside } = pictureFit(page);
    expect(beside).toBe(true);
    expect(PICTURE.height * scale).toBeLessThanOrEqual(page.height);
    expect(PICTURE.width * scale).toBeLessThan(page.width / 2);
    expect(scale).toBeGreaterThan(0.6);
  });

  it('is drawn larger on an iPad, up to a point, and never smaller than nothing', () => {
    expect(pictureFit({ width: 672, height: 1000 }).scale).toBe(1.35);
    expect(pictureFit({ width: 0, height: 0 }).scale).toBe(0);
    expect(pictureFit({ width: -48, height: -16 }).scale).toBe(0);
  });

  it('bounces its ball up from the button and back onto it', () => {
    expect(bounceHeight(0)).toBe(0);
    expect(bounceHeight(0.5)).toBe(1);
    expect(bounceHeight(1)).toBe(0);
  });

  it('shows all of a recording before starting over, and all of it standing still', () => {
    expect(recorded(0)).toBe(0);
    expect(recorded(0.4)).toBe(0.5);
    expect(recorded(0.9)).toBe(1);
    expect(recorded(1)).toBe(1);
  });

  it('draws the same waveform each time, a different one for each kind', () => {
    const levels = pictureLevels(1, 40);
    expect(levels).toEqual(pictureLevels(1, 40));
    expect(levels).not.toEqual(pictureLevels(2, 40));
    expect(Math.min(...levels)).toBeGreaterThan(0);
    expect(Math.max(...levels)).toBeLessThanOrEqual(1);
    expect(pictureLevels(1, 0)).toEqual([]);
  });
});

describe('walkthroughSeen setting', () => {
  it('starts unseen and reads back what was saved', () => {
    expect(DEFAULT_SETTINGS.walkthroughSeen).toBe(false);
    expect(parseSettings(JSON.stringify({ walkthroughSeen: true })).walkthroughSeen).toBe(true);
    expect(parseSettings(JSON.stringify({ walkthroughSeen: 'yes' })).walkthroughSeen).toBe(false);
    expect(parseSettings(JSON.stringify({ countInBars: 2 })).walkthroughSeen).toBe(false);
  });
});

describe('sendDragHintSeen setting', () => {
  it('starts false, and reads back only a true or false', () => {
    expect(DEFAULT_SETTINGS.sendDragHintSeen).toBe(false);
    expect(parseSettings(JSON.stringify({ sendDragHintSeen: true })).sendDragHintSeen).toBe(true);
    expect(parseSettings(JSON.stringify({ sendDragHintSeen: 'yes' })).sendDragHintSeen).toBe(false);
  });
});
