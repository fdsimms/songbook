import { describe, expect, it } from 'vitest';
import { bandFolded } from '../../src/core/bandCollapse';

describe('bandFolded', () => {
  it('folds once scrolled past the first bit', () => {
    expect(bandFolded(false, 10, 2000, 600)).toBe(false);
    expect(bandFolded(false, 60, 2000, 600)).toBe(true);
  });
  it('stays folded until nearly back at the top', () => {
    expect(bandFolded(true, 30, 2000, 600)).toBe(true);
    expect(bandFolded(true, 10, 2000, 600)).toBe(false);
    expect(bandFolded(true, -20, 2000, 600)).toBe(false);
  });
  it('does not fold a pane that would fit once the band is smaller', () => {
    expect(bandFolded(false, 60, 650, 600)).toBe(false);
  });
});
