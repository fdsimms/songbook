import React, { useCallback } from 'react';
import { Pressable, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { HINTS, songHint, withHintSeen, type Hint, type HintId } from '../core/hints';
import { isSampleSong } from '../core/sampleSong';
import type { Song } from '../core/types';
import { useApp } from '../state/AppState';
import { pressDim } from './kit';
import { radius, size, space, useColors, weight } from './theme';

/** Puts a note away for good on this device. */
export function useDismissHint(): (id: HintId) => void {
  const { settings, updateSettings } = useApp();
  const seen = settings.hintsSeen;
  return useCallback((id) => void updateSettings({ hintsSeen: withHintSeen(seen, id) }), [seen, updateSettings]);
}

/** A note shown once where it's about, with "Got it" to put it away (src/core/hints.ts). */
export function HintNote({ id, hint }: { id: HintId; hint: Hint }) {
  const c = useColors();
  const dismiss = useDismissHint();
  const { title, lines } = hint;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space.md, padding: space.md, borderRadius: radius.md, backgroundColor: c.accentSoft }}>
      <View style={{ flex: 1, gap: space.xxs }}>
        {title ? <Text style={{ color: c.ink, fontSize: size.small, fontWeight: weight.semibold }}>{title}</Text> : null}
        {lines.map((l) => (
          <Text key={l.text} style={{ color: c.ink, fontSize: size.small, lineHeight: 20 }}>
            {l.strong ? <Text style={{ fontWeight: weight.bold }}>{l.strong} </Text> : null}
            {l.text}
          </Text>
        ))}
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="Got it, hide this note" hitSlop={12} onPress={() => dismiss(id)} style={pressDim({ minHeight: 24, justifyContent: 'center' })}>
        <Text style={{ color: c.accent, fontSize: size.small, fontWeight: weight.semibold }}>Got it</Text>
      </Pressable>
    </View>
  );
}

/** The note a song's tab shows now, if any (`songHint`): the sample song's "Try it", or what the track buttons do. */
export function SongHint({ tab, song, mixer, style }: { tab: 'lyrics' | 'takes' | 'tracks'; song: Song; mixer?: boolean; /** The space around it, for a pane without its own. */ style?: StyleProp<ViewStyle> }) {
  const { settings } = useApp();
  const id = songHint(tab, { sample: isSampleSong(song), tracks: song.tracks.length, mixer }, settings.hintsSeen);
  return id ? (
    <View style={style}>
      <HintNote id={id} hint={HINTS[id]} />
    </View>
  ) : null;
}
