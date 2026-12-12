import type { Take } from './types';

/**
 * Comparing two takes of the same part: one plays, and switching to the other carries on from the same
 * moment in it, so the same line can be heard both ways back to back.
 */

/** Where to start `to` when switching from a take playing at `at` seconds: the same point, kept inside it. */
export function switchPosition(at: number, to: Pick<Take, 'duration'>): number {
  return Math.min(Math.max(0, at), Math.max(0, to.duration - 0.05));
}

/** The takes worth offering to compare `take` with: the others, starred ones first, newest first within each. */
export function compareChoices(takes: readonly Take[], take: Take): Take[] {
  // Drums a Drums track made aren't takes to compare (src/core/drums.ts).
  const others = takes.filter((t) => t.id !== take.id && !t.drums).reverse();
  return [...others.filter((t) => t.starred), ...others.filter((t) => !t.starred)];
}
