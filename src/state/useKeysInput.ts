import { useEffect, useRef, useState } from 'react';
import { PLAYING_KEYS, TypedKeys, midiLine, midiMessage } from '../core/keysInput';
import { keyDown, keyUp } from './keysSound';
import { listenMidi, useMidiSources } from './midiKeys';
import { listenTypedKeys, useHasKeyboard } from './typedKeys';
import type { RecordKeys } from './useRecordKeys';

/**
 * A Keys track's keyboard (src/ui/song/PlayKeys.tsx) played from a computer's letters and from a MIDI
 * keyboard, while it's the one on top and in view (`active`, src/state/usePlayKeys.ts). A letter sounds
 * through the same synth a touch does; a MIDI keyboard's notes are already sounding (the engine plays them),
 * so they're only lit and recorded. Both go to Record like a touch, and the sustain pedal holds what Record
 * writes down as it holds the sound.
 */

export interface KeysInput {
  /** The keys down from letters or a MIDI keyboard, to light up. */
  held: ReadonlySet<number>;
  /** Whether there's a keyboard to type on, so the letters are printed on the keys. */
  typing: boolean;
  /** The C the letters start on. */
  base: number;
  /** "Playing from KeyStep 37", or null with no MIDI keyboard. */
  midi: string | null;
  /** Moves the letters an octave with the keyboard's Lower and Higher. */
  shift(by: -1 | 1): void;
}

export function useKeysInput(active: boolean, rec: RecordKeys): KeysInput {
  const typing = useHasKeyboard();
  const names = useMidiSources(active);
  const typed = useRef(new TypedKeys());
  const [base, setBase] = useState(typed.current.base);
  const [held, setHeld] = useState<ReadonlySet<number>>(new Set());
  const typedHeld = useRef(new Set<number>());
  const midiHeld = useRef(new Set<number>());
  const latest = useRef(rec);
  latest.current = rec;

  useEffect(() => {
    if (!active) return;
    const show = () => setHeld(new Set([...typedHeld.current, ...midiHeld.current]));
    const stopTyping = listenTypedKeys(PLAYING_KEYS, (key, down) => {
      const t = down ? typed.current.down(key) : typed.current.up(key);
      if (t.on) {
        keyDown(t.on.pitch, t.on.velocity);
        latest.current.down(t.on.pitch, t.on.velocity, null);
        typedHeld.current.add(t.on.pitch);
        show();
      }
      if (t.off !== undefined) {
        keyUp(t.off);
        latest.current.up(t.off, null);
        typedHeld.current.delete(t.off);
        show();
      }
      if (t.moved) setBase(typed.current.base);
    });
    const stopMidi = listenMidi((e) => {
      const m = midiMessage(e.status, e.data1, e.data2);
      if (!m) return;
      if (m.kind === 'on') {
        latest.current.down(m.pitch, m.velocity, e.at);
        midiHeld.current.add(m.pitch);
      } else if (m.kind === 'off') {
        latest.current.up(m.pitch, e.at);
        midiHeld.current.delete(m.pitch);
      } else if (m.kind === 'pedal') {
        latest.current.pedal(m.down, e.at);
        return;
      } else {
        for (const p of midiHeld.current) latest.current.up(p, e.at);
        midiHeld.current.clear();
      }
      show();
    });
    return () => {
      stopTyping();
      stopMidi();
      for (const p of typed.current.release()) {
        keyUp(p);
        latest.current.up(p, null);
      }
      typedHeld.current.clear();
      midiHeld.current.clear();
      // This keyboard hears the pedal no more, so Record stops holding notes for it rather than waiting on a lift it won't hear.
      latest.current.pedal(false, null);
      setHeld(new Set());
    };
  }, [active]);

  return {
    held,
    typing,
    base,
    midi: active ? midiLine(names) : null,
    shift: (by) => {
      typed.current.shift(by);
      setBase(typed.current.base);
    },
  };
}
