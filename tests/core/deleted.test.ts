import { describe, expect, it } from 'vitest';
import { deleteForGood, unreadDeleted, whereDeletedGo } from '../../src/core/deleted';

describe('what deleting says', () => {
  it('names where it goes', () => {
    expect(whereDeletedGo(1)).toBe('It moves to Recently Deleted in Settings, where you can bring it back.');
    expect(whereDeletedGo(3)).toBe('They move to Recently Deleted in Settings, where you can bring them back.');
  });

  it('asks about what is in the list', () => {
    expect(deleteForGood(2, 0)).toEqual({ title: 'Delete these songs for good?', body: 'Their lyrics and recordings will be gone from every device. This can’t be undone.' });
    expect(deleteForGood(0, 1).title).toBe('Delete this scrap for good?');
    expect(deleteForGood(1, 0).body).toMatch(/^Its lyrics and recordings/);
    expect(deleteForGood(1, 2)).toEqual({ title: 'Delete these songs and scraps for good?', body: 'Their words and recordings will be gone from every device. This can’t be undone.' });
    expect(unreadDeleted(1, 'song')).toBe("1 song is still downloading from iCloud, or couldn't be read.");
    expect(unreadDeleted(2, 'scrap')).toBe("2 scraps are still downloading from iCloud, or couldn't be read.");
  });
});
