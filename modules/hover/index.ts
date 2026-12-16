import { requireOptionalNativeModule } from 'expo';

/** modules/hover/ios/HoverModule.swift. Null where it isn't built in (the web preview, which has `onHoverIn`). */
export interface HoverNative {
  /** Starts reporting the pointer entering and leaving the view with this React tag. */
  watch(tag: number): void;
  unwatch(tag: number): void;
  /** Shows the resize pointer (a beam with an arrow either side) over the view with this React tag. Absent from a build made before it was added. */
  resizeCursor?(tag: number): void;
  removeResizeCursor?(tag: number): void;
  addListener(event: 'onHover', listener: (e: { tag: number; hovered: boolean }) => void): { remove(): void };
}

export const Hover = requireOptionalNativeModule<HoverNative>('Hover');
