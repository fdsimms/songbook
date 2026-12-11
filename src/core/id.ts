/**
 * A short unique id: the time in base 36 then random characters, so ids sort roughly by creation
 * and two made in the same millisecond on two devices still differ.
 */
export function newId(now: Date = new Date()): string {
  let random = '';
  for (let i = 0; i < 8; i++) random += Math.floor(Math.random() * 36).toString(36);
  return now.getTime().toString(36) + random;
}

/** When an id from `newId` was made, or null for one that isn't (a name given by hand). */
export function idTime(id: string): Date | null {
  if (id.length <= 8) return null;
  const ms = parseInt(id.slice(0, -8), 36);
  // Sanity bounds: from 2020 to 2100.
  return Number.isFinite(ms) && ms > 1577836800000 && ms < 4102444800000 ? new Date(ms) : null;
}
