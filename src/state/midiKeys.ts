import { useEffect, useState } from 'react';
import { SongAudio, type MidiEvent } from '../../modules/song-audio';

/**
 * MIDI keyboards playing a Keys track's keyboard (src/state/useKeysInput.ts). The engine hears them only
 * while the synth is open (MidiInput.swift) and plays their notes itself, so these only say what was played
 * and which keyboards are there. None in the web preview.
 */

export function listenMidi(on: (e: MidiEvent) => void): () => void {
  const sub = SongAudio?.addListener('onMidi', on);
  return () => sub?.remove();
}

function sources(): string[] {
  try {
    return SongAudio?.midiSources() ?? [];
  } catch {
    return [];
  }
}

/** The names of the MIDI keyboards plugged in, read again whenever `active` turns on. */
export function useMidiSources(active: boolean): string[] {
  const [names, setNames] = useState<string[]>([]);
  useEffect(() => {
    if (!active || !SongAudio) {
      setNames([]);
      return;
    }
    setNames(sources());
    const sub = SongAudio.addListener('onMidiSources', (e) => setNames(e.names));
    return () => sub.remove();
  }, [active]);
  return names;
}
