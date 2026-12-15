import { EQ_MOST_BANDS, EQ_NARROWEST, EQ_WIDEST, roundPitch } from './eq';
import { spectrumDifferences, type Difference } from './reference';
import type { Spectrum } from './spectrum';
import type { Eq, EqBand } from './types';

/**
 * Match, in Compare (src/core/reference.ts): an EQ on the whole mix that moves the mix's balance toward
 * the reference's. It is made from the same differences the panel lists ("More around 300 Hz" becomes a
 * cut around 300 Hz), so what it does is what the panel said, and it nudges rather than copies: each
 * band is held to `MATCH_MOST_DB` and scaled by how close the person asked to go.
 *
 * The mix's spectrum is measured after the whole mix (SongAudioModule.swift's tap is on the whole mix
 * bus's last node), so the whole mix's EQ is already in it: a match is added to that EQ's bands, not
 * put in their place. An EQ that was off wasn't heard, so its bands are replaced.
 */

/** The most a matched band turns up or down, all the way, in dB. */
export const MATCH_MOST_DB = 6;
/** The most bands one match adds: as many differences as the panel lists, and one more. */
export const MATCH_MOST_BANDS = 4;
/** A bell is never narrower than this, in octaves, so a match can't carve a notch. */
const MATCH_NARROWEST = 0.5;

/** How close the match goes, from a little to as far as it goes. */
export type MatchAmount = 'little' | 'half' | 'all';
export const MATCH_AMOUNTS: readonly MatchAmount[] = ['little', 'half', 'all'];
export const MATCH_AMOUNT_LABEL: Record<MatchAmount, string> = { little: 'A little', half: 'Halfway', all: 'All the way' };
const MATCH_SCALE: Record<MatchAmount, number> = { little: 0.33, half: 0.66, all: 1 };

const halfDb = (db: number) => Math.round(db * 2) / 2;

/** The band that undoes one difference: a shelf where it runs off the low or high end, otherwise a bell over it. */
function bandFor(d: Difference, scale: number): EqBand {
  const db = halfDb((d.more ? -1 : 1) * Math.min(d.by, MATCH_MOST_DB) * scale);
  if (d.low && !d.high) return { kind: 'low', on: true, at: roundPitch(d.to), db, width: 1 };
  if (d.high && !d.low) return { kind: 'high', on: true, at: roundPitch(d.from), db, width: 1 };
  const octaves = Math.log2(d.to / d.from);
  return { kind: 'bell', on: true, at: roundPitch(d.at), db, width: Math.min(EQ_WIDEST, Math.max(MATCH_NARROWEST, EQ_NARROWEST, Math.round(octaves * 10) / 10)) };
}

/**
 * The bands that move `mix` toward `reference`, biggest difference first. Empty when the two have
 * much the same balance, or too little of either was heard (`spectrumDifferences`).
 */
export function matchBands(mix: Spectrum, reference: Spectrum, amount: MatchAmount): EqBand[] {
  return spectrumDifferences(mix, reference, MATCH_MOST_BANDS)
    .map((d) => bandFor(d, MATCH_SCALE[amount]))
    .filter((b) => b.db !== 0);
}

export type Matched = { ok: true; eq: Eq; added: number } | { ok: false; reason: string };

/**
 * The whole mix's EQ with a match added and switched on. On an EQ that's on, its flat bands make room
 * and the rest stay, since they were heard; as many matched bands as fit go after them, biggest first.
 * On an EQ that was off, the matched bands replace its bands and its low cut goes off, since neither was
 * heard. Refused when no band would fit, or there's nothing to match.
 */
export function withMatch(eq: Eq, bands: readonly EqBand[]): Matched {
  if (bands.length === 0) return { ok: false, reason: 'Your mix and the reference already have much the same balance.' };
  if (!eq.on) return { ok: true, eq: { on: true, lowCut: false, bands: bands.slice(0, EQ_MOST_BANDS).map((b) => ({ ...b })) }, added: Math.min(bands.length, EQ_MOST_BANDS) };
  const kept = eq.bands.filter((b) => b.db !== 0);
  const room = EQ_MOST_BANDS - kept.length;
  if (room <= 0) return { ok: false, reason: `The whole mix's EQ already has ${EQ_MOST_BANDS} bands. Remove one under Whole mix to make room.` };
  const added = bands.slice(0, room).map((b) => ({ ...b }));
  return { ok: true, eq: { ...eq, bands: [...kept, ...added] }, added: added.length };
}

/** What the panel says after a match: how many bands went on the whole mix's EQ, and that some didn't fit. */
export function matchedLabel(added: number, offered: number): string {
  const bands = added === 1 ? 'one band' : `${added} bands`;
  const left = offered - added;
  const more = left > 0 ? ` ${left === 1 ? 'One more' : `${left} more`} didn't fit.` : '';
  return `Added ${bands} to the whole mix's EQ.${more} Play the song to hear it and compare again.`;
}

/** How much of the mix has to be heard, in seconds, since the whole mix last changed before Match uses it: a moment of it is one chord, not the song's balance. */
export const MATCH_LEAST_SECONDS = 5;
