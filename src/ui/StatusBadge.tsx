import React from 'react';
import { Text, View } from 'react-native';
import { SAMPLE_BADGE } from '../core/sampleSong';
import type { SongStatus } from '../core/types';
import { radius, size, space, tabular, useColors, weight } from './theme';

/** A song's status as a word. `writing` is shown as Sketch; the files keep the word they always had. */
export const STATUS_LABEL: Record<SongStatus, string> = {
  idea: 'Idea',
  writing: 'Sketch',
  demo: 'Demo',
  done: 'Done',
};

/** The statuses as the song list's filters name them. */
export const STATUS_PLURAL: Record<SongStatus, string> = {
  idea: 'Ideas',
  writing: 'Sketches',
  demo: 'Demos',
  done: 'Done',
};

/**
 * The one small label the app uses beside a name: a song's status, Cover, an album's kind, Latest on a take, a count.
 * Gray (`plain`) by default, so the song's color stays the only color on its row; `accent` for the one that should
 * catch the eye; `onColor` on a song's colored card.
 */
export function Badge({ text, tone = 'plain', onColor }: { text: string; tone?: 'plain' | 'accent'; onColor?: boolean }) {
  const c = useColors();
  const bg = onColor ? 'rgba(255, 255, 255, 0.2)' : tone === 'accent' ? c.accentSoft : c.fill;
  const ink = onColor ? c.onColor : tone === 'accent' ? c.accent : c.inkSoft;
  return (
    <View style={{ alignSelf: 'center', backgroundColor: bg, borderRadius: radius.xs, paddingHorizontal: space.sm, paddingVertical: space.xxs }}>
      <Text numberOfLines={1} style={{ color: ink, fontSize: size.caption, fontWeight: weight.semibold, ...tabular }}>
        {text}
      </Text>
    </View>
  );
}

/** Where a song is: every status looks alike. */
export function StatusBadge({ status }: { status: SongStatus }) {
  return <Badge text={STATUS_LABEL[status]} />;
}

/** On the song a new device starts with (src/core/sampleSong.ts), in place of its status. */
export function SampleBadge({ onColor }: { onColor?: boolean }) {
  return <Badge text={SAMPLE_BADGE} onColor={onColor} />;
}

/** On a cover's row, beside its status (`Song.kind`, src/core/cover.ts). `onColor` for a song's colored card. */
export function CoverBadge({ onColor }: { onColor?: boolean }) {
  return <Badge text="Cover" onColor={onColor} />;
}
