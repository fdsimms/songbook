import { requireOptionalNativeModule } from 'expo';

/** modules/file-drop/ios/FileDropModule.swift. Null where it isn't built in (the web preview). */
export interface FileDropNative {
  /** Starts taking audio files dropped on the view with this React tag. */
  watch(tag: number): void;
  unwatch(tag: number): void;
  addListener(event: 'onFileOver', listener: (e: { tag: number; over: boolean }) => void): { remove(): void };
  /** `files` are copies (plain paths) with their names in Finder; `failed` names those that couldn't be copied. */
  addListener(event: 'onFileDrop', listener: (e: { tag: number; files: { path: string; name: string }[]; failed: string[] }) => void): { remove(): void };
}

export const FileDrop = requireOptionalNativeModule<FileDropNative>('FileDrop');
