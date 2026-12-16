import { snapPan } from './lines';
import { toDb } from './loudness';
import { LEAST_VOLUME_DB, MOST_VOLUME_DB, volumeOfFader } from './volume';

/**
 * A number typed into a slider's value (src/ui/TypedValue.tsx): what the text means, or null when it isn't
 * a number. Takes a minus sign typed as "-" or "−", a plus, a comma for the decimal point, and the unit
 * written after it ("-4.5", "−4,5 dB", "30%", "20 ms", "2.4 s").
 */
export function parseTypedNumber(text: string): number | null {
  const cleaned = text
    .trim()
    .replace(/[−–]/g, '-')
    .replace(',', '.')
    .replace(/\s*(db|ms|s|%)$/i, '')
    .trim();
  if (!/^[+-]?(\d+\.?\d*|\.\d+)$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

/** A typed number held to a slider's ends. */
export function clampTyped(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

/** A track's volume from a number of dB typed in: held to the slider's ends, with the bottom of it silent. */
export function volumeFromTypedDb(db: number): number {
  return volumeOfFader((clampTyped(db, LEAST_VOLUME_DB, MOST_VOLUME_DB) - LEAST_VOLUME_DB) / (MOST_VOLUME_DB - LEAST_VOLUME_DB));
}

/** The dB a field starts at for a volume: empty for silent, which has no number. */
export function typedDbOfVolume(volume: number): string {
  return volume > 0 ? String(Math.round(toDb(volume) * 10) / 10) : '';
}

/** A pan from a percent typed in (-100 left to 100 right): held to the ends, and close to the middle is the middle. */
export function panFromTypedPercent(percent: number): number {
  return snapPan(Math.round(clampTyped(percent, -100, 100)) / 100);
}

/** A send from a percent typed in, held to 0 to 100. */
export function sendFromTypedPercent(percent: number): number {
  return Math.round(clampTyped(percent, 0, 100)) / 100;
}
