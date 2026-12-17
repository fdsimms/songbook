/**
 * Where the playhead is drawn while something plays. The engine's position is the audio it's handing
 * to the output, which is heard later: a few milliseconds on the speaker, around two seconds over AirPlay.
 */
import { extraDelayFor } from './output';
import type { LatencyReport } from './timeline';
import type { Settings } from './types';

/** Seconds between the engine playing a sample and it being heard: what iOS reports, plus the extra set for this output. */
export function outputLag(report: Pick<LatencyReport, 'output' | 'outputLatency'>, settings: Pick<Settings, 'extraDelay'>): number {
  const lag = report.outputLatency + extraDelayFor(settings.extraDelay, report.output);
  return Number.isFinite(lag) ? Math.max(0, lag) : 0;
}

/**
 * The position being heard when the engine is at `position`, playing at `rate`. Never before `from`,
 * where Play or a move of the playhead started: nothing from there has been heard until the lag is up.
 */
export function heardPosition(position: number, from: number, lag: number, rate: number): number {
  return Math.max(Math.min(from, position), position - lag * rate);
}
