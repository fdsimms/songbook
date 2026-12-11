/**
 * What a screen says when something fails: what happened, then the reason (CLAUDE.md, Copy). Every
 * screen builds the message here, so an error's raw text never reaches it some other way
 * (tests/noRawErrors.test.ts).
 *
 * An error from a Swift module arrives wrapped by Expo: "Calling the 'mix' function has failed
 * → Caused by: The mix couldn't be made." Only the last cause is the reason; the rest names a
 * function nobody using the app has heard of.
 */

/**
 * The error's reason as a sentence to follow `what`: an Expo native error cut down to its last
 * cause, on one line, ending in a period. Empty when there's nothing to say.
 */
export function errorDetail(e: unknown): string {
  const raw = e instanceof Error ? e.message : typeof e === 'string' ? e : e == null ? '' : String(e);
  const cause = raw.lastIndexOf('Caused by:');
  const text = (cause < 0 ? raw : raw.slice(cause + 'Caused by:'.length)).replace(/\s+/g, ' ').trim();
  if (!text) return '';
  return /[.!?]$/.test(text) ? text : `${text}.`;
}

/** `what` failed ("Couldn't make the song."), followed by the error's reason when it has one. */
export function failureText(what: string, e: unknown): string {
  return `${what} ${errorDetail(e)}`.trim();
}
