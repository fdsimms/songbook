import React from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { rhymesFor, lineStresses, lineSyllables } from '../../core/words';
import { usedIn, wordChoices, type Slash, type SlashName } from '../../core/slash';
import type { SongSummary } from '../../core/types';
import { pressDim, tap } from '../kit';
import { StressDots } from './StressDots';
import { dim, radius, size, space, useColors, weight } from '../theme';

/**
 * Slash commands in Focus writing (src/core/slash.ts): the list that opens under a "/", and the result of a
 * command, which takes the place of the section and chord bar until it's closed. They only report what was
 * tapped; what a command does to the lyrics is in FocusWriting and src/core/slash.ts.
 */

/** A command that was run: its name, and the word and line it was run on, fixed when it ran so typing on doesn't change the result. */
export interface SlashRun {
  name: SlashName;
  word: string;
  /** The nearest line of words above where it was typed, for Stress. */
  above: string;
  /** What was typed after /note, which has been added to the song's Notes; empty when there was nothing to add. */
  note: string;
}

export function SlashMenu({ slash, typed, onPick }: { slash: Slash; /** Opened by typing a "/", where Return runs the first one; the chip's list is tapped. */ typed: boolean; onPick: (name: SlashName) => void }) {
  const c = useColors();
  return (
    <View
      accessibilityRole="menu"
      accessibilityLabel="Commands"
      style={{ position: 'absolute', left: space.md, right: space.md, bottom: space.sm, backgroundColor: c.surface, borderColor: c.border, borderWidth: 1, borderRadius: radius.md, padding: space.xs }}
    >
      {slash.matches.map((m, i) => (
        <Pressable
          key={m.name}
          accessibilityRole="menuitem"
          accessibilityLabel={`${m.name}, ${m.hint}`}
          onPress={() => {
            tap();
            onPick(m.name);
          }}
          style={pressDim({ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 48, paddingHorizontal: space.md, borderRadius: radius.sm, backgroundColor: i === 0 ? c.accentSoft : 'transparent' })}
        >
          <Text style={{ width: 68, color: i === 0 ? c.accent : c.ink, fontSize: size.body, fontWeight: weight.semibold }}>/{m.name}</Text>
          <Text style={{ flex: 1, color: c.inkSoft, fontSize: size.small }}>{m.hint}</Text>
        </Pressable>
      ))}
      {typed ? <Text style={{ color: c.inkFaint, fontSize: size.small, paddingHorizontal: space.md, paddingTop: space.xs, paddingBottom: space.xs }}>Return runs the first one.</Text> : null}
    </View>
  );
}

