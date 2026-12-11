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

/** When a song was last changed, for its row on the song list: "Edited today at 3:32 PM", "Edited yesterday", "Edited Dec 3". */
export function editedLabel(iso: string | null | undefined, now: Date): string | null {
  const when = relativeDay(iso, now);
  return when ? `Edited ${when}` : null;
}
