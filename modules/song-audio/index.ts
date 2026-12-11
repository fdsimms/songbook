import { requireOptionalNativeModule } from 'expo';

/** modules/song-audio/ios/SongAudioModule.swift. Null where it isn't built in (the web preview). */

export interface NativeClip {
  trackId: string;
  /** Absolute. */
  path: string;
  start: number;
  offset: number;
  length: number;
}

export interface NativeMix {
  trackId: string;
  gain: number;
  pan: number;
}

export interface NativeClick {
  time: number;
  accent: boolean;
}

export interface RouteReport {
  output: 'speaker' | 'wired' | 'bluetooth' | 'other';
  inputLatency: number;
  outputLatency: number;
}

export interface FinishedRecording extends RouteReport {
  /** A temporary file, to be moved into the song (`Library.importRecording`). */
  path: string;
  duration: number;
  /** The timeline time the first recorded sample arrived, before the delay is taken off. */
  firstSampleAt: number;
}

export interface SongAudioNative {
  requestMicrophone(): Promise<boolean>;
  load(clips: NativeClip[], mix: NativeMix[]): Promise<void>;
  setMix(mix: NativeMix[]): Promise<void>;
  play(startAt: number, clicks: NativeClick[]): Promise<void>;
  record(startAt: number, clicks: NativeClick[], monitor: boolean): Promise<void>;
  /** Mixes the clips into `<temp>/Exports/<name>.m4a` and returns its path. */
  export(clips: NativeClip[], mix: NativeMix[], length: number, name: string): Promise<string>;
  stop(): Promise<FinishedRecording | null>;
  position(): number;
  isRunning(): boolean;
  duration(path: string): Promise<number>;
  peaks(path: string, bucket: number): Promise<number[]>;
  route(): RouteReport;
  addListener(event: 'onLevel', listener: (e: { level: number }) => void): { remove(): void };
  addListener(event: 'onStopped', listener: (e: { reason: 'interrupted' | 'route' }) => void): { remove(): void };
}

export const SongAudio = requireOptionalNativeModule<SongAudioNative>('SongAudio');
