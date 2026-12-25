import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { SKIP_SECONDS } from '../core/nowPlaying';
import { formatTime } from '../core/timeline';
import { failureText } from '../core/failure';
import { pauseOriginal, resumeOriginal, seekOriginal, stopOriginal, useOriginalPlayback } from '../state/appleMusic';
import { IconButton, Slider } from './kit';
import { OriginalArt } from './OriginalArt';
import { dim, radius, size, space, tabular, useColors, weight } from './theme';
import { useBusy } from './useBusy';

/**
 * A cover's original playing from Apple Music (src/state/appleMusic.ts), under every screen like a song
 * playing on from a closed screen (NowPlayingBar): its art and title, Back 15, Pause or Play, and Stop,
 * with a slider to move to a part to practice. Tapping the title opens the cover. Apple's player owns the
 * lock screen's controls for it.
 */
export function OriginalPlayerBar() {
  const c = useColors();
  const router = useRouter();
  const playback = useOriginalPlayback();
  // Where the slider is while it's being dragged, so the position coming in twice a second doesn't fight it.
  const [dragging, setDragging] = useState<number | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const { busy, run } = useBusy();
  if (!playback) return null;
  const { original, playing, position, duration } = playback;
  return (
    <View style={{ gap: space.sm, padding: space.sm, borderRadius: radius.lg, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Open ${original.title}'s song`}
          onPress={() => {
            router.push({ pathname: '/song/[id]', params: { id: playback.songId } });
          }}
          style={({ pressed }) => ({ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md, opacity: pressed ? dim.pressed : 1 })}
        >
          <OriginalArt artwork={original.artwork} side={40} />
          <View style={{ flex: 1, gap: 1 }}>
            <Text numberOfLines={1} style={{ color: c.ink, fontSize: size.body, fontWeight: weight.bold }}>
              {original.title}
            </Text>
            <Text numberOfLines={1} style={{ color: c.inkSoft, fontSize: size.small }}>
              Original recording
            </Text>
          </View>
        </Pressable>
        <IconButton icon="gobackward.15" label="Back 15 seconds" background={c.fill} onPress={() => seekOriginal(Math.max(0, position - SKIP_SECONDS))} fallback="↺" />
        <IconButton
          icon={playing ? 'pause.fill' : 'play.fill'}
          label={playing ? 'Pause the original' : 'Play the original'}
          color={c.onAccent}
          background={c.accent}
          busy={busy.has('play') && !playing}
          onPress={() => {
            if (playing) pauseOriginal();
            else void run('play', () => resumeOriginal().catch((e) => setProblem(failureText("Couldn't play the song.", e))));
          }}
          fallback={playing ? '❚❚' : '▶'}
        />
        <IconButton icon="stop.fill" label="Stop the original" color={c.onRecord} background={c.record} onPress={stopOriginal} fallback="■" />
      </View>
      {duration > 0 ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <Text style={{ color: c.inkSoft, fontSize: size.tiny, width: 38, ...tabular }}>{formatTime(dragging ?? position)}</Text>
          <View style={{ flex: 1 }}>
            <Slider
              value={dragging ?? position}
              max={duration}
              label="Position in the original recording"
              onChange={setDragging}
              onDone={(v) => {
                setDragging(null);
                seekOriginal(v);
              }}
            />
          </View>
          <Text style={{ color: c.inkSoft, fontSize: size.tiny, width: 38, textAlign: 'right', ...tabular }}>{formatTime(duration)}</Text>
        </View>
      ) : null}
      {problem ? (
        <Text style={{ color: c.danger, fontSize: size.small }} onPress={() => setProblem(null)}>
          {problem}
        </Text>
      ) : null}
    </View>
  );
}
