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
    expect(bandFolded(true, 0, 2000, 600)).toBe(false);
  });
  it('holds still while the pane is rubber-banding past either end', () => {
    expect(bandFolded(true, -20, 2000, 600)).toBe(true);
    expect(bandFolded(false, -20, 2000, 600)).toBe(false);
    expect(bandFolded(false, 1430, 2000, 600)).toBe(false);
    expect(bandFolded(true, 1430, 2000, 600)).toBe(true);
    expect(bandFolded(false, 1400, 2000, 600)).toBe(true);
  });
  it('does not fold a pane that would fit once the band is smaller', () => {
    expect(bandFolded(false, 60, 650, 600)).toBe(false);
  });
});
