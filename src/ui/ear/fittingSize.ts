/** About how wide each character of a step's or a chord's number is, in ems, in the app's own font: enough to choose a size that fits. */
const EMS: Record<string, number> = { m: 0.95, i: 0.3, j: 0.3, '/': 0.4 };

/** The largest of `sizes` (largest first) that `text` fits across `width` in, or the smallest. */
export function fittingSize(text: string, width: number, sizes: readonly number[]): number {
  const ems = [...text].reduce((w, ch) => w + (EMS[ch] ?? 0.62), 0);
  return sizes.find((s) => s * ems <= width) ?? sizes[sizes.length - 1];
}
