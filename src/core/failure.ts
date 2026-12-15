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
 * at the time was kept. The song screen and Scraps both say it this way.
 */
export function stoppedMessage(reason: 'interrupted' | 'route' | 'storage' | 'effects', recording: boolean): string {
  const why =
    reason === 'interrupted'
      ? 'another app needed the sound (a call, say)'
      : reason === 'storage'
        ? "there's no space left on this device"
        : reason === 'effects'
          ? "you turned De-esser, Saturation, Chorus, Doubler, Tremolo, Phaser or Width on or off while it was playing"
          : 'the sound moved to a different speaker or headphones';
  const kept = recording ? ' What was recorded is saved.' : '';
  const next = reason === 'storage' ? ' Free up some space before recording again.' : reason === 'effects' ? ' Press play to hear the change.' : '';
  return `${recording ? 'Recording' : 'Playback'} stopped because ${why}.${kept}${next}`;
}
