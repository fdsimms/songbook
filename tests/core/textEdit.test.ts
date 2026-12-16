import { describe, expect, it } from 'vitest';
import {
  addCaret,
  changeCase,
  collapse,
  deleteLines,
  duplicateLines,
  joinLines,
  move,
  moveLines,
  native,
  newLine,
  normalize,
  others,
  pieces,
  selectAll,
  selected,
  selectLine,
  selectNext,
  single,
  skipNext,
  splitIntoLines,
  transpose,
  typed,
  typedInto,
  undoSelect,
  wordAt,
  type Range,
  type TextState,
} from '../../src/core/textEdit';

/**
 * Text with its selections marked: `|` a caret, `<...>` a selection with its caret at the end, `>...<` one with
 * its caret at the start. They're taken in order through the text, so the last is the newest unless `order` says
 * otherwise (the index in text order of each, oldest first).
 */
function at(marked: string, order?: number[], words = false): TextState {
  let text = '';
  const ranges: Range[] = [];
  let open: { at: number; back: boolean } | null = null;
  for (const ch of marked) {
    if (ch === '|') ranges.push({ anchor: text.length, head: text.length });
    else if ((ch === '<' || ch === '>') && !open) open = { at: text.length, back: ch === '>' };
    else if ((ch === '>' || ch === '<') && open) {
      ranges.push(open.back ? { anchor: text.length, head: open.at } : { anchor: open.at, head: text.length });
      open = null;
    } else text += ch;
  }
  return { text, ranges: order ? order.map((i) => ranges[i]) : ranges, words };
}

/** The state written back the same way, in text order. */
function show(s: TextState): string {
  const marks: { at: number; mark: string; rank: number }[] = [];
  for (const r of s.ranges) {
    if (r.anchor === r.head) marks.push({ at: r.head, mark: '|', rank: 1 });
    else if (r.anchor < r.head) marks.push({ at: r.anchor, mark: '<', rank: 2 }, { at: r.head, mark: '>', rank: 0 });
    else marks.push({ at: r.head, mark: '>', rank: 2 }, { at: r.anchor, mark: '<', rank: 0 });
  }
  marks.sort((a, b) => a.at - b.at || a.rank - b.rank);
  let out = '';
  let i = 0;
  for (const m of marks) {
    out += s.text.slice(i, m.at) + m.mark;
    i = m.at;
  }
  return out + s.text.slice(i);
}

describe('words', () => {
  it('finds the word a caret is in or just after, an apostrophe inside it included', () => {
    expect(wordAt("I don't know", 4)).toEqual({ anchor: 2, head: 7 });
    expect(wordAt('love you', 4)).toEqual({ anchor: 0, head: 4 });
    expect(wordAt('a  b', 2)).toBeNull();
    expect(wordAt('[G]Leave', 1)).toEqual({ anchor: 1, head: 2 });
  });
});

describe('⌘D', () => {
  it('takes the word at the caret first, then adds each next match as a whole word', () => {
    let s = at('the river| runs to the riverside and the river');
    s = selectNext(s);
    expect(show(s)).toBe('the <river> runs to the riverside and the river');
    expect(s.words).toBe(true);
    s = selectNext(s);
    expect(show(s)).toBe('the <river> runs to the riverside and the <river>');
    expect(native(s)).toEqual({ start: 40, end: 45 });
    expect(selectNext(s)).toEqual(s);
  });

  it('matches inside words when the selection was made by hand, and wraps round to the top', () => {
    const s = selectNext(at('in the <in>side'));
    expect(show(s)).toBe('<in> the <in>side');
    expect(native(s)).toEqual({ start: 0, end: 2 });
  });

  it('selects every match at once', () => {
    expect(show(selectAll(at('la| la la, lalala la')))).toBe('<la> <la> <la>, lalala <la>');
  });

  it('skips a match, and takes back the newest', () => {
    const s = at('<go> go go go');
    expect(show(skipNext(selectNext(s)))).toBe('<go> go <go> go');
    expect(show(undoSelect(selectNext(s)))).toBe('<go> go go go');
    expect(undoSelect(s)).toEqual(s);
  });

  it('collapses to the newest on Escape, and to whatever the field picked when it moves its selection itself', () => {
    const s = at('<a> b <a>', [1, 0]);
    expect(show(collapse(s))).toBe('<a> b a');
    expect(selected(s, 0, 1)).toBe(s);
    expect(show(selected(s, 3, 3))).toBe('a b| a');
    expect(others(s)).toEqual([{ anchor: 4, head: 5 }]);
  });
});

