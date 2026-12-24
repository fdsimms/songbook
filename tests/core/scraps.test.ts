import { describe, expect, it } from 'vitest';
import { ALL_SCRAPS, allTags, editScrap, filterChoices, filterShowing, findScraps, insertScrap, markUsed, mergeScrap, newScrap, parseScrap, parseTags, refilledFields, scrapAudioFile, scrapColor, scrapFields, scrapTakeName, serializeScrap, songFromScrap, typedChanges } from '../../src/core/scraps';
import { songColorOf } from '../../src/core/songColor';
import { randomSongName } from '../../src/core/songNames';

const NOW = new Date(2026, 11, 11, 12);
const LATER = new Date(2026, 11, 11, 13);
const LATEST = new Date(2026, 11, 11, 14);

describe('newScrap', () => {
  it('trims the words and cleans the tags', () => {
    const s = newScrap('  Leave the light on  ', ['Title', ' title', '#Sad', ''], NOW);
    expect(s.text).toBe('Leave the light on');
    expect(s.tags).toEqual(['title', 'sad']);
    expect(s.audio).toBeNull();
    expect(s.duration).toBe(0);
    expect(s.usedIn).toEqual([]);
    expect(s.createdAt).toBe(NOW.toISOString());
  });

  it('keeps a recording', () => {
    const s = newScrap('', [], NOW, { file: 'x.m4a', duration: 12.5 });
    expect(s.audio).toBe('x.m4a');
    expect(s.duration).toBe(12.5);
  });
});

describe('scrapAudioFile', () => {
  it('names the file after the scrap, with the recording’s extension', () => {
    expect(scrapAudioFile('abc', 'caf')).toBe('abc.caf');
    expect(scrapAudioFile('abc', '.m4a')).toBe('abc.m4a');
    expect(scrapAudioFile('abc', '')).toBe('abc.m4a');
  });
});

describe('parseTags', () => {
  it('splits on commas and spaces, lowercases and drops repeats and #', () => {
    expect(parseTags('Title, sad  chorus #sad')).toEqual(['title', 'sad', 'chorus']);
    expect(parseTags('   ')).toEqual([]);
  });
});

describe('editScrap', () => {
  it('changes only what is given and stamps the time', () => {
    const s = newScrap('a', ['x'], NOW);
    const e = editScrap(s, { tags: ['Y', 'y'] }, LATER);
    expect(e.text).toBe('a');
    expect(e.tags).toEqual(['y']);
    expect(e.updatedAt).toBe(LATER.toISOString());
    expect(e.createdAt).toBe(NOW.toISOString());
  });
});

describe('markUsed', () => {
  it('puts the latest use first, once per song, with the title it had then', () => {
    let s = newScrap('a', [], NOW);
    s = markUsed(s, { id: 'one', title: 'Porch Light' }, NOW);
    s = markUsed(s, { id: 'two', title: 'Rivers' }, LATER);
    s = markUsed(s, { id: 'one', title: 'Porch Light (new)' }, LATEST);
    expect(s.usedIn.map((u) => [u.songId, u.title])).toEqual([
      ['one', 'Porch Light (new)'],
      ['two', 'Rivers'],
    ]);
    expect(s.usedIn[0].at).toBe(LATEST.toISOString());
  });
});

describe('allTags', () => {
  it('lists the most used first, then alphabetically', () => {
    const scraps = [newScrap('a', ['sad', 'title'], NOW), newScrap('b', ['title'], NOW), newScrap('c', ['chorus'], NOW)];
    expect(allTags(scraps)).toEqual(['title', 'chorus', 'sad']);
  });
});

describe('findScraps', () => {
  it('splits lyrics from music: a recording or chords, with or without words', () => {
    const now = new Date(2026, 11, 22, 12);
    const words = newScrap('a line', [], now);
    const hum = newScrap('', [], now, { file: 'h.m4a', duration: 3 });
    const sung = newScrap('sung', [], now, { file: 's.m4a', duration: 3 });
    const chords = { ...newScrap('riff', [], now), chords: [{ name: 'Em', frets: [0, 2, 2, 0, 0, 0] }] };
    const all = [words, hum, sung, chords];
    const ids = (list: typeof all) => list.map((s) => s.id).sort();
    expect(ids(findScraps(all, '', null, 'lyrics'))).toEqual(ids([words]));
    expect(ids(findScraps(all, '', null, 'music'))).toEqual(ids([hum, sung, chords]));
    expect(ids(findScraps(all, '', null, 'lyrics', chords.id))).toEqual(ids([words, chords]));
  });

  const a = newScrap('Leave the porch light on', ['title'], NOW);
  const b = newScrap("I'll be late but I'll be home", ['line', 'chorus'], LATER);
  const c = newScrap('', ['hum'], LATEST, { file: 'c.m4a', duration: 3 });

  it('shows everything newest first with no query or tag', () => {
    expect(findScraps([a, b, c], '', null, 'all').map((s) => s.id)).toEqual([c.id, b.id, a.id]);
  });

  it('needs every word, in the words or the tags, ignoring case and apostrophes', () => {
    expect(findScraps([a, b, c], 'ILL home', null, 'all')).toEqual([b]);
    expect(findScraps([a, b, c], 'chorus late', null, 'all')).toEqual([b]);
    expect(findScraps([a, b, c], 'porch home', null, 'all')).toEqual([]);
  });

  it('narrows to a tag', () => {
    expect(findScraps([a, b, c], '', 'hum', 'all')).toEqual([c]);
    expect(findScraps([a, b, c], 'porch', 'line', 'all')).toEqual([]);
  });
});

