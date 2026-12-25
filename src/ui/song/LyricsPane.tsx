import { SongAudio } from '../../../modules/song-audio';
import { LyricsFont } from '../AppFont';
import React, { useContext, useEffect, useRef, useState } from 'react';
import { InputAccessoryView, Platform, Text, View, type HostInstance } from 'react-native';
import { alternatesFor, orphanAlternates } from '../../core/alternates';
import { tuningOf } from '../../core/tuning';
import { capoOf, chordViews, transposeKey, transposeLyrics, insertChord, insertSection, letteredSections, lyricsHaveChords, parseLine, showChord, usableView } from '../../core/chords';
import { insertKeyChange, keyAtCursor } from '../../core/keyChanges';
import { blockSections, lyricBlocks } from '../../core/follow';
import { transposeSong } from '../../core/memorize';
import { moveUnit, unitAt } from '../../core/lineMove';
import { editSong, isUntouched } from '../../core/song';
import { isSung, setSureness, surenessFor } from '../../core/sureness';
import { type Settings, type Song } from '../../core/types';
import { lastWord, lineStresses, lineSyllables } from '../../core/words';
import { useApp } from '../../state/AppState';
import type { Transport } from '../../state/useTransport';
import { Button, Field, NudgeRow, Segmented } from '../kit';
import { SongHint } from '../HintNote';
import { useLyricsDrag } from './ChordDrag';
import { ChordSheet } from './ChordSheet';
import { KeySwipe } from './KeySwipe';
import { useLineReorder } from './LineReorder';
import { EditBar } from './EditBar';
import { Learn } from './Learn';
import { ChordDiagramCard } from './ChordDiagramCard';
import { LyricsHistory } from './LyricsHistory';
import { LyricsDrafts } from './LyricsDrafts';
import { LyricsViewButton, LyricsViewPanel, lyricsViewCount } from './LyricsView';
import { useLyricsVersions } from './useLyricsVersions';
import { useCaretKept, useTypedOver } from './useMergedWords';
import { draftView, fromDraftView } from '../../core/drafts';
import { LineSung } from './LineSung';
import { LineVersions, OrphanVersions } from './LineVersions';
import { RhymeOverride } from './RhymeOverride';
import { selectedWord } from '../../core/wordLookup';
import { RhymePanel } from './RhymePanel';
import { ScrapsPanel } from './ScrapsPanel';
import { SongAlbums } from './SongAlbums';
import { SongDetailsContext, SongSummary } from './SongDetails';
import { FocusWriting } from './FocusWriting';
import { TokenLyricsInput } from './SectionTokens';
import { songFontTitle } from '../../core/songSearch';
import { LyricsFontPicker } from './LyricsFontPicker';
import { StressDots } from './StressDots';
import { WorkOnList } from './WorkOn';
import { WRITE_BUTTON_ROOM, type Writing } from './WriteButton';
import { lyricSize, radius, size, space, useColors } from '../theme';

const EDIT_BAR_ID = 'lyrics-edit-bar';
import type { Arrived, Change } from '../../state/useSong';
import { Tips } from '../TermHelp';

/**
 * What the song is played in (`SongSummary`), its lyrics (typed, or read with chords over the words) and notes. While writing,
 * the line being typed shows its syllable count, and Rhymes looks up its last word (src/core/words.ts).
 * While reading, the part of the lyrics that's playing is marked and kept in view (src/core/follow.ts
 * links a [Chorus] heading to the Chorus section on Layers), and a linked heading plays from its section, also while the song is playing.
 */
