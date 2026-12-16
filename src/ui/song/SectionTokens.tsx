import React, { useState } from 'react';
import { StyleSheet, Text, View, type StyleProp, type TextInputProps, type TextStyle } from 'react-native';
import { focusSpans } from '../../core/focus';
import { TapToFocusInput } from '../kit';
import { radius, useColors } from '../theme';

/** Around a heading's name in the copy, so its pill has room. Non-breaking, so the name stays on one line with them. */
const PAD = '  ';
const PILL_LINE = new RegExp(`^${PAD}.*${PAD}\\n?$`);
const PILL_INSET = 2;

type Pill = { x: number; y: number; width: number; height: number };

/**
 * The lyrics drawn over their own input, with each section heading ("[Verse]") as a pill holding just its name.
 * The input draws its own text transparent under this copy, which has the input's font, size and padding so the
 * two wrap alike (the way Focus writing's Spotlight does). The heading the caret is on is left as written, brackets
 * and all, so it can be edited; `caret` null (the input isn't focused) makes every heading a pill. The file still
 * holds plain "[Verse]". `dim` fades every line but the caret's (Spotlight). `scrollY` is the input's own scroll.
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
  return (
    <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]}>
      <View style={{ paddingLeft: pad.left, paddingRight: pad.right, paddingTop: pad.top, transform: [{ translateY: -scrollY }] }}>
        <View>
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
              const next = e.nativeEvent.lines.filter((l) => PILL_LINE.test(l.text)).map(({ x, y, width, height }) => ({ x, y, width, height }));
              setPills((was) => (was.length === next.length && was.every((p, i) => p.x === next[i].x && p.y === next[i].y && p.width === next[i].width && p.height === next[i].height) ? was : next));
            }}
            style={[text, { color: c.ink }]}
          >
            {focusSpans(lyrics, caret).map((s, i) =>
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
