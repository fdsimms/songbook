import React from 'react';
import { Text } from 'react-native';
import { matchParts } from '../core/search';
import { weight } from './theme';

/**
 * A song list row's lyric line with the words of the search in bold on a tinted background, to be placed inside a `Text`.
 * Bold alone is hard to pick out at this size, so `wash` is the tint, chosen by the caller for what the line sits on.
 */
export function MatchText({ text, query, wash }: { text: string; query: string; wash: string }) {
  return (
    <>
      {matchParts(text, query).map((p, i) => (p.match ? <Text key={i} style={{ fontWeight: weight.bold, backgroundColor: wash }}>{p.text}</Text> : p.text))}
    </>
  );
}
