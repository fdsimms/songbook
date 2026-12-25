import React, { memo, useCallback, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { ghostTracks, outOfSight, type GhostTrack, type RollView } from '../../core/ghostNotes';
import { noteRect, type RollGeometry } from '../../core/noteEntry';
import type { Note, Song } from '../../core/types';
import { useRollLook } from '../../state/rollView';
import { pressDim } from '../kit';
import { radius, size, space, stroke, useColors, weight } from '../theme';
import { useTrackColor } from './trackColor';

/** Another track's notes behind the ones being edited (src/core/ghostNotes.ts), in that track's color. */
export interface Ghost extends GhostTrack {
  color: string;
}

/** The tracks picked in More's Show notes from that this song still has, besides the one whose notes these are. */
export function useGhosts(song: Song, trackId: string): readonly Ghost[] {
  const { ghosts } = useRollLook();
  const colorOf = useTrackColor();
  return useMemo(
    () =>
      ghostTracks(song, trackId)
        .filter((t) => ghosts.includes(t.id))
        .map((t) => ({ ...t, color: colorOf(song, { id: t.id }).block })),
    // The song's other fields change as it's edited and none of them shows here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [song.tracks, trackId, ghosts, colorOf],
  );
}

/** The outline and fill of a note that can't be touched: the track's color, seen through, so the notes over it stand out. */
const EDGE = 'D9';
const FILL = '4D';

/** The notes from `from` to `to` points across, pale and with nothing on them, since they're only there to see. */
export const Ghosts = memo(function Ghosts({ ghosts, g, from, to }: { ghosts: readonly Ghost[]; g: RollGeometry; from: number; to: number }) {
  return (
    <>
      {ghosts.map((t) =>
        t.notes.map((n) => {
          const r = noteRect(g, n);
          if (r.x + r.w < from || r.x > to) return null;
          return <View key={`${t.id}:${n.id}`} pointerEvents="none" style={{ position: 'absolute', left: r.x, top: r.y + 1, width: Math.max(4, r.w - 2), height: r.h - 2, borderRadius: radius.xs, borderWidth: stroke.line, borderColor: `${t.color}${EDGE}`, backgroundColor: `${t.color}${FILL}` }} />;
        }),
      )}
    </>
  );
});

/** Where the notes being moved onto the grid were (src/core/noteGrid.ts `placesLeft`), as dashed outlines. */
export const OldPlaces = memo(function OldPlaces({ notes, g, from, to }: { notes: readonly Note[]; g: RollGeometry; from: number; to: number }) {
  const c = useColors();
  return (
    <>
      {notes.map((n) => {
        const r = noteRect(g, n);
        if (r.x + r.w < from || r.x > to) return null;
        return <View key={n.id} pointerEvents="none" style={{ position: 'absolute', left: r.x, top: r.y + 1, width: Math.max(4, r.w - 2), height: r.h - 2, borderRadius: radius.xs, borderWidth: stroke.ring, borderStyle: 'dashed', borderColor: c.inkSoft }} />;
      })}
    </>
  );
});

type Way = 'higher' | 'lower';

/** Which shown tracks have no notes in view, and which way they are. `check` is called as the roll scrolls, and draws again only when that changes. */
export function useLostGhosts(ghosts: readonly Ghost[]): { lost: { ghost: Ghost; way: Way }[]; check: (g: RollGeometry, view: RollView) => void } {
  const [ways, setWays] = useState('');
  const check = useCallback((g: RollGeometry, view: RollView) => setWays(ghosts.map((t) => outOfSight(t.notes, g, view) ?? '').join()), [ghosts]);
  const each = ways.split(',');
  return { lost: ghosts.flatMap((ghost, i) => (each[i] === 'higher' || each[i] === 'lower' ? [{ ghost, way: each[i] }] : [])), check };
}

/** "Bass is lower", at the edge of the roll it's past: a tap goes there. */
export function GhostFinders({ lost, left, onFind }: { lost: { ghost: Ghost; way: Way }[]; left: number; onFind: (ghost: Ghost) => void }) {
  return (
    <>
      {(['higher', 'lower'] as const).map((way) => {
        const these = lost.filter((l) => l.way === way);
        if (these.length === 0) return null;
        return (
          <View key={way} pointerEvents="box-none" style={{ position: 'absolute', left: left + space.sm, right: space.sm, ...(way === 'higher' ? { top: space.sm } : { bottom: space.sm }), flexDirection: 'row', flexWrap: 'wrap', gap: space.xsm }}>
            {these.map(({ ghost }) => (
              <Finder key={ghost.id} text={`${ghost.name} is ${way}`} color={ghost.color} onPress={() => onFind(ghost)} />
            ))}
          </View>
        );
      })}
    </>
  );
}

function Finder({ text, color, onPress }: { text: string; color: string; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${text}. Show its notes.`} hitSlop={6} onPress={onPress} style={pressDim({ minHeight: 28, maxWidth: 200, justifyContent: 'center', paddingHorizontal: space.md, borderRadius: radius.pill, backgroundColor: color, cursor: 'pointer' })}>
      <Text numberOfLines={1} style={{ color: c.onTrack, fontSize: size.caption, fontWeight: weight.semibold }}>{text}</Text>
    </Pressable>
  );
}
