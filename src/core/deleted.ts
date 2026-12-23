/**
 * What the app says about deleting songs and scraps, which both wait in Recently Deleted in Settings
 * (`Library.deleteSong`, src/core/scrapTrash.ts) until they're deleted for good there.
 */

/** Under "Delete this scrap?": where what's being deleted goes. */
export function whereDeletedGo(count: number): string {
  return `${count === 1 ? 'It moves' : 'They move'} to Recently Deleted in Settings, where you can bring ${count === 1 ? 'it' : 'them'} back.`;
}

/** Under the list, and in its place while it's empty. */
export const DELETED_WAIT = 'Songs and scraps you delete wait here until you delete them for good.';

/** The question before Delete all for good, for what's in the list. */
export function deleteForGood(songs: number, scraps: number): { title: string; body: string } {
  const one = songs + scraps === 1;
  const kinds = [...(songs > 0 ? ['song'] : []), ...(scraps > 0 ? ['scrap'] : [])];
  const what = kinds.map((k) => (one ? k : `${k}s`)).join(' and ');
  return {
    title: `Delete ${one ? 'this' : 'these'} ${what} for good?`,
    body: `${one ? 'Its' : 'Their'} ${scraps > 0 ? 'words' : 'lyrics'} and recordings will be gone from every device. This can’t be undone.`,
  };
}

/** Said when some of what's deleted can't be shown: "1 song is still downloading from iCloud, or couldn't be read." */
export function unreadDeleted(count: number, what: 'song' | 'scrap'): string {
  return `${count === 1 ? `1 ${what} is` : `${count} ${what}s are`} still downloading from iCloud, or couldn't be read.`;
}
