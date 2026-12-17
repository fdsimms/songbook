import { FADE_STEPS, withFades, within, type Segment } from './loop';
import { exportFileName, FILE_NAME_MOST } from './song';
import type { ScheduledClip } from './timeline';
import type { Section } from './types';

/**
 * A section of the song shared as a short clip, made to be an alarm sound: Share's Alarm sound offers one for
 * each section (src/state/share.ts `shareSection`). iOS won't ring an alarm sound longer than 30
 * seconds, and an app given a longer one (dundundun's `ALARM_SOUND_MAX_SECONDS`) keeps only the start,
 * so a clip stops at `ALARM_CLIP_SECONDS` and fades out over its last `ALARM_CLIP_FADE`: it ends
 * quietly wherever it's cut, and doesn't click when the alarm plays it round again.
 *
 * Run time here starts at 0 where the section does, since the clip is a file of its own.
 */

export const ALARM_CLIP_SECONDS = 29;
/** How long the end of a clip fades out, in seconds; shorter for a very short section. */
export const ALARM_CLIP_FADE = 2;

/** How long the section's clip is: the section, at most `ALARM_CLIP_SECONDS`. */
export function sectionClipLength(section: Pick<Section, 'start' | 'end'>): number {
  return Math.max(0, Math.min(section.end - section.start, ALARM_CLIP_SECONDS));
}

/** The fade at the clip's end: a quarter of a short clip, `ALARM_CLIP_FADE` otherwise. */
function fadeLength(length: number): number {
  return Math.min(ALARM_CLIP_FADE, length / 4);
}

/** The level the clip's own fade-out leaves at `t` seconds into it, on the same curve a clip's fades use. */
export function clipEndGain(length: number, t: number): number {
  const fade = fadeLength(length);
  if (fade <= 0) return 1;
  const f = Math.min(1, Math.max(0, (length - t) / fade));
  return Math.sin((f * Math.PI) / 2);
}

/**
 * The segments of the section's clip: the part of every clip inside it, moved to start at 0, with the
 * clips' own fades (`withFades`) and the clip's fade-out multiplied in. A piece crossing the fade-out
 * is cut where its straight ramps meet, like `withFades` does, so the engine's ramp from each piece's
 * `gainFrom` to its `gainTo` follows the curve. Empty when nothing plays in the section.
 */
export function sectionClipSegments(schedule: readonly ScheduledClip[], section: Pick<Section, 'start' | 'end'>): Segment[] {
  const length = sectionClipLength(section);
  if (length <= 0) return [];
  const raw: Segment[] = [];
  schedule.forEach((c, i) => {
    const part = within(c, section.start, section.start + length);
    if (part) raw.push({ clip: i, at: part.start - section.start, offset: part.offset, length: part.length });
  });
  const fade = fadeLength(length);
  const marks: number[] = [];
  for (let k = 0; k <= FADE_STEPS; k++) marks.push(length - fade + (k * fade) / FADE_STEPS);
  const out: Segment[] = [];
  for (const s of withFades(raw, schedule)) {
    const end = s.at + s.length;
    if (end <= length - fade + 1e-9) {
      out.push(s);
      continue;
    }
    const own = (t: number) => {
      if (s.gainFrom === undefined || s.gainTo === undefined) return 1;
      return s.gainFrom + ((s.gainTo - s.gainFrom) * (t - s.at)) / s.length;
    };
    const cuts = [s.at, ...marks.filter((m) => m > s.at + 1e-6 && m < end - 1e-6), end];
    for (let k = 0; k < cuts.length - 1; k++) {
      const a = cuts[k];
      const b = cuts[k + 1];
      if (b - a < 1e-6) continue;
      const gainFrom = own(a) * clipEndGain(length, a);
      const gainTo = own(b) * clipEndGain(length, b);
      const piece: Segment = { clip: s.clip, at: a, offset: s.offset + (a - s.at), length: b - a };
      if (Math.abs(gainFrom - 1) > 1e-9 || Math.abs(gainTo - 1) > 1e-9) {
        piece.gainFrom = gainFrom;
        piece.gainTo = gainTo;
      }
      out.push(piece);
    }
  }
  return out;
}

/**
 * What each section is called in Share's Alarm sound and in its clip's name: its own name, numbered when two
 * share one ("Verse", "Verse 2"), so the choices can be told apart and so can the files.
 */
export function sectionLabels(sections: readonly Pick<Section, 'name'>[]): string[] {
  const used = new Set<string>();
  return sections.map((s) => {
    const name = s.name.trim() || 'Section';
    let label = name;
    for (let n = 2; used.has(label); n++) label = `${name} ${n}`;
    used.add(label);
    return label;
  });
}

/**
 * The clip's file name: "Rise (Chorus)". dundundun names the alarm sound after it. A long title is
 * cut rather than the section, which `exportFileName` alone would drop off the end.
 */
export function sectionClipName(title: string, label: string): string {
  const section = exportFileName(label);
  const room = Math.max(1, FILE_NAME_MOST - section.length - 3);
  return `${exportFileName(title).slice(0, room).trim()} (${section})`;
}
