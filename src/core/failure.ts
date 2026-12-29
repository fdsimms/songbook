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

/**
 * What a screen says when the engine stopped by itself (`onStopped`): why, and that a recording going
 * at the time was kept. The song screen and Scraps both say it this way. `taken` is another part of the app
 * starting something on the engine (src/state/engineOwner.ts).
 */
export function stoppedMessage(reason: StoppedWhy, recording: boolean): string {
  const kept = recording ? ' What was recorded is saved.' : '';
  const next = reason === 'storage' ? ' Free up some space before recording again.' : '';
  return `${recording ? 'Recording' : 'Playback'} stopped because ${stoppedBecause(reason)}.${kept}${next}`;
}

export type StoppedWhy = 'interrupted' | 'route' | 'storage' | 'taken';

/** Why the engine stopped by itself, as the end of a sentence. */
export function stoppedBecause(reason: StoppedWhy): string {
  if (reason === 'interrupted') return 'a call or another app took over the audio';
  if (reason === 'storage') return "there's no space left on this device";
  if (reason === 'taken') return 'something else in Tinpan started playing or recording';
  return 'the sound moved to a different speaker or headphones';
}

/** The end of a message about something iOS was told not to allow. The screen saying it shows a button to go there (`fixedInSettingsApp`). */
export const IN_SETTINGS_APP = 'Turn it on in the Settings app, under Tinpan.';

/** What any screen that needs the microphone says when it's been refused. */
export const NO_MICROPHONE = `Tinpan can't use the microphone. ${IN_SETTINGS_APP}`;

/** Whether a message is about a permission the person can only give in the Settings app. */
export function fixedInSettingsApp(text: string): boolean {
  return text.includes(IN_SETTINGS_APP);
}

/** What's said in place of a song whose file is there and can't be read: that it's damaged, or the reason, since iCloud may not have it here yet. Never that it was deleted. */
export function unreadSongText(e: unknown): string {
  if (e instanceof SyntaxError) return "The song's file is damaged, so its words and tracks can't be shown. Its recordings are still in its folder.";
  return failureText('It may still be downloading from iCloud Drive.', e);
}

/**
 * Said over a list when some of its files are there and can't be shown: "1 song is still downloading from iCloud,
 * or couldn't be read." Every list of files in the songs folder says it, or what's missing looks deleted.
 */
export function unreadFilesText(count: number, what: 'song' | 'scrap' | 'setlist' | 'album' | 'saved sound' | 'kit' | 'preset'): string {
  return `${count === 1 ? `1 ${what} is` : `${count} ${what}s are`} still downloading from iCloud, or couldn't be read.`;
}

/**
 * What "Copy the details" on a screen that broke copies: where it was, the version and system, and the error
 * with where it came from. Nothing of the person's songs: only the first lines of the trace, which name code.
 */
export function errorReport(error: unknown, at: { screen: string; version: string; system: string }): string {
  const stack = error instanceof Error && error.stack ? error.stack.split('\n').filter((l) => /^\s*at |@/.test(l)).slice(0, 12).map((l) => l.trim()) : [];
  return ['Tinpan stopped working on a screen', `Screen: ${at.screen}`, `Version: ${at.version}`, `System: ${at.system}`, `Error: ${errorDetail(error)}`, ...stack].join('\n');
}
