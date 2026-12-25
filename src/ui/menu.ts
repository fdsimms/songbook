import type { SFSymbol } from 'expo-symbols';
import type React from 'react';

/** One action in a `MoreMenu`. */
export interface MenuItem {
  title: string;
  onPress: () => void;
  destructive?: boolean;
  disabled?: boolean;
  /** A symbol before the title, as the system's own menus have. */
  icon?: SFSymbol;
  /** For a choice of one from several (a sort, a snap value): `true` for the one in use, drawn with a check; `false` for the others. Leave it out for an action. */
  checked?: boolean;
  /** Starts a new group: a line above it, as between a menu's choices and its actions. */
  group?: boolean;
  /** Starts a new group with these words over it (Show notes from), which goes on until the next `group` or `heading`. */
  heading?: string;
  /** A menu inside this one (Snap to's values in the toolbar's More), opened by this item; `onPress` is then unused. */
  items?: MenuItem[];
}

export interface MoreMenuProps {
  items: MenuItem[];
  label: string;
  icon?: SFSymbol;
  fallback?: string;
  color?: string;
  /** A round button's fill (the buttons at the top of a screen); none by default. */
  background?: string;
  diameter?: number;
  /** What an item started is still going on: a spinner in the button's icon's place. A `trigger` draws its own. */
  busy?: boolean;
  /** Heads the menu. */
  title?: string;
  /** A line at the top of the menu (under `title` where there's both). */
  message?: string;
  /**
   * Draws the button, given the function that opens the menu. On iPhone and the Mac the menu opens on the
   * button's own tap, so `open` does nothing there; pass it to `onPress` all the same for the web preview.
   */
  trigger?: (open: () => void) => React.ReactNode;
  /**
   * What a tap on the button does when it does something besides open the menu (Loop, Snap): the menu then opens on
   * touch and hold. The trigger passes the same to its own `onPress`, and `open` to `onLongPress`, for the web preview.
   */
  onPress?: () => void;
  /** Nothing opens or happens on a tap; the trigger greys itself out. */
  disabled?: boolean;
  /** The trigger is as wide as the row it's in (a field), not as wide as what it draws. */
  stretch?: boolean;
}
