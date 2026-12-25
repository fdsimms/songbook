import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { FONTS, fontOption, lyricsFontOf, resolveFontFace, type FontId } from '../../core/appearance';
import { useApp } from '../../state/AppState';
import { useAppFont } from '../AppFont';
import { Mark, pressDim } from '../kit';
import { radius, size, space, useColors, weight } from '../theme';

/** What a song with no font of its own is in: the lyrics font from Settings. */
function useSettingsFontName(): string {
  const { settings } = useApp();
  return `Same as Settings (${fontOption(lyricsFontOf(settings.appearance, useAppFont())).label})`;
}

/** The name of a song's lyrics font, on View's row for it (LyricsView.tsx). */
export function useLyricsFontName(value: FontId | undefined): string {
  const fromSettings = useSettingsFontName();
  return value ? fontOption(value).label : fromSettings;
}

/**
 * View's page for this song's lyrics font (LyricsView.tsx): one of the fonts Settings offers for lyrics, or the
 * one chosen in Settings (the default). A song's own pick covers its lyrics, chord sheet and
 * performance view (`SongLyricsFont`, src/ui/AppFont.tsx).
 */
export function LyricsFontList({ value, onChange, title }: { value: FontId | undefined; title: string; onChange: (font: FontId | undefined) => void }) {
  const c = useColors();
  const fromSettings = useSettingsFontName();
  const rows: { id: FontId | undefined; label: string }[] = [{ id: undefined, label: fromSettings }, ...FONTS.map((f) => ({ id: f.id as FontId | undefined, label: f.label }))];
  return (
    <View style={{ gap: space.sm }}>
      <View accessibilityRole="radiogroup" accessibilityLabel={title} style={{ borderRadius: radius.md, backgroundColor: c.fill, overflow: 'hidden' }}>
        {rows.map((r) => {
          const on = r.id === value;
          return (
            <Pressable
              key={r.id ?? 'settings'}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              onPress={() => onChange(r.id)}
              style={pressDim({ flexDirection: 'row', alignItems: 'center', minHeight: 48, paddingHorizontal: space.md })}
            >
              <Text style={{ flex: 1, color: c.ink, fontSize: size.body, fontFamily: r.id ? resolveFontFace(r.id, weight.regular) : undefined }}>{r.label}</Text>
              <Mark kind="tick" on={on} size={20} />
            </Pressable>
          );
        })}
      </View>
      <Text style={{ color: c.inkSoft, fontSize: size.small }}>Applies to this song only.</Text>
    </View>
  );
}
