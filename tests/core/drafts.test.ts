import { describe, expect, it } from 'vitest';
import { adoptDraft, deleteDraft, draftOf, draftView, fromDraftView, newDraft, renameDraft } from '../../src/core/drafts';
import { mergeConflict, mergeSong } from '../../src/core/merge';
import { mergeSongs } from '../../src/core/mergeSongs';
import { editSong, newSong, parseSong, serializeSong } from '../../src/core/song';
import type { Song } from '../../src/core/types';

const NOW = new Date(2026, 11, 16, 12);
const LATER = new Date(2026, 11, 16, 13);

function song(): Song {
  return editSong(newSong('', NOW), { lyrics: '[Verse]\nLeave the porch light on\nI will be late' }, NOW);
}

describe('drafts', () => {
  it('starts as a copy of the main lyrics, named, and numbered when the name is taken', () => {
    const { song: s1, id } = newDraft(song(), '  Darker   second verse ', LATER);
    expect(draftOf(s1, id)).toMatchObject({ name: 'Darker second verse', lyrics: s1.lyrics, createdAt: LATER.toISOString() });
    const { song: s2, id: blank } = newDraft(s1, ' ', LATER);
    const { song: s3, id: again } = newDraft(s2, '', LATER);
    expect([draftOf(s3, blank)?.name, draftOf(s3, again)?.name]).toEqual(['Draft', 'Draft 2']);
  });

  it('edits the draft through its view and leaves the main lyrics and title alone', () => {
    const start = song();
    expect(start.title).toBe('Leave the porch light on');
    const { song: s1, id } = newDraft(start, 'Idea', NOW);
    const view = draftView(s1, id)!;
    const edited = editSong(view, { lyrics: 'Burn the porch light down\nI will be late' }, LATER);
    const s2 = fromDraftView(s1, id, edited, LATER);
    expect(s2.lyrics).toBe(start.lyrics);
    expect(s2.title).toBe('Leave the porch light on');
    expect(draftOf(s2, id)).toMatchObject({ lyrics: 'Burn the porch light down\nI will be late', updatedAt: LATER.toISOString() });
  });

  it('has no view once the draft is gone', () => {
    expect(draftView(song(), 'nope')).toBeNull();
    const s = song();
    expect(fromDraftView(s, 'nope', { ...s, lyrics: 'x' }, LATER)).toBe(s);
  });

  it('is used as the main lyrics, which retitles the song like typing does, and goes away', () => {
    const { song: s1, id } = newDraft(song(), 'Idea', NOW);
    const s2 = fromDraftView(s1, id, editSong(draftView(s1, id)!, { lyrics: 'Burn it down\nI will be late' }, NOW), NOW);
    const used = adoptDraft(s2, id, LATER);
    expect(used.lyrics).toBe('Burn it down\nI will be late');
    expect(used.title).toBe('Burn it down');
    expect(used.drafts).toBeUndefined();
  });

  it('is renamed and deleted, and a blank rename is ignored', () => {
    const { song: s1, id } = newDraft(song(), 'Idea', NOW);
    expect(draftOf(renameDraft(s1, id, 'Better idea', LATER), id)?.name).toBe('Better idea');
    expect(renameDraft(s1, id, '  ', LATER)).toBe(s1);
    expect(deleteDraft(s1, id, LATER).drafts).toBeUndefined();
  });

  it('is read back from the song file', () => {
    const { song: s1 } = newDraft(song(), 'Idea', NOW);
    expect(parseSong(serializeSong(s1)).drafts).toEqual(s1.drafts);
    expect(parseSong(serializeSong(song())).drafts).toBeUndefined();
  });

  it('merges by id with the other device: both new drafts stay, and one deleted on either side goes', () => {
    const { song: base, id: kept } = newDraft(song(), 'Kept', NOW);
    const { song: withGone, id: gone } = newDraft(base, 'Gone', NOW);
    const ours = newDraft(deleteDraft(withGone, gone, LATER), 'Here', LATER).song;
    const theirs = fromDraftView(withGone, kept, editSong(draftView(withGone, kept)!, { lyrics: 'Typed there' }, LATER), LATER);
    const merged = mergeSong(withGone, ours, newDraft(theirs, 'There', LATER).song);
    expect(merged.drafts?.map((d) => d.name).sort()).toEqual(['Here', 'Kept', 'There']);
    expect(draftOf(merged, kept)?.lyrics).toBe('Typed there');
  });

  it('keeps both devices drafts when they saved while out of touch', () => {
    const a = newDraft(song(), 'A', NOW).song;
    const b = newDraft({ ...song(), id: a.id }, 'B', LATER).song;
    expect(mergeConflict(a, b).drafts?.map((d) => d.name).sort()).toEqual(['A', 'B']);
  });

  it('comes along when one song is merged into another', () => {
    const from = newDraft(song(), 'Idea', NOW).song;
    const into = newDraft(newSong('Music', NOW), 'Own', NOW).song;
    expect(mergeSongs(into, from, LATER).drafts?.map((d) => d.name)).toEqual(['Own', 'Idea']);
  });
});
