/** What can be done to the open clip from the row above the timeline (ClipStrip.tsx), named for its buttons. */
export type ClipAction = 'split' | 'duplicate' | 'edit' | 'copy' | 'loop' | 'delete' | 'settings' | 'select';

/** What goes behind More first where they don't all fit. Settings is the last to go: it's what a double tap on the clip opens. */
const AWAY_FIRST: readonly ClipAction[] = ['select', 'copy', 'duplicate', 'loop', 'split', 'delete', 'edit', 'settings'];

/**
 * The open clip's round buttons in one row `width` wide, each `button` across and `gap` apart: the ones shown, and the ones
 * behind a More button after them. Done always keeps its place at the end, so it isn't one of `actions`.
 *
 * The row can't wrap: a second one would move the timeline down under the finger as the clip opens, and the second tap of a
 * double tap would miss it. What it has is less than the screen, too: a panel beside the timeline and Follow both take some.
 */
export function fitClipButtons(actions: readonly ClipAction[], width: number, button: number, gap: number): { shown: ClipAction[]; more: ClipAction[] } {
  const room = Math.floor((width + gap) / (button + gap));
  if (actions.length + 1 <= room) return { shown: [...actions], more: [] };
  // More and Done take two of the places.
  const away = AWAY_FIRST.filter((a) => actions.includes(a)).slice(0, actions.length - Math.max(0, room - 2));
  return { shown: actions.filter((a) => !away.includes(a)), more: actions.filter((a) => away.includes(a)) };
}
