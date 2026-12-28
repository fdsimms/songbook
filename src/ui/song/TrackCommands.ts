import { useEffect } from 'react';
import { canArm } from '../../core/arming';
import { canClean } from '../../core/clean';
import type { LayersTarget } from '../../core/songSearch';
import { editTrack } from '../../core/song';
import { canMoveTrack, moveTrack } from '../../core/trackOrder';
import { CLEAN_ABOUT } from '../../core/trackPanel';
import type { Section, Song, Track } from '../../core/types';
import { useCommands, type Command } from '../../state/commands';
import type { Change } from '../../state/useSong';
import { confirmDeleteTrack, duplicateTrackNow } from './TrackPanel';

/**
 * Spotlight on the Tracks tab (src/ui/Spotlight.tsx). With a track picked, its commands come first, under
 * its name, as soon as the sheet opens: the same mute, solo and record toggles as its lane (they change
 * it in place, so the sheet stays), Clean up, Duplicate, Move up and down, Merge and Delete as its panel has them, and "volume -6"
 * (`trackOffers`, src/core/commands.ts).
 */
export function useTrackCommands({
  song,
  track,
  change,
  armed,
  onArm,
  onMerge,
  onDuplicated,
  onDone,
  active,
  running,
  recording,
}: {
  song: Song;
  track: Track | null;
  change: Change;
  armed: string | 'new';
  /** Arms the track, or lets it go when it's armed. */
  onArm: (id: string) => void;
  onMerge: (track: Track) => void;
  /** Shows the copy Duplicate made, by its id. */
  onDuplicated: (id: string) => void;
  /** Closes the track's panel, once it's deleted. */
  onDone: () => void;
  active: boolean;
  /** Anything playing or recording: merging renders the song, so it waits. */
  running: boolean;
  recording: boolean;
}): void {
  const commands: Command[] = [];
  if (track) {
    const name = track.name.trim() || 'Track';
    const edit = (changes: Parameters<typeof editTrack>[2]) => change((s) => editTrack(s, track.id, changes, new Date()));
    // The lane's own labels.
    commands.push(
      { id: 'track-mute', title: track.muted ? `Unmute ${name}` : `Mute ${name}`, keywords: ['mute', 'silence', 'quiet'], context: name, stays: true, run: () => edit({ muted: !track.muted }) },
      { id: 'track-solo', title: track.solo ? `Stop playing ${name} alone` : `Play only ${name}`, keywords: ['solo', 'alone', 'only'], context: name, stays: true, run: () => edit({ solo: !track.solo }) },
    );
    if (canArm(track) && !recording) {
      const on = armed === track.id;
      commands.push({ id: 'track-arm', title: on ? `Recording goes on ${name}` : `Record on ${name}`, subtitle: on ? 'Tap to record on a new track instead' : track.notes || track.drums ? 'The record button records what you play on this track' : 'The record button records on this track', keywords: ['record', 'arm', 'take'], context: name, stays: true, run: () => onArm(track.id) });
    }
    if (canClean(track)) {
      const clean = track.clean;
      // The first time, Clean up listens for a hum in the panel before it starts, so it's turned on there.
      commands.push(
        clean
          ? { id: 'track-clean', title: clean.on ? `Turn off Clean up on ${name}` : `Turn on Clean up on ${name}`, subtitle: CLEAN_ABOUT, keywords: ['clean', 'hiss', 'hum', 'noise'], context: name, stays: true, run: () => edit({ clean: { ...clean, on: !clean.on } }) }
          : { id: 'track-clean', title: `Clean up ${name}`, subtitle: 'Turn it on in the track\'s panel', keywords: ['clean', 'hiss', 'hum', 'noise'], context: name, run: () => undefined },
      );
    }
    if (!recording) {
      commands.push({ id: 'track-duplicate', title: track.isGroup ? 'Duplicate group' : 'Duplicate track', keywords: ['duplicate', 'copy', 'double'], context: name, run: () => duplicateTrackNow(track, change, onDuplicated) });
      if (canMoveTrack(song.tracks, track, -1)) commands.push({ id: 'track-up', title: 'Move up', keywords: ['move', 'reorder', 'order', 'up'], context: name, stays: true, run: () => change((s) => moveTrack(s, track.id, -1, new Date()), { now: true }) });
      if (canMoveTrack(song.tracks, track, 1)) commands.push({ id: 'track-down', title: 'Move down', keywords: ['move', 'reorder', 'order', 'down'], context: name, stays: true, run: () => change((s) => moveTrack(s, track.id, 1, new Date()), { now: true }) });
    }
    if (!running && !track.isGroup && song.tracks.length > 1) commands.push({ id: 'track-merge', title: 'Merge with other tracks', keywords: ['merge', 'combine', 'bounce'], context: name, run: () => onMerge(track) });
    if (!recording) commands.push({ id: 'track-delete', title: track.isGroup ? 'Delete group' : 'Delete track', keywords: ['delete', 'remove', 'trash'], context: name, run: () => confirmDeleteTrack(track, change, onDone) });
  }
  useCommands(commands, { active: active && !!track, track: track?.id ?? null });
}

/**
 * Opens what Spotlight picked on the Tracks tab (src/core/songSearch.ts): a track's or a section's panel
 * or one of the mixer's strips or buttons, switching to the view that shows it; "Loop the Chorus" also loops the section and plays round it.
 */
export function useLayersFocus(
  focus: { open: LayersTarget; n: number } | null | undefined,
  song: Song,
  { select, loop }: { select: (target: Exclude<LayersTarget, { kind: 'section' }> | { kind: 'section'; id: string }) => void; loop: (section: Section) => void },
): void {
  useEffect(() => {
    if (!focus) return;
    const target = focus.open;
    if (target.kind === 'section') {
      const section = song.sections.find((s) => s.id === target.id);
      if (!section) return;
      select({ kind: 'section', id: section.id });
      if (target.loop) loop(section);
      return;
    }
    select(target.kind === 'clip' ? { kind: 'clip', id: target.id } : target);
    // Only a new pick opens; the song changing under it doesn't.
  }, [focus?.n]);
}
