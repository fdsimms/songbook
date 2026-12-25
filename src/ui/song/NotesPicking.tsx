import React from 'react';
import { Text, View } from 'react-native';
import { loudnessOf, noteCount } from '../../core/notePicking';
import { Body, Button } from '../kit';
import { pointerOnly } from '../pointer';
import { size, space, useColors, useWideScale, weight } from '../theme';
import { LoudnessDial, OctaveButton, pickedRowH, RowLoudness, type PickedRow } from './NoteEntryParts';
import type { NoteEntry } from './useNoteEntry';

/**
 * Several notes picked in the piano roll's Select (src/core/notePicking.ts), as picking several clips is
 * (ClipPicking.tsx). On a phone the bar over the roll takes the place of the track's sound, and the picked
 * notes' loudness and octaves are in the row under it; a wide window has all of it in the card beside the roll.
 */

/** Duplicate, Copy and Delete for the picked notes, as pictures. */
function PickActions({ entry: e }: { entry: NoteEntry }) {
  const none = e.picks.length === 0;
  const what = e.picks.length === 1 ? 'the note' : `the ${noteCount(e.picks.length)}`;
  return (
    <>
      <Button icon="plus.square.on.square" small accessibilityLabel={`Duplicate ${what}`} disabled={none} onPress={e.duplicate} />
      <Button icon="doc.on.doc" small accessibilityLabel={`Copy ${what}`} disabled={none} onPress={e.copy} />
      <Button icon="trash" kind="danger" small accessibilityLabel={`Delete ${what}`} disabled={none} onPress={e.remove} />
    </>
  );
}

/** The bar in the sound's place while notes are picked on a phone: how many, what can be done with them, and Done. */
export function NotesStrip({ entry: e }: { entry: NoteEntry }) {
  const c = useColors();
  return (
    <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
      <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} accessibilityLiveRegion="polite" style={{ flex: 1, color: c.ink, fontSize: size.body, fontWeight: weight.semibold }}>
        {e.picks.length === 0 ? 'Pick notes' : noteCount(e.picks.length)}
      </Text>
      <PickActions entry={e} />
      <Button title="Done" kind="primary" small accessibilityLabel="Done picking notes" onPress={e.donePicking} />
    </View>
  );
}

/** The notes copied last, pasted at the playhead: in words, or as a picture where the picked notes' settings are beside it. Nothing while no notes are copied. */
function PasteNotes({ entry: e, words }: { entry: NoteEntry; words: boolean }) {
  if (e.copiedCount === 0) return null;
  return <Button title={words ? `Paste ${noteCount(e.copiedCount)}` : undefined} icon="doc.on.clipboard" small accessibilityLabel={`Paste ${noteCount(e.copiedCount)} at the playhead`} onPress={e.paste} />;
}

/** What to do in Select with nothing picked. */
function hint(e: NoteEntry): string {
  if (e.copiedCount > 0) return 'Tap the bar numbers to choose where the notes go, then tap Paste.';
  return pointerOnly() ? 'Click notes, drag a box around them, or drag along the bar numbers to pick whole bars.' : 'Tap notes, hold and drag a box, or drag along the bar numbers to pick whole bars.';
}

/** The picked notes' settings in Select: in a row under a phone's roll, two rows in a column beside it (`stacked`), or down a card in a wide window. */
export function PickedNotes({ entry: e, row: kind, card, stacked }: { entry: NoteEntry; row: PickedRow; card?: boolean; stacked?: boolean }) {
  const c = useColors();
  const scale = useWideScale();
  const { picks } = e;
  const tall = pickedRowH(kind);
  const row = { flexDirection: 'row', alignItems: 'center', gap: space.md } as const;
  if (picks.length === 0) {
    const down = card || stacked;
    return (
      <View style={[down ? { gap: space.sm, alignItems: 'flex-start' } : row, { minHeight: card ? undefined : tall }]}>
        <Body soft style={{ flex: down ? undefined : 1, fontSize: size.caption }}>{hint(e)}</Body>
        <PasteNotes entry={e} words />
      </View>
    );
  }
  const one = picks.length === 1 ? e.nameOf(picks[0]!.pitch) : null;
  const name = (text: string) => <Text numberOfLines={1} style={{ minWidth: card ? undefined : 36, color: c.ink, fontSize: card ? size.heading : size.lead, fontWeight: weight.bold }}>{text}</Text>;
  const loud = { value: loudnessOf(picks), of: one ? `${one} note` : noteCount(picks.length), color: e.color, onChange: e.turnPicks };
  const loudness = card ? <LoudnessDial key={e.pickedKey} {...loud} diameter={Math.round(72 * scale)} /> : <RowLoudness key={e.pickedKey} {...loud} row={kind} />;
  const down = picks.some((n) => n.pitch < 12) ? null : () => e.octave(-1);
  const up = picks.some((n) => n.pitch > 115) ? null : () => e.octave(1);
  const what = one ? 'the note' : 'the notes';
  if (card)
    return (
      <View style={{ gap: space.md }}>
        {name(one ?? noteCount(picks.length))}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          <PickActions entry={e} />
          <PasteNotes entry={e} words={false} />
        </View>
        <View style={{ flexDirection: 'row' }}>{loudness}</View>
        <View style={{ gap: space.sm }}>
          <Button title="Octave up" small disabled={!up} onPress={() => up?.()} />
          <Button title="Octave down" small disabled={!down} onPress={() => down?.()} />
        </View>
      </View>
    );
  const octaves = (
    <View style={{ flexDirection: 'row', gap: space.xsm }}>
      <OctaveButton by={-1} label={`Move ${what} down an octave`} onPress={down} />
      <OctaveButton by={1} label={`Move ${what} up an octave`} onPress={up} />
    </View>
  );
  if (stacked)
    return (
      <View style={{ gap: space.sm }}>
        <View style={[row, { minHeight: tall }]}>
          {one ? name(one) : null}
          <View style={{ flex: 1 }}>{loudness}</View>
        </View>
        <View style={[row, { justifyContent: 'space-between' }]}>
          {octaves}
          <PasteNotes entry={e} words={false} />
        </View>
      </View>
    );
  return (
    <View style={[row, { minHeight: tall }]}>
      {one ? name(one) : null}
      <View style={{ flex: 1 }}>{loudness}</View>
      {octaves}
      <PasteNotes entry={e} words={false} />
    </View>
  );
}
