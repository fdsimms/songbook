import { Platform } from 'react-native';
import { SongAudio } from '../../modules/song-audio';

/**
 * Whether everything here is a mouse or a trackpad, never a finger: on the Mac, and in a browser on a computer. A drag
 * is then never a scroll (the wheel scrolls), so one on empty space can start something at once where a finger has to
 * hold first.
 */
export function pointerOnly(): boolean {
  if (Platform.OS === 'web') return typeof window !== 'undefined' && !!window.matchMedia?.('(hover: hover) and (pointer: fine)').matches;
  return !!SongAudio?.onMac();
}
