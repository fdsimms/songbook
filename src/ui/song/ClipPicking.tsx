import React from 'react';
import { Alert, Text, View } from 'react-native';
import { boardOf, pasteBoard, pasteCount, pasteTrack, takesToBring, type ClipBoard } from '../../core/clipboard';
import { errorDetail } from '../../core/failure';
import { copyClips, deleteClips } from '../../core/clipGroup';
import { newId } from '../../core/id';
import type { Song } from '../../core/types';
import { isPasting, setClipBoard, setPasting, usePasting } from '../../state/clipboard';
import type { Storage } from '../../state/storage';
import type { Change } from '../../state/useSong';
import { useAnnounced } from '../announce';
import { Button } from '../kit';
import { size, space, useColors, weight } from '../theme';
import { Toast, useShownFor } from '../Toast';

/** What the Tracks tab says while several clips are being picked: the hint under the timeline, and the empty inspector's. */
export const PICKING_HINT = 'Tap clips to add or remove them. Drag one to move them all.';

/** The picked clips duplicated right after the last of them (`copyClips`); the copies become the picked clips. */
export function duplicatePicked(change: Change, ids: readonly string[], lines: boolean, onPicked: (ids: string[]) => void) {
  let made: string[] = [];
  change((s) => {
    const out = copyClips(s, ids, lines, newId, new Date());
    made = out.ids;
    return out.song;
  }, { now: true });
  onPicked(made);
}

/** The clips put on the clipboard (Copy, Command-C). Returns how many, for the note that says so; 0 when none of them is there. */
export function copyToBoard(song: Song, ids: readonly string[]): number {
  const board = boardOf(song, ids);
  if (board) setClipBoard(board);
  return board?.clips.length ?? 0;
}

/**
 * The clipboard pasted at `at` (`pasteBoard`): onto the track `onto` names when the clips came from one
 * track, otherwise onto their own. Clips copied in another song bring their recordings: the files are
 * copied into this song first, so it never names a file it hasn't got. The pasted clips become the
 * picked ones, so they can be dragged into place.
 */
export async function pasteFromBoard(change: Change, storage: Storage | null, song: Song, board: ClipBoard, at: number, onto: string | null, lines: boolean, onPicked: (ids: string[]) => void) {
  if (isPasting()) return;
  const bring = takesToBring(song, board, onto);
  if (bring.length > 0 && board.songId !== song.id) {
    if (!storage) return;
    setPasting(true);
    try {
      await storage.library.copyTakes(board.songId, song.id, bring);
    } catch (e) {
      Alert.alert(pasteCount(song, board, onto) === 1 ? "Couldn't paste the clip" : "Couldn't paste the clips", errorDetail(e));
      return;
    } finally {
      setPasting(false);
    }
  }
  let made: string[] = [];
  // A function of the song as it is now, after the copy: the recordings it brings are the ones it still lacks.
  change((s) => {
    const out = pasteBoard(s, board, at, onto, lines, newId, new Date());
    made = out.ids;
    return out.song;
  }, { now: true });
  if (made.length > 0) onPicked(made);
}

/**
 * "Paste 3 clips", while the clipboard holds clips this song can take; nothing otherwise (ones whose
 * recordings have gone, or another song's where there's no songs folder to copy them through, as in the web preview).
 * With `iconOnly` it's a round icon like the rest of a phone's toolbar: its words would take a second row on a narrow one,
 * and the timeline would move as a clip is opened. "3 clips copied" has said how many by then, and VoiceOver still does.
 */
export function PasteButton({ song, storage, board, onto, at, change, lines, onPicked, disabled, iconOnly }: { song: Song; storage: Storage | null; board: ClipBoard | null; onto: string | null; at: number; change: Change; lines: boolean; onPicked: (ids: string[]) => void; disabled: boolean; iconOnly: boolean }) {
  const pasting = usePasting();
  const count = board ? pasteCount(song, board, onto) : 0;
  if (!board || count === 0 || (!storage && board.songId !== song.id)) return null;
  const track = pasteTrack(song, board, onto);
  const what = count === 1 ? 'the clip' : `the ${count} clips`;
  return (
    <Button
      title={iconOnly ? undefined : count === 1 ? 'Paste 1 clip' : `Paste ${count} clips`}
      icon="doc.on.clipboard"
      small
      busy={pasting}
      disabled={disabled || pasting}
      accessibilityLabel={
        track ? `Paste ${what} on ${track.isNew ? `a new track named ${track.name}` : track.name} at the playhead` : `Paste ${what} at the playhead, each on its own track`
      }
      onPress={() => void pasteFromBoard(change, storage, song, board, at, onto, lines, onPicked)}
    />
  );
}

