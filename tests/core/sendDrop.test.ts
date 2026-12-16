import { describe, expect, it } from 'vitest';
import { applySendDrop, DROP_SEND, dropLabel, EDGE_SPEED, EDGE_ZONE, edgeScrollStep, sendBusAt, sendDropOf } from '../../src/core/sendDrop';
import { newSong } from '../../src/core/song';
import type { Song, Track } from '../../src/core/types';

const NOW = new Date(2026, 11, 16, 12);

function track(id: string, extra: Partial<Track> = {}): Track {
  return { id, name: id, volume: 1, pan: 0, muted: false, solo: false, clips: [], ...extra };
}
function song(tracks: Track[]): Song {
  return { ...newSong('Porch Light', NOW), tracks };
}

describe('what a drop does', () => {
  it('sends a quarter of a track that sends nothing yet', () => {
    expect(DROP_SEND).toBe(0.25);
    expect(sendDropOf(track('vox'), 'songReverb')).toEqual({ kind: 'send', amount: 0.25 });
    expect(sendDropOf(track('vox'), 'songEcho')).toEqual({ kind: 'send', amount: 0.25 });
  });

  it('leaves a send the track already has', () => {
    const t = track('gtr', { songReverbSend: 0.15 });
    expect(sendDropOf(t, 'songReverb')).toEqual({ kind: 'already', amount: 0.15 });
    // Its echo is separate.
    expect(sendDropOf(t, 'songEcho')).toEqual({ kind: 'send', amount: 0.25 });
  });

  it('leaves a send that a line sets, and a reference, which is not in the mix', () => {
    const line = { on: true, points: [{ at: 0, value: 0.5 }] };
    expect(sendDropOf(track('a', { sendLine: line }), 'songReverb')).toEqual({ kind: 'line' });
    expect(sendDropOf(track('a', { echoSendLine: line }), 'songEcho')).toEqual({ kind: 'line' });
    expect(sendDropOf(track('a', { sendLine: line }), 'songEcho')).toEqual({ kind: 'send', amount: 0.25 });
    expect(sendDropOf(track('ref', { reference: true }), 'songReverb')).toEqual({ kind: 'reference' });
  });

  it('says what a drop does as the finger is over the strip', () => {
    expect(dropLabel({ kind: 'send', amount: 0.25 })).toBe('Drop to send 25%');
    expect(dropLabel({ kind: 'already', amount: 0.15 })).toBe('Already sends 15%');
    expect(dropLabel({ kind: 'line' })).toBe('Sends by a line');
    expect(dropLabel({ kind: 'reference' })).toBe('Not in the mix');
  });
});

describe('applying a drop', () => {
  it('sets the send on the strip dropped on and nothing else', () => {
    const s = song([track('vox'), track('gtr', { songReverbSend: 0.15 })]);
    const next = applySendDrop(s, 'vox', 'songReverb', NOW);
    expect(next.tracks[0].songReverbSend).toBe(0.25);
    expect(next.tracks[0].songEchoSend).toBeUndefined();
    expect(next.tracks[1]).toBe(s.tracks[1]);
    expect(applySendDrop(s, 'vox', 'songEcho', NOW).tracks[0]).toMatchObject({ songEchoSend: 0.25 });
  });

  it('returns the song itself when the drop changes nothing, so no change is saved', () => {
    const s = song([track('gtr', { songReverbSend: 0.15 }), track('ref', { reference: true })]);
    expect(applySendDrop(s, 'gtr', 'songReverb', NOW)).toBe(s);
    expect(applySendDrop(s, 'ref', 'songReverb', NOW)).toBe(s);
    expect(applySendDrop(s, 'gone', 'songReverb', NOW)).toBe(s);
  });
});

describe('which strip the finger is over', () => {
  const kinds = ['vox', 'gtr', 'bass', 'songReverb', 'songEcho', 'wholeMix'];
  it('finds the song reverb and song echo by the strip width along the scrolled content', () => {
    expect(sendBusAt(kinds, 0, 82)).toBeNull();
    expect(sendBusAt(kinds, 3 * 82 - 1, 82)).toBeNull();
    expect(sendBusAt(kinds, 3 * 82, 82)).toBe('songReverb');
    expect(sendBusAt(kinds, 4 * 82 + 40, 82)).toBe('songEcho');
    expect(sendBusAt(kinds, 5 * 82 + 40, 82)).toBeNull();
  });
  it('is none off either end', () => {
    expect(sendBusAt(kinds, -5, 82)).toBeNull();
    expect(sendBusAt(kinds, 6 * 82 + 10, 82)).toBeNull();
    expect(sendBusAt(kinds, 100, 0)).toBeNull();
  });
});

describe('scrolling the strips under the finger', () => {
  it('stays put away from both edges', () => {
    expect(edgeScrollStep(200, 400, 100, 300)).toBe(0);
  });
  it('scrolls right near the right edge, faster the nearer it is, and never past the end', () => {
    const near = edgeScrollStep(400 - EDGE_ZONE + 4, 400, 0, 300);
    const edge = edgeScrollStep(400, 400, 0, 300);
    expect(near).toBeGreaterThan(0);
    expect(edge).toBeGreaterThan(near);
    expect(edge).toBeLessThanOrEqual(EDGE_SPEED);
    expect(edgeScrollStep(400, 400, 296, 300)).toBe(4);
    expect(edgeScrollStep(400, 400, 300, 300)).toBe(0);
  });
  it('scrolls left near the left edge, and not past the start', () => {
    expect(edgeScrollStep(10, 400, 100, 300)).toBeLessThan(0);
    expect(edgeScrollStep(0, 400, 3, 300)).toBe(-3);
    expect(edgeScrollStep(0, 400, 0, 300)).toBe(0);
  });
});
