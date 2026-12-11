import { requireOptionalNativeModule } from 'expo';

/** The song chosen from the music library, copied to a temporary .m4a the caller moves into place. */
export interface PickedSong {
  path: string;
  title: string;
  artist: string;
}

/** modules/music-library/ios/MusicLibraryModule.swift. Null where it isn't built in (the web preview). */
export interface MusicLibraryNative {
  /**
   * Shows the music library's own picker and copies the chosen song to a temporary file. Null when the
   * picker is closed without a choice. Fails for a song Apple Music protects (it has no file to read).
   */
  pickSong(): Promise<PickedSong | null>;
}

export const MusicLibrary = requireOptionalNativeModule<MusicLibraryNative>('MusicLibrary');
