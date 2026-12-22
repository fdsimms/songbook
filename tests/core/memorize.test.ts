import { describe, expect, it } from 'vitest';
import { mergeSong } from '../../src/core/merge';
import {
  answerDrill,
  drillLines,
  drillScore,
  hideWords,
  learnPieces,
  lineWords,
  linesToGoOver,
  pruneRecall,
  readiness,
  recallId,
  recordRecall,
  startDrill,
  stillMissed,
  transposeSong,
} from '../../src/core/memorize';
import { addAlternate, alternatesFor, orphanAlternates } from '../../src/core/alternates';
import { editSong, newSong, parseSong, serializeSong } from '../../src/core/song';
import { adoptDraft, draftOf, newDraft } from '../../src/core/drafts';

const NOW = new Date(2026, 11, 11, 12);
const LATER = new Date(2026, 11, 11, 13);
const LYRICS = '[Verse]\n[G]Leave the porch light on\nI am coming home\n\n[Chorus]\n[C]Home, [G]home again';

function song() {
  return editSong(newSong('A', NOW), { lyrics: LYRICS }, NOW);
}

describe('hideWords', () => {
  it('shows every word, or none, or first letters', () => {
    expect(hideWords('Leave the light on,', 'none', 1).every((w) => !w.hidden)).toBe(true);
    expect(hideWords('Leave the light on,', 'all', 1).map((w) => w.hint)).toEqual(['_____', '___', '_____', '__']);
    expect(hideWords('Leave the "light" on,', 'initials', 1).map((w) => w.hint)).toEqual(['L____', 't__', '"l____"', 'o_,']);
    expect(hideWords('I am', 'initials', 1)[0].hint).toBe('I');
  });

  it('hides about half with some, never the first word, and another half with another seed', () => {
    const line = 'one two three four five six seven eight nine ten eleven twelve';
    const a = hideWords(line, 'some', 1);
    expect(a[0].hidden).toBe(false);
    const hidden = a.filter((w) => w.hidden).length;
    expect(hidden).toBeGreaterThan(2);
    expect(hidden).toBeLessThan(10);
    expect(hideWords(line, 'some', 1)).toEqual(a);
    expect(hideWords(line, 'some', 2).map((w) => w.hidden)).not.toEqual(a.map((w) => w.hidden));
  });
});

describe('drillLines', () => {
  it('lists sung lines with the line before as the cue, starting fresh at each section', () => {
    const lines = drillLines(LYRICS, 'words');
    expect(lines.map((l) => [l.index, l.section, l.cue && lineWords(l.cue)])).toEqual([
      [1, 'Verse', null],
      [2, 'Verse', 'Leave the porch light on'],
      [5, 'Chorus', null],
    ]);
    expect(drillLines(LYRICS, 'chords').map((l) => l.index)).toEqual([1, 5]);
  });
});

describe('a run through the lines', () => {
  it('asks a missed line again a few lines on, and scores the first tries', () => {
    let d = startDrill(5);
    d = answerDrill(d, false); // line 0 missed: back in after two more
    expect(d.queue).toEqual([1, 2, 0, 3, 4]);
    d = answerDrill(d, true);
    d = answerDrill(d, true);
    d = answerDrill(d, true); // line 0 got the second time
    d = answerDrill(d, false); // line 3 missed
    d = answerDrill(d, true);
    d = answerDrill(d, false); // line 3 missed again
    d = answerDrill(d, false); // and a third time: not asked again
    expect(d.queue).toEqual([]);
    expect(drillScore(d)).toEqual({ firstTry: 3, asked: 5 });
    expect(stillMissed(d)).toEqual([3]);
  });

  it('can go over just some lines', () => {
    expect(startDrill(5, [1, 3]).queue).toEqual([1, 3]);
  });
});

