/**
 * The ids and file names read from the files in the songs folder, checked before one becomes part of a
 * path. A song's id is its folder's name and a take's `file` is a place in that folder, so a file that
 * says `../` or starts with a `/` would have the app read, move or delete something outside it. Such a
 * file is refused as it's read: it counts as one that couldn't be read, and is never saved over.
 *
 * What every version of the app has written passes: ids from `newId` are small letters and digits (the
 * sample song's has dashes too), and files are `audio/<id>.m4a` and the like. A recording put in a song's
 * `audio` folder or in Scraps by hand keeps the name it came with, which can hold spaces, accents and dots
 * ("Wait... what.m4a"), so those are only checked for leaving the folder.
 */

/** A file naming something outside its own folder. A `SyntaxError`, as a damaged file is, so a screen says the same for both. */
export class OutsideFolderError extends SyntaxError {
  constructor() {
    super('The file points to something outside its own folder, so Tinpan left it as it is.');
    this.name = 'OutsideFolderError';
  }
}

/** Whether `id` is one a song, setlist, album, saved sound, drum kit or preset can have. A scrap's is `isPlainName`. */
export function isStoredId(id: string): boolean {
  return /^[A-Za-z0-9_-]+$/.test(id);
}

/** Whether `name` is the name of one file or folder: nothing in it leads anywhere else. */
export function isPlainName(name: string): boolean {
  return name !== '' && name !== '.' && name !== '..' && !name.includes('/');
}

/** Whether `path` stays inside the folder it starts from: plain names with a slash between them. */
export function isInnerPath(path: string): boolean {
  return path.split('/').every(isPlainName);
}

/** `value` when `ok` says it can be part of a path; refused otherwise. */
export function checked(value: string, ok: (value: string) => boolean): string {
  if (!ok(value)) throw new OutsideFolderError();
  return value;
}
