/**
 * Measuring the recording delay (Settings, Recording delay). The engine plays a few clicks and records
 * at the same time; the microphone hears them come out of the speaker (or headphones held to it). Where
 * each click shows up in the recording, against when it was played, is the delay a new layer has to be
 * moved back by. iOS's own latency figures are a good start but often off, by a lot for Bluetooth.
 *
 * `envelope` is the recording's loudness, one value per `bucket` seconds (the engine's `peaks`).
 */

export const MEASURE_BPM = 100;
export const MEASURE_CLICKS = 8;
/** The longest delay looked for. Bluetooth is often 0.2 to 0.3 s. */
const MAX_DELAY = 0.45;

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/**
 * The delay in seconds, or null when too few clicks were heard to trust it (a quiet room helps; so
 * does turning the volume up). `firstSampleAt` is the timeline time of the recording's first value,
 * `clicks` the times the clicks were played.
 */
export function measureDelay(args: { envelope: number[]; bucket: number; firstSampleAt: number; clicks: number[] }): number | null {
  const { envelope, bucket, firstSampleAt, clicks } = args;
  if (envelope.length === 0 || clicks.length === 0) return null;
  const sorted = [...envelope].sort((a, b) => a - b);
  const floor = sorted[Math.floor(sorted.length * 0.5)];
  const gap = clicks.length > 1 ? clicks[1] - clicks[0] : 1;
  const span = Math.min(MAX_DELAY, gap * 0.9);
  const found: number[] = [];
  for (const t of clicks) {
    const from = Math.max(0, Math.floor((t - firstSampleAt) / bucket));
    const to = Math.min(envelope.length, Math.ceil((t + span - firstSampleAt) / bucket));
    if (to <= from) continue;
    let peak = 0;
    for (let i = from; i < to; i++) peak = Math.max(peak, envelope[i]);
    // A click has to stand well clear of the room's noise to count.
    if (peak < floor * 4 || peak < 0.02) continue;
    const threshold = floor + (peak - floor) * 0.5;
    for (let i = from; i < to; i++) {
      if (envelope[i] >= threshold) {
        found.push(firstSampleAt + i * bucket - t);
        break;
      }
    }
  }
  if (found.length < Math.ceil(clicks.length / 2)) return null;
  const m = median(found);
  // Clicks that disagree a lot with each other mean echoes or noise, not a delay.
  const spread = median(found.map((d) => Math.abs(d - m)));
  if (spread > 0.02) return null;
  return Math.max(0, m);
}

/**
 * What to keep in Settings once a delay is measured: the part iOS didn't already report, so that a
 * change in what iOS reports later (a different buffer size) still counts.
 */
export function extraFromMeasured(measured: number, report: { inputLatency: number; outputLatency: number }): number {
  return Math.round((measured - report.inputLatency - report.outputLatency) * 1000) / 1000;
}
