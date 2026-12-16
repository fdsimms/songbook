import { freeName } from './clipboard';
import { newId } from './id';
import { editSong } from './song';
import type { LyricsDraft, Song } from './types';

/**
 * Drafts of a song's lyrics: another copy of the whole lyrics to try an idea in, while the song's own
 * lyrics (the main lyrics) stay as they were. Only the Lyrics pane edits a draft. Perform, printing,
 * Learn, the lyrics that follow playback and the MCP read `song.lyrics`, the main lyrics, always.
 *
 * Drafts live in song.json (`Song.drafts`), so they merge with the other device's save by id like
 * other versions of lines do (src/core/merge.ts). Using a draft is an ordinary edit of the main lyrics
 * (Undo takes it back), after the lyrics it replaces are kept in History (`Library.keepBeforeRestore`).
 *
 * Nothing here writes a word: a draft starts as a copy of lyrics the person wrote, and only they change it.
 */

/** The longest name kept; a longer one is cut. */
export const DRAFT_NAME_MAX = 60;

function cleanName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').slice(0, DRAFT_NAME_MAX).trim();
}

export function draftOf(song: Song, id: string | null): LyricsDraft | null {
  return (id && song.drafts?.find((d) => d.id === id)) || null;
}

/** A new draft starting from the main lyrics, last in the list. A blank name is "Draft", numbered past those taken. */
export function newDraft(song: Song, name: string, now: Date, id = newId(now)): { song: Song; id: string } {
  const at = now.toISOString();
  const taken = new Set((song.drafts ?? []).map((d) => d.name));
  const draft: LyricsDraft = { id, name: freeName(cleanName(name) || 'Draft', taken), lyrics: song.lyrics, createdAt: at, updatedAt: at };
  return { song: { ...song, drafts: [...(song.drafts ?? []), draft], updatedAt: at }, id: draft.id };
}

export function renameDraft(song: Song, id: string, name: string, now: Date): Song {
  const named = cleanName(name);
  if (!named || !draftOf(song, id)) return song;
  return withDraft(song, id, (d) => ({ ...d, name: named }), now);
}

export function deleteDraft(song: Song, id: string, now: Date): Song {
  if (!draftOf(song, id)) return song;
  const drafts = (song.drafts ?? []).filter((d) => d.id !== id);
  const { drafts: _drafts, ...rest } = song;
  return { ...rest, ...(drafts.length > 0 ? { drafts } : {}), updatedAt: now.toISOString() };
}

/**
 * The song with the draft's words as its main lyrics and the draft gone: an ordinary edit of the
 * lyrics, so the title follows the first line as it does when typing, and Undo takes it back.
 */
export function adoptDraft(song: Song, id: string, now: Date): Song {
  const draft = draftOf(song, id);
  if (!draft) return song;
  return deleteDraft(editSong(song, { lyrics: draft.lyrics }, now), id, now);
}

/**
 * The song as the Lyrics pane edits it while a draft is open: the draft's words in place of the main
 * lyrics. Null when there's no such draft (deleted on the other device meanwhile).
 */
export function draftView(song: Song, id: string): Song | null {
  const draft = draftOf(song, id);
  return draft ? { ...song, lyrics: draft.lyrics } : null;
}

/**
 * Puts an edit made to `draftView` back into the song: the lyrics it ends with go into the draft, and the
 * main lyrics and the title stay as they were (the title follows the main lyrics' first line, not a
 * draft's). Anything else the edit changed (a line's other versions, how sure a line is) is kept, since
 * those find their line by its words wherever it is.
 */
export function fromDraftView(song: Song, id: string, edited: Song, now: Date): Song {
  if (!draftOf(song, id)) return song;
  const lyrics = edited.lyrics;
  const next = { ...edited, lyrics: song.lyrics, title: song.title };
  return withDraft(next, id, (d) => (d.lyrics === lyrics ? d : { ...d, lyrics, updatedAt: now.toISOString() }), now);
}

function withDraft(song: Song, id: string, fn: (d: LyricsDraft) => LyricsDraft, now: Date): Song {
  let changed = false;
  const drafts = (song.drafts ?? []).map((d) => {
    if (d.id !== id) return d;
    const next = fn(d);
    changed ||= next !== d;
    return next;
  });
  return changed ? { ...song, drafts, updatedAt: now.toISOString() } : song;
}
