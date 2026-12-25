import React, { useContext, useEffect, useRef, useState } from 'react';
import { Keyboard, Platform, View, type HostInstance } from 'react-native';
import { SongAudio } from '../../../modules/song-audio';
import { alternatesFor, orphanAlternates } from '../../core/alternates';
import { capoOf, chordViews, lyricsHaveChords, showChord, transposeKey, transposeLyrics, usableView } from '../../core/chords';
import { draftView, fromDraftView } from '../../core/drafts';
import { blockSections, lyricBlocks } from '../../core/follow';
import { moveUnit, unitAt } from '../../core/lineMove';
import { caretAtTap } from '../../core/lineRows';
import { lineParts } from '../../core/lineTyping';
import { transposeSong } from '../../core/memorize';
import { insertScrap } from '../../core/scraps';
import { editSong, isUntouched } from '../../core/song';
import { songFontTitle } from '../../core/songSearch';
import { tuningOf } from '../../core/tuning';
import { type Settings, type Song } from '../../core/types';
import { lastWord } from '../../core/words';
import { letteredSections } from '../../core/chords';
import { useApp } from '../../state/AppState';
import type { Arrived, Change } from '../../state/useSong';
import type { Transport } from '../../state/useTransport';
import { SongHint } from '../HintNote';
import { Button, Stepper } from '../kit';
import { space, useSongLayout } from '../theme';
import { useLyricsDrag } from './ChordDrag';
import { ChordDiagramCard } from './ChordDiagramCard';
import { ChordSheet } from './ChordSheet';
import { KeySwipe } from './KeySwipe';
import { Learn } from './Learn';
import { TypedArea, useSlot } from './LineField';
import { useLineReorder } from './LineReorder';
import { LineSung } from './LineSung';
import { LineVersions, OrphanVersions } from './LineVersions';
import { FIRST_LINE } from './LyricBlock';
import { LyricsDrafts } from './LyricsDrafts';
import { hasHistory, LyricsHistory } from './LyricsHistory';
import { LyricsPill } from './LyricsPill';
import { LyricsText } from './LyricsText';
import { LyricsView, lyricsViewCount, type LyricsViewPage } from './LyricsView';
import { QuietBlock, QuietField } from './QuietBlock';
import { RhymeOverride } from './RhymeOverride';
import { RhymePanel } from './RhymePanel';
import { ScrapsPanel } from './ScrapsPanel';
import { SongAlbums } from './SongAlbums';
import { SongDetailsContext, SongSummary } from './SongDetails';
import { useLineInView } from './useLineInView';
import { useLineTyping, type TypingHeld } from './useLineTyping';
import { useLyricsVersions } from './useLyricsVersions';
import { useTypedOver } from './useMergedWords';
import { useWritingTools, WRITING_BAR_ID } from './useWritingTools';
import { WorkOnBlock } from './WorkOn';

/** The bar only goes over an on-screen keyboard: a Mac has none, so it sits under the lyrics there. */
const barOnKeyboard = Platform.OS === 'ios' && !SongAudio?.onMac();
/** A pointer can be put between two letters, which a finger can't. */
const finePointer = !barOnKeyboard;

