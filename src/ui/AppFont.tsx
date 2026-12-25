import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { Appearance, Platform, StyleSheet, useWindowDimensions, type TextStyle } from 'react-native';
import { wideScale } from '../core/layout';
import { launchFont, lyricsFontOf, resolveFontFace, textScale, type AppearanceSettings, type FontId } from '../core/appearance';
import { useApp } from '../state/AppState';
import { loadFonts } from './loadFonts';
import { textModules } from './textModules';
import { SchemeContext } from './theme';

/**
 * How the app looks (Settings, Font and text size; Light or dark): every `Text` and `TextInput` draws in
 * the chosen font at the chosen text size, and the lyrics in their own font inside `LyricsFont`.
 *
 * `Text` and `TextInput` are replaced on the `react-native` module object by wrappers that read the font
 * and the size from context, so no screen has to say which font it's in, and one added later is already
 * in it. That works because Metro compiles `import { Text } from 'react-native'` to a member access made
 * when the screen renders, not a binding taken when it's imported. Where each lives is textModules.ts.
 *
 * Rule: a style that sets `fontFamily` at all (even to `undefined`, the system font) is left alone, so a
 * face a screen names itself (a font row's own preview) is never replaced. Text that should follow the
 * app's font must leave `fontFamily` out of its style. Text inside `NoTextScale` keeps its own size
 * (the performance view has its own text size; ear training's staircase is laid out to fit).
 */

/** The font text draws in here: the app's, or the lyrics' inside `LyricsFont`. */
const FontContext = createContext<FontId>('system');
/** The lyrics' font, for `LyricsFont`. */
const LyricsFontContext = createContext<FontId>('system');
/** The font one song's lyrics are in, when it picked its own (Song details); undefined follows Settings. */
const SongLyricsFontContext = createContext<FontId | undefined>(undefined);
/** The weight of the `Text` this one is nested in, which it keeps unless it sets its own (as on iOS). */
const InheritedWeight = createContext<TextStyle['fontWeight']>(undefined);
/** How much larger than its own size text draws (Settings, Text size, times the roomy window's step, src/core/layout.ts). */
const TextScale = createContext(1);

type Props = { style?: unknown; children?: React.ReactNode; [key: string]: unknown };
let patched = false;

/** `props` with the style's `fontSize` and `lineHeight` multiplied. */
function scaledProps(props: Props, flat: TextStyle, scale: number): Props {
  if (flat.fontSize === undefined && flat.lineHeight === undefined) return props;
  const size = flat.fontSize === undefined ? {} : { fontSize: Math.round(flat.fontSize * scale * 2) / 2 };
  const line = flat.lineHeight === undefined ? {} : { lineHeight: Math.round(flat.lineHeight * scale * 2) / 2 };
  return { ...props, style: [props.style, size, line] };
}

/**
 * The props to draw `rawProps` with, in the font and at the size of where it is, and the weight text
 * nested in it inherits (set when it names one). A hook: it reads the font, the size and the weight from context.
 */
function useFontProps(rawProps: Props, isText: boolean): { props: Props; weight?: TextStyle['fontWeight'] } {
  const scale = useContext(TextScale);
  const font = useContext(FontContext);
  const inherited = useContext(InheritedWeight);
  if (font === 'system' && scale === 1) return { props: rawProps };
  const flat = (StyleSheet.flatten(rawProps.style as TextStyle) ?? {}) as TextStyle;
  const props = scale !== 1 ? scaledProps(rawProps, flat, scale) : rawProps;
  // Any opinion about the family stands. `in`, because `fontFamily: undefined` is one too.
  if (font === 'system' || 'fontFamily' in flat) return { props };
  const fontFamily = resolveFontFace(font, flat.fontWeight ?? inherited);
  if (!fontFamily) return { props };
  // The face is the weight: with `fontWeight` left on, iOS would fake a bold over a bold face.
  return { props: { ...props, style: [props.style, { fontFamily, fontWeight: undefined }] }, weight: isText ? flat.fontWeight : undefined };
}

function withWeight(weight: TextStyle['fontWeight'], element: React.ReactNode): React.ReactNode {
  return weight !== undefined ? <InheritedWeight.Provider value={weight}>{element}</InheritedWeight.Provider> : element;
}

