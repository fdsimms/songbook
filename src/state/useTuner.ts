import { useEffect, useRef, useState } from 'react';
import { AppState as RNAppState } from 'react-native';
import { SongAudio } from '../../modules/song-audio';
import { MIN_CLARITY, detectPitch, noteOf, steadyPitch, type Note } from '../core/tuner';
import { NO_MICROPHONE } from './useTransport';
import { failureText } from '../core/failure';

/** How many readings `steadyPitch` looks back over (about half a second). */
const RECENT = 5;

export type TunerState =
  | { kind: 'off'; reason: string }
  | { kind: 'listening'; note: Note | null; frequency: number | null };

/**
 * The tuner while `on`: the microphone's pitch, read about 12 times a second (src/core/tuner.ts). Stops
 * when turned off or unmounted. The engine refuses while the transport runs, and starting the transport
 * stops it, so `busy` (the transport running) turns it off here too, unless the guitar is on (src/state/guitar.ts), which is
 * heard on an engine of its own. Headphones going in or out stop it as
 * well, and it starts again on the microphone there is then. Anything else that takes the
 * microphone or the engine stops it without a word (a phone call, another screen playing something), so
 * it starts again when the app comes back to the front, and a screen passes `on` false while it's under
 * another. Notes are named from `a4`, the reference pitch (Settings' `tunerA4`).
 */
export function useTuner(on: boolean, busy: boolean, a4: number): TunerState {
  const [state, setState] = useState<TunerState>({ kind: 'listening', note: null, frequency: null });
  const recent = useRef<(number | null)[]>([]);
  const [woken, setWoken] = useState(0);

  useEffect(() => {
    const sub = RNAppState.addEventListener('change', (s) => s === 'active' && setWoken((n) => n + 1));
    return () => sub.remove();
  }, []);

  useEffect(() => {
    const engine = SongAudio;
    if (!on) return;
    if (!engine) {
      setState({ kind: 'off', reason: 'The tuner works in the iPhone and Mac app.' });
      return;
    }
    if (busy) {
      setState({ kind: 'off', reason: 'The tuner listens again once playback stops.' });
      return;
    }
    let stopped = false;
    recent.current = [];
    setState({ kind: 'listening', note: null, frequency: null });
    const sub = engine.addListener('onSamples', ({ samples, rate }) => {
      if (stopped) return;
      const pitch = detectPitch(samples, rate);
      recent.current = [...recent.current, pitch && pitch.clarity > MIN_CLARITY ? pitch.frequency : null].slice(-RECENT);
      const frequency = steadyPitch(recent.current, a4);
      setState({ kind: 'listening', note: frequency ? noteOf(frequency, a4) : null, frequency });
    });
    const stoppedSub = engine.addListener('onTunerStopped', () => !stopped && setWoken((n) => n + 1));
    void (async () => {
      const allowed = await engine.requestMicrophone();
      if (stopped) return;
      if (!allowed) {
        setState({ kind: 'off', reason: NO_MICROPHONE });
        return;
      }
      try {
        await engine.startTuner();
      } catch (e) {
        if (!stopped) setState({ kind: 'off', reason: failureText("Couldn't start the tuner.", e) });
      }
    })();
    return () => {
      stopped = true;
      sub.remove();
      stoppedSub.remove();
      void engine.stopTuner();
    };
  }, [on, busy, woken, a4]);

  return state;
}
