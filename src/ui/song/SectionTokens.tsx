import React, { useState } from 'react';
import { StyleSheet, Text, View, type StyleProp, type TextInputProps, type TextStyle } from 'react-native';
import { focusSpans } from '../../core/focus';
import { repeatHint, repeatsIn } from '../../core/repeats';
import { TapToFocusInput } from '../kit';
import { radius, size, space, useColors } from '../theme';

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
 */
export function LyricsTokens({
  lyrics,
  caret,
  dim = false,
  scrollY = 0,
  pad,
  text,
}: {
  lyrics: string;
  caret: number | null;
  dim?: boolean;
  scrollY?: number;
  /** The input's padding, with its border: where its text starts. */
  pad: { left: number; right: number; top: number };
  /** The input's font size and line height. */
  text: { fontSize: number; lineHeight: number };
}) {
  const c = useColors();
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
            {spans.map((s, i) =>
              s.section !== null && !s.current ? (
                <Text key={i} style={{ color: c.accent }}>
                  {PAD + s.section + PAD + (s.text.endsWith('\n') ? '\n' : '')}
                </Text>
              ) : (
                <Text key={i} style={{ color: dim && !s.current ? c.inkFaint : c.ink }}>
                  {s.text}
                </Text>
              ),
            )}
          </Text>
        </View>
      </View>
    </View>
  );
}

/**
 * The lyrics box of the Edit tab: a `TapToFocusInput` with `LyricsTokens` over it. `cursor` is where the caret is,
 * used only while the box has focus. Its `style` sets the padding, border, font size and line height the copy follows.
 */
export function TokenLyricsInput({ cursor, style, onFocus, onBlur, ...input }: TextInputProps & { value: string; cursor: number; style: StyleProp<TextStyle> }) {
  const [focused, setFocused] = useState(false);
  const flat = StyleSheet.flatten(style) as TextStyle;
  const edge = (flat.borderWidth ?? 0) + ((flat.padding as number | undefined) ?? 0);
  return (
    <View>
      <TapToFocusInput
        {...input}
        style={[style, { color: 'transparent' }]}
        onFocus={(e) => {
          setFocused(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          onBlur?.(e);
        }}
      />
      <LyricsTokens
        lyrics={input.value}
        caret={focused ? cursor : null}
        pad={{ left: edge, right: edge, top: edge }}
        text={{ fontSize: flat.fontSize ?? 16, lineHeight: flat.lineHeight ?? 24 }}
      />
    </View>
  );
}
