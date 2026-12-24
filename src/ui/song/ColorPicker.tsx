import React from 'react';
import { Pressable, View } from 'react-native';
import { SONG_COLORS, type SongColorKey } from '../../core/songColor';
import { Icon, Label } from '../kit';
import { songTileColor } from '../SongTile';
import { dim, radius, space, stroke, useColors } from '../theme';

/** Five to a row, so the ten make two full rows. */
const PER_ROW = 5;
/** Between a picked color and the outline around it, which is drawn in the gap between tiles so picking one moves nothing. */
const OUTLINE = -(space.xxs + stroke.ring);

/**
 * The song's color, as tiles in the colors the song list shows: it colors the song's tile, its picked tab and its
 * recordings on no track. A song starts with one picked from its id (src/core/songColor.ts).
 */
export function ColorPicker({ value, onChange }: { value: SongColorKey; onChange: (color: SongColorKey) => void }) {
  const c = useColors();
  const rows = Array.from({ length: Math.ceil(SONG_COLORS.length / PER_ROW) }, (_, i) => SONG_COLORS.slice(i * PER_ROW, (i + 1) * PER_ROW));
  return (
    <View style={{ gap: space.xs }}>
      <Label>Color</Label>
      <View accessibilityRole="radiogroup" style={{ gap: space.smd }}>
        {rows.map((row) => (
          <View key={row[0].key} style={{ flexDirection: 'row', gap: space.smd }}>
            {row.map((color) => {
              const on = color.key === value;
              return (
                <Pressable
                  key={color.key}
                  accessibilityRole="radio"
                  accessibilityLabel={color.name}
                  accessibilityState={{ checked: on }}
                  onPress={() => onChange(color.key)}
                  style={({ pressed }) => ({ flex: 1, height: 52, borderRadius: radius.lg, backgroundColor: songTileColor(color.key), alignItems: 'center', justifyContent: 'center', cursor: 'pointer', opacity: pressed ? dim.pressed : 1 })}
                >
                  {on ? <Icon name="checkmark" color={c.onTrack} size={20} fallback="✓" /> : null}
                  {on ? <View pointerEvents="none" style={{ position: 'absolute', top: OUTLINE, bottom: OUTLINE, left: OUTLINE, right: OUTLINE, borderRadius: radius.lg - OUTLINE, borderWidth: stroke.ring, borderColor: c.ink }} /> : null}
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>
    </View>
  );
}
