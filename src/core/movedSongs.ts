import { failureText } from './failure';

/** What moving the songs into or out of iCloud Drive did (`moveSongs`, src/core/library.ts). */
export interface MovedSongs {
  moved: number;
  /** Songs that stayed behind because one with the same id was already there. */
  left: number;
  /** Songs, scraps and other files that couldn't be moved. One failing doesn't stop the rest. */
  failed: number;
  /** Why the first of them couldn't. */
  error?: unknown;
}

/** Whether iCloud Drive stays on after trying to turn it off: when anything couldn't be moved out, the rest goes back, so the songs are never in two places. */
export function staysInICloud(on: boolean, result: MovedSongs): boolean {
  return !on && result.failed > 0;
}

/** What Settings says after the iCloud Drive switch. */
export function movedSongsNote(on: boolean, result: MovedSongs): string {
  if (staysInICloud(on, result)) return failureText("Couldn't move everything to this device, so your songs are still in iCloud Drive.", result.error);
  const parts = [`Moved ${result.moved} ${result.moved === 1 ? 'song' : 'songs'} to ${on ? 'iCloud Drive' : 'this device'}.`];
  if (result.left > 0) parts.push(`${result.left} ${result.left === 1 ? 'was' : 'were'} already there and stayed as ${result.left === 1 ? 'it was' : 'they were'}.`);
  if (result.failed > 0) parts.push(failureText(`${result.failed} ${result.failed === 1 ? 'song or file' : 'songs or files'} couldn't be moved yet. Tinpan tries again the next time it opens.`, result.error));
  return parts.join(' ');
}
