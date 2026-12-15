import React, { useState } from 'react';
import { InputAccessoryView, KeyboardAvoidingView, Modal, Platform, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { focusSpans, writtenLines } from '../../core/focus';
import { LyricsFont } from '../AppFont';
import { Chip } from '../kit';
import { HeaderButton } from '../ScreenHeader';
import { lyricSize, size, space, useColors } from '../theme';

const FOCUS_BAR_ID = 'focus-edit-bar';
const FONT = lyricSize + 2;

/**
 * Focus writing: the lyrics on a bare page, full screen, with nothing but Done, the Spotlight switch, the chord and
 * section bar over the keyboard and the line being written's syllable count (opened from the Focus chip in Edit,
 * src/ui/song/LyricsPane.tsx, which keeps the lyrics, the caret and the bar).
 *
 * With Spotlight on, the input draws its own text transparent over a copy of the lyrics in which every line but
 * the caret's is faded (`focusSpans`). The copy has the input's font, size and padding so the two wrap alike, and
 * it moves with the input's own scrolling.
 */
export function FocusWriting({
  open,
  onClose,
  lyrics,
  onChange,
  onSelectionChange,
  selection,
  cursor,
  spotlight,
  onSpotlight,
  syllables,
  editBar,
  barOnKeyboard,
  placeholder,
}: {
  open: boolean;
  onClose: () => void;
  lyrics: string;
  onChange: (lyrics: string) => void;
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
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const [scrollY, setScrollY] = useState(0);
  const page = { fontSize: FONT, lineHeight: FONT * 1.6, paddingHorizontal: space.xl, paddingTop: space.md, paddingBottom: space.xxl };
  return (
    <Modal visible={open} presentationStyle="fullScreen" animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: c.bg, paddingTop: insets.top }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.lg, paddingVertical: space.sm }}>
          <Chip title="Spotlight" icon="scope" fallback="◎" on={spotlight} onPress={() => onSpotlight(!spotlight)} />
          <HeaderButton icon="xmark" label="Done" onPress={onClose} fallback="×" />
        </View>
        <LyricsFont>
          <View style={{ flex: 1, width: '100%', maxWidth: 720, alignSelf: 'center', overflow: 'hidden' }}>
            {spotlight ? (
              <Text pointerEvents="none" accessible={false} style={[page, { position: 'absolute', top: 0, left: 0, right: 0, color: c.inkFaint, transform: [{ translateY: -scrollY }] }]}>
                {focusSpans(lyrics, cursor).map((s, i) => (
                  <Text key={i} style={{ color: s.current ? c.ink : c.inkFaint }}>
                    {s.text}
                  </Text>
                ))}
              </Text>
            ) : null}
            <TextInput
              value={lyrics}
              onChangeText={onChange}
              onSelectionChange={(e) => onSelectionChange(e.nativeEvent.selection.start)}
              selection={selection}
              onScroll={(e) => setScrollY(e.nativeEvent.contentOffset.y)}
              inputAccessoryViewID={barOnKeyboard ? FOCUS_BAR_ID : undefined}
              multiline
              autoFocus
              placeholder={placeholder}
              placeholderTextColor={c.inkFaint}
              selectionColor={c.accent}
              accessibilityLabel="Lyrics"
              autoCapitalize="sentences"
              style={[page, { flex: 1, color: spotlight ? 'transparent' : c.ink, backgroundColor: 'transparent', textAlignVertical: 'top' }]}
            />
          </View>
        </LyricsFont>
        <View style={{ paddingHorizontal: space.xl, paddingVertical: space.sm, paddingBottom: barOnKeyboard ? space.sm + insets.bottom : space.sm }}>
          {syllables > 0 ? <Text style={{ color: c.inkFaint, fontSize: size.small }}>This line: {syllables} {syllables === 1 ? 'syllable' : 'syllables'}</Text> : null}
          <Text style={{ color: c.inkFaint, fontSize: size.small }}>
            {writtenLines(lyrics)} {writtenLines(lyrics) === 1 ? 'line' : 'lines'}
          </Text>
        </View>
        {barOnKeyboard ? <InputAccessoryView nativeID={FOCUS_BAR_ID}>{editBar}</InputAccessoryView> : editBar}
      </KeyboardAvoidingView>
    </Modal>
  );
}
