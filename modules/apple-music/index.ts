import { requireOptionalNativeModule } from 'expo';

/** What iOS has been told about Apple Music for this app. */
export type AppleMusicStatus = 'authorized' | 'denied' | 'restricted' | 'notDetermined';

/** Where the app's player is. `songId` is '' when nothing is queued. */
export interface AppleMusicPlayerState {
  songId: string;
  playing: boolean;
  /** Seconds into the song. */
  position: number;
  /** Seconds, 0 when unknown. */
  duration: number;
}

/** modules/apple-music/ios/AppleMusicModule.swift. Null where it isn't built in (the web preview, a build made before it). */
export interface AppleMusicNative {
  status(): AppleMusicStatus;
  authorize(): Promise<AppleMusicStatus>;
  playSong(songId: string): Promise<void>;
  resume(): Promise<void>;
  pause(): void;
  stop(): void;
  seek(seconds: number): void;
  playerState(): AppleMusicPlayerState;
}

export const AppleMusic = requireOptionalNativeModule<AppleMusicNative>('AppleMusic');
