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
}

export interface KeyCommandsNative {
  /** Replaces every shortcut; an empty list removes them all. */
  setCommands(commands: KeyCommandSpec[]): void;
  addListener(event: 'onKeyCommand', listener: (e: { id: string }) => void): { remove(): void };
}

export const KeyCommands = requireOptionalNativeModule<KeyCommandsNative>('KeyCommands');
