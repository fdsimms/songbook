import React from 'react';
import { View } from 'react-native';
import { SongAudio } from '../../../modules/song-audio';
import { editSong } from '../../core/song';
import { addDraft, draftLyrics, withTakeWords } from '../../core/transcript';
import type { Song, Take } from '../../core/types';
import type { Storage } from '../../state/storage';
import { beginJob } from '../../state/jobs';
import { setWriteDown, useWriteDown, writeDownTake } from '../../state/transcribe';
import { Body, Button, OpenSettingsApp, TapToFocusInput } from '../kit';
import { lyricSize, radius, space, useColors } from '../theme';
import type { Change } from '../../state/useSong';

/**
 * "Write down the words" on an open take: speech recognition on this device turns what was sung into
 * lines (src/state/transcribe.ts), shown to be corrected, then added to the end of the lyrics. A draft
 * is kept while the row is closed, and shows again when it opens.
 */
export function WriteDown({ song, take, storage, change, tab }: { song: Song; take: Take; storage: Storage | null; change: Change; /** The tab the take is open on, which the activity bar goes back to for this work. */ tab: 'takes' | 'layers' }) {
  const c = useColors();
  // Held outside this view (src/state/transcribe.ts), which goes when the take's row closes.
  const [state, setState] = useWriteDown(song.id, take.id);

  async function start() {
    if (!storage) return;
    const songId = song.id;
    const takeId = take.id;
    setState({ kind: 'busy' });
    // On the jobs list too, so the bar and Activity say it's working and report how it went.
    const job = beginJob({ kind: 'writeDown', songId, songTitle: song.title, takeId, target: take.name, tab, stoppable: false });
    const result = await writeDownTake(song, take, storage);
    if (result.ok) {
      job.finish();
      // Kept on the take, where its clips show them on the Tracks tab. Out of undo, like a recording:
      // they're what was heard, not an edit. The change applies to the song as it is now, so a take
      // deleted meanwhile is left alone (`withTakeWords`).
      change((s) => withTakeWords(s, takeId, result.words, new Date()), { history: false });
    } else job.fail(result.reason);
    // Filed under the take it was for, whether or not its row is still open.
    setWriteDown(songId, takeId, result.ok ? { kind: 'draft', text: result.text } : { kind: 'failed', reason: result.reason });
  }

  function add(text: string) {
    if (!text.trim()) return;
    change((s) => editSong(s, { lyrics: addDraft(s.lyrics, draftLyrics(take.name, text)) }, new Date()), { now: true });
    setState({ kind: 'added' });
  }

  if (state.kind === 'draft') {
    return (
      <View style={{ gap: space.sm }}>
        <TapToFocusInput
          value={state.text}
          onChangeText={(text) => setState({ kind: 'draft', text })}
          multiline
          accessibilityLabel={`Words heard in ${take.name}`}
          style={{ color: c.ink, fontSize: lyricSize, lineHeight: lyricSize * 1.4, backgroundColor: c.bg, borderRadius: radius.sm, padding: space.md, minHeight: 80, textAlignVertical: 'top' }}
        />
        <Body soft>Singing is harder to recognize than talking, so check the words before adding them.</Body>
        <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
          <Button title="Add to lyrics" icon="text.badge.plus" kind="primary" disabled={!state.text.trim()} onPress={() => add(state.text)} />
          <Button title="Discard" kind="ghost" onPress={() => setState({ kind: 'idle' })} />
        </View>
      </View>
    );
  }

  return (
    <View style={{ gap: space.xs }}>
      <Button title="Write down the words" icon="text.quote" busy={state.kind === 'busy'} disabled={!SongAudio || !storage || state.kind === 'busy'} onPress={() => void start()} />
      {!SongAudio ? <Body soft>Writing down the words works in the iPhone and Mac app.</Body> : null}
      {state.kind === 'failed' ? (
        <View style={{ gap: space.sm, alignItems: 'flex-start' }}>
          <Body soft>Couldn't write down the words. {state.reason}</Body>
          <OpenSettingsApp text={state.reason} />
        </View>
      ) : null}
      {state.kind === 'added' ? <Body soft>Added to the end of the lyrics.</Body> : null}
      {take.words && state.kind !== 'busy' && state.kind !== 'failed' ? <Body soft>Written down once. The words show on its clips on the Tracks tab.</Body> : null}
    </View>
  );
}
