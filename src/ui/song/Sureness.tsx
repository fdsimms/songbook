import React from 'react';
import { View } from 'react-native';
import type { SurenessLevel } from '../../core/types';
import { stroke, useColors } from '../theme';

/** How far a level fills its dot, from the bottom: nothing for a placeholder, all of it for done. */
const FILL: Record<SurenessLevel, number> = { placeholder: 0, unsure: 0.34, mostly: 0.67, done: 1 };

/**
 * How sure the writer is of a line, as a small circle that fills up as the line gets more finished
 * (src/core/sureness.ts): a dashed ring for a placeholder, to full for done. A line with no mark is a
 * faint dotted ring, so there is still something to tap. Shape and fill carry it, not color.
 */
export function SurenessDot({ level, scale = 1 }: { level: SurenessLevel | null; scale?: number }) {
  const c = useColors();
  const d = 14 * scale;
  return (
    <View
      style={{
        width: d,
        height: d,
        borderRadius: d / 2,
        borderWidth: stroke.ring,
        borderColor: level ? c.ink : c.inkFaint,
        borderStyle: level === null ? 'dotted' : level === 'placeholder' ? 'dashed' : 'solid',
        overflow: 'hidden',
        justifyContent: 'flex-end',
      }}
    >
      {level && FILL[level] > 0 ? <View style={{ height: `${FILL[level] * 100}%`, backgroundColor: c.ink }} /> : null}
    </View>
  );
}
