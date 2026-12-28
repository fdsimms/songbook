import { describe, expect, it } from 'vitest';
import { carriesOn, heardOn, isSongsPlayback, latestTakeFile, nowPlayingInfo, nowPlayingStatus, placeOf, playbackOver, playingOnPlace, restartAt, seekTarget, SKIP_SECONDS, type Playing } from '../../src/core/nowPlaying';
import { loopLength, loopPasses } from '../../src/core/loop';
import type { Section } from '../../src/core/types';

const chorus: Section = { id: 'c', name: 'Chorus', start: 10, end: 20 };
const song: Playing = { kind: 'song', loop: null };
const looping: Playing = { kind: 'song', loop: chorus };
const take: Playing = { kind: 'take', takeId: 't', until: 30 };
const click: Playing = { kind: 'click', until: 600 };

describe('playbackOver', () => {
  it('ends the song a little after its last clip', () => {
    expect(playbackOver(song, 120.2, 120)).toBe(false);
    expect(playbackOver(song, 120.4, 120)).toBe(true);
  });

  it("doesn't end a song that's going on past its end for the keys to record", () => {
    expect(playbackOver({ kind: 'song', loop: null, open: true }, 600, 0)).toBe(false);
  });

  it('ends a loop once every pass the engine was given has played', () => {
    const last = chorus.start + loopPasses(chorus) * loopLength(chorus);
    expect(playbackOver(looping, last, 0)).toBe(false);
    expect(playbackOver(looping, last + 0.4, 0)).toBe(true);
  });

  it('ends a take at its end and the click when its minutes run out', () => {
    expect(playbackOver(take, 30.1, 0)).toBe(false);
    expect(playbackOver(take, 30.3, 0)).toBe(true);
    expect(playbackOver(click, 600.1, 0)).toBe(true);
  });
});

describe('placeOf', () => {
  it('is the run time for the song and a take, and the place in the section round a loop', () => {
    expect(placeOf(song, 42)).toBe(42);
    expect(placeOf(take, -0.2)).toBe(0);
    expect(placeOf(looping, 10 + 10 * 3 + 4)).toBeCloseTo(14);
  });
});

describe('carriesOn', () => {
  it('goes on playing the song or a take after the screen is closed', () => {
    expect(carriesOn('playing', song)).toBe(true);
    expect(carriesOn('playing', looping)).toBe(true);
    expect(carriesOn('playing', take)).toBe(true);
  });

  it('stops a recording, the click and anything stopped', () => {
    expect(carriesOn('recording', song)).toBe(false);
    expect(carriesOn('playing', click)).toBe(false);
    expect(carriesOn('stopped', song)).toBe(false);
    expect(carriesOn('playing', null)).toBe(false);
  });
});

describe('seekTarget', () => {
  it('keeps a jump inside the song, short of its very end', () => {
    expect(seekTarget(-5, 100)).toBe(0);
    expect(seekTarget(40, 100)).toBe(40);
    expect(seekTarget(120, 100)).toBe(99.5);
    expect(seekTarget(3, 0)).toBe(0);
  });
});

describe('nowPlayingInfo', () => {
  const base = { title: 'Kitchen Light', color: '#C9501D', letter: 'K', at: 83, length: 220, speed: 1, playing: true };

  it('shows the whole song, with its length and Back and Forward', () => {
    const info = nowPlayingInfo({ ...base, what: song });
    expect(info).toMatchObject({ title: 'Kitchen Light', detail: 'Whole song', length: 220, at: 83, rate: 1, playing: true, skip: SKIP_SECONDS });
  });

  it('shows a take by its name, and stands still while paused', () => {
    const info = nowPlayingInfo({ ...base, what: take, takeName: 'Take 3', playing: false });
    expect(info.detail).toBe('Take 3');
    expect(info.rate).toBe(0);
    expect(info.playing).toBe(false);
  });

  it('shows a loop by its section, with no length and no jumping', () => {
    const info = nowPlayingInfo({ ...base, what: looping });
    expect(info).toMatchObject({ detail: 'Looping Chorus', length: 0, at: 0, skip: 0 });
  });

  it('runs its clock at the practice speed, and names an untitled song', () => {
    const info = nowPlayingInfo({ ...base, title: '  ', what: song, speed: 0.75 });
    expect(info.rate).toBe(0.75);
    expect(info.title).toBe('Untitled song');
  });
});

describe('nowPlayingStatus', () => {
  it('says how far in it is, playing or paused', () => {
    expect(nowPlayingStatus(true, 83.4)).toBe('Playing 1:23');
    expect(nowPlayingStatus(false, 83.4)).toBe('Paused at 1:23');
  });
});

describe('playingOnPlace', () => {
  it('is the whole bar on any screen without a player of its own', () => {
    expect(playingOnPlace(true, false, false)).toBe('bar');
    expect(playingOnPlace(false, false, false)).toBe('bar');
  });

  it("is a line over another song's player while it plays", () => {
    expect(playingOnPlace(true, true, false)).toBe('line');
  });

  it("doesn't follow into another song when it was already paused", () => {
    expect(playingOnPlace(false, true, false)).toBeNull();
  });

  it('keeps the line when it was paused with that song open', () => {
    expect(playingOnPlace(false, true, true)).toBe('line');
  });
});

describe('heardOn', () => {
  it('is the screen it plays on, kept while that one stays open and paused', () => {
    const playing = heardOn(null, true, '/song/b');
    expect(playing).toBe('/song/b');
    expect(heardOn(playing, false, '/song/b')).toBe('/song/b');
  });

  it('is forgotten once another screen opens, so going back to the song shows no line', () => {
    const left = heardOn('/song/b', false, '/');
    expect(left).toBeNull();
    expect(heardOn(left, false, '/song/b')).toBeNull();
  });

  it('is nothing for what was paused before the screen opened', () => {
    expect(heardOn(null, false, '/song/b')).toBeNull();
  });
});

describe('restartAt', () => {
  it('starts a song or a take over from the top, and a loop from the start of its section', () => {
    expect(restartAt(song)).toBe(0);
    expect(restartAt(take)).toBe(0);
    expect(restartAt(looping)).toBe(10);
  });
});

describe('isSongsPlayback', () => {
  it('takes back what the song screen and the song list started for the song', () => {
    expect(isSongsPlayback('a', 'song:a')).toBe(true);
    expect(isSongsPlayback('a', 'mix:a')).toBe(true);
    expect(isSongsPlayback('a', 'latest:a:audio/t.m4a')).toBe(true);
  });

  it('leaves another song and a scrap alone', () => {
    expect(isSongsPlayback('a', 'mix:b')).toBe(false);
    expect(isSongsPlayback('a', 'latest:ab:audio/t.m4a')).toBe(false);
    expect(isSongsPlayback('a', 'scrap:a')).toBe(false);
  });
});

describe('latestTakeFile', () => {
  it('names the file of the latest take, and nothing else', () => {
    expect(latestTakeFile('a', 'latest:a:audio/t.m4a')).toBe('audio/t.m4a');
    expect(latestTakeFile('a', 'mix:a')).toBeNull();
    expect(latestTakeFile('a', 'latest:b:audio/t.m4a')).toBeNull();
  });
});
