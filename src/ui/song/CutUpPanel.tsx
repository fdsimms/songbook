import React, { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { addAlternate } from '../../core/alternates';
import { stripChords } from '../../core/chords';
import { cut, joined, linesToCut, type CutPiece } from '../../core/cutUp';
import { dealCards, shuffled } from '../../core/scrapDeal';
import type { Song } from '../../core/types';
import { lineSyllables } from '../../core/words';
import type { Change } from '../../state/useSong';
import { useScraps } from '../../state/useScraps';
import { Button, tap } from '../kit';
import { dim, radius, size, space, stroke, trackColors, useColors, weight } from '../theme';
import { CloseTool, ToolButtons, ToolHeader, ToolNote, ToolPanel } from './ToolParts';

/** A color for each line cut: the caret's own, the other one, and a scrap's. */
const CUT_COLORS = [2, 3, 0].map((i) => trackColors.block[i]);

/** Cut up (src/core/cutUp.ts): the line being written and the one above it as words to put together another way. It starts over when the caret goes to other lines. */
export function CutUpPanel({ song, cursor, change, onClose }: { song: Song; cursor: number; change: Change; onClose: () => void }) {
  const { base, other } = linesToCut(song.lyrics, cursor);
  if (!base)
    return (
      <ToolPanel header={<Header onClose={onClose} />}>
        <ToolNote>Write a line or two first, then cut them up here.</ToolNote>
      </ToolPanel>
    );
  return <Pieces key={`${base}\n${other}`} song={song} base={base} other={other} change={change} onClose={onClose} />;
}

function Header({ onClose }: { onClose: () => void }) {
  return (
    <ToolHeader title="Cut up">
      <CloseTool onPress={onClose} />
    </ToolHeader>
  );
}

function Pieces({ song, base, other, change, onClose }: { song: Song; base: string; other: string; change: Change; onClose: () => void }) {
  const c = useColors();
  const { scraps } = useScraps();
  const [pieces, setPieces] = useState<CutPiece[]>(() => {
    const own = cut(base, 0, 0);
    return shuffled([...own, ...cut(other, 1, own.length)], Math.random);
  });
  /** The ones in the new line, in order. */
  const [used, setUsed] = useState<number[]>([]);
  const [said, setSaid] = useState('');
  const line = used.flatMap((id) => pieces.find((p) => p.id === id) ?? []);
  const text = joined(line, base);
  // Any line of a scrap that isn't in these lyrics, whatever it rhymes with.
  const lines = useMemo(() => dealCards(scraps, song.lyrics, { word: '', syllables: 0 }, { rhymes: false, sameLength: false }), [scraps, song.lyrics]);
  const scrapWords = pieces.some((p) => p.line === 2);

  const move = (id: number) => {
    tap();
    setSaid('');
    setUsed((u) => (u.includes(id) ? u.filter((i) => i !== id) : [...u, id]));
  };
  // The new line stays as it is: only the words still to use move.
  const shuffle = () => setPieces((p) => shuffled(p, Math.random));
  // One scrap's words at a time, the last one's taken out again.
  const addScrap = () => {
    const card = lines[Math.floor(Math.random() * lines.length)];
    const own = pieces.filter((p) => p.line !== 2);
    const kept = used.filter((id) => own.some((p) => p.id === id));
    const from = Math.max(...pieces.map((p) => p.id)) + 1;
    setUsed(kept);
    setSaid('');
    setPieces(shuffled([...own, ...cut(card.text, 2, from)], Math.random));
  };
  const keep = () => {
    const called = `"${stripChords(base).trim()}"`;
    // Nothing changes for a line that's already one of its versions, or the line itself.
    if (addAlternate(song, base, text, new Date()) === song) return setSaid(`That's already a version of ${called}.`);
    change((s) => addAlternate(s, base, text, new Date()), { now: true });
    setUsed([]);
    setSaid(`Kept as another version of ${called}. Tap that line on the Lyrics tab to switch to it.`);
  };
  const count = lineSyllables(text);
  return (
    <ToolPanel
      header={<Header onClose={onClose} />}
      footer={
        <ToolButtons>
          <Button title="Keep as a version" kind="primary" disabled={line.length === 0} onPress={keep} />
          <Button title="Shuffle" onPress={shuffle} />
          {lines.length > 0 ? <Button title={scrapWords ? 'Use another scrap' : "Add a scrap's words"} onPress={addScrap} /> : null}
        </ToolButtons>
      }
    >
      <View style={{ minHeight: 56, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.xsm, padding: space.sm, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, backgroundColor: c.bg }}>
        {line.length > 0 ? line.map((p) => <Word key={p.id} piece={p} hint="Takes it out of the line" onPress={() => move(p.id)} />) : <Text style={{ color: c.inkSoft, fontSize: size.body, paddingHorizontal: space.xs }}>Tap words to build a line.</Text>}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xsm }}>
        {pieces.map((p) => (
          <Word key={p.id} piece={p} out={used.includes(p.id)} hint="Puts it at the end of the line" onPress={() => move(p.id)} />
        ))}
      </View>
      <ToolNote>{said || (line.length > 0 ? `${count} ${count === 1 ? 'syllable' : 'syllables'}. Tap a word in the line to take it out.` : undefined)}</ToolNote>
    </ToolPanel>
  );
}

/** One word cut out. In the line above, its place here is kept as an outline, so the others stay where they were. */
function Word({ piece, out = false, hint, onPress }: { piece: CutPiece; out?: boolean; hint: string; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={piece.text}
      accessibilityHint={hint}
      accessibilityState={{ disabled: out }}
      disabled={out}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 40,
        paddingHorizontal: space.md,
        borderRadius: radius.sm,
        justifyContent: 'center',
        backgroundColor: out ? 'transparent' : CUT_COLORS[piece.line],
        borderWidth: stroke.ring,
        borderColor: out ? c.border : CUT_COLORS[piece.line],
        cursor: out ? 'auto' : 'pointer',
        opacity: pressed ? dim.pressed : 1,
      })}
    >
      <Text style={{ color: out ? 'transparent' : c.onTrack, fontSize: size.body, fontWeight: weight.medium }}>{piece.text}</Text>
    </Pressable>
  );
}
