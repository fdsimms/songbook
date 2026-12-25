import { useRouter } from 'expo-router';
import { useKeepAwake } from 'expo-keep-awake';
import React, { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View, type ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { showChord, usableView } from '../../core/chords';
import { fitScroll, nudgeScroll, pageTurn, playedFacts, pointsASecond, setScrollSpeed, speedOfPoints } from '../../core/perform';
import { gigOf, gigSong, setlistStep } from '../../core/setlist';
import { UNTITLED } from '../../core/song';
import { songLength } from '../../core/timeline';
import { useApp } from '../../state/AppState';
import { useKeyCommands } from '../../state/keyCommands';
import { lastSetlist, useSetlist } from '../../state/useSetlists';
import { useSong } from '../../state/useSong';
import { Body, Button, Gone, UnreadSong } from '../kit';
import { ChordSheet } from '../song/ChordSheet';
import { songColorOf } from '../../core/songColor';
import { NoTextScale, SongLyricsFont } from '../AppFont';
import { PerformBar } from '../PerformBar';
import { SongHeader } from '../ScreenHeader';
import { PerformLyricsSkeleton } from '../skeletons/Lyrics';
import { openWorkItems } from '../../core/workOn';
import { WorkOnSheet } from '../song/WorkOn';
import { dim, size, SongColorContext, songPalette, space, tabular, useColors, useIsDark, useSongLayout, weight } from '../theme';

/** The room under the last line, so it can be read from the middle of the screen. */
const BLANK = space.xxl * 4;

/** When a pedal was last pressed. Outside the screen, since each song of a set is a screen of its own and a held pedal goes on repeating into the next. */
let pressedAt = 0;

/**
 * A song to play from: the chord sheet large, with the screen kept on, scrolling by itself when asked
 * (src/core/perform.ts) at the speed the song was last played at. Opened from a setlist, it steps to the songs
 * before and after, by the buttons under the words or a pedal pressed at the end, and a song with no speed of
 * its own yet takes the one before's. What's over the words is PerformBar.tsx; its pencil opens To work on.
 */
export function PerformScreen({ id, setlistId, index, startSpeed = 0 }: { id: string; setlistId?: string; index?: number; /** The scroll speed the setlist's song before had (`carriedScroll`). */ startSpeed?: number }) {
  useKeepAwake('perform');
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { settings, updateSettings, songs } = useApp();
  const { song, missing, unread, change, reload } = useSong(id);
  // In the song's color, like its own screen.
  const known = songs.find((s) => s.id === id);
  const colored = song ?? known;
  const songColor = colored ? songColorOf(colored) : null;
  const base = useColors();
  const dark = useIsDark();
  const c = songColor ? songPalette(base, songColor, dark) : base;
  const { setlist } = useSetlist(setlistId);
  const order = setlist ?? lastSetlist(setlistId);
  const speed = song?.scrollSpeed ?? startSpeed;
  const setSpeed = (next: number) => change((s) => setScrollSpeed(s, next));
  const [running, setRunning] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const scroll = useRef<ScrollViewInstance>(null);
  const offset = useRef(0);
  const viewH = useRef(0);
  const contentH = useRef(0);
  const scale = settings.performSize;
  const sideways = useSongLayout().slimBand;

  // Moves the sheet down `speed` points a second while running, and stops at the end.
  useEffect(() => {
    if (!running || speed <= 0) return;
    let last = Date.now();
    let frame = 0;
    const step = () => {
      const now = Date.now();
      const end = Math.max(0, contentH.current - viewH.current);
      offset.current = Math.min(end, offset.current + (pointsASecond(speed, scale) * (now - last)) / 1000);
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
  }, [running, speed, scale]);

  const step = order && index !== undefined ? setlistStep(order, index, songs) : null;
  const titleOf = (i: number | null) => (i === null || !order ? null : songs.find((s) => s.id === order.songIds[i])?.title ?? null);
  // The next song starts at its top, stopped, until it's started: its intro
  // may be longer, and scrolling shouldn't begin while the last song is still being played out.
  const go = (i: number | null) => {
    if (i === null || !order) return;
    router.replace({ pathname: '/perform/[id]', params: { id: order.songIds[i], setlist: order.id, index: String(i), ...(speed > 0 ? { speed: String(speed) } : {}) } });
  };
  const page = (by: 1 | -1) => {
    const now = Date.now();
    const turn = pageTurn({ offset: offset.current, view: viewH.current, content: contentH.current, blank: BLANK + insets.bottom, since: now - pressedAt }, by);
    pressedAt = now;
    if (turn === null) return;
    setRunning(false);
    if (turn === 'next') return go(step?.next ?? null);
    if (turn === 'previous') return go(step?.previous ?? null);
    offset.current = turn;
    scroll.current?.scrollTo({ y: turn, animated: true });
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

  const header = <SongHeader song={song} title={song ? song.title.trim() || UNTITLED : ''} compact />;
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
  // The songs before and after, once the setlist is here, whether or not this one's words are.
  const steps = step ? (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.lg, paddingTop: space.sm, paddingBottom: Math.max(insets.bottom, space.sm), borderTopWidth: 1, borderTopColor: c.border, backgroundColor: c.surface }}>
      <SetlistStep title={titleOf(step.previous)} which="previous" onPress={() => go(step.previous)} />
      <Text style={{ color: c.inkSoft, fontSize: size.small, ...tabular }}>
        {step.place} of {step.count}
      </Text>
      <SetlistStep title={titleOf(step.next)} which="next" afterBreak={step.breakBefore} onPress={() => go(step.next)} />
    </View>
  ) : null;
  if (!song) {
    return (
      <SongColorContext.Provider value={songColor}>
        <View style={{ flex: 1 }}>
          <PerformBar
            song={null}
            known={known}
            title={known ? known.title.trim() || UNTITLED : ''}
            facts={[]}
            toWorkOn={0}
            onWorkOn={() => undefined}
            oneLine={sideways}
            controls={{ scale, onScale: () => undefined, speed, onSpeed: () => undefined, running: false, onToggle: () => undefined, length: 0, onFit: () => undefined }}
          />
          <View style={{ flex: 1, overflow: 'hidden', padding: space.lg, paddingTop: sideways ? space.sm : space.lg }}>
            <NoTextScale>
              <PerformLyricsSkeleton known={known} scale={scale} />
            </NoTextScale>
          </View>
          {steps}
        </View>
      </SongColorContext.Provider>
    );
  }
  // A setlist can play the song in another key or with another capo; the song itself is as it was.
  const gig = setlist ? gigOf(setlist, id) : {};
  const played = gigSong(song, gig);
  const length = gig.length ?? songLength(song);
  const fit = () => {
    const points = fitScroll(contentH.current, viewH.current, length);
    if (points === null) return Alert.alert('All the words already fit', "There's nothing to scroll.");
    setSpeed(speedOfPoints(points, scale));
  };
  const view = usableView(settings.chordView, played);

  return (
    <SongColorContext.Provider value={songColor}>
      <SongLyricsFont font={song.lyricsFont}>
      <View style={{ flex: 1 }} onMagicTap={toggle}>
        <PerformBar
          song={song}
          known={known}
          title={song.title.trim() || UNTITLED}
          facts={playedFacts(song, gig)}
          toWorkOn={openWorkItems(song).length}
          onWorkOn={() => (setRunning(false), setNotesOpen(true))}
          oneLine={sideways}
          controls={{ scale, onScale: (performSize) => void updateSettings({ performSize }), speed, onSpeed: setSpeed, running, onToggle: toggle, length, onFit: fit }}
        />
        <ScrollView
          ref={scroll}
          onLayout={(e) => (viewH.current = e.nativeEvent.layout.height)}
          onContentSizeChange={(_w, h) => (contentH.current = h)}
          onScroll={(e) => (offset.current = e.nativeEvent.contentOffset.y)}
          onScrollBeginDrag={() => setRunning(false)}
          scrollEventThrottle={32}
          contentContainerStyle={{ padding: space.lg, paddingTop: sideways ? space.sm : space.lg, paddingBottom: BLANK + insets.bottom, gap: space.lg }}
        >
          {gig.note || (gig.key && !sideways) ? (
            <View style={{ gap: space.xxs }}>
              {gig.note ? <Text style={{ color: c.ink, fontSize: size.body, fontWeight: weight.medium }}>{gig.note.trim()}</Text> : null}
              {gig.key && !sideways ? <Text style={{ color: c.inkSoft, fontSize: size.small }}>{`The song is in ${song.key.trim()}.`}</Text> : null}
            </View>
          ) : null}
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
        {steps}
        <WorkOnSheet open={notesOpen} onClose={() => setNotesOpen(false)} song={song} change={change} />
      </View>
    </SongLyricsFont>
      </SongColorContext.Provider>
  );
}

function SetlistStep({ title, which, afterBreak = 0, onPress }: { title: string | null; which: 'previous' | 'next'; /** Minutes of break before it. */ afterBreak?: number; onPress: () => void }) {
  const c = useColors();
  const next = which === 'next';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title ? `${next ? 'Next' : 'Previous'} song: ${title}${afterBreak > 0 ? `, after a break of ${afterBreak} minutes` : ''}` : undefined}
      disabled={!title}
      onPress={onPress}
      style={({ pressed }) => ({ flex: 1, alignItems: next ? 'flex-end' : 'flex-start', minHeight: 44, justifyContent: 'center', opacity: !title ? 0 : pressed ? dim.pressed : 1 })}
    >
      <Text style={{ color: afterBreak > 0 ? c.ink : c.inkSoft, fontSize: size.tiny, textAlign: next ? 'right' : 'left', fontWeight: afterBreak > 0 ? weight.semibold : undefined }}>{afterBreak > 0 ? `Break for ${afterBreak} minutes, then` : next ? 'Next' : 'Previous'}</Text>
      <Text numberOfLines={1} style={{ color: c.accent, fontSize: size.body, fontWeight: weight.semibold }}>
        {title ?? ''}
      </Text>
    </Pressable>
  );
}
