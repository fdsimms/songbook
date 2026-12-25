import { describe, expect, it } from 'vitest';
import { fitClipButtons, type ClipAction } from '../../src/core/clipButtons';

const all: ClipAction[] = ['split', 'duplicate', 'copy', 'loop', 'delete', 'settings', 'select'];
const beats: ClipAction[] = ['split', 'edit', 'loop', 'delete', 'settings'];
/** The toolbar's row on a phone this wide: 16 points at each side, buttons 34 across and 8 apart. */
const on = (screen: number, actions = all) => fitClipButtons(actions, screen - 32, 34, 8);
/** How wide what's shown comes to, with Done and More where it's there. */
const wide = ({ shown, more }: ReturnType<typeof fitClipButtons>) => (shown.length + (more.length ? 2 : 1)) * 42 - 8;

describe('fitClipButtons', () => {
  it('shows every button where they fit', () => {
    for (const screen of [360, 375, 390, 440]) expect(on(screen)).toEqual({ shown: all, more: [] });
  });

  it('puts Copy and Select behind More on a screen 320 wide', () => {
    expect(on(320)).toEqual({ shown: ['split', 'duplicate', 'loop', 'delete', 'settings'], more: ['copy', 'select'] });
  });

  it('leaves a beat or note clip alone there, since it has fewer', () => {
    expect(on(320, beats)).toEqual({ shown: beats, more: [] });
  });

  it('puts more away as the row gets narrower, Settings last', () => {
    expect(fitClipButtons(all, 270, 34, 8)).toEqual({ shown: ['split', 'loop', 'delete', 'settings'], more: ['duplicate', 'copy', 'select'] });
    expect(fitClipButtons(all, 200, 34, 8).shown).toEqual(['delete', 'settings']);
    expect(fitClipButtons(all, 130, 34, 8).shown).toEqual(['settings']);
    expect(fitClipButtons(beats, 160, 34, 8).shown).toEqual(['edit', 'settings']);
  });

  it('never comes out wider than the row, never loses a button, and never puts only one behind More', () => {
    for (const actions of [all, beats]) {
      for (let width = 76; width <= 420; width++) {
        const fitted = fitClipButtons(actions, width, 34, 8);
        expect(wide(fitted)).toBeLessThanOrEqual(width);
        expect([...fitted.shown, ...fitted.more].sort()).toEqual([...actions].sort());
        expect(fitted.more.length).not.toBe(1);
      }
    }
  });
});
