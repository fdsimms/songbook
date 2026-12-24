import { useEffect, useRef, useState } from 'react';
import { gridRefusal } from '../../core/gridChange';
import { editSong, tempoToSave } from '../../core/song';
import { TAP_RESET, tapTempo, tempoText, typedTempo } from '../../core/timeline';
import type { Song } from '../../core/types';
import { askRecordings } from '../../state/askRecordings';
import type { Change } from '../../state/useSong';

/**
 * The tempo field and Tap tempo in Song details. A tempo change moves what's on the beats with it
 * (`withGrid`, src/core/gridChange.ts), so neither saves as it goes: the field saves what's typed when it's left
 * (`tempoToSave`), and Tap tempo saves once the taps stop (`TAP_RESET` after the last, when the next tap would
 * start counting again). Either saves at once when the sheet closes. One saved tempo is one change, so one
 * Undo puts the tempo and the notes back. Both count the beat the song is felt in: dotted quarters in 6/8, 9/8
 * and 12/8 (`typedTempo`, src/core/timeline.ts), which is turned into the eighths stored only as it's saved.
 */
export function useTempoEntry(song: Song, change: Change) {
  const [text, setText] = useState(tempoText(song));
  // Why the tempo typed or tapped wasn't saved (`gridRefusal`: a pickup note would go before the song's start).
  const [blocked, setBlocked] = useState<string | null>(null);
  // What's shown and not saved yet, for saving when the sheet closes.
  const pending = useRef<string | null>(null);
  // A tempo changed elsewhere (merged in from the Mac, Work out tempo) shows in the field in place of what was
  // typed, unless what's typed already says it.
  useEffect(() => {
    setText((t) => {
      if (typedTempo(t, song) === song.bpm) return t;
      pending.current = null;
      return tempoText(song);
    });
  }, [song.bpm, song.beatsPerBar, song.beatUnit]);
  const tapsDone = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef({ change });
  latest.current = { change };

  /** Saves what the field shows, if it's a tempo (or blank) and isn't saved yet, asking what recordings do first when that matters (`askRecordings`). The tempo it now has, or null for none. */
  const save = (): number | null => {
    if (tapsDone.current) clearTimeout(tapsDone.current);
    tapsDone.current = null;
    const shown = pending.current;
    pending.current = null;
    const saving = shown === null ? null : tempoToSave(shown, song);
    const why = saving ? gridRefusal(song, saving) : null;
    if (shown !== null) setBlocked(why);
    if (!saving || why) return song.bpm;
    if (saving.bpm === song.bpm) return saving.bpm;
    askRecordings(
      song,
      saving.bpm,
      (recordings) => latest.current.change((s) => (s.bpm === saving.bpm ? s : editSong(s, { bpm: saving.bpm }, new Date(), recordings))),
      () => setText(tempoText(song)),
    );
    return saving.bpm;
  };
  const saveRef = useRef(save);
  saveRef.current = save;
  useEffect(() => () => void saveRef.current(), []);

  const type = (t: string) => {
    setText(t);
    setBlocked(null);
    pending.current = t;
  };

  // When each Tap tempo tap landed, in seconds; `tapTempo` works the tempo out from the latest.
  const taps = useRef<number[]>([]);
  const tap = () => {
    const now = Date.now() / 1000;
    const last = taps.current[taps.current.length - 1];
    taps.current = last !== undefined && now - last > TAP_RESET ? [now] : [...taps.current.slice(-15), now];
    const bpm = tapTempo(taps.current);
    if (bpm === null) return;
    type(String(bpm));
    if (tapsDone.current) clearTimeout(tapsDone.current);
    tapsDone.current = setTimeout(() => saveRef.current(), TAP_RESET * 1000);
  };

  return {
    text,
    /** What's typed isn't a tempo: the field says the range instead of saving it. */
    refused: text.trim() !== '' && typedTempo(text, song) === null,
    /** Why the tempo shown wasn't saved, though it's in range. */
    blocked,
    type,
    save,
    tap,
  };
}
