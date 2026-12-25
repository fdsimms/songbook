import React from 'react';
import type { Transport } from '../../state/useTransport';
import { Button } from '../kit';
import { RecordingBar } from '../RecordingBar';

/**
 * The bottom of the Takes tab on a phone: one wide red button that records a take, and while it records Mark this moment
 * beside it (RecordingBar.tsx). A roomy window has Record in its toolbar (DeskTransport.tsx).
 */
export function RecordBar({ transport, bottom, waiting }: { transport: Transport; bottom: number; /** The song is still being read, so there's nothing to record onto yet. */ waiting?: boolean }) {
  const recording = transport.mode === 'recording';
  const marked = transport.marksMade;
  return (
    <RecordingBar
      recording={recording}
      starting={transport.starting === 'recording'}
      saving={transport.saving}
      position={transport.position}
      level={transport.level}
      tooLoud={transport.tooLoud}
      available={transport.available}
      disabled={waiting}
      bottom={bottom}
      title="Record a take"
      stopTitle="Stop recording"
      onPress={() => (recording ? void transport.stop() : void transport.recordTake())}
      mark={<Button title={marked > 0 ? `Mark this moment (${marked})` : 'Mark this moment'} icon={marked > 0 ? 'flag.fill' : 'flag'} accessibilityLabel={marked > 0 ? `Mark this moment. ${marked} marked so far.` : undefined} onPress={transport.mark} />}
    />
  );
}
