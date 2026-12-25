import { SongAudio } from '../../../modules/song-audio';
import { LyricsFont } from '../AppFont';
import React, { useContext, useEffect, useState } from 'react';
import { InputAccessoryView, Keyboard, Platform, Text, View, type HostInstance } from 'react-native';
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
import { lastWord } from '../../core/words';
import { useApp } from '../../state/AppState';
import type { Transport } from '../../state/useTransport';
import { Button, Stepper } from '../kit';
import { SongHint } from '../HintNote';
import { useLyricsDrag } from './ChordDrag';
import { ChordSheet } from './ChordSheet';
import { KeySwipe } from './KeySwipe';
import { useLineReorder } from './LineReorder';
import { EditBar } from './EditBar';
import { Learn } from './Learn';
import { ChordDiagramCard } from './ChordDiagramCard';
import { hasHistory, LyricsHistory } from './LyricsHistory';
import { LyricsDrafts } from './LyricsDrafts';
import { LineCount } from './LineCount';
import { LyricsPill } from './LyricsPill';
import { LyricsView, lyricsViewCount, type LyricsViewPage } from './LyricsView';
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
import { QuietBlock, QuietField } from './QuietBlock';
import { WorkOnBlock } from './WorkOn';
import { lyricSize, radius, size, space, useColors, useSongLayout } from '../theme';

const EDIT_BAR_ID = 'lyrics-edit-bar';
import type { Arrived, Change } from '../../state/useSong';

