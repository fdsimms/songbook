import React from 'react';
import { Text, View } from 'react-native';
import { noteCount } from '../../core/notePicking';
import { TIGHTEN_GRIDS } from '../../core/tighten';
import { Button } from '../kit';
import { MenuPill } from '../MenuPill';
import { size, space, useColors, weight } from '../theme';
import { Dial, Dials, PlainInk } from './EffectCardParts';
import type { NoteEntry } from './useNoteEntry';

/**
 * Move notes onto the grid, open (useGridMove.ts). On a phone its title, Cancel and Done take the place of the switch over
 * the roll, its knobs that of the picked note, and its other settings that of the tools, so nothing moves; a wide
 * window has all of it in the card beside the roll.
 */

/** What it moves: every note, or how many picked ones. */
function Title({ entry: e }: { entry: NoteEntry }) {
  const c = useColors();
  return (
    <View style={{ flexShrink: 1 }}>
      <Text numberOfLines={1} accessibilityRole="header" style={{ color: c.ink, fontSize: size.body, fontWeight: weight.semibold }}>Onto the grid</Text>
      <Text numberOfLines={1} style={{ color: c.inkSoft, fontSize: size.tiny }}>{e.gridMove.count === null ? 'Every note' : noteCount(e.gridMove.count)}</Text>
    </View>
  );
}

const of = 'Onto the grid';

/** Over the roll on a phone. */
export function GridMoveStrip({ entry: e }: { entry: NoteEntry }) {
  return (
    <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
      <View style={{ flex: 1 }}>
        <Title entry={e} />
      </View>
      <Button title="Cancel" small onPress={e.gridMove.cancel} />
      <Button title="Done" kind="primary" small onPress={e.gridMove.done} />
    </View>
  );
}

/** Strength and Swing in a row under a phone's roll, or one over the other in a column beside it (`stacked`). */
export function GridMoveKnobs({ entry: e, diameter, stacked }: { entry: NoteEntry; diameter: number; stacked?: boolean }) {
  const { turns } = e.gridMove;
  return (
    <PlainInk tone={e.color}>
      <View style={{ flexDirection: stacked ? 'column' : 'row', gap: stacked ? space.sm : space.lg, minHeight: diameter }}>
        {turns.controls.knobs.map((k) => (
          <View key={k.id} style={{ flex: stacked ? undefined : 1, justifyContent: 'center' }}>
            <Dial knob={k} of={of} turns={turns} diameter={diameter} beside />
          </View>
        ))}
      </View>
    </PlainInk>
  );
}

/** Whether ends move too: on or off, as Longer notes is. */
export function MoveEnds({ entry: e }: { entry: NoteEntry }) {
  return <Button title="Move ends too" small on={e.gridMove.move.ends} onPress={e.gridMove.toggleEnds} />;
}

/** The grid they're moved onto, where the roll has what notes snap to. */
export function GridPill({ entry: e }: { entry: NoteEntry }) {
  const { grid, setGrid } = e.gridMove;
  const title = TIGHTEN_GRIDS.find((g) => g.grid === grid)?.title ?? '';
  return <MenuPill text={title} label={`Notes move onto: ${title}. Pick another.`} title="Move notes onto" items={TIGHTEN_GRIDS.map((g) => ({ title: g.title, checked: g.grid === grid, onPress: () => setGrid(g.grid) }))} />;
}

/** How wide its knobs are in the card, side by side. */
const KNOB = 50;

/** All of it in a wide window's card, down to its buttons. */
export function GridMoveCard({ entry: e }: { entry: NoteEntry }) {
  const { turns } = e.gridMove;
  return (
    <View style={{ gap: space.md }}>
      <Title entry={e} />
      <PlainInk tone={e.color}>
        <Dials knobs={turns.controls.knobs} of={of} turns={turns} diameter={KNOB} />
      </PlainInk>
      <MoveEnds entry={e} />
    </View>
  );
}

/** Cancel and Done under the card, which scrolls in a short drawer: they stay in reach. */
export function GridMoveEnd({ entry: e }: { entry: NoteEntry }) {
  return (
    <View style={{ flexDirection: 'row', gap: space.sm }}>
      <Button title="Cancel" small style={{ flex: 1 }} onPress={e.gridMove.cancel} />
      <Button title="Done" kind="primary" small style={{ flex: 1 }} onPress={e.gridMove.done} />
    </View>
  );
}