describe('what is known', () => {
  it('keeps a run of right answers per line and what was tested, and says what to go over', () => {
    let s = song();
    const [first, second] = drillLines(s.lyrics, 'words');
    s = recordRecall(s, first.raw, 'words', true, NOW);
    s = recordRecall(s, first.raw, 'words', true, NOW);
    s = recordRecall(s, second.raw, 'words', false, NOW);
    expect(s.recall!.find((r) => r.id === recallId(first.raw, 'words'))!.streak).toBe(2);
    expect(readiness(s, 'words')).toEqual({ known: 1, total: 3 });
    expect(readiness(s, 'chords')).toEqual({ known: 0, total: 2 });
    expect(linesToGoOver(s, 'words')).toEqual([1, 2]);
    expect(parseSong(serializeSong(s))).toEqual(s);
  });

  it('forgets lines no longer in the lyrics', () => {
    let s = recordRecall(song(), 'I am coming home', 'words', true, NOW);
    s = recordRecall(s, 'Gone line', 'words', true, NOW);
    s = pruneRecall(s, LATER);
    expect(s.recall).toHaveLength(1);
    expect(pruneRecall(s, LATER)).toBe(s);
  });

  it('keeps the latest answer when two devices practiced', () => {
    const b = song();
    const ours = recordRecall(b, 'I am coming home', 'words', true, NOW);
    const theirs = recordRecall(b, 'I am coming home', 'words', false, LATER);
    expect(mergeSong(b, ours, theirs).recall![0].streak).toBe(0);
    expect(mergeSong(b, theirs, ours).recall![0].streak).toBe(0);
  });
});

describe('learnPieces', () => {
  it('keeps a word whole when a chord falls in its middle', () => {
    expect(learnPieces('[C]So beau[G]tiful to[Am]night', false)).toEqual([
      { chords: ['C'], text: 'So ', word: 0 },
      { chords: ['G'], text: 'beautiful ', word: 1 },
      { chords: ['Am'], text: 'tonight', word: 2 },
    ]);
  });

  it('puts chords between or after the words on their own', () => {
    expect(learnPieces('Hold on [G] [D]', false)).toEqual([
      { chords: [], text: 'Hold ', word: 0 },
      { chords: [], text: 'on  ', word: 1 },
      { chords: ['G', 'D'], text: '', word: null },
    ]);
    expect(learnPieces('[C]Oh [G] my', false)).toEqual([
      { chords: ['C'], text: 'Oh  ', word: 0 },
      { chords: ['G'], text: '', word: null },
      { chords: [], text: 'my', word: 1 },
    ]);
  });

  it('counts words the way hideWords does', () => {
    const raw = '  [G]Well, I [C]never';
    const words = learnPieces(raw, false).filter((p) => p.word !== null);
    expect(words.length).toBe(hideWords(words.map((p) => p.text).join(''), 'all', 1).length);
  });

  it('has nothing for a heading or a blank line', () => {
    expect(learnPieces('[Chorus]', false)).toEqual([]);
    expect(learnPieces('', false)).toEqual([]);
  });
});

describe('lines with nothing to ask for', () => {
  it("leaves a line of chords alone out of the words, and keeps it for the chords", () => {
    const lyrics = '[Intro]\n[G] [C] [D]\n[Verse]\n[G]Leave the porch light on\nI am coming home';
    expect(drillLines(lyrics, 'words').map((l) => l.index)).toEqual([3, 4]);
    expect(drillLines(lyrics, 'chords').map((l) => l.index)).toEqual([1, 3]);
    expect(drillLines(lyrics, 'both').map((l) => l.index)).toEqual([1, 3, 4]);
    expect(readiness(editSong(newSong('A', NOW), { lyrics }, NOW), 'words').total).toBe(2);
  });
});

