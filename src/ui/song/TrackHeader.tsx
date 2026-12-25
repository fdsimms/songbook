import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { hasEffects } from '../../core/effects';
import type { TrackColumn } from '../../core/layout';
import { trackKindOf, TRACK_KIND_WORDS } from '../../core/trackKind';
import type { Track } from '../../core/types';
import { NoTextScale } from '../AppFont';
import { Icon, pressDim } from '../kit';
import { MoreMenu, type MenuItem } from '../MoreMenu';
import { dim, radius, size, space, tracking, useColors, weight } from '../theme';
import { ColumnGrip, KeepsColumn } from './ColumnDrag';
import { PanKnob, SMALL_KNOB } from './Knob';
import { LaneToggle } from './LaneToggle';
import { LanesToggle } from './TakeLanes';
import { canRecordOnto } from './TrackDock';
import type { TrackDragHandlers } from './TrackDrag';
import { TrackSlide } from './TrackFader';
import { TrackTile } from './TrackTile';

/**
 * A track's name and controls beside the timeline: its tile in the color its clips are, its name, mute, solo and
 * record, left and right as a small knob, and its volume as a fader lying along the bottom. On a phone held upright it's
 * only the tile, with a mark beside it for what's on, and the rest is above the transport (TrackDock.tsx).
 */

/** The track names' column on a phone at the default text size; it grows with the text (`useTextScale`), so a name fits as it does there. */
/** Dragged narrower (ColumnDrag.tsx) it's a small tile, a short name, mute, solo and record, which fit on a track in a group too, and on a phone held upright narrower still, only a tile (`trackColumns`, src/core/layout.ts). */
const HEADER_W: Record<TrackColumn, number> = { wide: 190, narrow: 104, tiles: 76 };
/** The column's widths at a text size. The column of tiles stays as wide at any. */
export const headerWidths = (textScale: number): Record<TrackColumn, number> => ({ tiles: HEADER_W.tiles, narrow: Math.round(HEADER_W.narrow * textScale), wide: Math.round(HEADER_W.wide * textScale) });
/** Mute, solo and record: the full header's, and narrow mode's, a little closer. */
export const TOGGLE = { width: 28, height: 26 };
export const NARROW_TOGGLE = { width: 26, height: 24 };
/** The New track row, shorter than a track's: it holds only a name and the record button. */
export const NEW_ROW_H = 48;
/** The tile's side: a track's, one's in a group (set in, so it has less room), and narrow mode's. */
export const TILE = 40;
const MEMBER_TILE = 32;
export const NARROW_TILE = 20;
/** Where the tile is all there is, and in rows too short for that one. */
const TILE_ONLY = 44;
const SMALL_TILE = 34;
const TILE_ROW = 70;
export const tileOnlySide = (rowH: number) => (rowH < TILE_ROW ? SMALL_TILE : TILE_ONLY);

