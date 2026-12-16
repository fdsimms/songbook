/**
 * Which keyboard shortcuts are live. Several parts of the screen register shortcuts at once (the song
 * screen, and the Layers pane inside it), and for the same key the one with the higher priority wins:
 * Space on the Layers pane plays round a looping section, where the song screen's own Space would
 * play straight through. The native side (modules/key-commands) only reports which key was pressed.
 */

export type Modifier = 'command' | 'shift' | 'option' | 'control';

export interface Shortcut {
  /** A character ("r", " "), or one of escape, up, down, left, right, pageUp, pageDown, return, delete. */
  input: string;
  modifiers?: Modifier[];
  /** Shown in the list iPadOS gives while ⌘ is held, e.g. "Play or stop". */
  title: string;
  /** Ignored while a text field has focus: Space and Escape belong to the field then. */
  unlessTyping?: boolean;
  /**
   * Taken before a focused text field sees the key, which it otherwise does first: the text shortcuts
   * (src/state/textEditing.ts), whose ⌘Z and arrows the field would act on itself.
   */
  beforeTyping?: boolean;
  run: () => void;
}

export interface Registration {
  owner: number;
  priority: number;
  shortcuts: Shortcut[];
}

/** The key a shortcut answers to, modifiers in a fixed order: "command+shift+r". */
export function keyOf(s: Pick<Shortcut, 'input' | 'modifiers'>): string {
  const order: Modifier[] = ['command', 'shift', 'option', 'control'];
  const mods = order.filter((m) => s.modifiers?.includes(m));
  return [...mods, s.input.toLowerCase()].join('+');
}

/**
 * One shortcut per key: the highest priority's, and among equals the one registered last (the part of
 * the screen that appeared most recently). A key in `playing` plays a note instead while a keyboard is open
 * (src/core/keysInput.ts `PLAYING_KEYS`), with or without Shift, so its shortcuts are left out then; one
 * held with ⌘, ⌥ or ⌃ is still a shortcut.
 */
export function liveShortcuts(registrations: readonly Registration[], playing: readonly string[]): Map<string, Shortcut> {
  const out = new Map<string, { shortcut: Shortcut; priority: number }>();
  for (const r of registrations) {
    for (const s of r.shortcuts) {
      if (playing.includes(s.input.toLowerCase()) && (s.modifiers ?? []).every((m) => m === 'shift')) continue;
      const key = keyOf(s);
      const had = out.get(key);
      if (!had || r.priority >= had.priority) out.set(key, { shortcut: s, priority: r.priority });
    }
  }
  return new Map([...out].map(([k, v]) => [k, v.shortcut]));
}

const SYMBOL: Record<Modifier, string> = { control: '⌃', option: '⌥', shift: '⇧', command: '⌘' };
const NAMED: Record<string, string> = { ' ': 'Space', escape: 'esc', up: '↑', down: '↓', left: '←', right: '→', return: '↩', delete: '⌫', pageUp: 'Page Up', pageDown: 'Page Down' };

/** A shortcut as the Mac writes it, modifiers in the Mac's order: "⌘R", "⇧⌘Z", "Space". */
export function shortcutLabel(s: Pick<Shortcut, 'input' | 'modifiers'>): string {
  const order: Modifier[] = ['control', 'option', 'shift', 'command'];
  const mods = order.filter((m) => s.modifiers?.includes(m)).map((m) => SYMBOL[m]).join('');
  return mods + (NAMED[s.input] ?? s.input.toUpperCase());
}
