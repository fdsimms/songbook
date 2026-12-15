import { describe, expect, it } from 'vitest';
import { keyOf, liveShortcuts, shortcutLabel, type Shortcut } from '../../src/core/keys';

const run = () => {};
const s = (input: string, title: string, modifiers?: Shortcut['modifiers']): Shortcut => ({ input, title, modifiers, run });

describe('keyboard shortcuts', () => {
  it('names a key with its modifiers in a fixed order', () => {
    expect(keyOf(s('R', 'x', ['shift', 'command']))).toBe('command+shift+r');
    expect(keyOf(s(' ', 'x'))).toBe(' ');
  });

  it('lets the higher priority win a key, and keeps every other key', () => {
    const live = liveShortcuts([
      { owner: 1, priority: 1, shortcuts: [s(' ', 'Layers play')] },
      { owner: 2, priority: 0, shortcuts: [s(' ', 'Song play'), s('escape', 'Stop')] },
    ], []);
    expect(live.get(' ')?.title).toBe('Layers play');
    expect(live.get('escape')?.title).toBe('Stop');
  });

  it('gives a key to the latest registration among equals', () => {
    const live = liveShortcuts([
      { owner: 1, priority: 0, shortcuts: [s('n', 'Old', ['command'])] },
      { owner: 2, priority: 0, shortcuts: [s('n', 'New', ['command'])] },
    ], []);
    expect(live.get('command+n')?.title).toBe('New');
  });

  it('leaves out a plain letter while it plays a note, keeping it with ⌘', () => {
    const shortcuts = [s('s', 'Split'), s('S', 'Shifted', ['shift']), s('s', 'Save', ['command']), s('m', 'Mark'), s(' ', 'Play')];
    const live = liveShortcuts([{ owner: 1, priority: 0, shortcuts }], ['a', 's']);
    expect([...live.keys()].sort()).toEqual([' ', 'command+s', 'm']);
    expect(liveShortcuts([{ owner: 1, priority: 0, shortcuts }], []).has('s')).toBe(true);
  });
});

describe('shortcutLabel', () => {
  it('writes a shortcut the way the Mac does', () => {
    expect(shortcutLabel({ input: 'r', modifiers: ['command'] })).toBe('⌘R');
    expect(shortcutLabel({ input: 'z', modifiers: ['command', 'shift'] })).toBe('⇧⌘Z');
    expect(shortcutLabel({ input: ' ' })).toBe('Space');
    expect(shortcutLabel({ input: 'escape' })).toBe('esc');
  });
});
