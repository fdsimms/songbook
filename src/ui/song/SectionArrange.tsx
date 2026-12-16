import React from 'react';
import { View } from 'react-native';
import { copyName, duplicateSection, moveSectionTo, moveTargets } from '../../core/arrange';
import { newId } from '../../core/id';
import { songLength } from '../../core/timeline';
import type { Section, Song } from '../../core/types';
import type { Change } from '../../state/useSong';
import { Body, Button, Chips } from '../kit';
import { space } from '../theme';
import { HelpLabel, SubLabel } from './EffectParts';

/**
 * In a section's panel: playing it twice, or moving it, with every track's clips and lines in it
 * (src/core/arrange.ts). The rest of the song moves to make room, and each is one edit for Undo.
 */
export function SectionArrange({ song, section, change, disabled }: { song: Song; section: Section; change: Change; disabled: boolean }) {
  const targets = moveTargets(song, section.id, songLength(song));
  const copy = copyName(section.name, song.sections.map((s) => s.name));
  return (
    <View style={{ gap: space.sm }}>
      <HelpLabel name="With everything in it" text={`Play it twice puts a copy, ${copy}, right after it.${targets.length > 0 ? ' Moving it takes it out and puts it in where you pick.' : ''} Every track's clips and lines go with the section, and the rest of the song moves to make room.`}>
        <SubLabel>With everything in it</SubLabel>
      </HelpLabel>
      <View style={{ flexDirection: 'row' }}>
        <Button
          title="Play it twice"
          icon="plus.square.on.square"
          small
          disabled={disabled}
          accessibilityLabel={`Put a copy of ${section.name} and everything in it right after it`}
          onPress={() => change((s) => duplicateSection(s, section.id, newId, new Date()), { now: true })}
        />
      </View>
      {targets.length > 0 ? (
        <View style={{ gap: space.xs }}>
        <Body>Move it</Body>
        <Chips
          options={targets.map((t) => ({ value: t.at, title: t.title }))}
          value={null}
          onPick={(at) => change((s) => moveSectionTo(s, section.id, at, newId, new Date()), { now: true })}
          label={(title) => `Move ${section.name} and everything in it ${title === 'At the end' ? 'to the end' : title.replace(/^Before/, 'before')}`}
          disabled={disabled}
        />
        </View>
      ) : null}
    </View>
  );
}
