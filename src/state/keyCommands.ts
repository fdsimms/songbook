import { useEffect, useRef } from 'react';
import { TextInput } from 'react-native';
import { KeyCommands } from '../../modules/key-commands';
import { keyOf, liveShortcuts, type Registration, type Shortcut } from '../core/keys';

/**
 * Keyboard shortcuts, for the Mac and for an iPad or iPhone with a keyboard. A part of a screen calls
 * `useKeyCommands` with what its keys do while it's showing; src/core/keys.ts decides which one a key
 * goes to, and modules/key-commands hears the keys. Does nothing where that module isn't built in.
 */

let registrations: Registration[] = [];
let nextOwner = 1;
let live = new Map<string, Shortcut>();
let subscribed = false;

function isTyping(): boolean {
  try {
    return TextInput.State.currentlyFocusedInput() != null;
  } catch {
    return false;
  }
}

function publish() {
  if (!KeyCommands) return;
  live = liveShortcuts(registrations);
  KeyCommands.setCommands(
    [...live].map(([id, s]) => ({ id, input: s.input, modifiers: s.modifiers ?? [], title: s.title })),
  );
  if (!subscribed) {
    subscribed = true;
    KeyCommands.addListener('onKeyCommand', (e) => {
      const shortcut = live.get(e.id);
      if (!shortcut || (shortcut.unlessTyping && isTyping())) return;
      shortcut.run();
    });
  }
}

/**
 * Registers these shortcuts while `active` (and the component is mounted). `run` always calls the
 * latest function passed, so a shortcut acts on the screen as it is now. Higher `priority` wins a key.
 */
export function useKeyCommands(shortcuts: Shortcut[], opts: { priority?: number; active?: boolean } = {}): void {
  const { priority = 0, active = true } = opts;
  const latest = useRef(shortcuts);
  latest.current = shortcuts;
  // Only which keys there are matters for registering; what they do is read from `latest` on press.
  const signature = shortcuts.map((s) => `${keyOf(s)}:${s.title}:${s.unlessTyping ? 1 : 0}`).join('|');
  useEffect(() => {
    if (!active || !KeyCommands) return;
    const owner = nextOwner++;
    const wrapped: Shortcut[] = latest.current.map((s, i) => ({ ...s, run: () => latest.current[i]?.run() }));
    registrations = [...registrations, { owner, priority, shortcuts: wrapped }];
    publish();
    return () => {
      registrations = registrations.filter((r) => r.owner !== owner);
      publish();
    };
  }, [signature, priority, active]);
}

/**
 * The title of the shortcut a key goes to now, or null where there are no shortcuts. Spotlight shows a
 * command's key beside it only while the key still does that command: ⌘R records an idea on the song
 * list but a take in a song.
 */
export function liveShortcutTitle(s: Pick<Shortcut, 'input' | 'modifiers'>): string | null {
  return live.get(keyOf(s))?.title ?? null;
}
