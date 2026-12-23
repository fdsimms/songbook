import { useContext } from 'react';
import type { Song } from '../../core/types';
import { SongDetailsContext } from './SongDetails';

/**
 * What the transport's metronome button says and does, on a phone and in a roomy window's toolbar. The switch is for
 * every song, so in a song with no tempo, which never clicks, a tap that changed it would change the other songs with
 * nothing to show for it here: there it asks for the tempo instead (Song details, at Tempo).
 */
export function useMetronomeButton(song: Song, metronome: boolean, onMetronome: () => void): { label: string; on: boolean; onPress: () => void } {
  const details = useContext(SongDetailsContext);
  if (!song.bpm && details) return { label: 'Add a tempo for the metronome', on: false, onPress: () => details('tempo') };
  return { label: metronome ? 'Turn the metronome off' : 'Turn the metronome on', on: metronome && !!song.bpm, onPress: onMetronome };
}
