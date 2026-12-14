import React, { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { addAlternate, alternatesFor, chooseAlternate, hasEndingVersion, moveAlternates, removeAlternate, rhymeTarget, toggleEndingVersion } from '../../core/alternates';
import { stripChords } from '../../core/chords';
import { LyricsFont } from '../AppFont';
import type { LineAlternates, Song } from '../../core/types';
import type { Change } from '../../state/useSong';
import { rhymesFor } from '../../core/words';
import { Body, Button, Card, Field, IconButton, Label, tap } from '../kit';
import { radius, size, space, useColors, weight } from '../theme';

/**
 * The other versions of one line, under it in the chord sheet (src/core/alternates.ts): each can be
 * put in the lyrics in its place, or removed, and another version can be written. Rhymes for the line
 * before it can be tapped to add a version ending in each (and tapped again to take it away).
 */
export function LineVersions({ song, lineIndex, change, onDone }: { song: Song; lineIndex: number; change: Change; onDone: () => void }) {
  const c = useColors();
  const raw = song.lyrics.split('\n')[lineIndex] ?? '';
  const set = alternatesFor(song, raw);
  const [draft, setDraft] = useState('');
  const [rhymeWith, setRhymeWith] = useState(() => rhymeTarget(song.lyrics, lineIndex));
  const rhymes = useMemo(() => (rhymeWith.trim() ? rhymesFor(rhymeWith.trim()) : null), [rhymeWith]);
  const words = rhymes ? rhymes.perfect.slice(0, 24) : [];
  const add = () => {
    change((s) => addAlternate(s, raw, draft, new Date()), { now: true });
    setDraft('');
  };
  return (
    <Card style={{ padding: space.md, gap: space.md, marginVertical: space.xs }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Label style={{ flex: 1 }}>Other versions of this line</Label>
        <Button title="Done" kind="ghost" onPress={onDone} />
      </View>
      {set ? (
        set.options.map((option, i) => (
          <View key={`${i}-${option}`} style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            <LyricsFont><Text style={{ flex: 1, color: c.ink, fontSize: size.body }}>{stripChords(option)}</Text></LyricsFont>
            <Button title="Use this" onPress={() => change((s) => chooseAlternate(s, lineIndex, i, new Date()), { now: true })} />
            <IconButton icon="trash" label="Remove this version" color={c.danger} diameter={36} onPress={() => change((s) => removeAlternate(s, set.id, i, new Date()), { now: true })} fallback="🗑" />
          </View>
        ))
      ) : (
        <Body soft>None yet. Write another way this line could go, and switch between them whenever you like.</Body>
      )}
      <View style={{ gap: space.sm }}>
        <Field label="Try a rhyme for" value={rhymeWith} onChangeText={setRhymeWith} autoCapitalize="none" autoCorrect={false} placeholder="e.g. tonight" />
        {words.length > 0 ? (
          <>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
              {words.map((w) => {
                const added = hasEndingVersion(song, raw, w);
                return (
                  <Pressable
                    key={w}
                    accessibilityRole="button"
                    accessibilityState={{ selected: added }}
                    accessibilityLabel={added ? `${w}. Remove the version ending in ${w}.` : `${w}. Add a version ending in ${w}.`}
                    onPress={() => {
                      tap();
                      change((s) => toggleEndingVersion(s, raw, w, new Date()), { now: true });
                    }}
                    style={{ paddingHorizontal: space.sm + 2, paddingVertical: space.xs, borderRadius: radius.pill, backgroundColor: added ? c.accentSoft : c.fill }}
                  >
                    <Text style={{ color: added ? c.accent : c.ink, fontSize: size.small, fontWeight: weight.medium }}>{added ? `${w} ✓` : w}</Text>
                  </Pressable>
                );
              })}
            </View>
            <Body soft>Tap a word to add a version of this line that ends with it.</Body>
          </>
        ) : rhymeWith.trim() ? (
          <Body soft>{rhymes ? `No rhymes found for "${rhymes.word}".` : `Tinpan doesn't know how "${rhymeWith.trim()}" is said, so it can't find rhymes for it. Try another word.`}</Body>
        ) : null}
      </View>
      <Field label="Another version" value={draft} onChangeText={setDraft} placeholder="e.g. Keep the kitchen light on" onSubmitEditing={add} returnKeyType="done" />
      <View style={{ flexDirection: 'row' }}>
        <Button title="Add version" icon="plus" disabled={!draft.trim()} onPress={add} />
      </View>
    </Card>
  );
}

/**
 * Versions whose line was changed by hand, so they can't find it anymore: shown under the lyrics so
 * nothing written is lost. Each set can be filed under a line again by tapping it, or removed.
 */
export function OrphanVersions({ orphans, song, change, attachTo }: { orphans: LineAlternates[]; song: Song; change: Change; attachTo: number | null }) {
  const c = useColors();
  const target = attachTo !== null ? song.lyrics.split('\n')[attachTo] ?? '' : '';
  return (
    <View style={{ gap: space.sm }}>
      <Label>Versions of lines you've since changed</Label>
      {orphans.map((set) => (
        <Card key={set.id} style={{ padding: space.md, gap: space.sm }}>
          <Text style={{ color: c.inkSoft, fontSize: size.small }}>Was: {stripChords(set.line)}</Text>
          {set.options.map((o, i) => (
            <View key={`${i}-${o}`} style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
              <LyricsFont><Text style={{ flex: 1, color: c.ink, fontSize: size.body }}>{stripChords(o)}</Text></LyricsFont>
              <IconButton icon="trash" label="Remove this version" color={c.danger} diameter={36} onPress={() => change((s) => removeAlternate(s, set.id, i, new Date()), { now: true })} fallback="🗑" />
            </View>
          ))}
          {target.trim() ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => change((s) => moveAlternates(s, set.id, target, new Date()), { now: true })}
              style={({ pressed }) => ({ alignSelf: 'flex-start', paddingVertical: space.xs, paddingHorizontal: space.sm, borderRadius: radius.pill, backgroundColor: c.fill, opacity: pressed ? 0.6 : 1 })}
            >
              <Text style={{ color: c.accent, fontSize: size.small, fontWeight: weight.medium }}>Keep these with "{stripChords(target).trim()}"</Text>
            </Pressable>
          ) : (
            <Text style={{ color: c.inkFaint, fontSize: size.small }}>Tap a line above, then come back here to keep these with it.</Text>
          )}
        </Card>
      ))}
    </View>
  );
}
