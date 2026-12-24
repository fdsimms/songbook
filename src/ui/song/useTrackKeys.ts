import { editTrack } from '../../core/song';
import type { Track } from '../../core/types';
import { useKeyCommands } from '../../state/keyCommands';
import type { Change } from '../../state/useSong';

/**
 * The Tracks tab's plain letters, as other DAWs have them: R records, C turns Loop on and off, and M and Shift-S
 * mute and solo a track (S alone splits the open clip). The metronome's K and Mark this moment's F work on every
 * tab, so they're the song screen's (src/ui/screens/Song.tsx). `track` is the picked one, or the one recording goes on.
 */
export function useTrackKeys({ track, change, onRecord, onLoop, active }: { track: Track | null; change: Change; /** Records, or stops the recording. */ onRecord: () => void; /** What the Loop button does now; null while it can't be switched. */ onLoop: (() => void) | null; active: boolean }): void {
  const name = track?.name.trim() || 'the track';
  const edit = (changes: { muted: boolean } | { solo: boolean }) => track && change((s) => editTrack(s, track.id, changes, new Date()));
  useKeyCommands(
    [
      { input: 'r', title: 'Record a track', unlessTyping: true, run: onRecord },
      { input: 'c', title: 'Loop', unlessTyping: true, run: () => onLoop?.() },
      ...(track
        ? [
            { input: 'm', title: track.muted ? `Unmute ${name}` : `Mute ${name}`, unlessTyping: true, run: () => void edit({ muted: !track.muted }) },
            { input: 's', modifiers: ['shift' as const], title: track.solo ? `Stop playing ${name} alone` : `Play only ${name}`, unlessTyping: true, run: () => void edit({ solo: !track.solo }) },
          ]
        : []),
    ],
    { priority: 1, active },
  );
}