export function TrackHeader({
  track,
  member,
  drag,
  folded,
  onFold,
  column,
  rowH,
  color,
  selected,
  armed,
  disabled,
  onSelect,
  onEffects,
  onArm,
  onMute,
  onSolo,
  onEdit,
  lanes,
  lanesOpen,
  onLanes,
}: {
  track: Track;
  /** In a group, so set in under the group's row. */
  member: boolean;
  /** Touch and hold the name to drag the track onto a group (src/ui/song/TrackDrag.tsx); none for a group or a reference. */
  drag?: TrackDragHandlers;
  /** On a group's header: whether its tracks are folded away, and how to fold or unfold them. */
  folded?: boolean;
  onFold?: () => void;
  /** How much of it shows. What doesn't is in the track's panel, or above the transport on a phone. */
  column: TrackColumn;
  /** How tall the row is (`Settings.trackHeight`). */
  rowH: number;
  color: string;
  selected: boolean;
  armed: boolean;
  disabled: boolean;
  onSelect: () => void;
  /** Selects the track with its effects showing (the FX mark, beside the name). */
  onEffects: () => void;
  onArm: () => void;
  onMute: () => void;
  onSolo: () => void;
  /** Sets the track's volume or pan, from its fader and pan knob. */
  onEdit: (changes: { volume?: number; pan?: number }) => void;
  /** How many recordings the track can comp from (src/core/comp.ts); the toggle shows from two. */
  lanes: number;
  lanesOpen: boolean;
  onLanes: () => void;
}) {
  const c = useColors();
  const narrow = column !== 'wide';
  const face = narrow ? NARROW_TOGGLE : TOGGLE;
  const toggles = (
    <>
      <LaneToggle letter="M" label={track.muted ? `Unmute ${track.name}` : `Mute ${track.name}`} on={track.muted} kind="mute" onPress={onMute} {...face} />
      <LaneToggle letter="S" label={track.solo ? `Stop playing ${track.name} alone` : `Play only ${track.name}`} on={track.solo} kind="solo" onPress={onSolo} {...face} />
      {!canRecordOnto(track) ? null : <LaneToggle label={armed ? `Recording goes on ${track.name}` : `Record on ${track.name}`} on={armed} kind="record" disabled={disabled} onPress={onArm} {...face} />}
    </>
  );
  const label = `${track.name}${track.reference ? ', reference' : ''}, ${TRACK_KIND_WORDS[trackKindOf(track)]}, ${track.isGroup ? 'group' : 'track'} settings${hasEffects(track) ? ', effects on' : ''}`;
  if (column === 'tiles') {
    const side = tileOnlySide(rowH);
    const on = [track.muted ? 'muted' : null, track.solo ? 'playing alone' : null, armed ? 'recording goes on it' : null].filter((t) => t !== null);
    return (
      <Pressable accessible={false} onPress={onSelect} style={{ height: rowH, borderBottomWidth: 1, borderBottomColor: c.border, justifyContent: 'center', paddingLeft: member ? space.md : space.sm, backgroundColor: selected ? c.fill : undefined }}>
        {member ? <MemberMark /> : null}
        <View style={{ width: side, alignItems: 'center', gap: space.xs }}>
          <View {...drag}>
            <Pressable
              onPress={onSelect}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              accessibilityHint={`Shows its controls above the transport, and again opens its settings.${drag ? ' Touch and hold to drag it onto a group.' : ''}`}
              accessibilityLabel={[label, ...on].join(', ')}
              style={({ pressed }) => ({ opacity: pressed ? dim.pressed : 1 })}
            >
              <TrackTile track={track} color={color} side={onFold ? side - 6 : side} />
            </Pressable>
          </View>
          {onFold ? <FoldButton name={track.name} folded={!!folded} onPress={onFold} /> : null}
        </View>
        {/* What's on, in the letters and colors of the buttons above the transport, in room kept for all three. */}
        <View pointerEvents="none" style={{ position: 'absolute', right: space.xsm, top: 0, bottom: 0, justifyContent: 'center', gap: space.xxs }}>
          {track.muted ? <OnMark letter="M" color={c.muted} ink={c.onMuted} /> : null}
          {track.solo ? <OnMark letter="S" color={c.solo} ink={c.onSolo} /> : null}
          {armed ? <OnMark color={c.record} ink={c.onRecord} /> : null}
        </View>
        <ColumnGrip />
      </Pressable>
    );
  }
  const name = (
    <View {...drag} style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
      {onFold ? <FoldButton name={track.name} folded={!!folded} onPress={onFold} /> : null}
      <Pressable
        onPress={onSelect}
        accessibilityRole="button"
        accessibilityHint={drag ? 'Touch and hold to drag it onto a group.' : undefined}
        accessibilityLabel={label}
        style={({ pressed }) => ({ flexShrink: 1, flexGrow: narrow ? 1 : 0, flexDirection: 'row', alignItems: 'center', gap: space.xsm, opacity: pressed ? dim.pressed : 1 })}
      >
        {narrow ? <TrackTile track={track} color={color} side={NARROW_TILE} /> : null}
        <Text numberOfLines={1} style={{ flexShrink: 1, color: c.ink, fontSize: narrow ? size.tiny : size.small, fontWeight: track.isGroup ? weight.bold : weight.semibold }}>
          {track.name}
        </Text>
      </Pressable>
      {/* Effects are on. A tap opens them in the track's panel. */}
      {!narrow && hasEffects(track) ? (
        <Pressable
          onPress={onEffects}
          accessibilityRole="button"
          accessibilityLabel={`Effects on ${track.name}, show them`}
          hitSlop={{ top: 14, bottom: 8, left: 8, right: 8 }}
          style={({ pressed }) => ({ borderRadius: radius.pill, backgroundColor: c.well, paddingHorizontal: space.xsm, paddingVertical: space.xxs, opacity: pressed ? dim.pressed : 1 })}
        >
          <Text style={{ color: c.inkSoft, fontSize: size.micro, fontWeight: weight.bold, letterSpacing: tracking.caps }}>FX</Text>
        </Pressable>
      ) : null}
      {!narrow && lanes > 1 ? <LanesToggle count={lanes} open={lanesOpen} name={track.name} onPress={onLanes} /> : null}
    </View>
  );
  // A tap anywhere on the header that isn't a control selects the track, the same as its name.
  return (
    <Pressable
      accessible={false}
      onPress={onSelect}
      style={{
        height: rowH,
        borderBottomWidth: 1,
        borderBottomColor: c.border,
        justifyContent: 'center',
        gap: narrow ? space.xsm : rowH > 100 ? space.md : space.xsm,
        paddingLeft: (narrow ? space.xsm : space.smd) + (member ? space.sm : 0),
        paddingRight: narrow ? space.xs : space.smd,
        backgroundColor: selected ? c.fill : undefined,
      }}
    >
      {member ? <MemberMark /> : null}
      {narrow ? (
        <>
          {name}
          <View style={{ flexDirection: 'row', gap: space.xxs }}>{toggles}</View>
        </>
      ) : (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            <TrackTile track={track} color={color} side={member ? MEMBER_TILE : TILE} />
            <View style={{ flex: 1, gap: space.xs }}>
              {name}
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
                {toggles}
                <KeepsColumn style={{ marginLeft: 'auto', height: TOGGLE.height, justifyContent: 'center' }}>
                  <PanKnob track={track} edit={onEdit} diameter={SMALL_KNOB} />
                </KeepsColumn>
              </View>
            </View>
          </View>
          {/* The track's volume, with how loud it plays inside it. */}
          <KeepsColumn>
            <TrackSlide track={track} color={color} edit={onEdit} />
          </KeepsColumn>
        </>
      )}
      <ColumnGrip />
    </Pressable>
  );
}

