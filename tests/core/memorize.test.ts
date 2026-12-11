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
} from '../../src/core/memorize';
import { editSong, newSong, parseSong, serializeSong } from '../../src/core/song';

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
    expect(learnPieces('[C]So beau[G]tiful to[Am]night')).toEqual([
      { chords: ['C'], text: 'So ', word: 0 },
      { chords: ['G'], text: 'beautiful ', word: 1 },
      { chords: ['Am'], text: 'tonight', word: 2 },
    ]);
  });

  it('puts chords between or after the words on their own', () => {
    expect(learnPieces('Hold on [G] [D]')).toEqual([
      { chords: [], text: 'Hold ', word: 0 },
      { chords: [], text: 'on  ', word: 1 },
      { chords: ['G', 'D'], text: '', word: null },
    ]);
    expect(learnPieces('[C]Oh [G] my')).toEqual([
      { chords: ['C'], text: 'Oh  ', word: 0 },
      { chords: ['G'], text: '', word: null },
      { chords: [], text: 'my', word: 1 },
    ]);
  });

  it('counts words the way hideWords does', () => {
    const raw = '  [G]Well, I [C]never';
    const words = learnPieces(raw).filter((p) => p.word !== null);
    expect(words.length).toBe(hideWords(words.map((p) => p.text).join(''), 'all', 1).length);
  });

  it('has nothing for a heading or a blank line', () => {
    expect(learnPieces('[Chorus]')).toEqual([]);
    expect(learnPieces('')).toEqual([]);
  });
});
