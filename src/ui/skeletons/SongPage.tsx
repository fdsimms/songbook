import React, { useMemo } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { deskPanes } from '../../core/layout';
import { NAME_THIS_SONG, needsName, newSong, UNTITLED } from '../../core/song';
import { songColorOf } from '../../core/songColor';
import type { Song, SongSummary } from '../../core/types';
import { useApp } from '../../state/AppState';
import type { Transport } from '../../state/useTransport';
import { HeaderButton, SongHeader, SongTabs } from '../ScreenHeader';
import { DeskStatus, DeskToolbar } from '../song/DeskTransport';
import { LayerTransport } from '../song/LayerTransport';
import { openSpotlight } from '../Spotlight';
import { SongColorContext, space, useColors, useSongLayout, useTracksChrome } from '../theme';
import { GhostFacts, LyricsSkeleton } from './Lyrics';
import { NothingComing, useNothingComing } from './parts';
import { TakesSkeleton } from './Takes';
import { TracksSkeleton } from './Tracks';

type Tab = 'lyrics' | 'takes' | 'layers';
const nothing = () => undefined;

/** The song as far as the song list knows it, for the toolbar and the transport to draw from until its file is read. */
function songSoFar(id: string, known: SongSummary | undefined): Song {
  const blank = newSong(known?.title ?? '', new Date(0));
  if (!known) return { ...blank, id };
  // Left as just made when there's nothing in it, so one still under its made-up name asks for a name here too (`needsName`).
  return { ...blank, id, color: known.color, updatedAt: hasNothing(known) ? blank.updatedAt : known.updatedAt, ...(known.kind === 'cover' ? { kind: 'cover', artist: known.artist } : null) };
}

const hasNothing = (known: SongSummary) => known.lyricLines.length === 0 && known.takeCount === 0 && known.trackCount === 0 && !known.instrumental;

/**
 * The song's page (src/ui/screens/Song.tsx) while its file is read. Its name, color and how many takes and tracks it has
 * come from the song list, so the header and its tabs are the real ones, and the tabs already work. What plays, records or
 * changes the song is faded until there's a song to do it to.
 */
export function SongPageSkeleton({ id, tab, onTab, transport }: { id: string; tab: Tab; onTab: (tab: Tab) => void; transport: Transport }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const win = useWindowDimensions();
  const chrome = useTracksChrome();
  const { split, slimBand, lyricsBeside } = useSongLayout();
  const { songs, reading, settings, updateSettings } = useApp();
  const nothingComing = useNothingComing();
  const known = songs.find((s) => s.id === id);
  const song = useMemo(() => songSoFar(id, known), [id, known]);
  // The song list is read and doesn't have it: a song just made, which isn't in it yet.
  const fresh = known ? !known.instrumental && known.lyricLines.length === 0 : !reading;
  const empty = known ? hasNothing(known) : !reading;
  if (nothingComing) return <NothingComing why={nothingComing} />;

  const title = !known ? '' : needsName(song) ? NAME_THIS_SONG : known.title.trim() || UNTITLED;
  const lyrics = <LyricsSkeleton known={known} fresh={fresh} facts={(split || slimBand) && !empty} />;
  const recordingSide = (which: 'takes' | 'layers') =>
    which === 'takes' ? <TakesSkeleton known={known} fresh={empty} transport={transport} /> : <TracksSkeleton song={song} known={known} fresh={empty} transport={transport} />;

  if (split) {
    const side = tab === 'layers' ? 'layers' : 'takes';
    const panes = deskPanes(win.width, { lyrics: settings.deskLyrics, inspector: settings.deskInspector }, settings.deskWidths);
    return (
      <SongColorContext.Provider value={songColorOf(song)}>
        <View style={{ flex: 1 }}>
          <View style={{ paddingTop: insets.top, backgroundColor: c.surface }}>
            <DeskToolbar
              waiting
              song={song}
              known={known}
              transport={transport}
              view={side}
              onView={onTab}
              viewLocked={false}
              lyricsShown={settings.deskLyrics}
              onLyrics={() => void updateSettings({ deskLyrics: !settings.deskLyrics })}
              inspectorShown={settings.deskInspector}
              onInspector={() => void updateSettings({ deskInspector: !settings.deskInspector })}
              drawerShown={settings.deskDrawer}
              onDrawer={() => void updateSettings({ deskDrawer: !settings.deskDrawer })}
              canUndo={false}
              onUndo={nothing}
              canRedo={false}
              onRedo={nothing}
              more={[]}
              lockBack={false}
              loop={null}
              metronome={settings.metronome}
              onMetronome={nothing}
              onRecord={nothing}
              onBackToStart={nothing}
              timelineAtStart
              keysRecording={false}
            />
          </View>
          <View style={{ flex: 1, flexDirection: 'row' }}>
            {settings.deskLyrics ? <View style={{ width: panes.lyrics.size, borderRightWidth: 1, borderRightColor: c.border }}>{lyrics}</View> : null}
            <View style={{ flex: 1, minWidth: 0 }}>{recordingSide(side)}</View>
          </View>
          <View style={{ paddingBottom: insets.bottom, backgroundColor: c.surface }}>
            <DeskStatus song={song} change={nothing} transport={transport} view={side} armedName="a new track" />
          </View>
        </View>
      </SongColorContext.Provider>
    );
  }

  return (
    <SongColorContext.Provider value={songColorOf(song)}>
      <View style={{ flex: 1 }}>
        <SongHeader
          song={null}
          known={known}
          waiting={!known}
          title={title}
          subtitle={known?.artist || undefined}
          facts={empty ? undefined : <GhostFacts />}
          slim={slimBand}
          folded={tab === 'layers' && chrome.foldedBand}
          actions={
            <>
              <HeaderButton icon="magnifyingglass" label="Search" onPress={openSpotlight} fallback="⌕" />
              <HeaderButton icon="arrow.uturn.backward" label="Undo" disabled onPress={nothing} fallback="↶" />
              <HeaderButton icon="arrow.uturn.forward" label="Redo" disabled onPress={nothing} fallback="↷" />
              <HeaderButton icon="ellipsis" label="More" disabled onPress={nothing} fallback="⋯" />
            </>
          }
        >
          <SongTabs
            options={[
              { value: 'lyrics', label: 'Lyrics' },
              { value: 'takes', label: 'Takes' },
              { value: 'layers', label: 'Tracks' },
            ]}
            value={tab}
            onChange={onTab}
          />
        </SongHeader>
        {tab !== 'lyrics' ? (
          recordingSide(tab)
        ) : lyricsBeside ? (
          <View style={{ flex: 1, flexDirection: 'row' }}>
            <View style={{ flex: 1, borderRightWidth: 1, borderRightColor: c.border }}>{lyrics}</View>
            <View style={{ flex: 1, paddingTop: space.sm }}>{recordingSide('takes')}</View>
          </View>
        ) : (
          lyrics
        )}
        {tab === 'lyrics' ? (
          <LayerTransport
            compact
            waiting
            song={song}
            change={nothing}
            transport={transport}
            bottom={insets.bottom}
            armedName="a new track"
            loop={null}
            onBackToStart={nothing}
            timelineAtStart
            metronome={settings.metronome}
            onMetronome={nothing}
            onRecord={nothing}
            keys={null}
          />
        ) : null}
      </View>
    </SongColorContext.Provider>
  );
}
