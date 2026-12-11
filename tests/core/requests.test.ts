import { describe, expect, it } from 'vitest';
import { isFreshRequest } from '../../src/core/requests';

const NOW = new Date(2026, 11, 11, 12, 0, 0);
const ago = (s: number) => new Date(NOW.getTime() - s * 1000).toISOString();

describe('record requests', () => {
  it('acts on a request made in the last two minutes', () => {
    expect(isFreshRequest(ago(3), NOW)).toBe(true);
    expect(isFreshRequest(ago(119), NOW)).toBe(true);
    expect(isFreshRequest(ago(-2), NOW)).toBe(true);
  });

  it('ignores an old, missing or unreadable request', () => {
    expect(isFreshRequest(ago(121), NOW)).toBe(false);
    expect(isFreshRequest(ago(-60), NOW)).toBe(false);
    expect(isFreshRequest(null, NOW)).toBe(false);
    expect(isFreshRequest('soon', NOW)).toBe(false);
  });
});
