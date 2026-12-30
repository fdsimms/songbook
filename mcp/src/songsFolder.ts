import { stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

/**
 * Where the songs are on this computer: `TINPAN_SONGS`, or the app's folder in iCloud Drive. The app keeps songs straight
 * in its iCloud container's Documents folder, the one Finder shows as "Tinpan" in iCloud Drive (src/state/storage.ts
 * `openStorage`), not in a folder inside it. Throws when it isn't there: a folder that isn't lists as no songs, which
 * reads as an empty library.
 */
export async function songsFolder(): Promise<string> {
  const root = process.env.TINPAN_SONGS ?? join(homedir(), 'Library/Mobile Documents/iCloud~com~fdsimms~tinpan/Documents');
  if (await stat(root).then((s) => s.isDirectory(), () => false)) return root;
  throw new Error(
    `Tinpan's songs folder isn't at ${root}. Turn on iCloud Drive for Tinpan and open the app once so the folder is made, or set TINPAN_SONGS to the folder your songs are in (in Finder: iCloud Drive, Tinpan).`,
  );
}
