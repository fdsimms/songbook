import type { Take } from './types';

/**
 * Comparing two takes of the same part: one plays, and switching to the other starts a few seconds before
 * the same moment in it, so the line that was just heard is heard again the other way.
 */

/** How far before the moment of the switch the other take starts, so the same passage plays again. */
export const SWITCH_REWIND = 3;

/** Where to start `to` when switching from a take playing at `at` seconds: `SWITCH_REWIND` before that point, kept inside it. */
export function switchPosition(at: number, to: Pick<Take, 'duration'>): number {
  return Math.min(Math.max(0, at - SWITCH_REWIND), Math.max(0, to.duration - 0.05));
}

/** The takes worth offering to compare `take` with: the others, starred ones first, newest first within each. */
export function compareChoices(takes: readonly Take[], take: Take): Take[] {
  // Drums a Drums track made aren't takes to compare (src/core/drums.ts).
  const others = takes.filter((t) => t.id !== take.id && !t.drums).reverse();
  return [...others.filter((t) => t.starred), ...others.filter((t) => !t.starred)];
}
