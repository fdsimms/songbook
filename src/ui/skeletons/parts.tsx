import React from 'react';
import { View } from 'react-native';
import { useApp } from '../../state/AppState';
import { Icon, Notice } from '../kit';
import { ScreenHeader } from '../ScreenHeader';
import { GhostBlock, GhostPill } from '../Skeleton';
import { PLAY_BUTTON } from '../SongPlayButton';
import { tileCorner } from '../SongTile';
import { dim, radius, size, space, useColors, useWideScale, weight } from '../theme';

/** A song's tile before its color is known. `side` as on the `SongTile` it stands for. */
export function GhostTile({ side: phoneSide }: { side: number }) {
  const side = Math.round(phoneSide * useWideScale());
  return <GhostBlock style={{ width: side, height: side, borderRadius: tileCorner(side) }} />;
}

/** A round `IconButton`, or a row's play button. */
export function GhostRound({ diameter = PLAY_BUTTON }: { diameter?: number }) {
  const side = Math.round(diameter * useWideScale());
  return <GhostBlock style={{ width: side, height: side, borderRadius: radius.pill }} />;
}

/** The handle a row is dragged by (`DragGrip`), before there's a row to drag. */
export function StillGrip() {
  const c = useColors();
  return (
    <View style={{ width: 36, height: 44, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name="line.3.horizontal" color={c.inkFaint} size={16} fallback="≡" />
    </View>
  );
}

/** The red circle at the end of a row that takes it out, faded until there's one to take. */
export function StillRemove() {
  const c = useColors();
  const side = Math.round(44 * useWideScale());
  return (
    <View style={{ width: side, height: side, alignItems: 'center', justifyContent: 'center', opacity: dim.disabled }}>
      <Icon name="minus.circle" color={c.danger} size={side * 0.45} fallback="⊖" />
    </View>
  );
}

/** A `Button` whose words depend on what's still being read. */
export function GhostButton({ small, children }: { small?: boolean; children: string }) {
  return (
    <GhostPill style={{ minHeight: small ? 34 : 44, paddingHorizontal: small ? space.md : space.lg, borderRadius: radius.pill }} textStyle={{ fontSize: small ? size.small : size.body, fontWeight: weight.semibold }}>
      {children}
    </GhostPill>
  );
}

/** Why nothing on this page is coming, or null: the songs folder couldn't be opened, so a loading shape would stay for good. */
export function useNothingComing(): string | null {
  const { storage, error } = useApp();
  return storage ? null : error;
}

/** In place of a page's loading shape then. */
export function NothingComing({ why }: { why: string }) {
  return (
    <View style={{ flex: 1 }}>
      <ScreenHeader />
      <Notice text={why} style={{ margin: space.lg }} />
    </View>
  );
}