describe('filterChoices', () => {
  const on = (filter: Parameters<typeof filterChoices>[0]) => filterChoices(filter, ['hum', 'line']).filter((c) => c.on).map((c) => c.title);
  const tapped = (filter: Parameters<typeof filterChoices>[0], title: string) => filterChoices(filter, ['hum', 'line']).find((c) => c.title === title)!.next;

  it('lists the kinds, then every tag, with All on when nothing is left out', () => {
    expect(filterChoices(ALL_SCRAPS, ['hum', 'line']).map((c) => c.title)).toEqual(['All', 'Lyrics', 'Music', '#hum', '#line']);
    expect(on(ALL_SCRAPS)).toEqual(['All']);
  });

  it('narrows by a kind and a tag at once, and All puts everything back', () => {
    const music = tapped(ALL_SCRAPS, 'Music');
    const both = tapped(music, '#hum');
    expect(on(both)).toEqual(['Music', '#hum']);
    expect(tapped(both, '#line')).toEqual({ kind: 'music', tag: 'line' });
    expect(tapped(both, 'Lyrics')).toEqual({ kind: 'lyrics', tag: 'hum' });
    expect(tapped(both, 'All')).toEqual(ALL_SCRAPS);
  });

  it('turns off the one that is on when it is tapped again', () => {
    expect(tapped({ kind: 'music', tag: 'hum' }, 'Music')).toEqual({ kind: 'all', tag: 'hum' });
    expect(tapped({ kind: 'music', tag: 'hum' }, '#hum')).toEqual({ kind: 'music', tag: null });
  });
});

describe('filterShowing', () => {
  it('takes off only what would leave a new scrap out', () => {
    const line = newScrap('a line', ['line'], NOW);
    expect(filterShowing({ kind: 'music', tag: 'line' }, line)).toEqual({ kind: 'all', tag: 'line' });
    expect(filterShowing({ kind: 'lyrics', tag: 'hum' }, line)).toEqual({ kind: 'lyrics', tag: null });
    const same = { kind: 'lyrics' as const, tag: 'line' };
    expect(filterShowing(same, line)).toBe(same);
  });
});

describe('insertScrap', () => {
  it('puts the words on a line of their own in the middle of a line', () => {
    expect(insertScrap('abcdef', 3, 'NEW')).toEqual({ lyrics: 'abc\nNEW\ndef', cursor: 7 });
  });

  it('adds no extra breaks at the start or end of a line', () => {
    expect(insertScrap('one\n\ntwo', 4, 'NEW')).toEqual({ lyrics: 'one\nNEW\ntwo', cursor: 7 });
    expect(insertScrap('', 0, ' NEW ')).toEqual({ lyrics: 'NEW', cursor: 3 });
    expect(insertScrap('one', 3, 'NEW')).toEqual({ lyrics: 'one\nNEW', cursor: 7 });
    expect(insertScrap('one', 0, 'NEW')).toEqual({ lyrics: 'NEW\none', cursor: 3 });
  });

  it('keeps the cursor inside the lyrics and ignores blank words', () => {
    expect(insertScrap('one', 99, 'NEW')).toEqual({ lyrics: 'one\nNEW', cursor: 7 });
    expect(insertScrap('one', 1, '   ')).toEqual({ lyrics: 'one', cursor: 1 });
  });
});

describe('parseScrap', () => {
  it('reads back what was written', () => {
    const s = markUsed(newScrap('a', ['x'], NOW, { file: 'a.m4a', duration: 2 }), { id: 's', title: 'Song' }, LATER);
    expect(parseScrap(serializeScrap(s))).toEqual(s);
  });

  it('fills in what an older or hand-edited file leaves out', () => {
    const s = parseScrap('{"id":"q","text":"hi","tags":["A",3],"usedIn":[{"songId":"s"},null]}');
    expect(s).toMatchObject({ id: 'q', text: 'hi', tags: ['a'], audio: null, duration: 0 });
    expect(s.usedIn).toEqual([{ songId: 's', title: '', at: s.createdAt }]);
  });

  it('refuses a file with no id', () => {
    expect(() => parseScrap('{"text":"hi"}')).toThrow();
  });
});

