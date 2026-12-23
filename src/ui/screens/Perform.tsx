import { useRouter } from 'expo-router';
import { useKeepAwake } from 'expo-keep-awake';
import React, { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, Text, View, type ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { showChord, usableView } from '../../core/chords';
import { fitScroll, nudgeScroll, nudgeSize, PERFORM_SIZES, scrollLabel } from '../../core/perform';
import { gigLines, gigOf, gigSong, setlistStep } from '../../core/setlist';
import { UNTITLED } from '../../core/song';
import { formatTime, songLength } from '../../core/timeline';
import { useApp } from '../../state/AppState';
import { useKeyCommands } from '../../state/keyCommands';
import { useSetlist } from '../../state/useSetlists';
import { useSong } from '../../state/useSong';
import { Body, Button, Gone, IconButton, UnreadSong } from '../kit';
import { ChordSheet } from '../song/ChordSheet';
import { songColorOf } from '../../core/songColor';
import { NoTextScale, SongLyricsFont } from '../AppFont';
import { ColorBand, HeaderButton } from '../ScreenHeader';
import { TextSizeButton } from '../TextSizeButton';
import { WorkOnCard, WorkOnSheet } from '../song/WorkOn';
import { dim, size, SongColorContext, songPalette, space, tabular, useColors, useIsDark, weight } from '../theme';

/**
 * A song to play from: the chord sheet large, with the screen kept on, scrolling by itself when asked
 * (src/core/perform.ts). Opened from a setlist, it steps to the songs before and after, keeping the
 * scroll speed. What's still
 * to work on in the song sits above the sheet, and the band's pencil opens the whole list to add to it.
 */
export function PerformScreen({ id, setlistId, index, startSpeed = 0 }: { id: string; setlistId?: string; index?: number; /** The scroll speed the setlist's song before had (`carriedScroll`). */ startSpeed?: number }) {
  useKeepAwake('perform');
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { settings, updateSettings, songs } = useApp();
  const { song, missing, unread, change, reload } = useSong(id);
  // In the song's color, like its own screen.
  const songColor = song ? songColorOf(song) : null;
  const base = useColors();
  const dark = useIsDark();
  const c = songColor ? songPalette(base, songColor, dark) : base;
  const { setlist } = useSetlist(setlistId);
  const [speed, setSpeed] = useState(startSpeed);
  const [running, setRunning] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const scroll = useRef<ScrollViewInstance>(null);
  const offset = useRef(0);
  const viewH = useRef(0);
  const contentH = useRef(0);
  const scale = settings.performSize;

  // Moves the sheet down `speed` points a second while running, and stops at the end.
  useEffect(() => {
    if (!running || speed <= 0) return;
    let last = Date.now();
    let frame = 0;
    const step = () => {
      const now = Date.now();
      const end = Math.max(0, contentH.current - viewH.current);
      offset.current = Math.min(end, offset.current + (speed * (now - last)) / 1000);
      last = now;
      scroll.current?.scrollTo({ y: offset.current, animated: false });
      if (offset.current >= end) {
        setRunning(false);
        return;
      }
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [running, speed]);

  const step = setlist && index !== undefined ? setlistStep(setlist, index, songs) : null;
  const titleOf = (i: number | null) => (i === null || !setlist ? null : songs.find((s) => s.id === setlist.songIds[i])?.title ?? null);
  // The next song keeps the scroll speed, and starts at its top, stopped, until it's started: its intro
  // may be longer, and scrolling shouldn't begin while the last song is still being played out.
  const go = (i: number | null) => {
    if (i === null || !setlist) return;
    router.replace({ pathname: '/perform/[id]', params: { id: setlist.songIds[i], setlist: setlist.id, index: String(i), ...(speed > 0 ? { speed: String(speed) } : {}) } });
  };
  const page = (by: 1 | -1) => {
    setRunning(false);
    offset.current = Math.max(0, Math.min(contentH.current - viewH.current, offset.current + by * viewH.current * 0.8));
    scroll.current?.scrollTo({ y: offset.current, animated: true });
  };
  const toggle = () => {
    if (speed <= 0) setSpeed(nudgeScroll(0, 1));
    setRunning((r) => !r);
  };

  useKeyCommands(
    [
      { input: ' ', title: running ? 'Stop scrolling' : 'Start scrolling', run: toggle },
      { input: 'down', title: 'Down a screen', run: () => page(1) },
      { input: 'up', title: 'Up a screen', run: () => page(-1) },
      { input: 'pageDown', title: 'Down a screen', run: () => page(1) },
      { input: 'pageUp', title: 'Up a screen', run: () => page(-1) },
      { input: 'right', title: 'Next song', run: () => go(step?.next ?? null) },
      { input: 'left', title: 'Previous song', run: () => go(step?.previous ?? null) },
    ],
    { priority: 2 },
  );

  const length = song ? songLength(song) : 0;
  const header = (
    <ColorBand
      title={song ? song.title.trim() || UNTITLED : ''}
      compact
      actions={song ? <HeaderButton icon="square.and.pencil" label="To work on" onBand onPress={() => (setRunning(false), setNotesOpen(true))} fallback="✎" /> : null}
    />
  );
  if (missing || unread) {
    return (
      <View style={{ flex: 1 }}>
        {header}
        {unread ? (
          <UnreadSong why={unread} onRetry={() => void reload()} />
        ) : (
          <Gone what="song">
            <Button title="Open Recently Deleted" onPress={() => router.push('/deleted')} />
          </Gone>
        )}
      </View>
    );
  }
  if (!song) return <View style={{ flex: 1 }}>{header}</View>;
  // A setlist can play the song in another key or with another capo; the song itself is as it was.
  const gig = setlist ? gigOf(setlist, id) : {};
  const played = gigSong(song, gig);
  const gigText = gigLines(gig);
  const view = usableView(settings.chordView, played);

  return (
    <SongColorContext.Provider value={songColor}>
      <SongLyricsFont font={song.lyricsFont}>
      <View style={{ flex: 1 }} onMagicTap={toggle}>
        {header}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm, paddingHorizontal: space.md, paddingTop: space.xs, paddingBottom: space.sm, borderBottomWidth: 1, borderBottomColor: c.border }}>
          <TextSizeButton bigger={false} color={c.accent} disabled={scale <= PERFORM_SIZES[0]} onPress={() => void updateSettings({ performSize: nudgeSize(scale, -1) })} />
          <TextSizeButton bigger color={c.accent} disabled={scale >= PERFORM_SIZES[PERFORM_SIZES.length - 1]} onPress={() => void updateSettings({ performSize: nudgeSize(scale, 1) })} />
          <View style={{ flex: 1 }} />
          <IconButton icon="tortoise" label="Scroll slower" color={c.accent} disabled={speed <= 0} onPress={() => setSpeed((s) => nudgeScroll(s, -1))} fallback="−" />
          <View style={{ minWidth: 64, alignItems: 'center' }}>
            <Text style={{ color: c.inkSoft, fontSize: size.tiny }}>Scrolling</Text>
            <Text style={{ color: c.ink, fontSize: size.small, fontWeight: weight.semibold, ...tabular }}>{scrollLabel(speed)}</Text>
          </View>
          <IconButton icon="hare" label="Scroll faster" color={c.accent} onPress={() => setSpeed((s) => nudgeScroll(s, 1))} fallback="+" />
          <IconButton
            icon={running ? 'pause.fill' : 'play.fill'}
            label={running ? 'Stop scrolling' : 'Start scrolling'}
            color={c.onAccent}
            background={c.accent}
            onPress={toggle}
            fallback={running ? '❚❚' : '▶'}
          />
        </View>
        {gigText.length > 0 ? (
          <View style={{ paddingHorizontal: space.lg, paddingTop: space.sm, gap: space.xxs }}>
            {gigText.map((line) => (
              <Text key={line} style={{ color: c.ink, fontSize: size.body, fontWeight: weight.semibold }}>
                {line}
              </Text>
            ))}
            {gig.key ? <Text style={{ color: c.inkSoft, fontSize: size.small }}>{`The song is in ${song.key.trim()}.`}</Text> : null}
          </View>
        ) : null}
        {length > 0 ? (
          <View style={{ flexDirection: 'row', paddingHorizontal: space.lg, paddingTop: space.sm }}>
            <Button
              title={`Scroll through in ${formatTime(length)}, the song's length`}
              kind="ghost"
              icon="timer"
              onPress={() => {
                const fitted = fitScroll(contentH.current, viewH.current, length);
                if (fitted) setSpeed(fitted);
              }}
            />
          </View>
        ) : null}
        <ScrollView
          ref={scroll}
          onLayout={(e) => (viewH.current = e.nativeEvent.layout.height)}
          onContentSizeChange={(_w, h) => (contentH.current = h)}
          onScroll={(e) => (offset.current = e.nativeEvent.contentOffset.y)}
          onScrollBeginDrag={() => setRunning(false)}
          scrollEventThrottle={32}
          contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxl * 4 + insets.bottom, gap: space.lg }}
        >
          <WorkOnCard song={song} change={change} />
          {/* Not one button to VoiceOver, which would hide the lines in it: the scroll button above and the two-finger double tap do the same. */}
          <Pressable onPress={toggle} accessible={false}>
            {song.lyrics.trim() ? (
              // The performance view has its own text size (`scale`), so the app's text size leaves it alone.
              <NoTextScale>
                {/* The lyrics as one block in the middle, each line still starting at its left edge so chords read as
                    on the song screen; the whole width stays the place to tap. */}
                <View style={{ alignSelf: 'center', maxWidth: '100%' }}>
                  <ChordSheet lyrics={played.lyrics} scale={scale} fit songKey={played.key} chordText={(chord, key) => showChord(chord, view, { ...played, key })} />
                </View>
              </NoTextScale>
            ) : (
              <Body soft>This song has no lyrics yet.</Body>
            )}
          </Pressable>
        </ScrollView>
        {step ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.lg, paddingTop: space.sm, paddingBottom: Math.max(insets.bottom, space.sm), borderTopWidth: 1, borderTopColor: c.border, backgroundColor: c.surface }}>
            <SetlistStep title={titleOf(step.previous)} which="previous" onPress={() => go(step.previous)} />
            <Text style={{ color: c.inkSoft, fontSize: size.small, ...tabular }}>
              {step.place} of {step.count}
            </Text>
            <SetlistStep title={titleOf(step.next)} which="next" onPress={() => go(step.next)} />
          </View>
        ) : null}
        <WorkOnSheet open={notesOpen} onClose={() => setNotesOpen(false)} song={song} change={change} />
      </View>
    </SongLyricsFont>
      </SongColorContext.Provider>
  );
}

function SetlistStep({ title, which, onPress }: { title: string | null; which: 'previous' | 'next'; onPress: () => void }) {
  const c = useColors();
  const next = which === 'next';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title ? `${next ? 'Next' : 'Previous'} song: ${title}` : undefined}
      disabled={!title}
      onPress={onPress}
      style={({ pressed }) => ({ flex: 1, alignItems: next ? 'flex-end' : 'flex-start', minHeight: 44, justifyContent: 'center', opacity: !title ? 0 : pressed ? dim.pressed : 1 })}
    >
      <Text style={{ color: c.inkSoft, fontSize: size.tiny }}>{next ? 'Next' : 'Previous'}</Text>
      <Text numberOfLines={1} style={{ color: c.accent, fontSize: size.body, fontWeight: weight.semibold }}>
        {title ?? ''}
      </Text>
    </Pressable>
  );
}