export function LyricsPane({
  song: own,
  change: ownChange,
  draftId,
  setDraftId,
  saves,
  arrived,
  settings,
  updateSettings,
  transport,
  reveal,
  fontAt,
  showClip,
  writing,
}: {
  song: Song;
  change: Change;
  /** The draft open in the pane, or null for the main lyrics. The screen holds it, so another tab and back is still the same draft. */
  draftId: string | null;
  setDraftId: (id: string | null) => void;
  /** `useSong`'s count of successful saves, which History rechecks its copies on. */
  saves: number;
  /** The last change that came from another device (`useSong`), which the caret stays put through. */
  arrived: Arrived | null;
  settings: Settings;
  updateSettings(changes: Partial<Settings>): Promise<void>;
  transport: Transport;
  /** Scrolls the lyrics so this view is in sight. */
  reveal?: (node: HostInstance) => void;
  /** Changes each time Lyrics font is picked in Spotlight, which scrolls to it. */
  fontAt?: number;
  /** Opens the Tracks tab on a clip, with the playhead at `at` (a tapped line's Show on Tracks). */
  showClip?: (clipId: string, at: number) => void;
  /** Focus writing, which the screen's Write button opens. */
  writing: Writing;
}) {
  const c = useColors();
  const { songs } = useApp();
  // Everything below shows and edits the open draft's view of the song (src/core/drafts.ts), if one is open.
  const drafted = draftId ? draftView(own, draftId) : null;
  const song = drafted ?? own;
  const change: Change = drafted && draftId ? (fn, opts) => ownChange((s) => fromDraftView(s, draftId, fn(draftView(s, draftId) ?? s), new Date()), opts) : ownChange;
  const versions = useLyricsVersions({ song: own, change: ownChange, saves, onLeaveDraft: () => setDraftId(null) });
  // Opened as New song made it: the page is empty with the cursor in it, and its details wait behind one link.
  const [starting] = useState(() => isUntouched(own));
  const openDetails = useContext(SongDetailsContext);
  const [mode, setMode] = useState<'edit' | 'read' | 'learn'>(song.lyrics.trim() ? 'read' : 'edit');
  // Where the cursor is in the lyrics while editing, for the current line's count and rhymes.
  const [cursor, setCursor] = useState(song.lyrics.length);
  const [rhymeWord, setRhymeWord] = useState<string | null>(null);
  // The one word selected in the lyrics while writing, if any (src/core/wordLookup.ts).
  const [picked, setPicked] = useState<string | null>(null);
  const [scrapsOpen, setScrapsOpen] = useState(false);
  // View's panel (LyricsView.tsx): what the lyrics show and the tools beside them.
  const [viewOpen, setViewOpen] = useState(false);
  // Set after a section heading goes in, so the caret moves below it; cleared by the next selection change.
  const [forcedSelection, setForcedSelection] = useState<{ start: number; end: number } | undefined>(undefined);
  const lineStart = song.lyrics.lastIndexOf('\n', Math.max(0, cursor - 1)) + 1;
  const lineEnd = song.lyrics.indexOf('\n', lineStart);
  const currentLine = song.lyrics.slice(lineStart, lineEnd < 0 ? undefined : lineEnd);
  const currentIndex = song.lyrics.slice(0, lineStart).split('\n').length - 1;
  const currentKind = parseLine(currentLine, letteredSections(song.lyrics)).kind;
  const currentCount = currentKind === 'lyric' ? lineSyllables(currentLine) : 0;
  const edit = (changes: Parameters<typeof editSong>[1]) => change((s) => editSong(s, changes, new Date()));
  // Worked out on the lyrics as they are when the change lands, not as they were rendered.
  const place = (insert: (lyrics: string, at: number) => { lyrics: string; cursor: number }) => {
    let placed = cursor;
    change((s) => {
      const r = insert(s.lyrics, cursor);
      placed = r.cursor;
      return editSong(s, { lyrics: r.lyrics }, new Date());
    }, { now: true });
    setCursor(placed);
    setForcedSelection({ start: placed, end: placed });
  };
  const moveCaret = (at: number) => {
    setCursor(at);
    if (mode === 'edit' || writing.open) setForcedSelection({ start: at, end: at });
  };
  // Learn hides the words, so there's nothing to write on there.
  const { open: writingOpen, setOffered } = writing;
  useEffect(() => setOffered(mode !== 'learn'), [mode, setOffered]);
  // Focus writing starts where the caret was left here, or at the end.
  useEffect(() => {
    if (writingOpen) moveCaret(Math.min(cursor, song.lyrics.length));
  }, [writingOpen]);
  useCaretKept(arrived, (s) => (drafted && draftId ? draftView(s, draftId) : s)?.lyrics ?? null, cursor, moveCaret);
  const lyricsTyped = useTypedOver(song.lyrics);
  const notesTyped = useTypedOver(song.notes);
  const typeLyrics = (typed: string) => {
    let caret: number | null = null;
    change((s) => {
      const r = lyricsTyped(typed, s.lyrics);
      caret = r.caret;
      return editSong(s, { lyrics: r.text }, new Date());
    });
    if (caret !== null) moveCaret(caret);
  };
  // The keyboard's bar only exists for the on-screen keyboard: a Mac has none, so the bar sits under the editor there.
  const barOnKeyboard = Platform.OS === 'ios' && !SongAudio?.onMac();
  const editBar = (
    <EditBar
      songKey={keyAtCursor(song.lyrics, song.key, cursor)}
      mainKey={song.key}
      onKeyChange={(key) => place((l, at) => insertKeyChange(l, at, key))}
      lyrics={song.lyrics}
      onSection={(name) => place((l, at) => insertSection(l, at, name))}
      onChord={(chord) => place((l, at) => insertChord(l, at, chord))}
      sure={{
        markable: isSung(song.lyrics.split('\n'), letteredSections(song.lyrics), currentIndex),
        level: surenessFor(song, currentLine),
        onPick: (level) => change((s) => setSureness(s, currentIndex, level, new Date()), { now: true }),
      }}
    />
  );
  // The line whose other versions are open under it, by its line number.
  const [versionsOf, setVersionsOf] = useState<number | null>(null);
  // Half steps the Key pill is swiped to right now, shown on the chords until the finger lifts (KeySwipe).
  const [swiped, setSwiped] = useState(0);
  // The line whose rhyme letter is being corrected, by its line number.
  const [rhymeOf, setRhymeOf] = useState<number | null>(null);
  // The chord whose fingering is open under its line, by line number.
  const [chordOf, setChordOf] = useState<{ line: number; chord: string } | null>(null);
  const orphans = orphanAlternates(song);
  const views = chordViews(song);
  const view = usableView(settings.chordView, song);
  const hasChords = lyricsHaveChords(song.lyrics);
  const fontRow = useRef<HostInstance>(null);
  // A line or a section lifted by touch and hold moves where it is dropped: one undo step, worked out on the lyrics as they are by then.
  const reorder = useLineReorder({
    lyrics: song.lyrics,
    enabled: transport.mode !== 'recording',
    drag: useLyricsDrag(),
    onMove: (unit, slot) =>
      change(
        (s) => {
          const now = unitAt(s.lyrics, unit.from);
          return now && now.count === unit.count ? editSong(s, { lyrics: moveUnit(s.lyrics, now, slot) }, new Date()) : s;
        },
        { now: true },
      ),
  });
  useEffect(() => {
    if (!fontAt) return;
    // After the tab has drawn, as Song does for the to-work-on list.
    const t = setTimeout(() => fontRow.current && reveal?.(fontRow.current), 100);
    return () => clearTimeout(t);
  }, [fontAt]);

  return (
    <View style={{ gap: space.xl, maxWidth: 720, width: '100%', alignSelf: 'center' }}>
      <View style={{ gap: space.sm }}>
        <SongHint tab="lyrics" song={song} />
        <SongAlbums songId={song.id} disabled={transport.busy} />
        <SongSummary song={song} bare={starting} />
      </View>

      <View style={{ gap: space.md }}>
        <LyricsDrafts
          song={own}
          change={ownChange}
          draftId={drafted ? draftId : null}
          versions={versions}
          onDraft={(id) => {
            setDraftId(id);
            // Learn learns the main lyrics only.
            if (id && mode === 'learn') setMode('read');
          }}
          beside={
            <>
              <Segmented
                compact
                options={[
                  { value: 'edit', label: 'Edit' },
                  { value: 'read', label: 'Read' },
                  ...(drafted ? [] : [{ value: 'learn' as const, label: 'Learn' }]),
                ]}
                value={mode}
                onChange={setMode}
              />
              {mode !== 'learn' ? (
                <LyricsViewButton
                  count={lyricsViewCount({ mode, settings, rhymes: rhymeWord !== null, scraps: scrapsOpen, marks: !!song.lyrics.trim() })}
                  open={viewOpen}
                  onPress={() => setViewOpen(!viewOpen)}
                />
              ) : null}
            </>
          }
        />
        {mode !== 'learn' && viewOpen ? (
          <LyricsViewPanel
            mode={mode}
            settings={settings}
            updateSettings={updateSettings}
            marks={!!song.lyrics.trim()}
            views={song.lyrics.trim() && hasChords ? views : []}
            view={view}
            keyControl={
              mode === 'read' && hasChords && !drafted ? (
                <KeySwipe song={song} onPreview={setSwiped} onCommit={(by) => change((s) => transposeSong(s, by, new Date()), { now: true })} />
              ) : undefined
            }
            rhymes={rhymeWord !== null}
            onRhymes={() => setRhymeWord(rhymeWord === null ? (mode === 'edit' ? (picked ?? lastWord(currentLine)) : '') : null)}
            scraps={scrapsOpen}
            onScraps={() => setScrapsOpen(!scrapsOpen)}
          />
        ) : null}
        {mode === 'edit' ? (
          <>
            <LyricsFont>
              <TokenLyricsInput
                value={song.lyrics}
                cursor={cursor}
                onChangeText={typeLyrics}
                onSelectionChange={(e) => {
                  const { start, end } = e.nativeEvent.selection;
                  setCursor(start);
                  setForcedSelection(undefined);
                  // A word selected while writing: Rhymes looks it up, and an open panel follows it.
                  const word = selectedWord(song.lyrics, start, end);
                  setPicked(word);
                  if (word && rhymeWord !== null) setRhymeWord(word);
                }}
                selection={forcedSelection}
                inputAccessoryViewID={barOnKeyboard ? EDIT_BAR_ID : undefined}
                multiline
                autoFocus={starting}
                placeholder={starting ? 'Write the first line' : song.instrumental ? 'e.g.\n[Intro]\n[G] [Em] [C] [D]' : 'e.g.\n[Verse]\n[G]Leave the porch light [Em]on for me'}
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
            {starting ? <Button title="Add key, tempo and more" kind="ghost" onPress={() => openDetails?.()} style={{ alignSelf: 'flex-start' }} /> : null}
            {barOnKeyboard ? <InputAccessoryView nativeID={EDIT_BAR_ID}>{editBar}</InputAccessoryView> : editBar}
            {currentKind === 'lyric' ? (
              <View>
                <Text style={{ color: c.inkSoft, fontSize: size.small }}>
                  This line: {currentCount} {currentCount === 1 ? 'syllable' : 'syllables'}
                </Text>
                {currentCount > 0 ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.xs }}>
                    <Text style={{ color: c.inkSoft, fontSize: size.small }}>Stress:</Text>
                    <StressDots stresses={lineStresses(currentLine)} />
                  </View>
                ) : null}
                {currentCount > 0 ? <Text style={{ color: c.inkFaint, fontSize: size.small }}>Filled is stressed, empty is unstressed.</Text> : null}
              </View>
            ) : null}
            {rhymeWord !== null ? <RhymePanel word={rhymeWord} onClose={() => setRhymeWord(null)} /> : null}
            {scrapsOpen ? (
              <ScrapsPanel
                song={song}
                change={change}
                transport={transport}
                editing
                cursor={cursor}
                currentLine={currentLine}
                onInserted={setCursor}
                onClose={() => setScrapsOpen(false)}
              />
            ) : null}
            <Text style={{ color: c.inkFaint, fontSize: size.small }}>
              {song.instrumental
                ? 'Tap a chord or a section name in the bar to add it. A chord goes in brackets, like [G].'
                : 'Tap a chord or a section name in the bar to add it. A chord goes in brackets just before the word it falls on, like [G].'}
            </Text>
          </>
        ) : mode === 'learn' ? (
          <Learn song={song} change={change} chordText={(chord) => showChord(chord, view, song)} />
        ) : (
          <>
            {rhymeWord !== null ? <RhymePanel word={rhymeWord} onClose={() => setRhymeWord(null)} /> : null}
            {scrapsOpen ? (
              <ScrapsPanel
                song={song}
                change={change}
                transport={transport}
                editing={false}
                cursor={cursor}
                currentLine={''}
                onInserted={setCursor}
                onClose={() => setScrapsOpen(false)}
              />
            ) : null}
            <ChordSheet
              droppable
              reorder={reorder}
              lyrics={swiped ? transposeLyrics(song.lyrics, swiped, transposeKey(song.key, swiped)) : song.lyrics}
              syllables={settings.syllables}
              stresses={settings.stresses}
              scheme={settings.rhymeScheme}
              overrides={song.rhymeOverrides}
              onScheme={(i) => reorder.justDropped() || setRhymeOf(rhymeOf === i ? null : i)}
              onChord={(chord, line) => reorder.justDropped() || setChordOf(chordOf?.line === line && chordOf.chord === chord ? null : { line, chord })}
              songKey={swiped ? transposeKey(song.key, swiped) : song.key}
              chordText={(chord, key) => showChord(chord, view, { ...song, key })}
              onLine={(i) => reorder.justDropped() || setVersionsOf(versionsOf === i ? null : i)}
              lineNote={(raw) => {
                const n = alternatesFor(song, raw)?.options.length ?? 0;
                return n > 0 ? `${n} more` : null;
              }}
              after={(i) => (
                <>
                  {i === versionsOf && showClip ? <LineSung song={song} lineIndex={i} transport={transport} onShow={showClip} /> : null}
                  {i === versionsOf ? <LineVersions song={song} lineIndex={i} change={change} onDone={() => setVersionsOf(null)} /> : null}
                  {chordOf?.line === i ? <ChordDiagramCard chord={chordOf.chord} capo={capoOf(song.capo)} tuning={tuningOf(song.tuning)} onDone={() => setChordOf(null)} /> : null}
                  {i === rhymeOf ? <RhymeOverride song={song} lineIndex={i} change={change} onDone={() => setRhymeOf(null)} /> : null}
                </>
              )}
              follow={{
                // The song's own timeline only: not a take on its own, nor the click.
                at: transport.mode !== 'stopped' && !transport.playingTakeId && !transport.clicking ? transport.position : null,
                sections: song.sections,
                // Also while the song plays: playSong stops first, so a tap jumps. Not over a recording, a take or the click.
                canPlay: transport.mode === 'stopped' || (transport.mode === 'playing' && !transport.playingTakeId && !transport.clicking),
                onPlay: (section) => void transport.playSong(section.start),
                reveal,
              }}
            />
            {orphans.length > 0 ? <OrphanVersions orphans={orphans} song={song} change={change} attachTo={versionsOf} /> : null}
            {song.lyrics.trim() ? (
              <Tips
                title="What you can tap"
                text={[
                  'Tap a line to keep other versions of it.',
                  settings.rhymeScheme ? 'Tap a rhyme letter to change what it rhymes with.' : '',
                  hasChords ? 'Tap a chord to see how to play it.' : '',
                  blockSections(song, lyricBlocks(song.lyrics)).every((x) => !x) ? 'Name sections on the Tracks timeline like the headings here, e.g. Chorus, and the lyrics will follow along as the song plays.' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
              />
            ) : null}
            {hasChords && !drafted ? (
              <View style={{ marginTop: space.sm }}>
              <NudgeRow
                label="Transpose"
                value={song.key.trim() ? `Key of ${song.key.trim()}` : 'Chords'}
                buttons={[-1, 1].map((by) => ({
                  title: by < 0 ? 'Half step down' : 'Half step up',
                  label: by < 0 ? 'Move the chords down a half step' : 'Move the chords up a half step',
                  // The other versions of lines and what's been learned go with the chords (`transposeSong`).
                  onPress: () => change((s) => transposeSong(s, by, new Date()), { now: true }),
                }))}
              />
              </View>
            ) : null}
          </>
        )}
        {drafted ? null : <LyricsHistory song={own} versions={versions} />}
        {versions.sheet}
        <View ref={fontRow} collapsable={false}>
          <LyricsFontPicker title={songFontTitle(song)} value={song.lyricsFont} onChange={(lyricsFont) => edit({ lyricsFont })} />
        </View>
      </View>

      <Field
        label="Notes"
        optional
        value={song.notes}
        onChangeText={(typed) => change((s) => editSong(s, { notes: notesTyped(typed, s.notes).text }, new Date()))}
        multiline
        placeholder="e.g. Try the chorus a step higher"
      />
      <WorkOnList song={song} change={change} />
      {mode === 'learn' ? null : (
        <FocusWriting
          open={writing.open}
          onClose={() => writing.setOpen(false)}
          song={song}
          change={change}
          transport={transport}
          settings={settings}
          updateSettings={updateSettings}
          onChange={typeLyrics}
          place={place}
          songs={songs}
          onSelectionChange={(start) => {
            setCursor(start);
            setForcedSelection(undefined);
          }}
          selection={forcedSelection}
          cursor={cursor}
          syllables={currentCount}
          editBar={editBar}
          barOnKeyboard={barOnKeyboard}
          placeholder={'e.g.\n[Verse]\n[G]Leave the porch light [Em]on for me'}
        />
      )}
      {/* The Write button floats over the end of the page. */}
      <View style={{ height: mode === 'learn' ? 0 : WRITE_BUTTON_ROOM }} />
    </View>
  );
}
