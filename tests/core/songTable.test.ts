import { describe, expect, it } from 'vitest';
import { TITLE_MIN, tableColumns } from '../../src/core/songTable';

describe('tableColumns', () => {
  it('shows every column in a wide window', () => {
    expect(tableColumns(1000)).toEqual({ stage: true, counts: true });
  });

  it('drops Takes and Tracks first, then Stage, as the window narrows', () => {
    expect(tableColumns(640)).toEqual({ stage: true, counts: false });
    expect(tableColumns(520)).toEqual({ stage: false, counts: false });
  });

  it('keeps the title its room whenever a narrower set of columns allows it', () => {
    for (let w = 300; w <= 1200; w += 10) {
      const c = tableColumns(w);
      const used = 64 + (c.stage ? 124 : 0) + (c.counts ? 136 : 0) + 162;
      if (c.stage || c.counts) expect(w - used).toBeGreaterThanOrEqual(TITLE_MIN);
    }
  });

  it('shows them all before the table is measured', () => {
    expect(tableColumns(0)).toEqual({ stage: true, counts: true });
  });
});
