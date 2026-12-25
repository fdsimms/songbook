import React from 'react';
import { Text, View } from 'react-native';
import { lineStresses, lineSyllables } from '../../core/words';
import { size, space, useColors } from '../theme';
import { StressDots } from './StressDots';

/** Under the lyrics edited as text: the syllables of the line the cursor is on, and which are stressed. Nothing for a line with no words. */
export function LineCount({ line }: { line: string }) {
  const c = useColors();
  const count = lineSyllables(line);
  if (count === 0) return null;
  const text = { color: c.inkSoft, fontSize: size.small };
  return (
    <View style={{ gap: space.xs }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: space.lg, rowGap: space.xs }}>
        <Text style={text}>
          This line: {count} {count === 1 ? 'syllable' : 'syllables'}
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm }}>
          <Text style={text}>Stress:</Text>
          <StressDots stresses={lineStresses(line)} />
        </View>
      </View>
    </View>
  );
}
