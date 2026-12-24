import React, { useRef, useState } from 'react';
import type { Song } from '../../core/types';
import { formatTime, songLength } from '../../core/timeline';
import type { Transport } from '../../state/useTransport';
import { Slider } from '../kit';
import { movePlayhead } from './LayerTransport';

/**
 * The transport bar's scrubber: where the playhead is along the song, and a drag or a tap moves it. While
 * the song plays it jumps there and goes on playing, round the loop when it's put inside it (`movePlayhead`);
 * while stopped it moves where playback will start. Not offered while recording or during the count-in,
 * where moving the playhead would cut the take short.
 */
export function Scrubber({ song, transport }: { song: Song; transport: Transport }) {
  const length = songLength(song);
  // Where the finger is while it's down. The song is only moved when it's let go, so dragging doesn't
  // restart playback at every point it passes.
  const [dragging, setDragging] = useState<number | null>(null);
  // Where it was let go while playing, until the seek has landed: without it the thumb falls back to where
  // the song still is, then jumps forward again.
  const [landing, setLanding] = useState<number | null>(null);
  const drops = useRef(0);
  const disabled = transport.mode === 'recording' || transport.countingIn || length <= 0;
  const shown = Math.min(length, Math.max(0, dragging ?? landing ?? transport.position));
  return (
    <Slider
      value={shown}
      min={0}
      max={Math.max(length, 1)}
      label={`Position in the song, ${formatTime(shown)} of ${formatTime(length)}`}
      disabled={disabled}
      onChange={setDragging}
      onDone={(t) => {
        setDragging(null);
        if (transport.mode === 'playing') {
          const mine = ++drops.current;
          setLanding(t);
          void movePlayhead(transport, t).finally(() => {
            if (drops.current === mine) setLanding(null);
          });
        } else transport.setPosition(t);
      }}
    />
  );
}
