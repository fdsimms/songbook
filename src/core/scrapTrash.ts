import { idTime, newId } from './id';
import type { Files } from './library';
import { parseScrap, scrapAudioFile, type Scrap } from './scraps';

/**
 * Deleted scraps wait in Recently Deleted beside the deleted songs, words and recording both, until they
 * are deleted for good: a hummed idea can't be recorded again.
 *
 * A scrap's two files go there under one name, `<name>.json` and `<name>.m4a`. Deleted songs are folders,
 * and folder names have no dot, so neither is taken for the other, nor by an older Tinpan on another device.
 *
 * The order the two are moved in matters, since either move can fail and another device can look between
 * them. A recording in Scraps with no `.json` beside it is taken for one that was never saved and gets a new
 * one (`Library.listScraps`), so the recording leaves first and comes back last.
 */

/** Where the two folders are. */
export interface ScrapFolders {
  scraps: string;
  trash: string;
}

/** A scrap in Recently Deleted. `name` is its files' name there, which isn't its id when one with that id was there already. */
export type DeletedScrap = Scrap & { name: string };

const nameOf = (file: string): string => file.replace(/\.\w+$/, '');
const extOf = (file: string): string => /\.(\w+)$/.exec(file)?.[1] ?? 'm4a';

/** The files in Recently Deleted that are a scrap's: any with a dot in its name that isn't hidden. */
async function filesIn(files: Files, at: ScrapFolders): Promise<string[]> {
  return (await files.list(at.trash)).filter((n) => n.includes('.') && !n.startsWith('.'));
}

/** Moves a scrap and its recording to Recently Deleted. Either both go or the scrap stays as it was. */
export async function trashScrap(files: Files, at: ScrapFolders, scrap: Scrap): Promise<void> {
  await files.makeDir(at.trash);
  const taken = new Set((await filesIn(files, at)).map(nameOf));
  // Deleted before, on this device or the other, and still there: both are kept.
  const name = taken.has(scrap.id) ? `${scrap.id}-${newId()}` : scrap.id;
  const audio = scrap.audio ? { from: `${at.scraps}/${scrap.audio}`, to: `${at.trash}/${name}.${extOf(scrap.audio)}` } : null;
  const moved = !!audio && (await files.exists(audio.from));
  if (moved) await files.move(audio.from, audio.to);
  const words = `${at.scraps}/${scrap.id}.json`;
  // A recording found in Scraps and not saved yet has none.
  if (!(await files.exists(words))) return;
  try {
    await files.move(words, `${at.trash}/${name}.json`);
  } catch (e) {
    if (moved) await files.move(audio.to, audio.from).catch(() => undefined);
    throw e;
  }
}

/**
 * The scraps in Recently Deleted, newest first. A recording whose words aren't there (still downloading, or
 * it never had any) is listed too, so it can be brought back. `unreadable` is the names of those damaged or
 * still downloading.
 */
export async function trashedScraps(files: Files, at: ScrapFolders): Promise<{ scraps: DeletedScrap[]; unreadable: string[] }> {
  const all = await filesIn(files, at);
  const scraps: DeletedScrap[] = [];
  const unreadable: string[] = [];
  for (const file of all.filter((n) => n.endsWith('.json'))) {
    try {
      const text = await files.readText(`${at.trash}/${file}`);
      if (text === null) throw new Error('missing');
      scraps.push({ ...parseScrap(text), name: nameOf(file) });
    } catch {
      unreadable.push(nameOf(file));
    }
  }
  const named = new Set([...scraps.map((s) => s.name), ...unreadable]);
  for (const file of all.filter((n) => !n.endsWith('.json') && !named.has(nameOf(n)))) {
    const name = nameOf(file);
    const when = (idTime(name) ?? new Date(0)).toISOString();
    scraps.push({ version: 1, id: name, name, text: '', tags: [], audio: file, duration: 0, createdAt: when, updatedAt: when, usedIn: [] });
  }
  return { scraps: scraps.sort((a, b) => b.createdAt.localeCompare(a.createdAt)), unreadable };
}

/**
 * Brings a scrap back to Scraps with its recording. When a scrap with its id is there already, this one
 * comes back as a scrap of its own. Returns the id it came back under.
 */
export async function untrashScrap(files: Files, at: ScrapFolders, name: string): Promise<string> {
  const recording = (await filesIn(files, at)).find((n) => nameOf(n) === name && !n.endsWith('.json')) ?? null;
  const words = `${at.trash}/${name}.json`;
  const text = await files.readText(words);
  await files.makeDir(at.scraps);
  const inScraps = new Set((await files.list(at.scraps)).map(nameOf));
  if (text === null) {
    if (!recording) throw new Error('It isn’t in Recently Deleted anymore.');
    // Beside its words if they're still in Scraps, or on its own, which Scraps lists as a recording.
    const back = `${at.scraps}/${recording}`;
    const id = (await files.exists(back)) ? newId() : name;
    await files.move(`${at.trash}/${recording}`, `${at.scraps}/${scrapAudioFile(id, extOf(recording))}`);
    return id;
  }
  const scrap = parseScrap(text);
  const id = inScraps.has(scrap.id) ? newId() : scrap.id;
  const audio = recording ? scrapAudioFile(id, extOf(recording)) : null;
  const to = `${at.scraps}/${id}.json`;
  if (id === scrap.id && (audio === scrap.audio || !recording)) await files.move(words, to);
  else await files.writeText(to, JSON.stringify({ ...(JSON.parse(text) as object), id, audio }, null, 2));
  try {
    if (recording) await files.move(`${at.trash}/${recording}`, `${at.scraps}/${audio}`);
  } catch (e) {
    // Without its recording it would be only half back.
    if (await files.exists(words)) await files.remove(to).catch(() => undefined);
    else await files.move(to, words).catch(() => undefined);
    throw e;
  }
  if (await files.exists(words)) await files.remove(words);
  return id;
}

/** Deletes for good the scraps given, by name: the ones the person was shown. Returns the ids of the sounds they were kept with (`Scrap.sound`), whose plugin settings are the caller's to delete. */
export async function emptyScraps(files: Files, at: ScrapFolders, names: readonly string[]): Promise<string[]> {
  const gone = new Set(names);
  const sounds = (await trashedScraps(files, at)).scraps.flatMap((s) => (gone.has(s.name) && s.sound?.plugins ? [s.sound.id] : []));
  for (const file of await filesIn(files, at)) if (gone.has(nameOf(file))) await files.remove(`${at.trash}/${file}`);
  return sounds;
}
