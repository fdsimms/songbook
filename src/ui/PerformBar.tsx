import { useRouter } from 'expo-router';
import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { nudgeScroll, nudgeSize, PERFORM_SIZES, scrollLabel } from '../core/perform';
import { formatTime } from '../core/timeline';
import type { Song, SongSummary } from '../core/types';
import { Icon, IconButton, pressDim } from './kit';
import { MoreMenu } from './MoreMenu';
import { HeaderButton, SongHeader } from './ScreenHeader';
import { NotYet } from './Skeleton';
import { GhostFacts } from './skeletons/Lyrics';
import { OpenSongTile } from './SongTile';
import { TextSizeButton } from './TextSizeButton';
import { size, space, tabular, useColors, weight } from './theme';

export interface PerformControls {
  scale: number;
  onScale: (scale: number) => void;
  speed: number;
  onSpeed: (speed: number) => void;
  running: boolean;
  onToggle: () => void;
  /** How long the song takes, in seconds, to fit the scrolling to; 0 when nothing says. */
  length: number;
  onFit: () => void;
}

/**
 * Everything over the words in the performance view: the song's name, what it's played in (`playedFacts`,
 * src/core/perform.ts), the text size, the scrolling, and the pencil that opens To work on, with how many are
 * left on it. Upright it's the song's header, the buttons and the facts; sideways (`oneLine`), where every line
 * taken is a line of the song that doesn't fit, it's all on one.
 */
export function PerformBar({ song, known, title, facts, toWorkOn, onWorkOn, controls, oneLine }: { /** For its tile. Null while it's read: gray facts, and nothing to press yet. */ song: Song | null; /** The song as the song list has it, for the tile until then. */ known?: SongSummary; title: string; facts: readonly { text: string; changed: boolean }[]; toWorkOn: number; onWorkOn: () => void; controls: PerformControls; oneLine: boolean }) {
  const c = useColors();
  const router = useRouter();
  const Row = song ? View : NotYet;
  const pencil = <HeaderButton icon="square.and.pencil" label="To work on" badge={toWorkOn} badgeWord="left" disabled={!song} onPress={onWorkOn} fallback="✎" />;
  const line = facts.map((f) => (
    <Text key={f.text} numberOfLines={1} style={{ color: f.changed ? c.ink : c.inkSoft, fontSize: size.small, fontWeight: f.changed ? weight.semibold : weight.medium }}>
      {f.text}
    </Text>
  ));
  if (oneLine) {
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs, paddingHorizontal: space.md, paddingVertical: space.xs, borderBottomWidth: 1, borderBottomColor: c.border }}>
        <IconButton icon="chevron.left" label="Back" background={c.fill} diameter={36} onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} fallback="‹" />
        <View style={{ paddingLeft: space.xs }}>
          <OpenSongTile song={song} known={known} side={28} />
        </View>
        {/* The facts sit beside the name where there's room, and under it where there isn't. */}
        <View style={{ flex: 1, minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: space.lg, paddingLeft: space.xsm }}>
          <Text accessibilityRole="header" numberOfLines={1} style={{ color: c.ink, fontSize: size.lead, fontWeight: weight.bold }}>
            {title}
          </Text>
          {!song ? <GhostFacts gap={space.smd} /> : line.length > 0 ? <View style={{ maxWidth: '100%', flexDirection: 'row', flexWrap: 'wrap', columnGap: space.smd }}>{line}</View> : null}
        </View>
        <Row style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
          <Controls {...controls} />
        </Row>
        {pencil}
      </View>
    );
  }
  return (
    <>
      <SongHeader song={song} known={known} waiting={!title} title={title} compact actions={pencil} />
      <View style={{ paddingHorizontal: space.sm, paddingTop: space.xs, paddingBottom: space.sm, borderBottomWidth: 1, borderBottomColor: c.border }}>
        {/* No gap: the seven only just fit across the narrowest phone, and the space between the two groups takes what's left. */}
        <Row style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' }}>
          <Controls {...controls} apart />
        </Row>
        {!song ? (
          <View style={{ paddingHorizontal: space.sm }}>
            <GhostFacts />
          </View>
        ) : line.length > 0 ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: space.lg, paddingHorizontal: space.sm }}>{line}</View>
        ) : null}
      </View>
    </>
  );
}

function Controls({ scale, onScale, speed, onSpeed, running, onToggle, length, onFit, apart }: PerformControls & { /** The text size at one end of the row and the scrolling at the other. */ apart?: boolean }) {
  const c = useColors();
  return (
    <>
      <TextSizeButton bigger={false} color={c.accent} disabled={scale <= PERFORM_SIZES[0]} onPress={() => onScale(nudgeSize(scale, -1))} />
      <TextSizeButton bigger color={c.accent} disabled={scale >= PERFORM_SIZES[PERFORM_SIZES.length - 1]} onPress={() => onScale(nudgeSize(scale, 1))} />
      {apart ? <View style={{ flex: 1 }} /> : null}
      <IconButton icon="tortoise" label="Scroll slower" color={c.accent} disabled={speed <= 0} onPress={() => onSpeed(nudgeScroll(speed, -1))} fallback="−" />
      <ScrollReadout speed={speed} onSpeed={onSpeed} length={length} onFit={onFit} />
      <IconButton icon="hare" label="Scroll faster" color={c.accent} onPress={() => onSpeed(nudgeScroll(speed, 1))} fallback="+" />
      <IconButton icon={running ? 'pause.fill' : 'play.fill'} label={running ? 'Stop scrolling' : 'Start scrolling'} color={c.onPlay} background={c.play} onPress={onToggle} fallback={running ? '❚❚' : '▶'} />
    </>
  );
}

/** How fast it scrolls. Tapped, it can be set to get through the words in the time the song takes. */
function ScrollReadout({ speed, onSpeed, length, onFit }: Pick<PerformControls, 'speed' | 'onSpeed' | 'length' | 'onFit'>) {
  const c = useColors();
  const face = (
    <View style={{ minWidth: 64, alignItems: 'center' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xxs }}>
        <Text style={{ color: c.inkSoft, fontSize: size.tiny }}>Scrolling</Text>
        {length > 0 ? <Icon name="chevron.down" color={c.inkSoft} size={9} fallback="⌄" /> : null}
      </View>
      <Text style={{ color: c.ink, fontSize: size.small, fontWeight: weight.semibold, ...tabular }}>{scrollLabel(speed)}</Text>
    </View>
  );
  if (length <= 0) return face;
  return (
    <MoreMenu
      label={`Scrolling: ${scrollLabel(speed)}`}
      items={[
        { title: `Match the song's length, ${formatTime(length)}`, icon: 'timer' as const, onPress: onFit },
        { title: 'Turn scrolling off', icon: 'stop' as const, disabled: speed <= 0, onPress: () => onSpeed(0) },
      ]}
      trigger={(open) => (
        <Pressable accessibilityRole="button" accessibilityLabel={`Scrolling: ${scrollLabel(speed)}`} onPress={open} style={pressDim({ minHeight: 44, justifyContent: 'center' })}>
          {face}
        </Pressable>
      )}
    />
  );
}
