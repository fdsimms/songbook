/**
 * A number typed into a slider's value (src/ui/TypedValue.tsx): what the text means, or null when it isn't
 * a number. Takes a minus sign typed as "-" or "−", a plus, a comma for the decimal point, and the unit
 * written after it ("-4.5", "−4,5 dB", "30%").
 */
export function parseTypedNumber(text: string): number | null {
  const cleaned = text
    .trim()
    .replace(/[−–]/g, '-')
    .replace(',', '.')
    .replace(/\s*(db|%)$/i, '')
    .trim();
  if (!/^[+-]?(\d+\.?\d*|\.\d+)$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

/** A typed number held to a slider's ends. */
export function clampTyped(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}
