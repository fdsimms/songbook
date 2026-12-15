import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { KeyCommands } from '../../modules/key-commands';
import { playNoteKeys } from './keyCommands';

/**
 * A computer keyboard's letters going down and coming up, for playing a Keys track's keyboard
 * (src/state/useKeysInput.ts): through modules/key-commands on the phone and the Mac, and the page's own
 * key events in the web preview. Keys are named by where they are on a US keyboard ("a", ";", "'").
 */

/** The web preview's name for a key by where it is (`KeyboardEvent.code`), or null for one that plays nothing. */
function webKey(code: string): string | null {
  if (/^Key[A-Z]$/.test(code)) return code.slice(3).toLowerCase();
  if (code === 'Semicolon') return ';';
  if (code === 'Quote') return "'";
  return null;
}

/** Hears `keys` until the returned function is called; a key still down then is reported coming up. */
export function listenTypedKeys(keys: readonly string[], on: (key: string, down: boolean) => void): () => void {
  if (Platform.OS !== 'web') return playNoteKeys(keys, on);
  if (typeof window === 'undefined') return () => undefined;
  const down = new Set<string>();
  const typing = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement | null;
    return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
  };
  const press = (e: KeyboardEvent) => {
    const key = webKey(e.code);
    if (!key || !keys.includes(key) || e.metaKey || e.ctrlKey || e.altKey || typing(e)) return;
    e.preventDefault();
    if (e.repeat || down.has(key)) return;
    down.add(key);
    on(key, true);
  };
  const lift = (e: KeyboardEvent) => {
    const key = webKey(e.code);
    if (!key || !down.has(key)) return;
    down.delete(key);
    on(key, false);
  };
  const letGo = () => {
    for (const key of down) on(key, false);
    down.clear();
  };
  window.addEventListener('keydown', press);
  window.addEventListener('keyup', lift);
  window.addEventListener('blur', letGo);
  return () => {
    window.removeEventListener('keydown', press);
    window.removeEventListener('keyup', lift);
    window.removeEventListener('blur', letGo);
    letGo();
  };
}

function hasKeyboard(): boolean {
  if (Platform.OS === 'web') return true;
  try {
    return KeyCommands?.hasKeyboard() ?? false;
  } catch {
    return false;
  }
}

/** Whether there's a keyboard to type on: a Mac, an iPad or iPhone with one attached, or the web preview. */
export function useHasKeyboard(): boolean {
  const [has, setHas] = useState(hasKeyboard);
  useEffect(() => {
    if (!KeyCommands) return;
    const sub = KeyCommands.addListener('onKeyboard', () => setHas(hasKeyboard()));
    setHas(hasKeyboard());
    return () => sub.remove();
  }, []);
  return has;
}