describe('transposeSong', () => {
  function learned() {
    let s = editSong(song(), { key: 'G' }, NOW);
    s = addAlternate(s, '[G]Leave the porch light on', '[G]Keep the kitchen [D]light on', NOW);
    s = recordRecall(s, '[G]Leave the porch light on', 'words', true, NOW);
    s = recordRecall(s, '[C]Home, [G]home again', 'chords', true, NOW);
    s = recordRecall(s, 'I am coming home', 'words', true, NOW);
    return s;
  }

  it('moves the chords, the key and the time', () => {
    const s = transposeSong(learned(), 2, LATER);
    expect(s.lyrics).toBe('[Verse]\n[A]Leave the porch light on\nI am coming home\n\n[Chorus]\n[D]Home, [A]home again');
    expect(s.key).toBe('A');
    expect(s.updatedAt).toBe(LATER.toISOString());
  });

  it("takes a line's other versions along, in the new key", () => {
    const s = transposeSong(learned(), 2, LATER);
    expect(orphanAlternates(s)).toEqual([]);
    expect(alternatesFor(s, '[A]Leave the porch light on')?.options).toEqual(['[A]Keep the kitchen [E]light on']);
  });

  it("keeps what's been learned", () => {
    const before = learned();
    const s = transposeSong(before, 2, LATER);
    expect(readiness(s, 'words')).toEqual(readiness(before, 'words'));
    expect(readiness(s, 'chords')).toEqual(readiness(before, 'chords'));
    expect(readiness(s, 'words').known).toBe(2);
    // Nothing is left behind under the old lines for pruning to forget.
    expect(pruneRecall(s, LATER)).toBe(s);
    expect(s.recall!.map((r) => r.id).sort()).toEqual([recallId('[A]Leave the porch light on', 'words'), recallId('[D]Home, [A]home again', 'chords'), recallId('I am coming home', 'words')].sort());
  });

  it('moves the drafts of the lyrics too, so using one later keeps the new key', () => {
    const { song: withDraft, id } = newDraft(learned(), 'Slower', NOW);
    const s = transposeSong(withDraft, 2, LATER);
    expect(draftOf(s, id)?.lyrics).toBe(s.lyrics);
    expect(draftOf(s, id)?.updatedAt).toBe(LATER.toISOString());
    expect(adoptDraft(s, id, LATER).lyrics).toContain('[A]Leave the porch light on');
    // A song whose only chords are in a draft still moves them.
    const { song: plain, id: other } = newDraft(editSong(newSong('B', NOW), { lyrics: 'No chords yet' }, NOW), '', NOW);
    const drafted = { ...plain, drafts: plain.drafts!.map((d) => ({ ...d, lyrics: '[G]Trying an idea' })) };
    expect(draftOf(transposeSong(drafted, 2, LATER), other)?.lyrics).toBe('[A]Trying an idea');
  });

  it("keeps a line's other versions on their line with no key set", () => {
    // Alone, this line's chords read as F's, spelling them F#; in the song they're C's, moved to Gb.
    const line = '[C]Leave the porch [F]light on';
    const before = addAlternate(editSong(newSong('A', NOW), { lyrics: `${line}\n[Am]I am coming [G]home` }, NOW), line, '[F]Keep the light on', NOW);
    const s = transposeSong(newDraft(before, 'Slower', NOW).song, 1, LATER);
    expect(s.lyrics).toBe('[Db]Leave the porch [Gb]light on\n[Bbm]I am coming [Ab]home');
    expect(orphanAlternates(s)).toEqual([]);
    expect(alternatesFor(s, '[Db]Leave the porch [Gb]light on')?.options).toEqual(['[Gb]Keep the light on']);
    expect(s.drafts![0].lyrics).toBe(s.lyrics);
  });

  it('comes back the same after going up and down again, and is the same song with nothing to move', () => {
    const before = learned();
    const back = transposeSong(transposeSong(before, 1, LATER), -1, LATER);
    expect({ ...back, updatedAt: before.updatedAt }).toEqual(before);
    const plain = editSong(newSong('A', NOW), { lyrics: '[Verse]\nNo chords here' }, NOW);
    expect(transposeSong(plain, 2, LATER)).toBe(plain);
  });
});
