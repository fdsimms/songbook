import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { FADE_SHAPES, fadeShapeOf, setFadeShape } from '../../core/fadeShape';
import type { Clip } from '../../core/types';
import { useTextScale } from '../AppFont';
import { Label, pressDim, tap } from '../kit';
import { dim, radius, size, space, stroke, useColors } from '../theme';
import { FadePicture } from './FadeCurve';

/** How a clip's two fades rise and fall: a picture for each shape (src/core/fadeShape.ts). Picking one where there's no fade makes a short one. */
export function ClipFades({ clip, set, disabled }: { clip: Clip; set: (next: Clip) => void; disabled: boolean }) {
  return (
    <View style={{ gap: space.sm }}>
      <Label>Fades</Label>
      <FadeRow label="Fade in" edge="in" clip={clip} set={set} disabled={disabled} />
      <FadeRow label="Fade out" edge="out" clip={clip} set={set} disabled={disabled} />
    </View>
  );
}

function FadeRow({ label, edge, clip, set, disabled }: { label: string; edge: 'in' | 'out'; clip: Clip; set: (next: Clip) => void; disabled: boolean }) {
  const c = useColors();
  // The labels' column grows with the text, so the two rows of pictures stay lined up.
  const scale = useTextScale();
  const picked = fadeShapeOf(clip, edge);
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm, opacity: disabled ? dim.disabled : 1 }}>
      <Text style={{ minWidth: 72 * scale, color: c.ink, fontSize: size.body }}>{label}</Text>
      <View accessibilityRole="radiogroup" accessibilityLabel={`${label} shape`} style={{ flexGrow: 1, flexDirection: 'row', gap: space.xsm }}>
        {FADE_SHAPES.map(({ shape, name }) => {
          const on = picked === shape;
          return (
            <Pressable
              key={shape}
              accessibilityRole="radio"
              accessibilityState={{ checked: on, disabled }}
              accessibilityLabel={name}
              disabled={disabled}
              onPress={() => {
                tap();
                set(setFadeShape(clip, edge, shape));
              }}
              style={pressDim({ flexGrow: 1, minWidth: 44, maxWidth: 72, height: 44, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? c.accentSoft : c.fill, cursor: 'pointer' })}
            >
              <FadePicture shape={shape} edge={edge} color={on ? c.ink : c.inkSoft} />
              {/* Drawn over the button, so picking one doesn't move its picture. */}
              {on ? <View pointerEvents="none" style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, borderRadius: radius.sm, borderWidth: stroke.ring, borderColor: c.accent }} /> : null}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
