import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { howSaid } from '../../core/wordLookup';
import { rhymesFor } from '../../core/words';
import { Body, Card, Field, IconButton, Label, pressDim, tap } from '../kit';
import { radius, size, space, useColors, weight } from '../theme';

/**
 * Rhymes for a word, from the pronouncing dictionary bundled with the app (src/core/words.ts), so it
 * works offline. Starts with the word it's given (a word selected while writing, else the last word of the line
 * being written), with how it's said (its syllables and stress, src/core/wordLookup.ts); tapping a
 * rhyme looks up that word's rhymes in turn. A word the dictionary doesn't have is rhymed from a known
 * word that ends the same way, and the panel says which.
 */
export function RhymePanel({ word, onClose }: { word: string; onClose: () => void }) {
  const c = useColors();
  const [query, setQuery] = useState(word);
  useEffect(() => setQuery(word), [word]);
  const result = useMemo(() => (query.trim() ? rhymesFor(query.trim()) : null), [query]);
  const empty = result && result.perfect.length === 0 && result.near.length === 0;
  return (
    <Card style={{ padding: space.lg, gap: space.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space.sm }}>
        <Field
          label="Rhymes for"
          value={query}
          onChangeText={setQuery}
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="e.g. night"
          returnKeyType="search"
          style={{ flex: 1 }}
        />
        <IconButton icon="xmark.circle.fill" label="Close rhymes" color={c.inkFaint} onPress={onClose} fallback="×" />
      </View>
      {query.trim() && howSaid(query.trim()) ? <Body soft>{howSaid(query.trim())}</Body> : null}
      {!query.trim() ? (
        <Body soft>Type a word to see what rhymes with it.</Body>
      ) : !result ? (
        <Body soft>Tinpan doesn't know how "{query.trim()}" is said, so it can't find rhymes for it. Try another word.</Body>
      ) : empty ? (
        <Body soft>No rhymes found for "{result.word}".</Body>
      ) : (
        <>
          {result.soundsLike ? (
            <Body soft>
              Tinpan doesn't know "{result.word}", so these rhyme with "{result.soundsLike}", which ends the same way.
            </Body>
          ) : null}
          <WordGroup title="Rhymes" words={result.perfect} onPick={setQuery} />
          <WordGroup title="Near rhymes" words={result.near} onPick={setQuery} />
        </>
      )}
    </Card>
  );
}

function WordGroup({ title, words, onPick }: { title: string; words: string[]; onPick: (w: string) => void }) {
  const c = useColors();
  if (words.length === 0) return null;
  return (
    <View style={{ gap: space.xs }}>
      <Label>{title}</Label>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
        {words.map((w) => (
          <Pressable
            key={w}
            accessibilityRole="button"
            accessibilityLabel={`${w}. Show rhymes for ${w}.`}
            onPress={() => {
              tap();
              onPick(w);
            }}
            style={pressDim({ paddingHorizontal: space.smd, paddingVertical: space.xs, borderRadius: radius.pill, backgroundColor: c.fill })}
          >
            <Text style={{ color: c.ink, fontSize: size.small, fontWeight: weight.medium }}>{w}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}
