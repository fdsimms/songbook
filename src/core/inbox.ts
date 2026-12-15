import { AUDIO_FILE } from './library';

/**
 * Recordings shared to Tinpan from another app (Voice Memos, Files), waiting to be put in a song.
 * The share extension (targets/share) copies each into the App Group's `Inbox` folder as
 * `<id>.<ext>`, with `<id>.json` beside it holding the name it was shared with and when.
 */

export interface InboxItem {
  id: string;
  /** The audio file's name in the inbox. */
  file: string;
  /** The name it was shared with, for the take ("Kitchen idea"), without its extension. */
  name: string;
  sharedAt: string | null;
  /** "M4A", "WAV": the file's kind, from its extension. */
  format: string;
  /** Length in seconds, read from the file by the caller (the engine); null until then, or when it can't be read. */
  duration: number | null;
}

/** Pairs each audio file with its details. A file with no readable details is still listed, by its name. */
export function inboxItems(names: string[], details: Record<string, string | null>): InboxItem[] {
  const items: InboxItem[] = [];
  for (const file of names) {
    if (!AUDIO_FILE.test(file)) continue;
    const id = file.replace(/\.[^.]+$/, '');
    let name = '';
    let sharedAt: string | null = null;
    try {
      const raw = JSON.parse(details[`${id}.json`] ?? 'null') as { name?: unknown; sharedAt?: unknown } | null;
      if (typeof raw?.name === 'string') name = raw.name;
      if (typeof raw?.sharedAt === 'string') sharedAt = raw.sharedAt;
    } catch {
      // Named by the file instead.
    }
    items.push({ id, file, name: takeName(name) || 'Shared recording', sharedAt, format: file.slice(file.lastIndexOf('.') + 1).toUpperCase(), duration: null });
  }
  return items.sort((a, b) => (b.sharedAt ?? '').localeCompare(a.sharedAt ?? ''));
}

/** "Kitchen idea.m4a" is "Kitchen idea"; a blank name stays blank. */
export function takeName(shared: string): string {
  return shared.trim().replace(AUDIO_FILE, '').trim();
}

/** What goes in `<id>.json` beside a file put in the inbox by the app itself (the share extension writes the same two fields). */
export function inboxDetails(name: string, now: Date): string {
  return JSON.stringify({ name, sharedAt: now.toISOString() });
}