describe('typing at every selection', () => {
  it('replaces each match with what was typed', () => {
    let s = at('<sea> and <sea>');
    s = typed(s, 'sea and o');
    expect(show(s)).toBe('o| and o|');
    s = typed(s, 'o and oc');
    expect(show(s)).toBe('oc| and oc|');
  });

  it('deletes the character before each caret, even beside the same letter', () => {
    const s = at('aa|a\naa|a');
    expect(show(typed(s, 'aaa\naa'))).toBe('a|a\na|a');
  });

  it('puts a line break at every caret', () => {
    expect(show(typed(at('one| two| three'), 'one two\n three'))).toBe('one\n| two\n| three');
  });

  it('pastes at each caret, and an autocorrected word is corrected at each', () => {
    expect(show(typed(at('a| b|'), 'a bxy'))).toBe('axy| bxy|');
    expect(show(typed(at('teh| and teh|'), 'teh and the'))).toBe('the| and the|');
  });

  it('keeps the newest selection last', () => {
    const s = typed(at('|a |b', [1, 0]), 'xa b');
    expect(native(s)).toEqual({ start: 1, end: 1 });
    expect(show(s)).toBe('x|a x|b');
  });

  it('leaves one selection when a change lands away from them all', () => {
    expect(show(typed(at('ab| cd| ef'), 'ab cd efg'))).toBe('ab cd efg|');
  });
});

describe('lines', () => {
  it('selects whole lines, and the next one on a second press', () => {
    const s = selectLine(at('one\ntw|o\nthree'));
    expect(show(s)).toBe('one\n<two\n>three');
    expect(show(selectLine(s))).toBe('one\n<two\nthree>');
  });

  it('splits a selection into one per line', () => {
    expect(show(splitIntoLines(at('o<ne\ntwo\nth>ree')))).toBe('o<ne>\n<two>\n<th>ree');
  });

  it('adds a caret on the line above or below, as far along as it can', () => {
    expect(show(addCaret(at('a long line\nshort\nanother lin|e'), -1))).toBe('a long line\nshort|\nanother lin|e');
    const s = addCaret(addCaret(at('ab|c\ndef\nghi'), 1), 1);
    expect(show(s)).toBe('ab|c\nde|f\ngh|i');
    expect(native(s)).toEqual({ start: 10, end: 10 });
    expect(addCaret(at('top|'), -1)).toEqual(at('top|'));
  });

  it('moves the lines a selection is on up and down, the selection with them', () => {
    expect(show(moveLines(at('one\ntw|o\nthree'), -1))).toBe('tw|o\none\nthree');
    expect(show(moveLines(at('one\ntw|o\nthree'), 1))).toBe('one\nthree\ntw|o');
    expect(show(moveLines(at('|one\ntwo'), -1))).toBe('|one\ntwo');
    expect(show(moveLines(at('a\n<b\nc\n>d'), 1))).toBe('a\nd\n<b\nc>');
    expect(show(moveLines(at('a|\nb\nc|\nd'), 1))).toBe('b\na|\nd\nc|');
  });

  it('copies lines below themselves, the selections going with the copy', () => {
    expect(show(duplicateLines(at('one\ntw|o\nthree')))).toBe('one\ntwo\ntw|o\nthree');
    expect(show(duplicateLines(at('<a\nb>')))).toBe('a\nb\n<a\nb>');
  });

  it('deletes the lines, each caret going to the line that takes their place', () => {
    expect(show(deleteLines(at('one\ntw|o\nthree')))).toBe('one\nth|ree');
    expect(show(deleteLines(at('one\ntwo|')))).toBe('one|');
    expect(show(deleteLines(at('on|ly')))).toBe('|');
  });

  it('opens a new line below or above', () => {
    expect(show(newLine(at('one|\ntwo|'), 1))).toBe('one\n|\ntwo\n|');
    expect(show(newLine(at('one\ntw|o'), -1))).toBe('one\n|\ntwo');
  });

  it('joins a line with the next, with one space', () => {
    expect(show(joinLines(at('leave the| porch\n   light on')))).toBe('leave the porch| light on');
    expect(show(joinLines(at('<a\nb\n>c')))).toBe('<a b\n>c');
    expect(joinLines(at('last|'))).toEqual(at('last|'));
    expect(show(joinLines(at('ends here |\nnext')))).toBe('ends here |next');
  });
});

