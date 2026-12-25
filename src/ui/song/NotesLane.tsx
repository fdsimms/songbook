import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { canTune, TUNE_ANALYSIS_RATE, TUNE_HOP, notesToHear, snapOf, tuneOf, type TakeToHear } from '../../core/tune';
import { editOf, findNotes, noteTarget, placeNotes, takeTimeAt } from '../../core/notes';
import { isPlayed } from '../../core/stretchedTakes';
import type { Clip, Song, Track } from '../../core/types';
import type { Storage } from '../../state/storage';
import { useNotePitch } from '../../state/useNotePitch';
import type { Change } from '../../state/useSong';
import { pressPosition } from '../kit';
import { radius, size, space, useColors, weight } from '../theme';
import { NotesEditor, type NotesStart } from './NotesEditor';
import type { PluginPlayback } from './Plugins';
import { TrackAccent } from './TrackAccent';

/**
 * A tuned track's notes as a row under it on the Layers tab, in time with the other tracks, while
 * "Show notes on the Tracks tab" is on (PitchCorrection.tsx): each clip's notes at the note it's tuned to,
 * found the way the Notes editor finds them, and where they're heard once any are moved. Tapping the row opens the editor at the note there.
 */

const FRAME = TUNE_HOP / TUNE_ANALYSIS_RATE;
export const NOTES_H = 44;
/** Room above and below the notes in the row. */
const PAD = 6;
const NOTE_H = 4;

/** Whether a track has its notes row. */
export function showsNotes(track: Track): boolean {
  return canTune(track) && track.tune?.on === true && track.tune.showNotes === true;
}

/** The notes row's side of the header: empty, with the track's color down its edge like the track above it. */
export function NotesLaneHeader({ color }: { color: string }) {
  const c = useColors();
  return (
    <View style={{ height: NOTES_H, borderBottomWidth: 1, borderBottomColor: c.border, flexDirection: 'row' }}>
      <View style={{ width: 4, marginLeft: space.xs, marginVertical: space.xs, borderRadius: radius.pill, backgroundColor: color }} />
      <Text style={{ alignSelf: 'center', marginLeft: space.sm, color: c.inkSoft, fontSize: size.tiny, fontWeight: weight.bold }}>Notes</Text>
    </View>
  );
}

export function NotesLaneRow({
  song,
  track,
  color,
  pps,
  width,
  storage,
  change,
  playback,
  playing,
}: {
  song: Song;
  track: Track;
  color: string;
  pps: number;
  width: number;
  storage: Storage | null;
  change: Change;
  playback: PluginPlayback;
  playing: boolean;
}) {
  const c = useColors();
  const [start, setStart] = useState<NotesStart | null>(null);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${track.name} notes`}
      accessibilityHint="Opens the note here to edit it"
      onPress={(e) => {
        const at = takeTimeAt(track, pressPosition(e).x / pps);
        if (at) setStart(at);
      }}
      style={{ width, height: NOTES_H, borderBottomWidth: 1, borderBottomColor: c.border }}
    >
      {storage
        ? track.clips.map((clip) => {
            const take = song.takes.find((t) => t.id === clip.takeId);
            return take && isPlayed(take) ? <ClipNotes key={clip.id} song={song} track={track} clip={clip} hear={notesToHear(track, take)} duration={take.duration} storage={storage} pps={pps} color={color} /> : null;
          })
        : null}
      <TrackAccent song={song} track={track}>
        <NotesEditor open={start !== null} onClose={() => setStart(null)} song={song} track={track} storage={storage} change={change} playback={playback} playing={playing} start={start} />
      </TrackAccent>
    </Pressable>
  );
}

/** One clip's notes, placed where the clip plays them. */
function ClipNotes({ song, track, clip, hear, duration, storage, pps, color }: { song: Song; track: Track; clip: Clip; hear: TakeToHear; duration: number; storage: Storage; pps: number; color: string }) {
  const c = useColors();
  const state = useNotePitch(storage.library.path(song.id, hear.file), hear, duration, storage);
  const left = clip.start * pps;
  if (state?.kind !== 'ready') {
    return state?.kind === 'reading' ? (
      <Text pointerEvents="none" numberOfLines={1} style={{ position: 'absolute', left: left + space.xs, top: NOTES_H / 2 - 8, width: clip.length * pps, color: c.inkFaint, fontSize: size.tiny }}>
        Finding the notes
      </Text>
    ) : null;
  }
  const tune = tuneOf(track, song.key);
  const takeNotes = tune.notes?.[clip.takeId];
  const snap = snapOf(tune);
  const notes = findNotes(state.pitch, FRAME, takeNotes?.splits);
  const at = placeNotes(notes, takeNotes, duration).placed;
  const placed = notes
    .map((n, i) => ({ start: at[i].start, end: at[i].end, edited: editOf(n, takeNotes) !== null, target: noteTarget(n.centre, editOf(n, takeNotes), snap) }))
    .filter((p) => p.end > clip.offset && p.start < clip.offset + clip.length);
  if (placed.length === 0) return null;
  const high = Math.max(...placed.map((p) => p.target));
  const low = Math.min(...placed.map((p) => p.target));
  const step = high > low ? (NOTES_H - 2 * PAD - NOTE_H) / (high - low) : 0;
  return (
    <>
      {placed.map(({ start, end, edited, target }, i) => {
        const from = Math.max(start, clip.offset);
        const to = Math.min(end, clip.offset + clip.length);
        return (
          <View
            key={i}
            pointerEvents="none"
            style={{
              position: 'absolute',
              left: left + (from - clip.offset) * pps,
              width: Math.max(2, (to - from) * pps - 1),
              top: high > low ? PAD + (high - target) * step : NOTES_H / 2 - NOTE_H / 2,
              height: NOTE_H,
              borderRadius: NOTE_H / 2,
              backgroundColor: color,
              opacity: edited ? 1 : 0.55,
            }}
          />
        );
      })}
    </>
  );
}
