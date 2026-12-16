import { requireOptionalNativeModule } from 'expo';

/** modules/key-commands/ios/KeyCommandsModule.swift. Null where it isn't built in (the web preview). */

export interface KeyCommandSpec {
  /** Reported back when the key is pressed. */
  id: string;
  /** A character ("r", " "), or one of escape, up, down, left, right, pageUp, pageDown, return, delete. */
  input: string;
  modifiers: ('command' | 'shift' | 'option' | 'control')[];
  /** Shown in the list iPadOS gives while ⌘ is held. */
  title: string;
  /** Taken before a focused text field acts on the key (`wantsPriorityOverSystemBehavior`). */
  priority: boolean;
}

export interface KeyCommandsNative {
  /** Replaces every shortcut; an empty list removes them all. */
  setCommands(commands: KeyCommandSpec[]): void;
  /**
   * The keys that play notes while a Keys track's keyboard is open ("a", ";", "'", named by where they are on
   * a US keyboard), reported going down and coming up as `onNoteKey`; an empty list stops it.
   */
  setNoteKeys(keys: string[]): void;
  /** Whether a hardware keyboard is there to type on (always on a Mac); `onKeyboard` says when that changes. */
  hasKeyboard(): boolean;
  addListener(event: 'onKeyCommand', listener: (e: { id: string }) => void): { remove(): void };
  addListener(event: 'onNoteKey', listener: (e: { key: string; down: boolean }) => void): { remove(): void };
  addListener(event: 'onKeyboard', listener: (e: { connected: boolean }) => void): { remove(): void };
}

export const KeyCommands = requireOptionalNativeModule<KeyCommandsNative>('KeyCommands');
