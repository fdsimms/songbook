import React, { useState } from 'react';
import { StyleSheet, Text, View, type StyleProp, type TextInputProps, type TextStyle } from 'react-native';
import { focusSpans } from '../../core/focus';
import { repeatHint, repeatsIn } from '../../core/repeats';
import { endOf, pieces, startOf, type Range } from '../../core/textEdit';
import { soundPieces, type SoundMark } from '../../core/soundMarks';
import { useTextEditing } from '../../state/textEditing';
import { TapToFocusInput } from '../kit';
import { radius, selectionWash, size, space, trackColors, useColors, useIsDark, type Colors } from '../theme';

/** Around a heading's name in the copy, so its pill has room. Non-breaking, so the name stays on one line with them. */
const PAD = '  ';
const PILL_LINE = new RegExp(`^${PAD}.*${PAD}\\n?$`);
const PILL_INSET = 2;

/** A heading's pill where it's drawn, and `line`, the line of the lyrics it's on. */
type Pill = { x: number; y: number; width: number; height: number; line: number };

/**
 * The lyrics drawn over their own input, with each section heading ("[Verse]") as a pill holding just its name.
 * The input draws its own text transparent under this copy, which has the input's font, size and padding so the
 * two wrap alike (the way Focus writing's Spotlight does). The heading the caret is on is left as written, brackets
 * and all, so it can be edited; `caret` null (the input isn't focused) makes every heading a pill. The file still
 * holds plain "[Verse]". `dim` fades every line but the caret's (Spotlight). `scrollY` is the input's own scroll.
 * A heading that repeats a section (src/core/repeats.ts) says so beside its pill ("Repeats the Chorus above").
 * `marks` are the selections the input doesn't show (⌘D's other matches, src/state/textEditing.ts), drawn here: a line
 * with one is shown as written and not faded, like the caret's.
 * `sounds` colors the words that sound alike (src/core/soundMarks.ts): on a solid color where they rhyme, underlined
 * where they share only the vowel. Neither changes how wide a word is, so the copy still wraps as the input does.
 */
export function LyricsTokens({
  lyrics,
  caret,
  dim = false,
  scrollY = 0,
  pad,
  text,
  marks = [],
  sounds,
}: {
  lyrics: string;
  caret: number | null;
  marks?: readonly Range[];
  /** The marks on each line, and the one sound to show, or null for all. */
  sounds?: { lines: ReadonlyMap<number, SoundMark[]>; only: string | null };
  dim?: boolean;
  scrollY?: number;
  /** The input's padding, with its border: where its text starts. */
  pad: { left: number; right: number; top: number };
  /** The input's font size and line height. */
  text: { fontSize: number; lineHeight: number };
}) {
  const c = useColors();
  const isDark = useIsDark();
  const [pills, setPills] = useState<Pill[]>([]);
  const spans = focusSpans(lyrics, caret);
  const repeats = repeatsIn(lyrics);
  return (
    <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]}>
      <View style={{ paddingLeft: pad.left, paddingRight: pad.right, paddingTop: pad.top, transform: [{ translateY: -scrollY }] }}>
        <View>
          {pills.map((p, i) => {
            const repeat = repeats.get(p.line);
            return repeat ? (
              <Text
                key={`hint${i}`}
                numberOfLines={1}
                style={{ position: 'absolute', left: p.x + p.width + space.sm, top: p.y, right: 0, height: p.height, lineHeight: p.height, color: c.inkFaint, fontSize: size.small }}
              >
                {repeatHint(repeat)}
              </Text>
            ) : null;
          })}
          {pills.map((p, i) => (
            <View
              key={i}
              style={{
                position: 'absolute',
                left: p.x,
                top: p.y + PILL_INSET,
                width: p.width,
                height: Math.max(0, p.height - PILL_INSET * 2),
                borderRadius: radius.pill,
                backgroundColor: c.accentSoft,
              }}
            />
          ))}
          <Text
            onTextLayout={(e) => {
              // A drawn line ending in a line break ends a line of the lyrics, so counting them says which line a pill is on.
              let line = 0;
              const next: Pill[] = [];
              for (const l of e.nativeEvent.lines) {
                if (PILL_LINE.test(l.text)) next.push({ x: l.x, y: l.y, width: l.width, height: l.height, line });
                if (l.text.endsWith('\n')) line++;
              }
              setPills((was) => (was.length === next.length && was.every((p, i) => p.x === next[i].x && p.y === next[i].y && p.width === next[i].width && p.height === next[i].height && p.line === next[i].line) ? was : next));
            }}
            style={[text, { color: c.ink }]}
          >
            {(() => {
              let offset = 0;
              return spans.map((s, i) => {
                const from = offset;
                offset += s.text.length;
                // The line break belongs to the next line for a caret, so one at the start of a line is drawn there.
                const lineEnd = from + s.text.replace(/\n$/, '').length;
                const marked = marks.filter((m) => (startOf(m) === endOf(m) ? m.head >= from && m.head <= lineEnd : startOf(m) < offset && endOf(m) > from));
                if (marked.length) {
                  return (
                    <Text key={i}>
                      {pieces(s.text, from, marked).map((p, j) =>
                        p.kind === 'caret' ? (
                          <View key={j} style={{ width: 0, height: text.fontSize }}>
                            <View style={{ position: 'absolute', left: -1, top: 0, width: 2, height: text.fontSize * 1.2, backgroundColor: c.accent }} />
                          </View>
                        ) : (
                          <Text key={j} style={p.kind === 'selected' ? { backgroundColor: selectionWash(c) } : undefined}>
                            {p.text}
                          </Text>
                        ),
                      )}
                    </Text>
                  );
                }
                return s.section !== null && !s.current ? (
                  <Text key={i} style={{ color: c.accent }}>
                    {PAD + s.section + PAD + (s.text.endsWith('\n') ? '\n' : '')}
                  </Text>
                ) : (
                  <Text key={i} style={{ color: dim && !s.current ? c.inkFaint : c.ink }}>
                    {sounds?.lines.has(i)
                      ? soundPieces(s.text, sounds.lines.get(i)!, sounds.only).map((p, j) =>
                          p.mark ? (
                            <Text key={j} style={soundStyle(p.mark, c, isDark)}>
                              {p.text}
                            </Text>
                          ) : (
                            p.text
                          ),
                        )
                      : s.text}
                  </Text>
                );
              });
            })()}
          </Text>
        </View>
      </View>
    </View>
  );
}