/**
 * The song's lyrics, a block for each section with its chords over the words, then what goes with them (Transpose, Notes, To work
 * on). They're read and typed on the same page: tapping a line puts the cursor in it (LineField.tsx, useLineTyping.ts), with a bar of what can
 * be added over the keyboard (useWritingTools.tsx), until Done. The row at the top picks a draft and opens View (LyricsView.tsx).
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
  held,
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
  /** Opens the Tracks tab on a clip, with the playhead at `at` (a line's Show on Tracks). */
  showClip?: (clipId: string, at: number) => void;
  /** Whether the lyrics are being typed on, and where (`useTypingHeld`). */
  held: TypingHeld;
}) {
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
  // Read and typed on; as text with the chords in brackets; or learned.
  const [mode, setMode] = useState<'page' | 'text' | 'learn'>('page');
  const [rhymeWord, setRhymeWord] = useState<string | null>(null);
  const [scrapsOpen, setScrapsOpen] = useState(false);
  const [viewOpen, setViewOpen] = useState(false);
  const [viewPage, setViewPage] = useState<LyricsViewPage>('main');
  const edit = (changes: Parameters<typeof editSong>[1]) => change((s) => editSong(s, changes, new Date()));
  const notesTyped = useTypedOver(song.notes);
  const written = !!song.lyrics.trim();
  const recording = transport.mode === 'recording';
  // The line whose other versions, and where it's sung, are open under it, by its line number.
  const [versionsOf, setVersionsOf] = useState<number | null>(null);
  // The line last typed on, which versions that lost their line can be kept with.
  const [lastTyped, setLastTyped] = useState<number | null>(null);
  const slot = useSlot();
  const drag = useLyricsDrag();
  const tools = useRef<{ submit: () => boolean; focused: () => void; holding: () => boolean } | null>(null);
  const typing = useLineTyping({
    song,
    change,
    held,
    onReturn: () => !!tools.current?.submit(),
    onFocus: () => tools.current?.focused(),
    // Putting the keyboard away is being done, unless a tool took its place. With no on-screen keyboard there's nothing to put away: a click on the bar isn't one.
    onBlur: () => barOnKeyboard && !tools.current?.holding() && typing.stop(),
    barId: barOnKeyboard ? WRITING_BAR_ID : undefined,
  });
  const writing = useWritingTools({
    song,
    change,
    transport,
    settings,
    updateSettings,
    songs,
    typing,
    barOnKeyboard,
    onVersions: () => {
      typing.stop();
      setVersionsOf(typing.caret.line);
    },
    done: split,
  });
  tools.current = writing;
  useLineInView(slot, typing, drag);
  /** A tap on a line puts the cursor where it was, or at the line's end when it wasn't by a finger or a pointer (VoiceOver, a keyboard). */
  const typeOn = (line: number, at?: { x: number; y: number }) => {
    const { words } = lineParts(song.lyrics.split('\n')[line] ?? '', letteredSections(song.lyrics));
    setVersionsOf(null);
    setChordOf(null);
    setRhymeOf(null);
    setLastTyped(line);
    typing.start({ line, at: at && drag ? caretAtTap(words, drag.wordsOf(line), at.x, at.y, finePointer) : words.length });
  };
  // A song just made opens with the cursor in its first line.
  useEffect(() => {
    if (starting) typeOn(0);
  }, []);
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
    enabled: !recording && !typing.on,
    drag,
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
  // The lyrics are there to look at, not being changed: what's drawn on them and what goes with them show.
  const reading = mode === 'page' && written && !typing.on;
  const firstLine = song.instrumental ? 'Add a section or a chord' : FIRST_LINE;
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
            if (id && mode === 'learn') setMode('page');
          }}
          beside={
            mode === 'learn' ? (
              <LyricsPill main title="Done" hint="Shows the lyrics again" onPress={() => setMode('page')} />
            ) : (
              <>
                <LyricsPill
                  title="View"
                  menu
                  open={viewOpen}
                  count={lyricsViewCount({ marks: mode === 'page' && written, settings, rhymes: rhymeWord !== null, scraps: scrapsOpen })}
                  onPress={() => (viewOpen ? setViewOpen(false) : openView('main'))}
                />
                {mode === 'text' ? <LyricsPill main title="Done" hint="Shows the lyrics with their chords over the words" onPress={() => setMode('page')} /> : null}
              </>
            )
          }
        />
        {mode === 'text' ? (
          <LyricsText song={song} change={change} draftId={drafted ? draftId : null} arrived={arrived} barOnKeyboard={barOnKeyboard} />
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
                editing={typing.on}
                currentLine={typing.on && typing.parts.kind === 'lyric' ? typing.raw : ''}
                onPut={(text) => (typing.on ? typing.place((l, at) => insertScrap(l, at, text)) : change((s) => editSong(s, { lyrics: insertScrap(s.lyrics, s.lyrics.length, text).lyrics }, new Date()), { now: true }))}
                onClose={() => setScrapsOpen(false)}
              />
            ) : null}
            <TypedArea slot={slot} field={typing.field ? { ...typing.field, placeholder: written ? undefined : firstLine } : null} inputRef={typing.input}>
            <ChordSheet
              droppable
              reorder={reorder}
              lyrics={swiped ? transposeLyrics(song.lyrics, swiped, transposeKey(song.key, swiped)) : song.lyrics}
              syllables={settings.syllables || writing.count}
              stresses={settings.stresses}
              scheme={settings.rhymeScheme || writing.scheme}
              overrides={song.rhymeOverrides}
              // While typing, a tap on a letter or a chord is a tap on its line.
              onScheme={typing.on ? undefined : (i) => reorder.justDropped() || setRhymeOf(rhymeOf === i ? null : i)}
              onChord={typing.on ? undefined : (chord, line) => reorder.justDropped() || setChordOf(chordOf?.line === line && chordOf.chord === chord ? null : { line, chord })}
              songKey={swiped ? transposeKey(song.key, swiped) : song.key}
              chordText={(chord, key) => showChord(chord, view, { ...song, key })}
              onLine={recording ? undefined : (i, e) => reorder.justDropped() || typeOn(i, e?.nativeEvent.pageX ? { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY } : undefined)}
              empty={firstLine}
              typing={typing.on ? { slot, line: typing.caret.line, text: typing.text, spotlight: settings.spotlight } : null}
              sounds={writing.sounds}
              lineNote={(raw) => {
                const n = alternatesFor(song, raw)?.options.length ?? 0;
                return n > 0 ? `${n} more` : null;
              }}
              onNote={
                recording
                  ? undefined
                  : (i) => {
                      if (reorder.justDropped()) return;
                      typeOn(i);
                      writing.setTab('versions');
                    }
              }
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
                // The page stays put under what's being typed.
                reveal: typing.on ? undefined : reveal,
              }}
            />
            </TypedArea>
            {writing.view}
            {starting && typing.on ? <Button title="Add key, tempo and more" kind="ghost" onPress={() => openDetails?.()} style={{ alignSelf: 'flex-start' }} /> : null}
            {orphans.length > 0 && !typing.on ? <OrphanVersions orphans={orphans} song={song} change={change} attachTo={lastTyped} /> : null}
          </>
        )}
      </View>

      {typing.on ? null : <View style={{ gap: space.xsm }}>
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
      </View>}

      <LyricsView
        open={viewOpen}
        onClose={() => setViewOpen(false)}
        page={viewPage}
        onPage={setViewPage}
        settings={settings}
        updateSettings={updateSettings}
        marks={mode === 'page' && written}
        views={hasChords ? views : []}
        view={view}
        rhymes={rhymeWord !== null}
        onRhymes={() => {
          setRhymeWord(rhymeWord === null ? (typing.on ? (typing.picked ?? lastWord(typing.raw)) : '') : null);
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
        onText={
          mode === 'page' && !recording
            ? () => {
                typing.stop();
                setMode('text');
                setViewOpen(false);
              }
            : null
        }
        history={!drafted && hasHistory(own, versions) ? <LyricsHistory song={own} versions={versions} /> : null}
        font={{ title: songFontTitle(song), value: song.lyricsFont, onChange: (lyricsFont) => edit({ lyricsFont }) }}
        taps={
          reading
            ? [
                'Tap a line to type on it.',
                (song.alternates ?? []).length > orphans.length ? 'Tap "1 more" beside a line to see its other versions.' : '',
                settings.rhymeScheme ? 'Tap a rhyme letter to change what it rhymes with.' : '',
                hasChords ? 'Tap a chord to see how to play it.' : '',
                blockSections(song, lyricBlocks(song.lyrics)).every((x) => !x) ? 'Name sections on the Tracks timeline like the headings here, e.g. Chorus, and the lyrics will follow along as the song plays.' : '',
              ].filter(Boolean)
            : []
        }
        over={viewOpen ? versions.sheet : null}
      />
      {viewOpen ? null : versions.sheet}
    </View>
  );
}
