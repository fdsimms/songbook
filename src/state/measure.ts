import { SongAudio } from '../../modules/song-audio';
import { MEASURE_BPM, MEASURE_CLICKS, extraFromMeasured, measureDelay } from '../core/delay';
import { AS_RECORDED, playbackSpeed } from '../core/speed';
import { outputKindOf, type OutputKind } from '../core/output';
import type { Storage } from './storage';
import { engineLoaded } from './engineLoad';
import { takeEngine } from './engineOwner';
import { NO_MICROPHONE } from './useTransport';
import { NO_SONG_REVERB } from '../core/songReverb';
import { NO_WHOLE_MIX } from '../core/wholeMix';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Measuring, as src/state/engineOwner.ts knows it. */
const MEASURING = {};

export type MeasureResult =
  | { ok: true; output: OutputKind; measured: number; extra: number }
  | { ok: false; reason: string };

/**
 * Plays a few clicks and records them (src/core/delay.ts says how the delay is worked out from that).
 * Takes about six seconds. The temporary recording is deleted afterward.
 */
export async function measureRecordingDelay(storage: Storage): Promise<MeasureResult> {
  const engine = SongAudio;
  if (!engine) return { ok: false, reason: 'Measuring works in the iPhone and Mac app.' };
  if (!(await engine.requestMicrophone())) {
    return { ok: false, reason: NO_MICROPHONE };
  }
  const beat = 60 / MEASURE_BPM;
  const clicks = Array.from({ length: MEASURE_CLICKS }, (_, i) => ({ time: 0.6 + i * beat, accent: true }));
  takeEngine(MEASURING);
  engineLoaded(null);
  await engine.load([], [], NO_SONG_REVERB, NO_WHOLE_MIX);
  // At real speed whatever a song screen last played at, or the clicks would arrive late.
  const { rate, cents } = playbackSpeed(AS_RECORDED, 'record');
  await engine.setSpeed(rate, cents);
  // And at full volume whatever the metronome is set to: at 0 there would be nothing to hear.
  await engine.setClickVolume(1);
  // Never monitored: the clicks are what the microphone has to hear, alone.
  await engine.record(0, clicks, false, [], '');
  await wait((clicks[clicks.length - 1].time + 1) * 1000);
  const result = await engine.stop();
  if (!result) return { ok: false, reason: 'Nothing was recorded. Try again.' };
  try {
    const envelope = await engine.peaks(result.path, 0.001);
    const measured = measureDelay({ envelope, bucket: 0.001, firstSampleAt: result.firstSampleAt, clicks: clicks.map((c) => c.time) });
    if (measured === null) {
      return { ok: false, reason: "Couldn't hear the clicks clearly. Turn the volume up, find a quiet spot, and try again." };
    }
    return { ok: true, output: outputKindOf(result.output), measured, extra: extraFromMeasured(measured, result) };
  } finally {
    await storage.files.remove(result.path).catch(() => undefined);
  }
}