function soundStyle(mark: SoundMark, c: Colors, isDark: boolean): TextStyle {
  if (mark.rhymes) return { backgroundColor: trackColors.block[mark.color], color: c.onTrack };
  return { textDecorationLine: 'underline', textDecorationColor: trackColors.line[isDark ? 'dark' : 'light'][mark.color] };
}

/**
 * The lyrics box typed in on the Lyrics tab itself: a `TapToFocusInput` with `LyricsTokens` over it. `cursor` is where the caret is,
 * used only while the box has focus. Its `style` sets the padding, border, font size and line height the copy follows.
 */
export function TokenLyricsInput({
  cursor,
  style,
  onFocus,
  onBlur,
  onChangeText,
  onSelectionChange,
  selection,
  ...input
}: TextInputProps & { value: string; cursor: number; style: StyleProp<TextStyle> }) {
  const c = useColors();
  const [focused, setFocused] = useState(false);
  // Several selections at once (⌘D), the others drawn by `LyricsTokens`.
  const editing = useTextEditing({ value: input.value, onChangeText, onSelectionChange, selection, multi: true });
  const flat = StyleSheet.flatten(style) as TextStyle;
  const edge = (flat.borderWidth ?? 0) + ((flat.padding as number | undefined) ?? 0);
  return (
    <View>
      <TapToFocusInput
        {...input}
        textShortcuts={false}
        onChangeText={editing.input.onChangeText}
        onSelectionChange={editing.input.onSelectionChange}
        selection={editing.input.selection}
        selectionColor={c.accent}
        style={[style, { color: 'transparent' }]}
        onFocus={(e) => {
          setFocused(true);
          editing.input.onFocus();
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          editing.input.onBlur();
          onBlur?.(e);
        }}
      />
      <LyricsTokens
        lyrics={input.value}
        caret={focused ? cursor : null}
        marks={editing.marks}
        pad={{ left: edge, right: edge, top: edge }}
        text={{ fontSize: flat.fontSize ?? size.body, lineHeight: flat.lineHeight ?? 24 }}
      />
    </View>
  );
}
