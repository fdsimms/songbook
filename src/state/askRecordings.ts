import { Alert, Platform } from 'react-native';
import { asksAboutRecordings, recordingsQuestion, type RecordingsOnGrid } from '../core/gridChange';
import { tempoLabel } from '../core/timeline';
import type { Song } from '../core/types';

/**
 * Asks what the recordings do as the tempo goes to `changes.bpm` (as it's stored, with its time signature when that changes too), when it makes a difference
 * (`asksAboutRecordings`), then says: `set` with the answer, or at once with nothing to ask. Keeping the old tempo
 * calls `keep`. The tempo field, Tap tempo, "tempo 92" in Spotlight and a MIDI file's tempo all ask it; Work out tempo and Bar 1 don't,
 * since they fit the bars to the recording.
 */
export function askRecordings(song: Song, changes: Pick<Song, 'bpm'> & Partial<Pick<Song, 'beatsPerBar' | 'beatUnit'>>, set: (recordings: RecordingsOnGrid) => void, keep: () => void = () => {}) {
  if (!asksAboutRecordings(song, changes)) return set('stay');
  // The web preview has no alerts, and nothing to hear either way.
  if (Platform.OS === 'web') return set('move');
  const q = recordingsQuestion(tempoLabel({ ...song, ...changes }), tempoLabel(song));
  Alert.alert(q.title, q.body, [
    { text: q.move, onPress: () => set('move') },
    { text: q.stay, onPress: () => set('stay') },
    { text: q.cancel, style: 'cancel', onPress: keep },
  ]);
}
