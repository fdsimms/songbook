/**
 * Writing without stopping (src/ui/NonstopPage.tsx): an empty page and a timer, where nothing can be taken back until
 * the time is up. Then the lines worth keeping are picked and go to Scraps. It never touches a song.
 */

export const NONSTOP_MINUTES: readonly number[] = [3, 5, 10];

/** The start of the last word of `text`, the one being written. */
function lastWordAt(text: string): number {
  return text.length - (/\S*$/.exec(text)?.[0].length ?? 0);
}

/**
 * What the page holds once the field reports `next` in place of `before`: `next` when it only adds, else `before`.
 * The word being written may still change as long as it doesn't get shorter, which is how a keyboard's own correction
 * and dictation finish a word.
 */
export function onlyAdded(before: string, next: string): string {
  if (next.length < before.length) return before;
  let same = 0;
  while (same < before.length && before[same] === next[same]) same++;
  if (same >= lastWordAt(before)) return next;
  // Typed in the middle: everything after it is still there.
  return next.endsWith(before.slice(same)) ? next : before;
}

/** Whole seconds left until `endsAt`, both in milliseconds; 0 once it's over. */
export function secondsLeft(endsAt: number, now: number): number {
  return Math.max(0, Math.ceil((endsAt - now) / 1000));
}

/** The lines written, blank ones left out and each once. */
export function linesWritten(text: string): string[] {
  return [...new Set(text.split('\n').map((l) => l.trim()).filter(Boolean))];
}
