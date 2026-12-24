import { Alert } from 'react-native';
import { dropSounds } from '../../core/drumTracks';
import { errorDetail } from '../../core/failure';
import type { PickedFile } from '../../core/pickedAudio';
import type { DrumSound, Song, Track } from '../../core/types';
import { importDrumSounds } from '../../state/drumSamples';
import type { Storage } from '../../state/storage';
import type { Change } from '../../state/useSong';

export type DropOn = (sound: DrumSound | null) => ((files: PickedFile[], failed: string[]) => void) | null;

/**
 * What dropping audio files on a Drums track does: on a row, that row plays the first and the rest get rows of
 * their own; anywhere else on the grid, each gets its own. Null where files wouldn't be heard, on another app's drums.
 */
export function useDrumDrop({ song, storage, track, change, disabled }: { song: Song; storage: Storage | null; track: Track; change: Change; disabled: boolean }): DropOn {
  if (!storage || disabled || !track.drums || track.drums.instrument?.on) return () => null;
  return (sound) => (files, failed) => {
    const now = new Date();
    void importDrumSounds(storage, song.id, files, now).then(
      ({ added, refused }) => {
        if (added.length > 0) change((s) => dropSounds(s, track.id, sound, added, now), { now: true });
        const problems = [...failed.map((name) => `Couldn't read ${name}.`), ...refused];
        if (problems.length > 0) Alert.alert(added.length > 0 ? "Some files weren't added" : "Couldn't add the sound", problems.join('\n'));
      },
      (e) => Alert.alert("Couldn't add the sound", errorDetail(e)),
    );
  };
}
