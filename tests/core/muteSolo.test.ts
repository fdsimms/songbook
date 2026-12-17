import { describe, expect, it } from 'vitest';
import { albumLeftOut, leftOutNotice, nothingHeardReason } from '../../src/core/muteSolo';
import type { Clip, Track } from '../../src/core/types';

const clip: Clip = { id: 'c', takeId: 't', start: 0, offset: 0, length: 4 };
const track = (id: string, extra: Partial<Track> = {}): Track => ({ id, name: id, volume: 1, pan: 0, muted: false, solo: false, clips: [clip], ...extra });

describe('what Share says mute and solo leave out', () => {
  it('says nothing when every track with a recording is heard', () => {
    expect(leftOutNotice({ tracks: [track('Vocal'), track('Bass')] })).toBeNull();
    // A muted track with nothing on it leaves nothing out.
    expect(leftOutNotice({ tracks: [track('Vocal'), track('Empty', { muted: true, clips: [] })] })).toBeNull();
  });

  it('names a soloed track, or two, or counts more', () => {
    expect(leftOutNotice({ tracks: [track('Vocal', { solo: true }), track('Bass')] })).toBe('Vocal is soloed, so only it is in the mix.');
    expect(leftOutNotice({ tracks: [track('Vocal', { solo: true }), track('Bass', { solo: true }), track('Keys')] })).toBe('Vocal and Bass are soloed, so only they are in the mix.');
    expect(leftOutNotice({ tracks: [track('A', { solo: true }), track('B', { solo: true }), track('C', { solo: true }), track('D')] })).toBe('3 tracks are soloed, so only they are in the mix.');
  });

  it('names muted tracks', () => {
    expect(leftOutNotice({ tracks: [track('Vocal'), track('Bass', { muted: true })] })).toBe("Bass is muted, so it isn't in the mix.");
    expect(leftOutNotice({ tracks: [track('Vocal'), track('Bass', { muted: true }), track('Keys', { muted: true })] })).toBe("Bass and Keys are muted, so they aren't in the mix.");
  });

  it('names a muted group, and leaves a reference out of it', () => {
    const group = track('Drums', { isGroup: true, clips: [], muted: true });
    expect(leftOutNotice({ tracks: [track('Vocal'), group, track('Kick', { group: group.id })] })).toBe("Drums is muted, so it isn't in the mix.");
    expect(leftOutNotice({ tracks: [track('Vocal'), track('Original', { reference: true, muted: true })] })).toBeNull();
  });

  it('refuses a mix where nothing can be heard', () => {
    expect(nothingHeardReason({ tracks: [track('Vocal', { muted: true })] })).toMatch(/^Every track is muted, left out by solo or turned down to Silent, so the mix would be silent/);
    expect(nothingHeardReason({ tracks: [track('Vocal'), track('Empty', { solo: true, clips: [] })] })).not.toBeNull();
    expect(nothingHeardReason({ tracks: [track('Vocal')] })).toBeNull();
    expect(nothingHeardReason({ tracks: [] })).toBeNull();
  });

  it('lists the songs of an album with a track left out', () => {
    const songs = [
      { id: '1', title: 'Porch Light', tracks: [track('Vocal', { solo: true }), track('Bass')] },
      { id: '2', title: 'Kitchen Floor', tracks: [track('Vocal')] },
      { id: '3', title: 'Rise', tracks: [track('Vocal', { muted: true })] },
    ];
    expect(albumLeftOut(songs)).toEqual([
      { id: '1', title: 'Porch Light', notice: 'Vocal is soloed, so only it is in the mix.' },
      { id: '3', title: 'Rise', notice: "Every track is muted, left out by solo or turned down to Silent, so this song would be silent." },
    ]);
  });
});
