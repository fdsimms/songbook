import { SongAudio } from '../../modules/song-audio';
import { MEASURE_BPM, MEASURE_CLICKS, extraFromMeasured, measureDelay } from '../core/delay';
import { AS_RECORDED, playbackSpeed } from '../core/speed';
import { outputKindOf, type OutputKind } from '../core/output';
import type { Storage } from './storage';
import { engineLoaded } from './engineLoad';
import { letGoOfEngine, onEngineTaken, ownsEngine, takeEngine } from './engineOwner';
import { withoutGuitar } from './guitar';
import { startingFresh } from './playback';
import { NO_MICROPHONE } from './useTransport';
import { NO_SONG_REVERB } from '../core/songReverb';
import { NO_WHOLE_MIX } from '../core/wholeMix';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export type MeasureResult =
  | { ok: true; output: OutputKind; measured: number; extra: number }
  | { ok: false; reason: string };

/**
 * Plays a few clicks and records them (src/core/delay.ts says how the delay is worked out from that).
 * Takes about six seconds. The temporary recording is deleted afterward.
 */
export function measureRecordingDelay(storage: Storage): Promise<MeasureResult> {
  // The clicks have to be heard by the microphone, not the guitar's input.
  return withoutGuitar(() => measure(storage));
}

async function measure(storage: Storage): Promise<MeasureResult> {
  const engine = SongAudio;
  if (!engine) return { ok: false, reason: 'Measuring works in the iPhone and Mac app.' };
  if (!(await engine.requestMicrophone())) {
    return { ok: false, reason: NO_MICROPHONE };
  }
  const beat = 60 / MEASURE_BPM;
  const clicks = Array.from({ length: MEASURE_CLICKS }, (_, i) => ({ time: 0.6 + i * beat, accent: true }));
  // This measurement's own, so a second one started meanwhile takes the engine from it like anything else.
  const owner = {};
  takeEngine(owner);
  // Something else plays or records before this is done (Settings left for a song, say): the clicks are stopped
  // there and then, ahead of anything the new owner asks of the engine, so what the stop hands back is the
  // clicks' own recording and never the one that starts next, which would be deleted below.
  let clicksStopped: ReturnType<typeof engine.stop> | null = null;
  let lose!: () => void;
  const lost = new Promise<void>((resolve) => (lose = resolve));
  const offTaken = onEngineTaken(owner, () => {
    clicksStopped = engine.stop().catch(() => null);
    lose();
  });
  try {
    const recording = await startingFresh(engine, owner, async () => {
      engineLoaded(null);
      await engine.load([], [], NO_SONG_REVERB, NO_WHOLE_MIX);
      // At real speed whatever a song screen last played at, or the clicks would arrive late.
      const { rate, cents } = playbackSpeed(AS_RECORDED, 'record');
      if (ownsEngine(owner)) await engine.setSpeed(rate, cents);
      // And at full volume whatever the metronome is set to: at 0 there would be nothing to hear.
      if (ownsEngine(owner)) await engine.setClickVolume(1);
      if (!ownsEngine(owner)) return false;
      // Never monitored: the clicks are what the microphone has to hear, alone.
      await engine.record(0, clicks, false, [], '', false);
      return true;
    });
    if (recording) await Promise.race([wait((clicks[clicks.length - 1].time + 1) * 1000), lost]);
    const interrupted = !ownsEngine(owner);
    const result = await (interrupted ? clicksStopped : engine.stop());
    try {
      if (interrupted) return { ok: false, reason: 'Something else started playing or recording. Measure again when nothing else is.' };
      if (!result) return { ok: false, reason: 'Nothing was recorded. Try again.' };
      const envelope = await engine.peaks(result.path, 0.001);
      const measured = measureDelay({ envelope, bucket: 0.001, firstSampleAt: result.firstSampleAt, clicks: clicks.map((c) => c.time) });
      if (measured === null) {
        return { ok: false, reason: "Couldn't hear the clicks clearly. Turn the volume up, find a quiet spot, and try again." };
      }
      return { ok: true, output: outputKindOf(result.output), measured, extra: extraFromMeasured(measured, result) };
    } finally {
      if (result) await storage.files.remove(result.path).catch(() => undefined);
    }
  } finally {
    offTaken();
    letGoOfEngine(owner);
  }
}
