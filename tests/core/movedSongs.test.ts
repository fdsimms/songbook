import { describe, expect, it } from 'vitest';
import { movedSongsNote, staysInICloud } from '../../src/core/movedSongs';

const none = { moved: 0, left: 0, failed: 0 };

describe('turning iCloud Drive on or off', () => {
  it('says how many songs moved and which stayed', () => {
    expect(movedSongsNote(true, { ...none, moved: 1 })).toBe('Moved 1 song to iCloud Drive.');
    expect(movedSongsNote(false, { ...none, moved: 3, left: 1 })).toBe('Moved 3 songs to this device. 1 was already there and stayed as it was.');
  });

  it('leaves iCloud Drive on when a song cannot come out of it, and says why', () => {
    const result = { ...none, moved: 2, failed: 1, error: new Error('The disk is full') };
    expect(staysInICloud(false, result)).toBe(true);
    expect(movedSongsNote(false, result)).toBe("Couldn't move everything to this device, so your songs are still in iCloud Drive. The disk is full.");
  });

  it('turns it on whatever stays behind, since that is tried again at the next launch', () => {
    const result = { ...none, moved: 2, failed: 1, error: new Error('The disk is full') };
    expect(staysInICloud(true, result)).toBe(false);
    expect(movedSongsNote(true, result)).toBe("Moved 2 songs to iCloud Drive. 1 song or file couldn't be moved yet. Tinpan tries again the next time it opens. The disk is full.");
  });
});