export function SlashResult({
  run,
  songs,
  songId,
  onWord,
  onPickWord,
  onClose,
}: {
  run: SlashRun;
  songs: readonly SongSummary[];
  songId: string;
  /** A rhyme was tapped: it goes in the lyrics. */
  onWord: (word: string) => void;
  /** A word of the line above was tapped: the command works on that one instead. */
  onPickWord: (word: string) => void;
  onClose: () => void;
}) {
  const c = useColors();
  const soft = { color: c.inkSoft, fontSize: size.small } as const;
  const title = (what: string, word?: string) => (
    <Text style={{ color: c.inkSoft, fontSize: size.small, fontWeight: weight.semibold, flexShrink: 1 }}>
      {what}
      {word ? <Text style={{ color: c.ink }}> {word}</Text> : null}
    </Text>
  );
  const chip = (word: string) => (
    <Pressable
      key={word}
      accessibilityRole="button"
      accessibilityLabel={`Put ${word} in the lyrics`}
      onPress={() => {
        tap();
        onWord(word);
      }}
      style={({ pressed }) => ({ minHeight: 34, paddingHorizontal: space.md, borderRadius: radius.pill, justifyContent: 'center', backgroundColor: c.fill, cursor: 'pointer', opacity: pressed ? dim.pressed : 1 })}
    >
      <Text style={{ color: c.ink, fontSize: size.body }}>{word}</Text>
    </Pressable>
  );

  // Which word /rhymes and /used work on: the last of the line above to begin with, and one tap picks another.
  const choices = run.name === 'rhymes' || run.name === 'used' ? wordChoices(run.above) : [];
  const wordRow =
    choices.length > 0 ? (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
        <Text style={{ color: c.inkFaint, fontSize: size.small, fontWeight: weight.semibold, paddingRight: space.xs }}>Word</Text>
        {choices.map((w) => {
          const on = w === run.word;
          return (
            <Pressable
              key={w}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              accessibilityLabel={`Use ${w}`}
              onPress={() => {
                tap();
                onPickWord(w);
              }}
              style={({ pressed }) => ({ minHeight: 40, paddingHorizontal: space.md, borderRadius: radius.pill, justifyContent: 'center', backgroundColor: on ? c.accent : c.fill, cursor: 'pointer', opacity: pressed && !on ? dim.pressed : 1 })}
            >
              <Text style={{ color: on ? c.onAccent : c.ink, fontSize: size.body }}>{w}</Text>
            </Pressable>
          );
        })}
      </View>
    ) : null;
  let heading: React.ReactNode;
  let body: React.ReactNode;
  let closeLabel = 'Close';
  if (run.name === 'rhymes') {
    const r = run.word ? rhymesFor(run.word, 30) : null;
    heading = title('Rhymes for', run.word);
    if (!run.word) body = <Text style={soft}>Type a word after /rhymes to see what rhymes with it, e.g. /rhymes night.</Text>;
    else if (!r) body = <Text style={soft}>Tinpan doesn't know how "{run.word}" is said, so it can't find rhymes for it. Try another word.</Text>;
    else if (r.perfect.length === 0 && r.near.length === 0) body = <Text style={soft}>No rhymes found for "{r.word}".</Text>;
    else
      body = (
        <>
          {r.soundsLike ? <Text style={soft}>Tinpan doesn't know "{r.word}", so these rhyme with "{r.soundsLike}", which ends the same way.</Text> : null}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="always" contentContainerStyle={{ gap: space.xs, alignItems: 'center' }}>
            {r.perfect.map(chip)}
            {r.near.length > 0 ? <Text style={{ color: c.inkFaint, fontSize: size.small, fontWeight: weight.semibold, paddingHorizontal: space.xs }}>Near</Text> : null}
            {r.near.map(chip)}
          </ScrollView>
        </>
      );
  } else if (run.name === 'used') {
    heading = title('In your other songs:', run.word ? `"${run.word}"` : undefined);
    const found = run.word ? usedIn(songs, run.word, songId) : null;
    if (!run.word) body = <Text style={soft}>Type a word after /used to search your other songs, e.g. /used night.</Text>;
    else if (!found || found.hits.length === 0) body = <Text style={soft}>"{run.word}" isn't in any of your other songs.</Text>;
    else
      body = (
        <View style={{ gap: space.xs }}>
          {found.hits.map((h, i) => (
            <View key={`${h.songId}:${i}`} style={{ backgroundColor: c.fill, borderRadius: radius.sm, paddingVertical: space.sm, paddingHorizontal: space.md }}>
              <Text style={{ color: c.inkSoft, fontSize: size.small, fontWeight: weight.semibold }}>{h.title}</Text>
              <Text style={{ color: c.ink, fontSize: size.body }}>{h.line}</Text>
            </View>
          ))}
          {found.more > 0 ? <Text style={soft}>and {found.more} more {found.more === 1 ? 'line' : 'lines'}. Type more of the phrase to narrow it down.</Text> : null}
        </View>
      );
  } else if (run.name === 'stress') {
    heading = title('Stress of the line above');
    body = run.above && lineSyllables(run.above) > 0 ? (
      <View style={{ gap: space.xs }}>
        <Text style={{ color: c.ink, fontSize: size.body }}>{run.above.replace(/\[[^\]]*\]/g, '').trim()}</Text>
        <StressDots stresses={lineStresses(run.above)} />
        <Text style={soft}>Filled is stressed, empty is unstressed.</Text>
      </View>
    ) : (
      <Text style={soft}>There's no line of words above to read.</Text>
    );
  } else if (run.name === 'note') {
    heading = title('Note');
    body = run.note ? <Text style={soft}>Added to this song's Notes: "{run.note}"</Text> : <Text style={soft}>Type your note after /note to add it to this song's Notes, e.g. /note slow this verse down.</Text>;
  } else if (run.name === 'count') {
    heading = title('Syllables for each line');
    body = <Text style={soft}>The number is at the right of each line.</Text>;
    closeLabel = 'Hide';
  } else {
    heading = title('Rhyme scheme');
    body = <Text style={soft}>Lines with the same letter rhyme. A line with no letter rhymes with nothing else in its section.</Text>;
    closeLabel = 'Hide';
  }
  return (
    <View style={{ backgroundColor: c.surface, borderTopColor: c.border, borderTopWidth: 1, paddingHorizontal: space.md, paddingVertical: space.sm, gap: space.xs }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm }}>
        {heading}
        <Pressable accessibilityRole="button" accessibilityLabel={closeLabel} onPress={onClose} style={pressDim({ minHeight: 40, paddingHorizontal: space.lg, borderRadius: radius.pill, justifyContent: 'center', backgroundColor: c.fill })}>
          <Text style={{ color: c.ink, fontSize: size.small, fontWeight: weight.semibold }}>{closeLabel}</Text>
        </Pressable>
      </View>
      {wordRow}
      {body}
    </View>
  );
}
