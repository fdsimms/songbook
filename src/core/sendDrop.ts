import { lineIsOn, sendLabel } from './lines';
import { editTrack } from './song';
import { echoSendOf } from './songEcho';
import { sendOf } from './songReverb';
import type { Song, Track } from './types';

/**
 * Dragging a track's name in the mixer onto the song reverb or song echo strip (src/ui/song/SendDrag.tsx).
 * What a drop does, what the strip says while a track is over it, and how the strips scroll under the
 * finger are decided here, so they're tested; the screen only follows the finger and shows the result.
 */

/** What a drop sets a track's send to: a quarter of it, the same as setting its Reverb or Echo bar to 25%. */
export const DROP_SEND = 0.25;

export type SendBus = 'songReverb' | 'songEcho';

/**
 * What dropping this track on this strip does:
 * `send` sets its send to `amount`; `already` leaves the send it has (`amount`) alone; `line` leaves it
 * alone because a line over the song sets it; `reference` never sends, since a cover's original isn't in the mix.
 */
export type SendDrop = { kind: 'send'; amount: number } | { kind: 'already'; amount: number } | { kind: 'line' } | { kind: 'reference' };

export function sendDropOf(track: Pick<Track, 'songReverbSend' | 'songEchoSend' | 'sendLine' | 'echoSendLine' | 'reference'>, bus: SendBus): SendDrop {
  if (track.reference) return { kind: 'reference' };
  if (lineIsOn(track, bus === 'songReverb' ? 'send' : 'echoSend')) return { kind: 'line' };
  const amount = bus === 'songReverb' ? sendOf(track) : echoSendOf(track);
  return amount > 0 ? { kind: 'already', amount } : { kind: 'send', amount: DROP_SEND };
}

/** What the strip under the finger says, so a drop that does nothing says why before the finger lifts. */
export function dropLabel(drop: SendDrop): string {
  if (drop.kind === 'send') return `Drop to send ${sendLabel(drop.amount)}`;
  if (drop.kind === 'already') return `Already sends ${sendLabel(drop.amount)}`;
  if (drop.kind === 'line') return 'Sends by a line';
  return 'Not in the mix';
}

/** The song with the track dropped on the strip: its send set when that's what a drop does, otherwise the song as it was. */
export function applySendDrop(song: Song, trackId: string, bus: SendBus, now: Date): Song {
  const track = song.tracks.find((t) => t.id === trackId);
  if (!track) return song;
  const drop = sendDropOf(track, bus);
  if (drop.kind !== 'send') return song;
  return editTrack(song, trackId, bus === 'songReverb' ? { songReverbSend: drop.amount } : { songEchoSend: drop.amount }, now);
}

/** Which strip a finger is over: the song reverb or song echo, or null over anything else. `x` is along the scrolled content, `width` each strip's. */
export function sendBusAt(kinds: readonly string[], x: number, width: number): SendBus | null {
  if (x < 0 || width <= 0) return null;
  const kind = kinds[Math.floor(x / width)];
  return kind === 'songReverb' || kind === 'songEcho' ? kind : null;
}

/** How near an edge of the strips (px) a dragged track starts scrolling them, and the most they scroll per 16 ms. */
export const EDGE_ZONE = 48;
export const EDGE_SPEED = 12;

/**
 * How far the strips scroll this step for a finger at `finger` (px from the left of the view), the view
 * `viewW` wide and scrolled to `x` of at most `max`: faster the nearer the finger is to an edge, 0 away
 * from both and at the end of the strips.
 */
export function edgeScrollStep(finger: number, viewW: number, x: number, max: number): number {
  let step = 0;
  if (finger > viewW - EDGE_ZONE) step = Math.min(EDGE_SPEED, 2 + ((finger - (viewW - EDGE_ZONE)) / EDGE_ZONE) * EDGE_SPEED);
  else if (finger < EDGE_ZONE) step = -Math.min(EDGE_SPEED, 2 + ((EDGE_ZONE - finger) / EDGE_ZONE) * EDGE_SPEED);
  return Math.max(0, Math.min(max, x + step)) - x;
}
