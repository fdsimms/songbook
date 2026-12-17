import React from 'react';
import { Text } from 'react-native';
import { matchParts } from '../core/search';
import { weight } from './theme';

/** A song list row's lyric line with the words of the search in bold, to be placed inside a `Text`. */
export function MatchText({ text, query }: { text: string; query: string }) {
  return (
    <>
      {matchParts(text, query).map((p, i) => (p.match ? <Text key={i} style={{ fontWeight: weight.bold }}>{p.text}</Text> : p.text))}
    </>
  );
}
