import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { FONTS, fontOption, lyricsFontOf, resolveFontFace, type FontId } from '../../core/appearance';
import { useApp } from '../../state/AppState';
import { useAppFont } from '../AppFont';
import { Icon, tap } from '../kit';
import { radius, size, space, useColors, weight } from '../theme';

/**
 * This song's lyrics font, under its lyrics on the Lyrics tab: one of the fonts Settings offers for lyrics, or the
 * one chosen in Settings (the default). A song's own pick covers its lyrics, chord sheet and
 * performance view (`SongLyricsFont`, src/ui/AppFont.tsx).
 */
export function LyricsFontPicker({ value, onChange, title }: { value: FontId | undefined; title: string; onChange: (font: FontId | undefined) => void }) {
  const c = useColors();
  const { settings } = useApp();
  const appFont = useAppFont();
  const [open, setOpen] = useState(false);
  const fromSettings = lyricsFontOf(settings.appearance, appFont);
  const current = value ? fontOption(value).label : `Same as Settings (${fontOption(fromSettings).label})`;
  const rows: { id: FontId | undefined; label: string; face: FontId | undefined }[] = [
    { id: undefined, label: `Same as Settings (${fontOption(fromSettings).label})`, face: undefined },
    ...FONTS.map((f) => ({ id: f.id as FontId | undefined, label: f.label, face: f.id })),
  ];
  return (
    <View style={{ gap: space.xs }}>
      <Text style={{ color: c.inkSoft, fontSize: size.small, fontWeight: weight.medium }}>{title}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${title}: ${current}. ${open ? 'Hides' : 'Shows'} the fonts.`}
        onPress={() => {
          tap();
          setOpen(!open);
        }}
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 48, paddingHorizontal: space.md, borderRadius: radius.md, backgroundColor: c.fill, opacity: pressed ? 0.7 : 1 })}
      >
        <Text style={{ flex: 1, color: c.ink, fontSize: size.body, fontFamily: value ? resolveFontFace(value, weight.regular) : undefined }}>{current}</Text>
        <Icon name={open ? 'chevron.up' : 'chevron.down'} color={c.inkSoft} size={12} fallback={open ? '⌃' : '⌄'} />
      </Pressable>
      {open ? (
        <View accessibilityRole="radiogroup" style={{ borderRadius: radius.md, backgroundColor: c.fill, overflow: 'hidden' }}>
          {rows.map((r) => {
            const on = r.id === value;
            return (
              <Pressable
                key={r.id ?? 'settings'}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                onPress={() => {
                  tap();
                  onChange(r.id);
                }}
                style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', minHeight: 48, paddingHorizontal: space.md, opacity: pressed ? 0.7 : 1 })}
              >
                <Text style={{ flex: 1, color: c.ink, fontSize: size.body, fontFamily: r.face ? resolveFontFace(r.face, weight.regular) : undefined }}>{r.label}</Text>
                {on ? <Icon name="checkmark" color={c.ink} size={15} fallback="✓" /> : null}
              </Pressable>
            );
          })}
        </View>
      ) : null}
      <Text style={{ color: c.inkFaint, fontSize: size.small }}>Applies to this song only.</Text>
    </View>
  );
}
