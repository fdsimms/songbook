import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, parseSettings } from '../../src/core/library';
import { WALKTHROUGH_STEPS, shouldShowWalkthrough, stepAt, stepCount } from '../../src/core/walkthrough';

const first = { seen: false, listed: true, web: false };

describe('walkthrough steps', () => {
  it('goes from an idea to a shared mix, in order', () => {
    expect(WALKTHROUGH_STEPS.map((s) => s.id)).toEqual(['idea', 'song', 'lyrics', 'take', 'layer', 'share']);
  });

  it('names the button each step means, as the app labels it', () => {
    expect(WALKTHROUGH_STEPS.map((s) => s.button)).toEqual(['Record an idea', 'New song', 'Lyrics', 'Record', 'Add audio track', 'Share']);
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

describe('shouldShowWalkthrough', () => {
  it('opens on a first launch', () => {
    expect(shouldShowWalkthrough(first)).toBe(true);
  });
  it('does not open again once seen', () => {
    expect(shouldShowWalkthrough({ ...first, seen: true })).toBe(false);
  });
  it('waits until the song list has been read', () => {
    expect(shouldShowWalkthrough({ ...first, listed: false })).toBe(false);
  });

  it('never opens by itself in the web preview', () => {
    expect(shouldShowWalkthrough({ ...first, web: true })).toBe(false);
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
