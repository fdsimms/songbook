import React, { useState } from 'react';
import { View } from 'react-native';
import { space, useColors } from '../theme';
import { ChordPicks, Pick, PickLine, PickRow, SectionPicks, SurePicks } from './EditPicks';

/**
 * The bar of buttons for the lyrics as text (LyricsText.tsx): Sections, Chords, and How sure of the line the cursor is on. It sits above the
 * keyboard, or under the text where there is no on-screen keyboard. The buttons only report what was tapped; where
 * it goes in the lyrics is `insertSection` and `insertChord` (src/core/chords.ts).
 */
export function EditBar({ lyrics, onSection, chords, sure }: { lyrics: string; onSection: (name: string) => void; chords: Omit<React.ComponentProps<typeof ChordPicks>, 'lyrics'>; sure: React.ComponentProps<typeof SurePicks> }) {
  const c = useColors();
  const [mode, setMode] = useState<'sections' | 'chords' | 'sure'>('sections');
  return (
    <View style={{ backgroundColor: c.surface, borderTopColor: c.border, borderTopWidth: 1, paddingHorizontal: space.md, paddingVertical: space.sm }}>
      <PickRow>
        <Pick label="Sections" on={mode === 'sections'} onPress={() => setMode('sections')} />
        <Pick label="Chords" on={mode === 'chords'} onPress={() => setMode('chords')} />
        <Pick label="How sure" a11y="How sure you are of this line" on={mode === 'sure'} onPress={() => setMode('sure')} />
        <PickLine />
        {mode === 'sections' ? <SectionPicks lyrics={lyrics} onSection={onSection} /> : mode === 'chords' ? <ChordPicks lyrics={lyrics} {...chords} /> : <SurePicks {...sure} />}
      </PickRow>
    </View>
  );
}
