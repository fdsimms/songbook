import React, { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { dayAndTime } from '../../core/dates';
import { jobTitle, runningOnTake } from '../../core/jobs';
import { loudPlaces } from '../../core/levels';
import { editTake } from '../../core/song';
import { clipGain, formatTime } from '../../core/timeline';
import type { Song, Take, Track } from '../../core/types';
import { useJobs } from '../../state/jobs';
import { PEAK_BUCKET, usePeaks } from '../../state/peaks';
import type { Storage } from '../../state/storage';
import type { Change } from '../../state/useSong';
import { Icon, IconButton } from '../kit';
import { SelectionDot } from '../RowSelection';
import { dim, paleBlock, radius, size, space, stroke, tabular, useColors, useIsDark, useWideScale, weight } from '../theme';
import { Waveform } from '../Waveform';
import { TakeDetails } from './TakeDetails';
import { LatestPill } from './TakeGroups';
import { MarkPills } from './TakeMarks';

/** The block's corner, for what slides under it (`SwipeToSelect`). */
export const TAKE_CORNER = radius.lg;
/** The duration and the chevron, or while the take plays the flag that marks a moment: one width, so nothing moves when it starts. */
const SLOT = 56;

/**
 * A take on the Takes tab: a block in its track's color, as its clips are on the timeline. A bright one plays in the song
 * (or is the one recorded last, src/core/takeGroups.ts `brightTakes`), with its waveform; a pale one doesn't, and shows
 * its waveform once it's opened or played. Tapping it opens its details: under it in the same box on a phone, in the
 * inspector in a roomy window, where the open one gets a ring.
 */
export function TakeBlock({
  song,
  take,
  track,
  color,
  line,
  bright,
  latest,
  open,
  inspector,
  onToggle,
  playing,
  playhead,
  disabled,
  onPlay,
  onPlayFrom,
  onMark,
  onCompare,
  onAddToTrack,
  change,
  onDelete,
  storage,
  selecting,
  picked,
  onPick,
  onStartSelecting,
}: {
  song: Song;
  take: Take;
  /** The track it's listed under, or null for one on no track and a reference. */
  track: Track | null;
  /** Its group's color, solid, and the version of it that shows as thin marks on the page. */
  color: string;
  line: string;
  bright: boolean;
  /** The song's most recently recorded take: it gets a "Latest" pill. */
  latest: boolean;
  open: boolean;
  /** A roomy window's inspector holds the open take's details, so the block only shows that it's the open one. */
  inspector: boolean;
  onToggle: () => void;
  playing: boolean;
  playhead: number | null;
  disabled: boolean;
  onPlay: () => void;
  onPlayFrom: (at: number) => void;
  onMark: () => void;
  onCompare: (otherId: string) => void;
  onAddToTrack: (take: Take) => void;
  change: Change;
  onDelete: () => void;
  storage: Storage | null;
  /** Picking takes to delete together: the dot replaces the star, and a tap picks instead of opening the take. */
  selecting: boolean;
  picked: boolean;
  onPick: () => void;
  /** Starts picking with this take; absent while recording, when a take can't be picked. */
  onStartSelecting?: () => void;
}) {
  const c = useColors();
  const dark = useIsDark();
  const slot = Math.round(SLOT * useWideScale());
  const [width, setWidth] = useState(0);
  const path = storage ? storage.library.path(song.id, take.file) : null;
  const showWave = bright || open || playing;
  // A pale take reads no file until it's opened or played: a long list of takes would otherwise decode a waveform for each.
  const peaks = usePeaks(showWave ? path : null, storage?.ensureDownloaded ?? noDownload);
  const loud = useMemo(() => (peaks ? loudPlaces(peaks, PEAK_BUCKET) : []), [peaks]);
  // Work on this take (src/state/jobs.ts), shown here while it's closed; its details show it themselves.
  const working = runningOnTake(useJobs(), song.id, take.id);
  const inline = open && !inspector;
  // The name is what's tapped, but the whole block answers, as a song's card does.
  const [pressing, setPressing] = useState(false);

  const ink = bright ? c.onTrack : c.ink;
  const soft = bright ? c.onTrack : c.inkSoft;
  // What stands out on the block: dark on a bright one, the color itself on a pale one.
  const solid = bright ? { back: c.onTrack, ink: color } : { back: color, ink: c.onTrack };

  return (
    // The surface behind an open one's details, so none of its color shows around their corners.
    <View style={{ borderRadius: TAKE_CORNER, overflow: 'hidden', backgroundColor: inline ? c.surface : undefined, transform: [{ scale: pressing && !inline ? dim.squeeze : 1 }] }}>
      <View style={{ paddingHorizontal: space.md, paddingVertical: space.sm, gap: space.sm, backgroundColor: bright ? color : paleBlock(color, c, dark) }}>
        {/* The star's button reaches into the block's edge, so the star lines up with the waveform under it and the name gets the room. */}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, marginRight: -space.sm }}>
          <IconButton icon={playing ? 'stop.fill' : 'play.fill'} label={playing ? `Stop ${take.name}` : `Play ${take.name}`} onPress={onPlay} disabled={disabled} color={solid.ink} background={solid.back} fallback={playing ? '■' : '▶'} />
          <Pressable
            onPress={selecting ? onPick : onToggle}
            onPressIn={() => setPressing(true)}
            onPressOut={() => setPressing(false)}
            style={{ flex: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: space.sm, cursor: 'pointer' }}
            accessibilityRole={selecting ? 'checkbox' : 'button'}
            accessibilityState={selecting ? { checked: picked } : { expanded: open }}
            accessibilityHint={selecting ? undefined : open ? 'Hides the options for this take' : 'Shows the options for this take'}
            // The swipe has no equivalent for VoiceOver, so the same thing is an action on the row.
            accessibilityActions={!selecting && onStartSelecting ? [{ name: 'select', label: 'Select to delete' }] : undefined}
            onAccessibilityAction={(e) => e.nativeEvent.actionName === 'select' && onStartSelecting?.()}
          >
            <View style={{ flex: 1, gap: space.xxs, paddingLeft: space.xxs }}>
              <Text numberOfLines={1} style={{ color: ink, fontSize: size.body, fontWeight: weight.semibold }}>
                {take.name}
              </Text>
              {/* Latest goes over the date on the narrowest phone, rather than cutting it. */}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: space.sm, rowGap: space.xxs }}>
                {latest ? <LatestPill {...solid} /> : null}
                <Text numberOfLines={1} style={{ color: soft, fontSize: size.small }}>{dayAndTime(take.recordedAt, new Date())}</Text>
              </View>
            </View>
            {playing ? null : (
              <View style={{ width: slot, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: space.sm }}>
                <Text style={{ color: soft, fontSize: size.small, fontWeight: weight.medium, ...tabular }}>{formatTime(take.duration)}</Text>
                {selecting ? null : inspector ? <Icon name="chevron.right" color={soft} size={12} fallback="›" /> : <Icon name={open ? 'chevron.up' : 'chevron.down'} color={soft} size={12} fallback={open ? '⌃' : '⌄'} />}
              </View>
            )}
          </Pressable>
          {playing ? (
            <View style={{ width: slot, alignItems: 'flex-end' }}>
              <IconButton icon="flag" label="Mark this moment" color={ink} diameter={40} onPress={onMark} fallback="⚑" />
            </View>
          ) : null}
          <View style={{ width: Math.round(40 * useWideScale()), alignItems: 'center' }}>
            {selecting ? (
              <SelectionDot picked={picked} onColor={bright} />
            ) : (
              <IconButton
                icon={take.starred ? 'star.fill' : 'star'}
                label={take.starred ? 'Unstar' : 'Star'}
                color={take.starred ? (bright ? ink : line) : soft}
                diameter={40}
                onPress={() => change((s) => editTake(s, take.id, { starred: !take.starred }, new Date()))}
                fallback={take.starred ? '★' : '☆'}
              />
            )}
          </View>
        </View>
        {showWave ? (
          <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
            <TakeWave take={take} peaks={peaks} width={width} height={inline ? 56 : 36} color={bright ? c.onTrack : line} hot={bright ? c.onTrackHot : c.record} playhead={playhead} />
          </View>
        ) : null}
        {loud.length > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityHint="Plays from the first place it was too loud"
            disabled={disabled}
            onPress={() => onPlayFrom(Math.max(0, loud[0] - 1))}
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.xs, cursor: 'pointer', opacity: pressed ? dim.pressed : 1 })}
          >
            <Icon name="exclamationmark.triangle" color={bright ? ink : c.record} size={13} fallback="!" />
            <Text style={{ flexShrink: 1, color: soft, fontSize: size.small }}>{loud.length === 1 ? 'Too loud in one place, so it may sound distorted there' : `Too loud in ${loud.length} places, so it may sound distorted there`}</Text>
          </Pressable>
        ) : null}
        {inline ? null : <MarkPills take={take} pill={solid} text={ink} onPlayFrom={onPlayFrom} disabled={disabled} />}
        {!inline && working ? (
          <View style={{ gap: space.xs }}>
            <Text style={{ color: soft, fontSize: size.small }}>{jobTitle(working)}</Text>
            <View style={{ height: 3, borderRadius: radius.xxs, backgroundColor: bright ? c.onTrackSoft : c.fill }}>{working.done !== null ? <View style={{ width: `${working.done * 100}%`, height: 3, borderRadius: radius.xxs, backgroundColor: solid.back }} /> : null}</View>
          </View>
        ) : null}
        {take.note && !inline ? <Text style={{ color: soft, fontSize: size.callout, lineHeight: 20 }}>{take.note}</Text> : null}
      </View>
      {inline ? (
        <View style={{ padding: space.md }}>
          <TakeDetails song={song} take={take} track={track} color={color} storage={storage} change={change} disabled={disabled} onPlayFrom={onPlayFrom} onCompare={onCompare} onAddToTrack={onAddToTrack} onDelete={onDelete} />
        </View>
      ) : null}
      {/* Over the contents, so opening one moves nothing. */}
      {open && inspector ? <View pointerEvents="none" style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, borderRadius: TAKE_CORNER, borderWidth: stroke.ring, borderColor: c.ink }} /> : null}
    </View>
  );
}