describe('scrapTakeName', () => {
  it('uses the first line of the words, kept short', () => {
    expect(scrapTakeName(newScrap('Bridge hum\nslower', [], NOW))).toBe('Bridge hum');
    expect(scrapTakeName(newScrap('x'.repeat(60), [], NOW))).toBe(`${'x'.repeat(39)}…`);
    expect(scrapTakeName(newScrap('', [], NOW))).toBe('Scrap recording');
  });
});

describe("a scrap's own level", () => {
  it('is kept through a save, and left off when it is not turned up', () => {
    const scrap = { ...newScrap('', [], new Date(2026, 11, 11, 12), { file: 'a.m4a', duration: 3 }), db: 9.5 };
    expect(parseScrap(serializeScrap(scrap)).db).toBe(9.5);
    expect('db' in parseScrap(serializeScrap({ ...scrap, db: undefined }))).toBe(false);
  });
});

describe('songFromScrap', () => {
  const NOW_ = new Date(2026, 11, 17, 9);
  it("starts a song with a written scrap's words as its lyrics, named from their first line", () => {
    const song = songFromScrap(newScrap('Leave the porch light on\nfor me', [], NOW_), randomSongName(), NOW_);
    expect(song.lyrics).toBe('Leave the porch light on\nfor me');
    expect(song.title).toBe('Leave the porch light on');
  });

  it("leaves a recorded scrap's words out of the lyrics, naming the song from them", () => {
    const named = songFromScrap(newScrap('Chorus hum', [], NOW_, { file: 'x.m4a', duration: 12 }), 'Blue Paper Moon', NOW_);
    expect(named.lyrics).toBe('');
    expect(named.title).toBe('Chorus hum');
    const bare = songFromScrap(newScrap('', [], NOW_, { file: 'x.m4a', duration: 12 }), 'Blue Paper Moon', NOW_);
    expect(bare.title).toBe('Blue Paper Moon');
    expect(bare.takes).toEqual([]);
  });

  it("keeps the scrap's color, which its own id wouldn't give it", () => {
    for (const day of [1, 2, 3, 4, 5]) {
      const scrap = newScrap('Chorus hum', [], new Date(2026, 11, day, 9));
      expect(songColorOf(songFromScrap(scrap, 'Blue Paper Moon', NOW_)).key).toBe(scrapColor(scrap));
    }
  });
});

describe('a scrap open in the list while another device changes it', () => {
  const at = (h: number) => new Date(2026, 11, 22, h);
  const scrap = newScrap('The last warm day', ['sad'], at(9));
  const mac = editScrap(scrap, { text: 'Edited on the Mac' }, at(10));

  it('has nothing to save when nobody typed, so the edit stays', () => {
    expect(typedChanges(scrap, scrapFields(scrap))).toEqual({});
    expect(typedChanges(scrap, { text: 'The last warm day ', tagsText: 'sad, ' })).toEqual({});
    expect(refilledFields(scrap, mac, scrapFields(scrap))).toEqual({ text: 'Edited on the Mac', tagsText: 'sad' });
  });

  it('keeps the field that was typed in, and refills the other', () => {
    const typed = { text: scrap.text, tagsText: 'sad, title' };
    expect(typedChanges(scrap, typed)).toEqual({ tags: ['sad', 'title'] });
    expect(refilledFields(scrap, mac, typed)).toEqual({ text: 'Edited on the Mac', tagsText: 'sad, title' });
  });

  it('leaves the space just typed after a save of the same words', () => {
    const saved = editScrap(scrap, { text: 'The last' }, at(10));
    expect(refilledFields(scrap, saved, { text: 'The last ', tagsText: 'sad' }).text).toBe('The last ');
    expect(refilledFields(saved, saved, { text: 'The last ', tagsText: 'sad' }).text).toBe('The last ');
  });

  it('merges a field at a time, a tag at a time, and every use', () => {
    const base = markUsed(scrap, { id: 'a', title: 'A' }, at(9));
    const ours = markUsed(editScrap(base, { tags: ['sad', 'title'] }, at(11)), { id: 'b', title: 'B' }, at(11));
    const theirs = markUsed(editScrap(base, { text: 'Mac words', tags: ['sad', 'verse'] }, at(12)), { id: 'c', title: 'C' }, at(12));
    const merged = mergeScrap(base, ours, theirs);
    expect(merged).toMatchObject({ text: 'Mac words', tags: ['sad', 'title', 'verse'], updatedAt: at(12).toISOString() });
    expect(merged.usedIn.map((u) => u.songId)).toEqual(['c', 'b', 'a']);
    // A song merged into another: its use is swapped, not kept twice.
    expect(mergeScrap(base, { ...base, usedIn: [{ songId: 'z', title: 'Z', at: at(9).toISOString() }] }, base).usedIn.map((u) => u.songId)).toEqual(['z']);
  });
});
