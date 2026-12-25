import React, { useState } from 'react';
import { InputAccessoryView, Text } from 'react-native';
import { insertChord, insertSection, letteredSections, parseLine } from '../../core/chords';
import { draftView } from '../../core/drafts';
import { insertKeyChange, keyAtCursor } from '../../core/keyChanges';
import { editSong } from '../../core/song';
import { isSung, setSureness, surenessFor } from '../../core/sureness';
import type { Song } from '../../core/types';
import type { Arrived, Change } from '../../state/useSong';
import { LyricsFont } from '../AppFont';
import { lyricSize, radius, size, space, useColors } from '../theme';
import { EditBar } from './EditBar';
import { LineCount } from './LineCount';
import { TokenLyricsInput } from './SectionTokens';
import { useCaretKept, useTypedOver } from './useMergedWords';

const EDIT_BAR_ID = 'lyrics-edit-bar';

/**
 * The lyrics as the text they're saved as, in one box, with each chord in brackets before its word (View's Edit as text). It's for what a line at a
 * time (LineField.tsx) can't do: selecting across lines, pasting a whole song with its chords, several cursors.
 */
export function LyricsText({ song, change, draftId, arrived, barOnKeyboard }: { /** The open draft's view of the song, when `draftId` is set. */ song: Song; change: Change; draftId: string | null; arrived: Arrived | null; /** Whether the bar goes over the on-screen keyboard: a Mac has none, so it's under the box there. */ barOnKeyboard: boolean }) {
  const c = useColors();
  const { lyrics } = song;
  const [cursor, setCursor] = useState(lyrics.length);
  // Set after a section heading goes in, so the caret moves below it; cleared by the next selection change.
  const [forced, setForced] = useState<{ start: number; end: number } | undefined>(undefined);
  const moveCaret = (at: number) => {
    setCursor(at);
    setForced({ start: at, end: at });
  };
  const typedOver = useTypedOver(lyrics);
  useCaretKept(arrived, (s) => (draftId ? draftView(s, draftId) : s)?.lyrics ?? null, cursor, moveCaret);
  // Worked out on the lyrics as they are when the change lands, not as they were rendered.
  const place = (insert: (lyrics: string, at: number) => { lyrics: string; cursor: number }) => {
    let placed = cursor;
    change((s) => {
      const r = insert(s.lyrics, cursor);
      placed = r.cursor;
      return editSong(s, { lyrics: r.lyrics }, new Date());
    }, { now: true });
    moveCaret(placed);
  };
  const type = (typed: string) => {
    let caret: number | null = null;
    change((s) => {
      const r = typedOver(typed, s.lyrics);
      caret = r.caret;
      return editSong(s, { lyrics: r.text }, new Date());
    });
    if (caret !== null) moveCaret(caret);
  };
  const lines = lyrics.split('\n');
  const line = lyrics.slice(0, cursor).split('\n').length - 1;
  const raw = lines[line] ?? '';
  const lettered = letteredSections(lyrics);
  const bar = (
    <EditBar
      lyrics={lyrics}
      onSection={(name) => place((l, at) => insertSection(l, at, name))}
      chords={{
        songKey: keyAtCursor(lyrics, song.key, cursor),
        mainKey: song.key,
        onChord: (chord) => place((l, at) => insertChord(l, at, chord)),
        onKeyChange: (key) => place((l, at) => insertKeyChange(l, at, key)),
      }}
      sure={{
        markable: isSung(lines, lettered, line),
        level: surenessFor(song, raw),
        onPick: (level) => change((s) => setSureness(s, line, level, new Date()), { now: true }),
      }}
    />
  );
  return (
    <>
      <LyricsFont>
        <TokenLyricsInput
          value={lyrics}
          cursor={cursor}
          onChangeText={type}
          onSelectionChange={(e) => {
            setCursor(e.nativeEvent.selection.start);
            setForced(undefined);
          }}
          selection={forced}
          inputAccessoryViewID={barOnKeyboard ? EDIT_BAR_ID : undefined}
          multiline
          autoFocus
          placeholder={'e.g.\n[Verse]\n[G]Leave the porch light [Em]on for me'}
          placeholderTextColor={c.inkFaint}
          accessibilityLabel="Lyrics"
          autoCapitalize="sentences"
          // The text is drawn by a copy over the input, so the system's inline prediction would show a line that isn't in the lyrics.
          autoCorrect={false}
          style={{
            minHeight: 320,
            color: c.ink,
            fontSize: lyricSize,
            lineHeight: lyricSize * 1.5,
            backgroundColor: c.surface,
            borderColor: c.border,
            borderWidth: 1,
            borderRadius: radius.sm,
            padding: space.md,
            textAlignVertical: 'top',
          }}
        />
      </LyricsFont>
      {barOnKeyboard ? <InputAccessoryView nativeID={EDIT_BAR_ID}>{bar}</InputAccessoryView> : bar}
      <LineCount line={parseLine(raw, lettered).kind === 'lyric' ? raw : ''} />
      <Text style={{ color: c.inkFaint, fontSize: size.small }}>A chord goes in brackets just before the word it falls on, like [G].</Text>
    </>
  );
}