/**
 * The song's lyrics, a block for each section with its chords over the words, then what goes with them (Transpose, Notes, To work
 * on). The row at the top picks a draft and opens View (LyricsView.tsx) and Write, the full-screen page they're written on
 * (FocusWriting.tsx). They're typed in place too: in a song with none yet, and with Edit in a roomy window, where they sit beside the
 * tracks. While writing, the line being typed shows its syllable count, and Rhymes looks up its last word (src/core/words.ts).
 * While reading, the block that's playing is the bright one and kept in view (src/core/follow.ts links a [Chorus] heading to the
 * Chorus section on Layers), and a linked block plays from its section, also while the song is playing.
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
  onFontShown,
  showClip,
  writing,
  setWriting,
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
  /** Set when Lyrics font is picked in Spotlight, which opens View at it; `onFontShown` clears it once it has, so the tab opened again doesn't. */
  fontAt?: number;
  onFontShown?: () => void;
  /** Opens the Tracks tab on a clip, with the playhead at `at` (a tapped line's Show on Tracks). */
  showClip?: (clipId: string, at: number) => void;
  /** Whether Focus writing is open. The screen holds it, so turning the phone, which moves this pane, doesn't close it. */
  writing: boolean;
  setWriting: (open: boolean) => void;
}) {
  const c = useColors();
  const { split, slimBand } = useSongLayout();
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
  const [viewOpen, setViewOpen] = useState(false);
  const [viewPage, setViewPage] = useState<LyricsViewPage>('main');
  // Set after a section heading goes in, so the caret moves below it; cleared by the next selection change.
  const [forcedSelection, setForcedSelection] = useState<{ start: number; end: number } | undefined>(undefined);
  const lineStart = song.lyrics.lastIndexOf('\n', Math.max(0, cursor - 1)) + 1;
  const lineEnd = song.lyrics.indexOf('\n', lineStart);
  const currentLine = song.lyrics.slice(lineStart, lineEnd < 0 ? undefined : lineEnd);
  const currentIndex = song.lyrics.slice(0, lineStart).split('\n').length - 1;
  const currentKind = parseLine(currentLine, letteredSections(song.lyrics)).kind;
  const countedLine = currentKind === 'lyric' ? currentLine : '';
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
    if (mode === 'edit' || writing) setForcedSelection({ start: at, end: at });
  };
  // Focus writing starts where the caret was left here, or at the end.
  useEffect(() => {
    if (writing) moveCaret(Math.min(cursor, song.lyrics.length));
  }, [writing]);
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
  // The section whose Play was tapped, until it's heard.
  const [startingPart, setStartingPart] = useState<string | null>(null);
  const orphans = orphanAlternates(song);
  const views = chordViews(song);
  const view = usableView(settings.chordView, song);
  const hasChords = lyricsHaveChords(song.lyrics);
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
  const openView = (page: LyricsViewPage) => {
    // A sheet comes up under the keyboard; a roomy window's panel leaves the cursor where it is.
    if (!split) Keyboard.dismiss();
    setViewPage(page);
    setViewOpen(true);
  };
  useEffect(() => {
    if (!fontAt) return;
    openView('font');
    onFontShown?.();
  }, [fontAt]);
  // What they open is on the page, which a phone's sheet covers.
  const uncover = (opened: boolean) => {
    if (opened && !split) setViewOpen(false);
  };
  const written = !!song.lyrics.trim();
  const reading = mode === 'read' && written;
  const playing = transport.mode === 'playing' && !transport.playingTakeId && !transport.clicking;

  return (
    <View style={{ gap: space.lg, maxWidth: 720, width: '100%', alignSelf: 'center' }}>
      <SongHint tab="lyrics" song={song} />
      <SongAlbums songId={song.id} disabled={transport.busy} />
      {/* Under the song's title otherwise, which these two layouts have no room for. */}
      {split || slimBand ? <SongSummary song={song} /> : null}

      <View style={{ gap: space.smd }}>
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
            mode === 'learn' ? (
              <LyricsPill main title="Done" icon="checkmark" fallback="✓" hint="Shows the lyrics again" onPress={() => setMode('read')} />
            ) : (
              <>
                <LyricsPill
                  title="View"
                  menu
                  open={viewOpen}
                  count={lyricsViewCount({ marks: reading, settings, rhymes: rhymeWord !== null, scraps: scrapsOpen })}
                  onPress={() => (viewOpen ? setViewOpen(false) : openView('main'))}
                />
                {split && mode === 'read' ? <LyricsPill title="Edit" hint="Types in the lyrics here, beside the tracks" onPress={() => setMode('edit')} /> : null}
                {mode === 'edit' && written ? (
                  <LyricsPill main title="Done" icon="checkmark" fallback="✓" hint="Shows the lyrics with their chords over the words" onPress={() => setMode('read')} />
                ) : (
                  <LyricsPill main title="Write" icon="pencil" fallback="✎" hint="Opens the lyrics full screen" onPress={() => setWriting(true)} />
                )}
              </>
            )
          }
        />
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
            <LineCount line={countedLine} explain />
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
                canPlay: transport.mode === 'stopped' || playing,
                // Lifting a block by its Play button isn't a tap on it.
                starting: startingPart,
                onPlay: (section) => {
                  if (reorder.justDropped()) return;
                  setStartingPart(section.id);
                  void transport.playSong(section.start).finally(() => setStartingPart((now) => (now === section.id ? null : now)));
                },
                onStop: playing ? () => void transport.stop() : null,
                reveal,
              }}
            />
            {orphans.length > 0 ? <OrphanVersions orphans={orphans} song={song} change={change} attachTo={versionsOf} /> : null}
          </>
        )}
      </View>

      <View style={{ gap: space.xsm }}>
        {reading && hasChords && !drafted ? (
          <QuietBlock title="Transpose" beside={<KeySwipe song={song} onPreview={setSwiped} onCommit={(by) => change((s) => transposeSong(s, by, new Date()), { now: true })} />}>
            <Stepper
              buttons={[-1, 1].map((by) => ({
                title: by < 0 ? 'Half step down' : 'Half step up',
                label: by < 0 ? 'Move the chords down a half step' : 'Move the chords up a half step',
                // The other versions of lines and what's been learned go with the chords (`transposeSong`).
                onPress: () => change((s) => transposeSong(s, by, new Date()), { now: true }),
              }))}
            />
          </QuietBlock>
        ) : null}
        <QuietField
          title="Notes"
          label="Write a note"
          value={song.notes}
          onChangeText={(typed) => change((s) => editSong(s, { notes: notesTyped(typed, s.notes).text }, new Date()))}
          multiline
          placeholder="e.g. Try the chorus a step higher"
        />
        <WorkOnBlock song={song} change={change} />
      </View>

      <LyricsView
        open={viewOpen}
        onClose={() => setViewOpen(false)}
        page={viewPage}
        onPage={setViewPage}
        settings={settings}
        updateSettings={updateSettings}
        marks={reading}
        views={hasChords ? views : []}
        view={view}
        rhymes={rhymeWord !== null}
        onRhymes={() => {
          setRhymeWord(rhymeWord === null ? (mode === 'edit' ? (picked ?? lastWord(currentLine)) : '') : null);
          uncover(rhymeWord === null);
        }}
        scraps={scrapsOpen}
        onScraps={() => {
          setScrapsOpen(!scrapsOpen);
          uncover(!scrapsOpen);
        }}
        onLearn={
          drafted || !written
            ? null
            : () => {
                setMode('learn');
                setViewOpen(false);
              }
        }
        history={!drafted && hasHistory(own, versions) ? <LyricsHistory song={own} versions={versions} /> : null}
        font={{ title: songFontTitle(song), value: song.lyricsFont, onChange: (lyricsFont) => edit({ lyricsFont }) }}
        taps={
          reading
            ? [
                'Tap a line to keep other versions of it.',
                settings.rhymeScheme ? 'Tap a rhyme letter to change what it rhymes with.' : '',
                hasChords ? 'Tap a chord to see how to play it.' : '',
                blockSections(song, lyricBlocks(song.lyrics)).every((x) => !x) ? 'Name sections on the Tracks timeline like the headings here, e.g. Chorus, and the lyrics will follow along as the song plays.' : '',
              ].filter(Boolean)
            : []
        }
        over={viewOpen ? versions.sheet : null}
      />
      {viewOpen ? null : versions.sheet}
      {mode === 'learn' ? null : (
        <FocusWriting
          open={writing}
          onClose={() => {
            setWriting(false);
            // Back to reading what was written. A roomy window goes back to what it was opened from, Edit included.
            if (!split && written) setMode('read');
          }}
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
          line={countedLine}
          editBar={editBar}
          barOnKeyboard={barOnKeyboard}
          placeholder={'e.g.\n[Verse]\n[G]Leave the porch light [Em]on for me'}
        />
      )}
    </View>
  );
}
