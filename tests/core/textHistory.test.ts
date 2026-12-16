import { describe, expect, it } from 'vitest';
import { single } from '../../src/core/textEdit';
import { emptyHistory, record, redo, TYPING_RUN_MS, undo } from '../../src/core/textHistory';

const st = (text: string) => single(text, text.length);

describe('undo while typing', () => {
  it('takes back a run of typing as one step, up to a space', () => {
    let h = emptyHistory();
    h = record(h, st(''), st('h'), true, 0);
    h = record(h, st('h'), st('hi'), true, 100);
    h = record(h, st('hi'), st('hi '), true, 200);
    h = record(h, st('hi '), st('hi y'), true, 300);
    expect(h.past).toHaveLength(2);
    const back = undo(h, st('hi y'))!;
    expect(back.state.text).toBe('hi ');
    expect(undo(back.history, back.state)!.state.text).toBe('');
  });

  it('starts a new step after a pause, and for each shortcut', () => {
    let h = emptyHistory();
    h = record(h, st(''), st('a'), true, 0);
    h = record(h, st('a'), st('ab'), true, TYPING_RUN_MS + 1);
    h = record(h, st('ab'), st('ab\nab'), false, TYPING_RUN_MS + 2);
    h = record(h, st('ab\nab'), st('ab\nab\nab'), false, TYPING_RUN_MS + 3);
    expect(h.past).toHaveLength(4);
  });

  it('redoes what was taken back, until something new is done', () => {
    let h = record(emptyHistory(), st('a'), st('ab'), false, 0);
    const back = undo(h, st('ab'))!;
    const again = redo(back.history, back.state, 10)!;
    expect(again.state.text).toBe('ab');
    h = record(back.history, st('a'), st('ax'), false, 20);
    expect(redo(h, st('ax'), 30)).toBeNull();
    expect(undo(emptyHistory(), st(''))).toBeNull();
  });
});
