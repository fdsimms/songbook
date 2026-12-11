import { describe, expect, it } from 'vitest';
import { idTime, newId } from '../../src/core/id';

describe('idTime', () => {
  it('reads back when an id was made', () => {
    const at = new Date(2026, 11, 11, 12, 30);
    expect(idTime(newId(at))?.getTime()).toBe(at.getTime());
  });

  it('is null for a name that is not an id', () => {
    expect(idTime('rec')).toBeNull();
    expect(idTime('my-recording-from-finder')).toBeNull();
  });
});