function applyPatch() {
  if (patched) return;
  patched = true;
  for (const { name, module, key, render } of textModules()) {
    const Base = module[key] as (React.ComponentType<Props> & { render?: (props: Props, ref: unknown) => React.ReactNode }) | undefined;
    if (!Base) continue;
    const isText = name === 'Text';
    if (render) {
      // The web preview: its exports can't be replaced, so the component's own render is wrapped.
      const original = Base.render!;
      Base.render = (rawProps: Props, ref: unknown) => {
        const { props, weight } = useFontProps(rawProps, isText);
        return withWeight(weight, original(props, ref));
      };
      continue;
    }
    // A plain function: React 19 passes `ref` as a prop, so it reaches `Base` with the rest.
    const WithFont = (rawProps: Props) => {
      const { props, weight } = useFontProps(rawProps, isText);
      return withWeight(weight, <Base {...props} />);
    };
    Object.assign(WithFont, Base); // statics (TextInput.State)
    WithFont.displayName = `AppFont(${name})`;
    Object.defineProperty(module, key, { configurable: true, enumerable: true, get: () => WithFont });
  }
}

// Runs on import: _layout imports this module before anything renders.
applyPatch();

interface AppearanceValue {
  /** The font the app is drawn in now: the chosen one, or the pick made when the app opened. */
  font: FontId;
}

const Value = createContext<AppearanceValue>({ font: 'system' });

/** The font the app is drawn in now (for "Right now the app is in Inter"). */
export function useAppFont(): FontId {
  return useContext(Value).font;
}

/**
 * Holds the app's look for everything below it, from this device's settings. A random font is picked
 * once when the app opens, and again only when the font showing leaves the pool.
 */
export function AppearanceScope({ children }: { children: React.ReactNode }) {
  const { settings } = useApp();
  const { width, height } = useWindowDimensions();
  const a: AppearanceSettings = settings.appearance;
  const [picked, setPicked] = useState<FontId>(() => launchFont(a));
  const [, setLoaded] = useState(false);

  useEffect(() => {
    // Settings are read after the first render: pick again for what was read, unless the font showing still fits.
    setPicked((prev) => (!a.randomFont ? a.font : a.fontPool.includes(prev) ? prev : launchFont(a)));
  }, [a]);

  useEffect(() => {
    // The menus, alerts and keyboard follow the choice too.
    if (Platform.OS !== 'web') Appearance.setColorScheme?.(a.theme === 'automatic' ? 'unspecified' : a.theme);
  }, [a.theme]);

  useEffect(() => {
    // Native builds have the fonts built in (app.json); the web preview loads them, then draws again.
    void loadFonts().then(() => setLoaded(true));
  }, []);

  const value = useMemo(() => ({ font: picked }), [picked]);
  const lyrics = lyricsFontOf(a, picked);
  return (
    <Value.Provider value={value}>
      <SchemeContext.Provider value={a.theme === 'automatic' ? null : a.theme}>
        <FontContext.Provider value={picked}>
          <LyricsFontContext.Provider value={lyrics}>
            <TextScale.Provider value={textScale(a.textSize) * wideScale(width, height)}>{children}</TextScale.Provider>
          </LyricsFontContext.Provider>
        </FontContext.Provider>
      </SchemeContext.Provider>
    </Value.Provider>
  );
}

/**
 * Text below this is in the lyrics' font: the lyrics, the chord sheet and the performance view. `off` puts it back in the
 * app's, for a text box that goes from a line to a section's name: taking `LyricsFont` from around it would make it a new one.
 */
export function LyricsFont({ off, children }: { off?: boolean; children: React.ReactNode }) {
  const app = useContext(FontContext);
  const song = useContext(SongLyricsFontContext);
  const lyrics = useContext(LyricsFontContext);
  return <FontContext.Provider value={off ? app : (song ?? lyrics)}>{children}</FontContext.Provider>;
}

/** Lyrics below this are in the song's own font when it has one (`Song.lyricsFont`), else the one in Settings. */
export function SongLyricsFont({ font, children }: { font: FontId | undefined; children: React.ReactNode }) {
  return <SongLyricsFontContext.Provider value={font}>{children}</SongLyricsFontContext.Provider>;
}

/** Text below this keeps its own size, whatever the text size setting. */
export function NoTextScale({ children }: { children: React.ReactNode }) {
  return <TextScale.Provider value={1}>{children}</TextScale.Provider>;
}

/** The text size setting as a multiplier, for a size worked out in code (a row's height to fit its text). */
export function useTextScale(): number {
  return useContext(TextScale);
}
