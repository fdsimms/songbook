import React, { useState } from 'react';
import { InputAccessoryView, KeyboardAvoidingView, Modal, Platform, Pressable, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { writtenLines } from '../../core/focus';
import { chipMenu, commandWord, gutters, lineAbove, replaceWord, slashAt, slashSubmitted, withoutSlash, type Slash, type SlashName } from '../../core/slash';
import type { RhymeOverride, SongSummary } from '../../core/types';
import { LyricsFont } from '../AppFont';
import { Chip, pressDim, tap } from '../kit';
import { LyricsTokens } from './SectionTokens';
import { useTextEditing } from '../../state/textEditing';
import { HeaderButton } from '../ScreenHeader';
import { SlashMenu, SlashResult, type SlashRun } from './SlashBar';
import { lyricSize, radius, size, space, useColors, weight } from '../theme';

const FOCUS_BAR_ID = 'focus-edit-bar';
const FONT = lyricSize + 2;

/**
 * Focus writing: the lyrics on a bare page, full screen, with nothing but Done, the Spotlight switch, the chord and
 * section bar over the keyboard and the line being written's syllable count (opened from Focus writing in Edit's View panel,
 * src/ui/song/LyricsPane.tsx, which keeps the lyrics, the caret and the bar).
 *
 * The input draws its own text transparent under a copy of the lyrics (`LyricsTokens`) that shows each section
 * heading as a pill and, with Spotlight on, fades every line but the caret's. The copy has the input's font, size
 * and padding so the two wrap alike, and it moves with the input's own scrolling. /count and /scheme (src/core/slash.ts)
 * put a number or a letter in the margin at each line's own height, wrapped or not, from a view of their own beside it.
 *
 * A "/" at the start of an empty line opens the slash commands (`SlashMenu`); the one that runs (and, for /note, what
 * was typed after it) is taken back out of the lyrics, and its result (`SlashResult`) takes the place of the chord bar until it's closed.
 */
export function FocusWriting({
  open,
  onClose,
  lyrics,
  onChange,
  place,
  onSelectionChange,
  selection,
  cursor,
  spotlight,
  onSpotlight,
  syllables,
  editBar,
  barOnKeyboard,
  placeholder,
  songs,
  songId,
  overrides,
  onNote,
}: {
  open: boolean;
  onClose: () => void;
  lyrics: string;
  onChange: (lyrics: string) => void;
  /** Changes the lyrics where the caret is, as `LyricsPane`'s `place` does, and moves the caret to where it says. */
  place: (insert: (lyrics: string, at: number) => { lyrics: string; cursor: number }) => void;
  onSelectionChange: (start: number) => void;
  /** Set after a chord or section goes in, so the caret moves past it. */
  selection?: { start: number; end: number };
  cursor: number;
  spotlight: boolean;
  onSpotlight: (on: boolean) => void;
  /** The current line's syllables, 0 when it isn't a line of words. */
  syllables: number;
  /** The chord and section bar. */
  editBar: React.ReactNode;
  /** The bar goes over the on-screen keyboard; a Mac has none, so it sits under the page there. */
  barOnKeyboard: boolean;
  placeholder: string;
  /** Every song, for /used. */
  songs: readonly SongSummary[];
  songId: string;
  /** The song's corrected rhyme letters, which /scheme shows. */
  overrides: readonly RhymeOverride[];
  /** /note: this text goes on the end of the song's Notes. */
  onNote: (text: string) => void;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const [scrollY, setScrollY] = useState(0);
  const [ran, setRan] = useState<SlashRun | null>(null);
  // The list the "/" chip opened, and the rhyme last put in the lyrics (so the next one replaces it).
  const [chipOpen, setChipOpen] = useState(false);
  const [inserted, setInserted] = useState('');
  const typedSlash = slashAt(lyrics, cursor);
  const slash = typedSlash ?? (chipOpen ? chipMenu(lyrics, cursor) : null);
  const page = { fontSize: FONT, lineHeight: FONT * 1.6, paddingHorizontal: space.xl, paddingTop: space.md, paddingBottom: space.xxl };
  const margin = gutters(lyrics, overrides, { count: ran?.name === 'count', scheme: ran?.name === 'scheme' });
  const showMargin = ran?.name === 'count' || ran?.name === 'scheme';

  // The word and line it works on are read now, from the lyrics with the command still in them.
  const runSlash = (found: Slash, name: SlashName) => {
    setChipOpen(false);
    setInserted('');
    const note = name === 'note' ? found.arg : '';
    if (note) onNote(note);
    setRan({ name, word: commandWord(lyrics, found), above: lineAbove(lyrics, found.start), note });
    place((l, at) => {
      const now = slashAt(l, at);
      return now ? withoutSlash(l, now) : { lyrics: l, cursor: at };
    });
  };
  // Return in a multiline input arrives as a line break typed at the caret: at the end of a command it runs the first match instead.
  const typed = (next: string) => {
    setChipOpen(false);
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
      songId={songId}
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
  const bar = result ?? (
    <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: c.surface, borderTopColor: c.border, borderTopWidth: 1, paddingLeft: space.md }}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: chipOpen }}
        accessibilityLabel="Commands"
        onPress={() => {
          tap();
          setChipOpen(!chipOpen);
        }}
        style={pressDim({ minHeight: 40, minWidth: 44, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: chipOpen ? c.accent : c.fill })}
      >
        <Text style={{ color: chipOpen ? c.onAccent : c.ink, fontSize: size.body, fontWeight: weight.bold }}>/</Text>
      </Pressable>
      <View style={{ flex: 1 }}>{editBar}</View>
    </View>
  );
  return (
    <Modal visible={open} presentationStyle="fullScreen" animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: c.bg, paddingTop: insets.top }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.lg, paddingVertical: space.sm }}>
          <Chip title="Spotlight" icon="scope" fallback="◎" on={spotlight} onPress={() => onSpotlight(!spotlight)} />
          <HeaderButton icon="checkmark" label="Done" onPress={onClose} fallback="✓" />
        </View>
        <LyricsFont>
          <View style={{ flex: 1, width: '100%', maxWidth: 720, alignSelf: 'center', overflow: 'hidden' }}>
            <TextInput
              value={lyrics}
              {...editing.input}
              onScroll={(e) => setScrollY(e.nativeEvent.contentOffset.y)}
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
            <LyricsTokens lyrics={lyrics} caret={cursor} marks={editing.marks} dim={spotlight} scrollY={scrollY} pad={{ left: space.xl, right: space.xl, top: space.md }} text={{ fontSize: FONT, lineHeight: FONT * 1.6 }} />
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
            {slash ? <SlashMenu slash={slash} typed={typedSlash !== null} onPick={(name) => runSlash(slash, name)} /> : null}
          </View>
        </LyricsFont>
        <View style={{ paddingHorizontal: space.xl, paddingVertical: space.sm, paddingBottom: barOnKeyboard ? space.sm + insets.bottom : space.sm }}>
          {syllables > 0 ? <Text style={{ color: c.inkFaint, fontSize: size.small }}>This line: {syllables} {syllables === 1 ? 'syllable' : 'syllables'}</Text> : null}
          <Text style={{ color: c.inkFaint, fontSize: size.small }}>
            {writtenLines(lyrics)} {writtenLines(lyrics) === 1 ? 'line' : 'lines'}
          </Text>
        </View>
        {barOnKeyboard ? <InputAccessoryView nativeID={FOCUS_BAR_ID}>{bar}</InputAccessoryView> : bar}
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** A number or letter in the margin of a line: as high as the line's first row, in the page's own padding. */
function marginText(color: string) {
  return { position: 'absolute', top: 0, width: space.xl, textAlign: 'center', color, fontSize: size.body, fontWeight: weight.semibold, lineHeight: FONT * 1.6 } as const;
}