/** How long "3 clips copied" stays up (ms). */
const COPIED_MS = 2500;

/** Says what Copy put on the clipboard ("3 clips copied", "4 notes copied"), along the bottom of the Tracks tab or the piano roll. `n` is new for each copy, so copying again restarts it. */
export function CopiedNote({ copied }: { copied: { text: string; n: number } | null }) {
  const c = useColors();
  const [shown] = useShownFor(copied?.n, COPIED_MS);
  const text = copied?.text ?? null;
  useAnnounced(text, copied?.n);
  if (!shown) return null;
  return (
    <Toast bottom={space.lg} fit>
      <Text style={{ color: c.ink, fontSize: size.small, fontWeight: weight.semibold }}>{text}</Text>
    </Toast>
  );
}

export function deletePicked(change: Change, ids: readonly string[], onPicked: (ids: string[]) => void) {
  change((s) => deleteClips(s, ids, new Date()), { now: true });
  onPicked([]);
}

/**
 * The bar above the timeline while picking several clips (Select on a clip's strip): how many are picked,
 * Duplicate, Copy (onto the clipboard) and Delete for all of them, then `children` (Paste), and Done to go back to one clip at a time. Moving them is a drag on any
 * of them (ClipBlock in LayersPane.tsx).
 */
export function ClipsStrip({
  ids,
  change,
  lines,
  onPicked,
  onDone,
  onCopy,
  disabled,
  iconsOnly,
  children,
}: {
  ids: readonly string[];
  change: Change;
  /** Whether copies take what the lines do over the clips along (`Settings.linesFollowClips`). */
  lines: boolean;
  /** The clips picked after Copy (the copies) or Delete (none). */
  onPicked: (ids: string[]) => void;
  onDone: () => void;
  /** Puts the picked clips on the clipboard. */
  onCopy: () => void;
  disabled: boolean;
  /** Round icons without their words: a phone's one-row toolbar (`TracksChrome.oneRowToolbar`). */
  iconsOnly?: boolean;
  /** After Delete: Paste, while something is copied. */
  children?: React.ReactNode;
}) {
  const c = useColors();
  const words = !iconsOnly;
  const count = ids.length;
  return (
    <View style={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm }}>
      <Text accessibilityLiveRegion="polite" style={{ color: c.ink, fontSize: size.body, fontWeight: weight.semibold, marginRight: space.xs }}>
        {count === 0 ? 'Pick clips' : count === 1 ? '1 clip' : `${count} clips`}
      </Text>
      <Button title={words ? 'Duplicate' : undefined} icon="plus.square.on.square" small accessibilityLabel={count === 1 ? 'Duplicate the clip' : `Duplicate the ${count} clips`} disabled={disabled || count === 0} onPress={() => duplicatePicked(change, ids, lines, onPicked)} />
      <Button title={words ? 'Copy' : undefined} icon="doc.on.doc" small accessibilityLabel={count === 1 ? 'Copy the clip' : `Copy the ${count} clips`} disabled={count === 0} onPress={onCopy} />
      <Button title={words ? 'Delete' : undefined} icon="trash" kind="danger" small accessibilityLabel={count === 1 ? 'Delete the clip' : `Delete the ${count} clips`} disabled={disabled || count === 0} onPress={() => deletePicked(change, ids, onPicked)} />
      {children}
      <View style={{ marginLeft: 'auto' }}>
        <Button title="Done" kind="primary" small accessibilityLabel="Done picking clips" onPress={onDone} />
      </View>
    </View>
  );
}