/** Down the left of a track in a group, joining it to the group's row. */
function MemberMark() {
  const c = useColors();
  return <View pointerEvents="none" style={{ position: 'absolute', left: space.xs, top: 0, bottom: 0, width: 2, backgroundColor: c.inkFaint, opacity: 0.5 }} />;
}

/** Beside a track's tile: it's muted, playing alone, or what's recorded goes on it (no letter, a dot). */
function OnMark({ letter, color, ink }: { letter?: string; color: string; ink: string }) {
  return (
    <View style={{ width: 16, height: 16, borderRadius: radius.xxs, backgroundColor: color, alignItems: 'center', justifyContent: 'center' }}>
      {letter ? (
        <NoTextScale>
          <Text style={{ color: ink, fontSize: size.micro, lineHeight: 14, fontWeight: weight.bold }}>{letter}</Text>
        </NoTextScale>
      ) : (
        <View style={{ width: 6, height: 6, borderRadius: radius.pill, backgroundColor: ink }} />
      )}
    </View>
  );
}

/** Folds a group's tracks away, or shows them again. */
function FoldButton({ name, folded, onPress }: { name: string; folded: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={folded ? `Show the tracks in ${name}` : `Hide the tracks in ${name}`} hitSlop={10} style={({ pressed }) => ({ opacity: pressed ? dim.pressed : 1 })}>
      <Icon name={folded ? 'chevron.right' : 'chevron.down'} size={12} color={c.inkSoft} fallback={folded ? '▸' : '▾'} />
    </Pressable>
  );
}

/**
 * The New track row's header: an empty slot in the track's place. A tap on it opens a menu of the kinds of track to add
 * (`items`); its record button puts the next recording on a new one, and only that turns red while recording goes on it.
 */
export function NewTrackHeader({ armed, disabled, narrow, items, onArm }: { armed: boolean; disabled: boolean; narrow: boolean; items: MenuItem[]; onArm: () => void }) {
  const c = useColors();
  const side = narrow ? NARROW_TILE : MEMBER_TILE;
  return (
    <View style={{ height: NEW_ROW_H, borderBottomWidth: 1, borderBottomColor: c.border, flexDirection: 'row', alignItems: 'center', paddingRight: narrow ? space.xs : space.smd }}>
      <View style={{ flex: 1 }}>
        <MoreMenu
          label="New track"
          title="Add"
          items={items}
          disabled={disabled}
          stretch
          trigger={(open) => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="New track"
              disabled={disabled}
              onPress={open}
              style={pressDim({ height: NEW_ROW_H - 1, flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingLeft: narrow ? space.xsm : space.smd, paddingRight: space.sm, opacity: disabled ? dim.disabled : 1 })}
            >
              <View style={{ width: side, height: side, borderRadius: Math.round(side * 0.3), borderWidth: 1, borderStyle: 'dashed', borderColor: c.inkFaint, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name="plus" size={12} color={c.inkSoft} fallback="+" />
              </View>
              {/* The narrow column has room for the plus and the record button only. */}
              {narrow ? null : (
                <Text numberOfLines={1} style={{ flex: 1, color: c.ink, fontSize: size.small, fontWeight: weight.semibold }}>
                  New track
                </Text>
              )}
            </Pressable>
          )}
        />
      </View>
      <LaneToggle label={armed ? 'Recording goes on a new track' : 'Record on a new track'} on={armed} kind="record" disabled={disabled} onPress={onArm} {...(narrow ? NARROW_TOGGLE : TOGGLE)} />
    </View>
  );
}
