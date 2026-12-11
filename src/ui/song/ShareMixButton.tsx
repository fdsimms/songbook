import React from 'react';
import { sectionLabels } from '../../core/sectionClip';
import type { Section } from '../../core/types';
import { Button } from '../kit';
import { MoreMenu } from '../MoreMenu';

/** What Share mix was asked to share: the whole song, or one section as an alarm clip (`shareSection`). */
export type SharePick = { section: Section; label: string } | null;

/**
 * Layers' Share mix. With no sections it shares the whole song at once; with some, it asks first:
 * the whole song, or one section as an alarm sound (src/core/sectionClip.ts).
 */
export function ShareMixButton({ sections, busy, disabled, onShare }: { sections: readonly Section[]; busy: boolean; disabled: boolean; onShare: (pick: SharePick) => void }) {
  const button = (onPress: () => void) => <Button title="Share mix" icon="square.and.arrow.up" small busy={busy} disabled={disabled} onPress={onPress} />;
  if (sections.length === 0) return button(() => onShare(null));
  const labels = sectionLabels(sections);
  return (
    <MoreMenu
      label="Share mix"
      title="Share mix"
      trigger={button}
      items={[
        { title: 'The whole song', onPress: () => onShare(null) },
        ...sections.map((section, i) => ({ title: `${labels[i]} as an alarm sound`, onPress: () => onShare({ section, label: labels[i] }) })),
      ]}
    />
  );
}