describe('text', () => {
  it('changes case of the selection, or of the word at the caret', () => {
    expect(show(changeCase(at('a <chorus> b'), 'upper'))).toBe('a <CHORUS> b');
    expect(show(changeCase(at('VER|SE'), 'lower'))).toBe('ver|se');
    expect(show(changeCase(at('stra|ße'), 'upper'))).toBe('STRA|SSE');
  });

  it('swaps the characters either side of each caret', () => {
    expect(show(transpose(at('teh|\ntihs')))).toBe('the|\ntihs');
    expect(show(transpose(at('ab|cd')))).toBe('acb|d');
    expect(show(transpose(at('|ab')))).toBe('|ab');
  });
});

describe('moving several carets', () => {
  it('moves each by a character, a word or to its line end', () => {
    expect(show(move(at('a|b c|d'), 'right', false))).toBe('ab| cd|');
    expect(show(move(at('a <b> c <d>'), 'left', false))).toBe('a |b c |d');
    expect(show(move(at('one| two\nthree| four'), 'lineEnd', false))).toBe('one two|\nthree four|');
    expect(show(move(at('one two|\nthree four|'), 'wordLeft', true))).toBe('one >two<\nthree >four<');
  });

  it('moves each up and down by its column', () => {
    expect(show(move(at('abc\nd|ef'), 'up', false))).toBe('a|bc\ndef');
  });
});

describe('normalize', () => {
  it('merges overlapping selections and carets touching one, keeping the later one last', () => {
    expect(normalize([{ anchor: 0, head: 3 }, { anchor: 2, head: 5 }], 10)).toEqual([{ anchor: 0, head: 5 }]);
    expect(normalize([{ anchor: 3, head: 3 }, { anchor: 0, head: 3 }], 10)).toEqual([{ anchor: 0, head: 3 }]);
    expect(normalize([{ anchor: 0, head: 2 }, { anchor: 2, head: 4 }], 10)).toHaveLength(2);
    expect(single('abc', 9)).toEqual({ text: 'abc', ranges: [{ anchor: 3, head: 3 }], words: false });
  });
});

describe('typing faster than the field updates', () => {
  it('works the change out from the state the field was typed into', () => {
    const before = at('a| b|');
    const after = typed(before, 'a bx');
    expect(show(after)).toBe('ax| bx|');
    // The field still shows "a bx" (its own edit only) when the next key lands.
    expect(show(typedInto([after, before], 'a bxy').state)).toBe('axy| bxy|');
    expect(typedInto([after, before], 'a bxy').from).toBe(1);
    // Or it caught up first.
    expect(typedInto([after, before], 'ax bxy')).toEqual({ state: typed(after, 'ax bxy'), from: 0 });
  });
});

describe('pieces', () => {
  it('cuts a line where the other selections are, a caret as an empty piece', () => {
    expect(pieces('the river runs', 10, [{ anchor: 14, head: 19 }, { anchor: 24, head: 24 }, { anchor: 2, head: 2 }])).toEqual([
      { text: 'the ', kind: 'plain' },
      { text: 'river', kind: 'selected' },
      { text: ' runs', kind: 'plain' },
      { text: '', kind: 'caret' },
    ]);
    expect(pieces('abc', 0, [{ anchor: 0, head: 9 }])).toEqual([{ text: 'abc', kind: 'selected' }]);
    expect(pieces('', 5, [])).toEqual([{ text: '', kind: 'plain' }]);
  });
});
