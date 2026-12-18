import { useRouter } from 'expo-router';
import React from 'react';
import { COLUMN } from '../../core/layout';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { APP_FONTS, FONTS, fontOption, resolveFontFace, TEXT_SIZES, togglePoolFont, type AppearanceSettings, type FontOption } from '../../core/appearance';
import { useApp } from '../../state/AppState';
import { useAppFont } from '../AppFont';
import { Group, Icon, Row, Segmented, Switch } from '../kit';
import { HelpGroup } from '../TermHelp';
import { ScreenHeader } from '../ScreenHeader';
import { radius, size, space, stroke, useColors, useContentMax, weight } from '../theme';

/**
 * Settings, Font and text size: how large the text is, the app's font (or a different one of several
 * each time it opens), and the lyrics' own font, picked on a screen of its own (`LyricsFontScreen`). This device only.
 */
export function FontSettingsScreen() {
  const contentWidth = useContentMax(COLUMN.form);
  const c = useColors();
  const { settings, updateSettings } = useApp();
  const a = settings.appearance;
  const showing = useAppFont();
  const save = (changes: Partial<AppearanceSettings>) => void updateSettings((now) => ({ appearance: { ...now.appearance, ...changes } }));
  const inset = { paddingHorizontal: space.lg, paddingVertical: space.md, gap: space.sm };
  const router = useRouter();

  return (
    <View style={{ flex: 1 }}>
      <ScreenHeader title="Font and text size" column={COLUMN.form} />
      <ScrollView contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxl, gap: space.xl, maxWidth: contentWidth, width: '100%', alignSelf: 'center' }}>
        <HelpGroup title="Text size" help={{ name: 'Text size', text: 'Makes the text larger on every screen, on top of the text size in iOS Settings. Applies to this device only.' }}>
          <View style={inset}>
            <Segmented options={TEXT_SIZES.map((t) => ({ value: t.value, label: t.label }))} value={a.textSize} onChange={(textSize) => save({ textSize })} />
          </View>
        </HelpGroup>

        <Group
          title="App font"
          footer={[
            'Applies to every screen. The fonts are bundled with the app, so nothing downloads.',
            a.randomFont ? `Right now the app is in ${fontOption(showing).label}.` : '',
          ]
            .filter(Boolean)
            .join(' ')}
        >
          <Row title="Random font" subtitle={a.randomFont ? 'Opens the app in one of the checked fonts each time.' : 'Pick one font, or turn this on to choose several.'}>
            <Switch
              value={a.randomFont}
              accessibilityLabel="Random font"
              onValueChange={(randomFont) => save(randomFont ? { randomFont, fontPool: a.fontPool.length ? a.fontPool : [a.font] } : { randomFont })}
            />
          </Row>
          {APP_FONTS.map((f) => {
            const inPool = a.fontPool.includes(f.id);
            return (
              <FontRow
                key={f.id}
                font={f}
                kind={a.randomFont ? 'checkbox' : 'radio'}
                on={a.randomFont ? inPool : a.font === f.id}
                // Leaving random on with one font is allowed; the last one can't be unchecked.
                onPress={() => save(a.randomFont ? { fontPool: togglePoolFont(a.fontPool, f.id) } : { font: f.id })}
              />
            );
          })}
        </Group>

        <HelpGroup title="Lyrics and chords" help={{ name: 'Lyrics font', text: 'Lyrics, the chord sheet and the performance view use this font. The rest of the app uses the app font.' }}>
          <Row title="Lyrics font" onPress={() => router.push('/lyrics-font')}>
            <Text style={{ color: c.inkSoft, fontSize: size.body }}>{a.lyricsFont === 'app' ? 'Same as the app' : fontOption(a.lyricsFont).label}</Text>
          </Row>
        </HelpGroup>
      </ScrollView>
    </View>
  );
}

/** Settings, Font and text size, Lyrics font: the font lyrics, the chord sheet and the performance view use. */
export function LyricsFontScreen() {
  const contentWidth = useContentMax(COLUMN.form);
  const { settings, updateSettings } = useApp();
  const a = settings.appearance;
  const showing = useAppFont();
  const save = (lyricsFont: AppearanceSettings['lyricsFont']) => void updateSettings((now) => ({ appearance: { ...now.appearance, lyricsFont } }));

  return (
    <View style={{ flex: 1 }}>
      <ScreenHeader title="Lyrics font" column={COLUMN.form} />
      <ScrollView contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxl, gap: space.xl, maxWidth: contentWidth, width: '100%', alignSelf: 'center' }}>
        <Group footer="A song can have its own lyrics font, picked under its lyrics.">
          <FontRow font={{ id: showing, label: 'Same as the app', hint: fontOption(showing).label, weights: [] }} kind="radio" on={a.lyricsFont === 'app'} onPress={() => save('app')} />
          {FONTS.map((f) => (
            <FontRow key={f.id} font={f} kind="radio" on={a.lyricsFont === f.id} onPress={() => save(f.id)} />
          ))}
        </Group>
      </ScrollView>
    </View>
  );
}

/** A font to pick: its name in its own face, what it's like, and a check (or a box, choosing several). */
function FontRow({ font, kind, on, onPress }: { font: FontOption; kind: 'radio' | 'checkbox'; on: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole={kind}
      accessibilityState={{ checked: on }}
      accessibilityLabel={`${font.label}. ${font.hint}`}
      onPress={() => {
        onPress();
      }}
    >
      {({ pressed }) => (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md, minHeight: 56, backgroundColor: pressed ? c.fill : undefined }}>
          <View style={{ flex: 1, gap: space.xxs }}>
            {/* The name in its own face: a style naming the family is left alone by the app's font (src/ui/AppFont.tsx). */}
            <Text style={{ color: c.ink, fontSize: size.lead, fontFamily: resolveFontFace(font.id, weight.semibold), fontWeight: font.id === 'system' ? weight.semibold : undefined }}>{font.label}</Text>
            <Text style={{ color: c.inkSoft, fontSize: size.small }}>{font.hint}</Text>
          </View>
          {kind === 'checkbox' ? (
            <View style={{ width: 22, height: 22, borderRadius: radius.xs, borderWidth: stroke.ring, borderColor: on ? c.ink : c.inkFaint, backgroundColor: on ? c.ink : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
              {on ? <Icon name="checkmark" color={c.bg} size={13} fallback="✓" /> : null}
            </View>
          ) : on ? (
            <Icon name="checkmark" color={c.ink} size={17} fallback="✓" />
          ) : null}
        </View>
      )}
    </Pressable>
  );
}