const noDownload = async () => undefined;

/** How much of the waveform's color is left where the take hasn't played to yet. */
const UNPLAYED = 0.35;
const MARK_W = 5;

/** A take's waveform on its block. While it plays, what it has played is in full and the rest is faint; its marks are light lines with a dark edge, which show on every color. */
function TakeWave({ take, peaks, width, height, color, hot, playhead }: { take: Take; peaks: number[] | null; width: number; height: number; color: string; /** The bars where it was too loud. */ hot: string; playhead: number | null }) {
  const c = useColors();
  const x = (at: number) => (take.duration > 0 ? Math.min(1, Math.max(0, at / take.duration)) * width : 0);
  const gain = clipGain({}, take);
  // The same element from one frame to the next, so only the clip around it is drawn again as the take plays.
  const bars = useMemo(
    () => <Waveform peaks={peaks} bucket={PEAK_BUCKET} offset={0} length={take.duration} width={width} height={height} color={color} gain={gain} clipColor={hot} />,
    [peaks, take.duration, width, height, color, gain, hot],
  );
  return (
    <View style={{ height }}>
      <View style={{ opacity: playhead === null ? 1 : UNPLAYED }}>{bars}</View>
      {playhead === null ? null : <View style={{ position: 'absolute', top: 0, left: 0, width: x(playhead), height, overflow: 'hidden' }}>{bars}</View>}
      {width > 0
        ? take.marks?.map((m) => <View key={m.id} pointerEvents="none" style={{ position: 'absolute', top: 0, left: Math.min(width - MARK_W, Math.max(0, x(m.at) - MARK_W / 2)), width: MARK_W, height, borderRadius: radius.xxs, backgroundColor: c.cap, borderWidth: 1, borderColor: c.onTrack }} />)
        : null}
    </View>
  );
}
