import { usePathname } from 'expo-router';
import React from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { errorDetail } from '../core/failure';
import { guitarChoices, pickedSound } from '../core/guitar';
import { useApp } from '../state/AppState';
import { switchGuitar, useGuitar } from '../state/guitar';
import { pickGuitarSound } from '../state/guitarSounds';
import { useSavedSounds } from '../state/useSavedSounds';
import { useTextScale } from './AppFont';
import { Icon, pressDim, Switch } from './kit';
import { MoreMenu } from './MoreMenu';
import { appear } from './motion';
import { tileCorner } from './SongTile';
import { size, space, trackColors, useColors, weight } from './theme';

/** The guitar's tile, as tall as the two lines beside it. */
const TILE = 28;

/**
 * The guitar in an open song (src/state/guitar.ts), over the song's own player: that it's on, its sound, which a tap changes, and its
 * switch. Switched off here, the line stays, to switch it on again, until the song is left. `OtherPlayingLine` draws it.
 */
export function GuitarLine({ background, height, slim: short }: { background: string; height: number; /** One line of words, on a phone turned sideways. */ slim: boolean }) {
  const c = useColors();
  // Two lines of larger text are taller than the bar.
  const slim = useTextScale() > 1.1 || short;
  const path = usePathname();
  const { storage } = useApp();
  const { sounds } = useSavedSounds(storage);
  const { guitar, status } = useGuitar();
  if (!guitar) return null;
  const track = pickedSound(guitar);
  const on = status.kind === 'on' || status.kind === 'starting';
  const title = on ? 'Guitar is on' : 'Guitar is off';
  return (
    <Animated.View entering={appear} style={{ height, flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.lg, borderTopWidth: 1, borderTopColor: c.border, backgroundColor: background }}>
      <View style={{ flex: 1, flexDirection: 'row' }}>
        <MoreMenu
          label={`${title}, ${track.name}. Change its sound.`}
          title="Guitar sound"
          items={guitarChoices(sounds).map((s, i, all) => ({
            title: s.name,
            checked: s.id === track.id,
            group: !!s.saved && !all[i - 1]?.saved,
            onPress: () => void pickGuitarSound(s).catch((e) => Alert.alert(`Couldn't use ${s.name}`, errorDetail(e))),
          }))}
          trigger={(open) => (
            <Pressable accessibilityRole="button" accessibilityLabel={`${title}, ${track.name}. Change its sound.`} onPress={open} style={pressDim({ minHeight: height - 1, flexDirection: 'row', alignItems: 'center', gap: space.smd, cursor: 'pointer' })}>
              <View style={{ width: TILE, height: TILE, borderRadius: tileCorner(TILE), alignItems: 'center', justifyContent: 'center', backgroundColor: trackColors.block[(track.color ?? 0) % trackColors.block.length] }}>
                <Icon name="guitars" size={16} color={c.onTrack} fallback="♬" />
              </View>
              <View style={slim ? { flexDirection: 'row', alignItems: 'center', gap: space.sm } : null}>
                <Text numberOfLines={1} style={{ color: c.ink, fontSize: size.small, lineHeight: 18, fontWeight: weight.semibold }}>{title}</Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
                  <Text numberOfLines={1} style={{ color: c.inkSoft, fontSize: size.caption, lineHeight: 16 }}>{track.name}</Text>
                  <Icon name="chevron.down" size={9} color={c.inkSoft} fallback="▾" />
                </View>
              </View>
            </Pressable>
          )}
        />
      </View>
      <Switch accessibilityLabel="Guitar" value={on} busy={status.kind === 'starting'} onValueChange={(next) => switchGuitar(next, path)} />
    </Animated.View>
  );
}
