import * as Haptics from 'expo-haptics';
import React, { useMemo, useRef, useState } from 'react';
import { PanResponder, Platform, Text, View } from 'react-native';
import { transposeKey } from '../../core/chords';
import { isAcross, stepsFor, stepsLabel } from '../../core/swipeTranspose';
import type { Song } from '../../core/types';
import { radius, size, space, useColors, weight } from '../theme';

/**
 * The Key pill in the Lyrics tab's View panel, just above the lyrics. Drag a finger along it to move every chord: a half step per 24 points,
 * rightward up (src/core/swipeTranspose.ts). The lyrics show the chords where they'd land while the finger
 * is down (`onPreview`), and lifting the finger makes the move as one change (`onCommit`), so one undo takes
 * it back. Sliding back to where it started and lifting changes nothing. The Transpose row below the lyrics
 * stays for stepping one half step at a time.
 */
export function KeySwipe({ song, onPreview, onCommit }: { song: Song; onPreview: (steps: number) => void; onCommit: (steps: number) => void }) {
  const c = useColors();
  const [steps, setSteps] = useState(0);
  const latest = useRef({ onPreview, onCommit });
  latest.current = { onPreview, onCommit };
  const last = useRef(0);

  const move = (to: number) => {
    if (to === last.current) return;
    last.current = to;
    if (Platform.OS === 'ios') void Haptics.selectionAsync();
    setSteps(to);
    latest.current.onPreview(to);
  };
  const finish = (commit: boolean) => {
    const done = last.current;
    last.current = 0;
    setSteps(0);
    latest.current.onPreview(0);
    if (commit && done !== 0) latest.current.onCommit(done);
  };

  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        // A mostly up-and-down drag is the page scrolling, so only a swipe along the pill is taken.
        onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dx) > 6 && isAcross(g.dx, g.dy),
        onPanResponderTerminationRequest: () => false,
        onPanResponderMove: (_e, g) => move(stepsFor(g.dx)),
        onPanResponderRelease: () => finish(true),
        onPanResponderTerminate: () => finish(false),
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const key = song.key.trim();
  const shown = key ? transposeKey(key, steps) : '';
  const badge = stepsLabel(steps);
  return (
    <View
      {...responder.panHandlers}
      accessible
      accessibilityLabel={key ? `Key of ${key}` : 'Chords'}
      accessibilityHint="Swipe right to move the chords up, left to move them down"
      style={{ flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: space.sm, backgroundColor: c.fill, borderRadius: radius.pill, paddingHorizontal: space.md, paddingVertical: space.xsm, borderWidth: 1, borderColor: steps === 0 ? 'transparent' : c.accent }}
    >
      <Text style={{ color: c.inkSoft, fontSize: size.small }}>{'\u2039'}</Text>
      <Text style={{ color: c.ink, fontSize: size.body, fontWeight: weight.medium }}>{key ? `Key of ${shown}` : 'Chords'}</Text>
      <Text style={{ color: c.inkSoft, fontSize: size.small }}>{'\u203A'}</Text>
      {/* Keeps its width so the pill doesn't change size as the badge comes and goes. */}
      <Text style={{ color: steps === 0 ? 'transparent' : c.accent, fontSize: size.small, fontWeight: weight.medium, minWidth: 28 }}>{badge || '+0'}</Text>
    </View>
  );
}
