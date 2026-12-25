import React, { useMemo, useRef, useState } from 'react';
import { InputAccessoryView, KeyboardAvoidingView, Modal, Platform, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { writtenLines } from '../../core/focus';
import { caretPlace } from '../../core/caretPlace';
import type { LineShape } from '../../core/lineShape';
import { putCard, type DealCard } from '../../core/scrapDeal';
import { commandWord, gutters, isTool, lineAbove, replaceWord, slashAt, slashSubmitted, untypedSlash, withNote, withoutSlash, type Slash, type SlashName, type ToolName } from '../../core/slash';
import { editSong } from '../../core/song';
import { soundMarks } from '../../core/soundMarks';
import type { Settings, Song, SongSummary } from '../../core/types';
import type { Change } from '../../state/useSong';
import type { Transport } from '../../state/useTransport';
import { LyricsFont } from '../AppFont';
import { Chip, Notice } from '../kit';
import { NonstopPage } from '../NonstopPage';
import { CutUpPanel } from './CutUpPanel';
import { DealPanel } from './DealPanel';
import { LoopButton } from './LoopButton';
import { LyricsTokens } from './SectionTokens';
import { useTextEditing } from '../../state/textEditing';
import { HeaderButton } from '../ScreenHeader';
import { SlashMenu, SlashResult, type SlashRun } from './SlashBar';
import { ShapeBar, TapPanel } from './ShapeBar';
import { SoundsBar } from './SoundsBar';
import { ToolsBar, ToolsButton } from './ToolsBar';
import { pageSize, size, space, useColors, weight } from '../theme';

const FOCUS_BAR_ID = 'focus-edit-bar';

/** What's in place of the bar: a tool, the list of them, or where Shape's rhythm is tapped. */
type OpenTool = ToolName | 'menu' | 'tap';
/** The ones that are only tapped, which take the keyboard's place (`ToolPanel`); the others sit over it. */
const PANELS: readonly OpenTool[] = ['deal', 'cut', 'tap'];

/**
 * Focus writing: the lyrics on a bare page, full screen, with the chord and section bar over the keyboard and the line
 * being written's syllable count (opened by Write on the Lyrics tab, WriteButton.tsx; src/ui/song/LyricsPane.tsx
 * keeps the lyrics, the caret and the bar). At the top are the Spotlight switch, the music of the section being
 * written (LoopButton.tsx) and Done.
 *
 * The input draws its own text transparent under a copy of the lyrics (`LyricsTokens`) that shows each section
 * heading as a pill and, with Spotlight on, fades every line but the caret's. The copy has the input's font, size
 * and padding so the two wrap alike, and it moves with the input's own scrolling. /count and /scheme (src/core/slash.ts)
 * put a number or a letter in the margin at each line's own height, wrapped or not, from a view of their own beside it.
 *
 * Tools, at the start of the bar, opens the writing tools (ToolsBar.tsx) in the bar's place; so does a "/" at the start
 * of an empty line, with a list to type into (`SlashMenu`). The command that runs (and, for /note, what was typed
 * after it) is taken back out of the lyrics, and its result (`SlashResult`) or its tool takes the place of the bar until
 * it's closed. A tool that isn't for typing takes the keyboard's place too, and touching the lyrics brings that back.
 */
export function FocusWriting({
  open,
  onClose,
  song,
  change,
  transport,
  settings,
  updateSettings,
  onChange,
  place,
  onSelectionChange,
  selection,
  cursor,
  syllables,
  editBar,
  barOnKeyboard,
  placeholder,
  songs,
}: {
  open: boolean;
  onClose: () => void;
  song: Song;
  change: Change;
  transport: Transport;
  settings: Settings;
  updateSettings(changes: Partial<Settings>): Promise<void>;
  onChange: (lyrics: string) => void;
  /** Changes the lyrics where the caret is, as `LyricsPane`'s `place` does, and moves the caret to where it says. */
  place: (insert: (lyrics: string, at: number) => { lyrics: string; cursor: number }) => void;
  onSelectionChange: (start: number) => void;
  /** Set after a chord or section goes in, so the caret moves past it. */
  selection?: { start: number; end: number };
  cursor: number;
  /** The current line's syllables, 0 when it isn't a line of words. */
  syllables: number;
  /** The chord and section bar. */
  editBar: React.ReactNode;
  /** The bar goes over the on-screen keyboard; a Mac has none, so it sits under the page there. */
  barOnKeyboard: boolean;
  placeholder: string;
  /** Every song, for /used. */
  songs: readonly SongSummary[];
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { lyrics } = song;
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);
  const [scrollY, setScrollY] = useState(0);
  const [ran, setRan] = useState<SlashRun | null>(null);
  const [tool, setTool] = useState<OpenTool | null>(null);
  const panel = tool !== null && PANELS.includes(tool) ? tool : null;
  // The rhythm tapped in Shape, which every line is matched to until it's let go.
  const [tapped, setTapped] = useState<LineShape | null>(null);
  // How many lines Timer put in Scraps, said until it's dismissed.
  const [kept, setKept] = useState(0);
  // The rhyme last put in the lyrics, so the next one replaces it.
  const [inserted, setInserted] = useState('');
  const slash = slashAt(lyrics, cursor);
  const sounds = useMemo(() => (open && settings.focusSounds ? soundMarks(lyrics) : null), [open, settings.focusSounds, lyrics]);
  // The one sound picked in Sounds, until none of the section's words have it.
  const [soundPicked, setSoundPicked] = useState<string | null>(null);
  const families = sounds?.familiesAt(caretPlace(lyrics, cursor).index) ?? [];
  const onlySound = families.some((f) => f.sound === soundPicked) ? soundPicked : null;
  const page = { fontSize: pageSize, lineHeight: pageSize * 1.6, paddingHorizontal: space.xl, paddingTop: space.md, paddingBottom: space.xxl };
  const margin = gutters(lyrics, song.rhymeOverrides ?? [], { count: ran?.name === 'count', scheme: ran?.name === 'scheme' });
  const showMargin = ran?.name === 'count' || ran?.name === 'scheme';

  const openTool = (name: Exclude<OpenTool, 'menu'>) => {
    setRan(null);
    setTool(name);
    if (name === 'sounds') void updateSettings({ focusSounds: true });
    // The panel goes where the keyboard was. A Mac has no keyboard to put away, so the caret stays there to type on.
    if (name === 'timer' || (PANELS.includes(name) && barOnKeyboard)) input.current?.blur();
    else if (!PANELS.includes(name)) input.current?.focus();
  };
  const closeTool = () => {
    setTool(null);
    setSoundPicked(null);
    input.current?.focus();
  };
  const backToShape = () => {
    setTool('shape');
    input.current?.focus();
  };
  const putDealt = (card: DealCard) => {
    place((l, at) => putCard(l, at, card.text));
    closeTool();
  };
  // The word and line it works on are read now, from the lyrics with the command still in them.
  const runSlash = (found: Slash, name: SlashName) => {
    if (isTool(name)) openTool(name);
    else {
      setTool(null);
      setInserted('');
      const note = name === 'note' ? found.arg : '';
      if (note) change((s) => editSong(s, { notes: withNote(s.notes, note) }, new Date()), { now: true });
      setRan({ name, word: commandWord(lyrics, found), above: lineAbove(lyrics, found.start), note });
    }
    place((l, at) => {
      const now = slashAt(l, at);
      return now ? withoutSlash(l, now) : { lyrics: l, cursor: at };
    });
  };
  // Return in a multiline input arrives as a line break typed at the caret: at the end of a command it runs the first match instead.
  const typed = (next: string) => {
    const submitted = slashSubmitted(lyrics, next, cursor);
    if (submitted) runSlash(submitted, submitted.matches[0].name);
    else onChange(next);
  };
  // Several selections at once (⌘D), the others drawn by `LyricsTokens`.
  const editing = useTextEditing({ value: lyrics, onChangeText: typed, onSelectionChange: (e) => onSelectionChange(e.nativeEvent.selection.start), selection, multi: true });
  const result = ran ? (
    <SlashResult
      run={ran}
      songs={songs}
      songId={song.id}
      onWord={(word) => {
        place((l, at) => replaceWord(l, at, inserted, word));
        setInserted(word);
      }}
      onPickWord={(word) => setRan({ ...ran, word })}
      onClose={() => {
        setRan(null);
        setInserted('');
      }}
    />
  ) : null;
  const close = () => {
    setTool(null);
    setKept(0);
    onClose();
  };
  const closeSounds = () => {
    void updateSettings({ focusSounds: false });
    closeTool();
  };
  const bar =
    result ??
    (tool === 'menu' ? (
      <ToolsBar on={sounds ? ['sounds'] : []} onPick={(name) => runSlash(untypedSlash(lyrics, cursor), name)} onClose={closeTool} />
    ) : tool === 'shape' ? (
      <ShapeBar song={song} cursor={cursor} tapped={tapped} transport={transport} onTap={() => openTool('tap')} onUntap={() => setTapped(null)} onClose={closeTool} />
    ) : tool === 'sounds' ? (
      <SoundsBar families={families} only={onlySound} onOnly={setSoundPicked} onOff={closeSounds} onClose={closeTool} />
    ) : (
      <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: c.surface, borderTopColor: c.border, borderTopWidth: 1, paddingLeft: space.md }}>
        <ToolsButton onPress={() => setTool('menu')} />
        <View style={{ flex: 1 }}>{editBar}</View>
      </View>
    ));
  return (
    <Modal visible={open} presentationStyle="fullScreen" animationType="fade" onRequestClose={() => {
        // What's written against the clock isn't kept anywhere until its lines are picked.
        if (tool !== 'timer') close();
      }}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: c.bg, paddingTop: insets.top }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.sm }}>
          <Chip title="Spotlight" icon="scope" fallback="◎" on={settings.focusSpotlight} onPress={() => void updateSettings({ focusSpotlight: !settings.focusSpotlight })} />
          <View style={{ flex: 1, flexDirection: 'row', justifyContent: 'flex-end' }}>
            <LoopButton song={song} cursor={cursor} transport={transport} />
          </View>
          <HeaderButton icon="checkmark" label="Done" onPress={close} fallback="✓" />
        </View>
        {transport.message ? <Notice text={transport.message} onDismiss={transport.clearMessage} style={{ marginHorizontal: space.lg, marginBottom: space.sm }} /> : null}
        {kept > 0 ? <Notice done text={`${kept} ${kept === 1 ? 'line is' : 'lines are'} in Scraps.`} onDismiss={() => setKept(0)} style={{ marginHorizontal: space.lg, marginBottom: space.sm }} /> : null}
        <LyricsFont>
          <View style={{ flex: 1, width: '100%', maxWidth: 720, alignSelf: 'center', overflow: 'hidden' }}>
            <TextInput
              ref={input}
              value={lyrics}
              {...editing.input}
              onFocus={() => {
                editing.input.onFocus();
                // Touching the lyrics brings the keyboard back over a panel, so the panel gives way to it.
                if (panel && barOnKeyboard) setTool(panel === 'tap' ? 'shape' : null);
              }}
              // The web preview's text box reports no offset with its scrolling, only itself.
              onScroll={(e) => setScrollY(e.nativeEvent.contentOffset?.y ?? (e.currentTarget as unknown as { scrollTop: number }).scrollTop)}
              inputAccessoryViewID={barOnKeyboard ? FOCUS_BAR_ID : undefined}
              multiline
              autoFocus
              placeholder={placeholder}
              placeholderTextColor={c.inkFaint}
              selectionColor={c.accent}
              accessibilityLabel="Lyrics"
              autoCapitalize="sentences"
              // The text is drawn by the copy, so the system's inline prediction (gray text after the caret) would show a line that isn't in the lyrics.
              autoCorrect={false}
              style={[page, { flex: 1, color: 'transparent', backgroundColor: 'transparent', textAlignVertical: 'top' }]}
            />
            <LyricsTokens lyrics={lyrics} caret={cursor} marks={editing.marks} sounds={sounds ? { lines: sounds.lines, only: onlySound } : undefined} dim={settings.focusSpotlight} scrollY={scrollY} pad={{ left: space.xl, right: space.xl, top: space.md }} text={{ fontSize: pageSize, lineHeight: pageSize * 1.6 }} />
            {showMargin ? (
              <View
                pointerEvents="none"
                accessible={false}
                importantForAccessibility="no-hide-descendants"
                style={{ position: 'absolute', top: 0, left: 0, right: 0, paddingTop: page.paddingTop, transform: [{ translateY: -scrollY }] }}
              >
                {lyrics.split('\n').map((line, i) => (
                  <View key={i}>
                    <Text style={{ fontSize: page.fontSize, lineHeight: page.lineHeight, paddingHorizontal: page.paddingHorizontal, color: 'transparent' }}>{line || ' '}</Text>
                    {margin[i]?.letter ? <Text style={[marginText(c.accent), { left: 0 }]}>{margin[i].letter}</Text> : null}
                    {margin[i]?.count ? <Text style={[marginText(c.inkSoft), { right: 0 }]}>{margin[i].count}</Text> : null}
                  </View>
                ))}
              </View>
            ) : null}
            {slash ? <SlashMenu slash={slash} onPick={(name) => runSlash(slash, name)} /> : null}
          </View>
        </LyricsFont>
        {panel ? null : (
          <View style={{ paddingHorizontal: space.xl, paddingVertical: space.sm, paddingBottom: barOnKeyboard ? space.sm + insets.bottom : space.sm }}>
            {syllables > 0 ? <Text style={{ color: c.inkFaint, fontSize: size.small }}>This line: {syllables} {syllables === 1 ? 'syllable' : 'syllables'}</Text> : null}
            <Text style={{ color: c.inkFaint, fontSize: size.small }}>
              {writtenLines(lyrics)} {writtenLines(lyrics) === 1 ? 'line' : 'lines'}
            </Text>
          </View>
        )}
        {panel === 'deal' ? <DealPanel song={song} cursor={cursor} onPut={putDealt} onClose={closeTool} /> : null}
        {panel === 'cut' ? <CutUpPanel song={song} cursor={cursor} change={change} onClose={closeTool} /> : null}
        {panel === 'tap' ? (
          <TapPanel
            onDone={(shape) => {
              setTapped(shape);
              backToShape();
            }}
            onClose={backToShape}
          />
        ) : null}
        {barOnKeyboard ? <InputAccessoryView nativeID={FOCUS_BAR_ID}>{bar}</InputAccessoryView> : panel ? null : bar}
      </KeyboardAvoidingView>
      {/* Over the page and not in its place, so the caret is where it was left when the time is up. */}
      {tool === 'timer' ? (
        <View style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0 }}>
          <NonstopPage
            onClose={(lines) => {
              setKept(lines);
              closeTool();
            }}
          />
        </View>
      ) : null}
    </Modal>
  );
}

/** A number or letter in the margin of a line: as high as the line's first row, in the page's own padding. */
function marginText(color: string) {
  return { position: 'absolute', top: 0, width: space.xl, textAlign: 'center', color, fontSize: size.body, fontWeight: weight.semibold, lineHeight: pageSize * 1.6 } as const;
}
