/**
 * A short unique id: the time in base 36 then random characters, so ids sort roughly by creation
 * and two made in the same millisecond on two devices still differ.
 */
export function newId(now: Date = new Date()): string {
  let random = '';
  for (let i = 0; i < 8; i++) random += Math.floor(Math.random() * 36).toString(36);
  return now.getTime().toString(36) + random;
}
