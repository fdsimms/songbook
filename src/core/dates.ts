/**
 * Dates as the screens show them. Days are the phone's own calendar days, never cut out of
 * `toISOString()` (UTC), so a song edited at 11 PM still reads as edited today.
 */

/** "Dec 3, 3:32 PM": when a take was recorded or a recording was shared in. Null for a missing or unreadable date. */
export function shortDateTime(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

/**
 * When something happened, as said after "Edited" or "Added": "today at 3:32 PM", "yesterday",
 * "Dec 3", or with the year once it isn't this year. Null for a missing or unreadable date.
 */
export function relativeDay(iso: string | null | undefined, now: Date): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  if (sameDay(d, now)) return `today at ${d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`;
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (sameDay(d, yesterday)) return 'yesterday';
  const sameYear = d.getFullYear() === now.getFullYear();
  return d.toLocaleDateString('en-US', sameYear ? { month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' });
}

/** The heading over a day's takes: "Today", "Yesterday", "Dec 12", or with the year once it isn't this year. Null for an unreadable date. */
export function dayHeading(iso: string | null | undefined, now: Date): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  if (sameDay(d, now)) return 'Today';
  if (sameDay(d, new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1))) return 'Yesterday';
  return d.toLocaleDateString('en-US', d.getFullYear() === now.getFullYear() ? { month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' });
}

/** The time of day alone, "3:46 PM", for a row under its day's heading (`dayHeading`). Null for an unreadable date. */
export function timeOfDay(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

/**
 * For a list of dated rows in the order shown, the day heading to put above each one that starts a new
 * day (the first row, and each whose day differs from the row above), null for the rest.
 */
export function dayBreaks(isos: readonly (string | null | undefined)[], now: Date): (string | null)[] {
  return isos.map((iso, i) => {
    const heading = dayHeading(iso, now);
    if (i === 0 || !heading) return heading;
    const above = isos[i - 1] ? new Date(isos[i - 1] as string) : null;
    return above && !Number.isNaN(above.getTime()) && sameDay(above, new Date(iso as string)) ? null : heading;
  });
}

/** When a song was last changed, for its row on the song list: "Edited today at 3:32 PM", "Edited yesterday", "Edited Dec 3". */
export function editedLabel(iso: string | null | undefined, now: Date): string | null {
  const when = relativeDay(iso, now);
  return when ? `Edited ${when}` : null;
}

/** A calendar day as "2027-05-01", from the phone's own calendar (never `toISOString()`, which is UTC). */
export function dayKeyOf(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** The local midnight a "2027-05-01" day key names, or null when it isn't one (or isn't a real day). */
export function dateOfDayKey(key: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return dayKeyOf(d) === key ? d : null;
}

/** "May 1, 2027", for a day key; null when it isn't one. */
export function longDay(key: string | null | undefined): string | null {
  const d = key ? dateOfDayKey(key) : null;
  return d ? d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }) : null;
}
