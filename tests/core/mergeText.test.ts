import { describe, expect, it } from 'vitest';
import { caretAfter, mergeText, typedOver } from '../../src/core/mergeText';

const BASE = '[Verse]\nThe road is long\nAnd cold\n\n[Chorus]\nHome';

describe('mergeText', () => {
  it('keeps a verse added on one device and a word fixed on the other', () => {
    const phone = `${BASE}\n\n[Verse 2]\nThe porch light on`;
    const mac = BASE.replace('long', 'black');
    const both = `${BASE.replace('long', 'black')}\n\n[Verse 2]\nThe porch light on`;
    expect(mergeText(BASE, phone, mac)).toEqual({ text: both, lost: false });
    expect(mergeText(BASE, mac, phone)).toEqual({ text: both, lost: false });
  });

  it('takes the side that changed when only one did', () => {
    expect(mergeText(BASE, BASE, 'new')).toEqual({ text: 'new', lost: false });
    expect(mergeText(BASE, 'new', BASE)).toEqual({ text: 'new', lost: false });
    expect(mergeText(BASE, 'new', 'new')).toEqual({ text: 'new', lost: false });
  });

  it('keeps a line added at the end and a change to the line above it', () => {
    expect(mergeText('line one', 'line one!', 'line one\nA whole verse')).toEqual({ text: 'line one!\nA whole verse', lost: false });
    expect(mergeText('line one', 'line one\nA whole verse', 'line one!')).toEqual({ text: 'line one!\nA whole verse', lost: false });
  });

  it('keeps what both devices added at one place, the other device first', () => {
    expect(mergeText('a', 'a\nmine', 'a\ntheirs')).toEqual({ text: 'a\ntheirs\nmine', lost: false });
    expect(mergeText('', 'mine', 'theirs')).toEqual({ text: 'theirs\nmine', lost: false });
  });

  it('adds the same lines once', () => {
    expect(mergeText('a\nb', 'a\nnew\nb!', 'a\nnew\nb')).toEqual({ text: 'a\nnew\nb!', lost: false });
    expect(mergeText('a\nb', 'a\nnew\nb', 'a\nnew\nb!')).toEqual({ text: 'a\nnew\nb!', lost: false });
    expect(mergeText('a\nb', 'a!\nnew\nb', 'a\nnew\nb')).toEqual({ text: 'a!\nnew\nb', lost: false });
    // A save that was written and then failed: the file has this device's words from a moment ago.
    expect(mergeText('a', 'a\nnew line\nmore', 'a\nnew li')).toEqual({ text: 'a\nnew line\nmore', lost: false });
    expect(mergeText('', 'new line', 'new li')).toEqual({ text: 'new line', lost: false });
  });

  it('keeps this side of a line both changed, and says the other side was left out', () => {
    expect(mergeText('a\nb\nc', 'a\nmine\nc', 'a\ntheirs\nc')).toEqual({ text: 'a\nmine\nc', lost: true });
  });

  it('keeps the other changes around a line both changed', () => {
    expect(mergeText('a\nb\nc\nd', 'a\nmine\nc\nd\nend', 'top\na\ntheirs\nc\nd')).toEqual({ text: 'top\na\nmine\nc\nd\nend', lost: true });
  });

  it('says nothing was left out when the other side only took the line away', () => {
    expect(mergeText('a\nb\nc', 'a\nmine\nc', 'a\nc')).toEqual({ text: 'a\nmine\nc', lost: false });
  });

  it('takes a line out when one side did and the other left it alone', () => {
    expect(mergeText('a\nb\nc', 'a\nc', 'a\nb\nc!')).toEqual({ text: 'a\nc!', lost: false });
  });

  it('never loses or doubles a line that only one side changed', () => {
    // Every pair of single edits (change, add, take out) at every place in a short song.
    const lines = ['one', 'two', 'three', 'four'];
    const edits = (who: string) =>
      lines.flatMap((_, i) => [
        { at: i, kind: 'change', text: lines.map((l, j) => (j === i ? `${l} ${who}` : l)) },
        { at: i, kind: 'add', text: [...lines.slice(0, i), who, ...lines.slice(i)] },
        { at: i, kind: 'cut', text: lines.filter((_l, j) => j !== i) },
      ]);
    for (const o of edits('ours')) {
      for (const t of edits('theirs')) {
        if (o.at === t.at && o.kind !== 'add' && t.kind !== 'add') continue;
        const { text, lost } = mergeText(lines.join('\n'), o.text.join('\n'), t.text.join('\n'));
        const got = text.split('\n');
        const says = `${o.kind} ${o.at} here, ${t.kind} ${t.at} there: ${text}`;
        expect(lost, says).toBe(false);
        expect(new Set(got).size, says).toBe(got.length);
        const want = lines
          .map((l, i) => {
            const mine = o.at === i ? o.kind : '';
            const other = t.at === i ? t.kind : '';
            if (mine === 'cut' || other === 'cut') return null;
            return mine === 'change' ? `${l} ours` : other === 'change' ? `${l} theirs` : l;
          })
          .filter((l) => l !== null);
        expect(got.filter((l) => l !== 'ours' && l !== 'theirs'), says).toEqual(want);
        expect(got.includes('ours'), says).toBe(o.kind === 'add');
        expect(got.includes('theirs'), says).toBe(t.kind === 'add');
      }
    }
  });
});

describe('caretAfter', () => {
  it('stays in the line being typed when a verse arrives below it', () => {
    expect(caretAfter('one\ntwo', 'one\ntwo\nthree', 7)).toBe(7);
  });

  it('moves down with its line when one arrives above', () => {
    expect(caretAfter('one\ntwo', 'zero\none\ntwo', 5)).toBe(10);
  });

  it('stays by the lines around it when its own was replaced', () => {
    expect(caretAfter('one\ntwo\nthree', 'zero\none\nTWO!\nthree', 6)).toBe(11);
    expect(caretAfter('one', '', 3)).toBe(0);
  });
});

describe('typedOver', () => {
  it('is what was typed when the field already showed the merged words', () => {
    expect(typedOver('one', 'one\ntwo', 'one!\ntwo')).toEqual({ text: 'one!\ntwo', caret: null });
  });

  it('keeps the lines that arrived when the field had not shown them yet', () => {
    expect(typedOver('one', 'one\ntwo', 'one!')).toEqual({ text: 'one!\ntwo', caret: 4 });
    expect(typedOver('one', 'one\ntwo\nthree', 'on')).toEqual({ text: 'on\ntwo\nthree', caret: 2 });
    // Typed in the last line, with a line arriving above it.
    expect(typedOver('one\ntwo', 'zero\none\ntwo', 'one\ntwos')).toEqual({ text: 'zero\none\ntwos', caret: 13 });
  });
});
