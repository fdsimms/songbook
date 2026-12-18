import React, { useMemo, useState, type ReactNode } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { addAlternate, alternatesFor, chooseAlternate, editAlternate, hasEndingVersion, moveAlternates, removeAlternate, rhymeTarget, toggleEndingVersion, versionRows } from '../../core/alternates';
import { stripChords } from '../../core/chords';
import { LyricsFont } from '../AppFont';
import type { LineAlternates, Song } from '../../core/types';
import type { Change } from '../../state/useSong';
import { rhymesFor } from '../../core/words';
import { Body, Button, Card, Field, IconButton, Label, tap } from '../kit';
import { dim, radius, size, space, stroke, useColors, weight } from '../theme';

/** A radio: filled for the version that is in the lyrics, empty for one that can be switched to. */
function Radio({ on, label, onPress }: { on: boolean; label: string; onPress?: () => void }) {
  const c = useColors();
  return (
    <Pressable accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={label} onPress={on ? undefined : onPress} hitSlop={10} style={{ width: 24, height: 24, borderRadius: radius.pill, borderWidth: stroke.ring, borderColor: on ? c.accent : c.inkFaint, alignItems: 'center', justifyContent: 'center' }}>
      {on ? <View style={{ width: 12, height: 12, borderRadius: radius.pill, backgroundColor: c.accent }} /> : null}
    </Pressable>
  );
}

/**
 * One version's words. Tapping them turns the row into a field (the chords are kept in the text, so
 * nothing is lost by a rewrite), with Save and Cancel; `onSave` gets what was typed. With no `onSave`
 * the words are plain, for the line that's in the lyrics, which is edited there.
 */
function VersionRow({ text, lead, onSave, onRemove }: { text: string; lead: ReactNode; onSave?: (text: string) => void; onRemove?: () => void }) {
  const c = useColors();
  const [draft, setDraft] = useState<string | null>(null);
  const save = () => {
    if (draft !== null && draft.trim()) onSave?.(draft);
    setDraft(null);
  };
  if (draft !== null) {
    return (
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space.sm }}>
        <View style={{ paddingTop: space.smd }}>{lead}</View>
        <View style={{ flex: 1, gap: space.sm }}>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            autoFocus
            accessibilityLabel="Edit this version"
            returnKeyType="done"
            blurOnSubmit
            onSubmitEditing={save}
            placeholderTextColor={c.inkFaint}
            style={{ color: c.ink, fontSize: size.body, backgroundColor: c.surface, borderColor: c.accent, borderWidth: stroke.ring, borderRadius: radius.sm, paddingHorizontal: space.md, paddingVertical: space.smd }}
          />
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <Button title="Save" disabled={!draft.trim()} onPress={save} />
            <Button title="Cancel" kind="ghost" onPress={() => setDraft(null)} />
          </View>
        </View>
      </View>
    );
  }
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
      {lead}
      {onSave ? (
        <Pressable accessibilityRole="button" accessibilityLabel={`Edit: ${stripChords(text)}`} onPress={() => setDraft(text)} style={{ flex: 1 }}>
          <LyricsFont><Text style={{ color: c.ink, fontSize: size.body, textDecorationLine: 'underline', textDecorationStyle: 'dotted', textDecorationColor: c.inkFaint }}>{stripChords(text)}</Text></LyricsFont>
        </Pressable>
      ) : (
        <LyricsFont><Text style={{ flex: 1, color: c.ink, fontSize: size.body }}>{stripChords(text)}</Text></LyricsFont>
      )}
      {onRemove ? <IconButton icon="trash" label="Remove this version" color={c.danger} diameter={36} onPress={onRemove} fallback="🗑" /> : null}
    </View>
  );
}

/**
 * The versions of one line, under it in the chord sheet (src/core/alternates.ts): the one in the lyrics
 * with its radio filled, among the others. Tapping an empty radio puts that version in the lyrics
 * (the rows stay where they are, only the filled radio moves), tapping a version's words edits it, and
 * another version can be written. Rhymes for the line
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
  const nearWords = rhymes ? rhymes.near.slice(0, 24) : [];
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
        <>
          {versionRows(set).map(({ text: option, option: i }) =>
            i === null ? (
              <VersionRow key="in-the-lyrics" text={raw.trim()} lead={<Radio on label="In the lyrics" />} />
            ) : (
              <VersionRow
                key={`${i}-${option}`}
                text={option}
                lead={<Radio on={false} label={`Use: ${stripChords(option)}`} onPress={() => change((s) => chooseAlternate(s, lineIndex, i, new Date()), { now: true })} />}
                onSave={(text) => change((s) => editAlternate(s, set.id, i, text, new Date()), { now: true })}
                onRemove={() => change((s) => removeAlternate(s, set.id, i, new Date()), { now: true })}
              />
            ),
          )}
        </>
      ) : (
        <Body soft>None yet. Write another way this line could go, and switch between them whenever you like.</Body>
      )}
      <View style={{ gap: space.sm }}>
        <Field label="Try a rhyme for" value={rhymeWith} onChangeText={setRhymeWith} autoCapitalize="none" autoCorrect={false} placeholder="e.g. tonight" />
        {words.length > 0 || nearWords.length > 0 ? (
          <>
            {[
              { title: 'Rhymes', list: words },
              { title: 'Near rhymes', list: nearWords },
            ].map(({ title, list }) =>
              list.length === 0 ? null : (
                <View key={title} style={{ gap: space.xs }}>
                  <Label>{title}</Label>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
                    {list.map((w) => {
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
                          style={{ paddingHorizontal: space.smd, paddingVertical: space.xs, borderRadius: radius.pill, backgroundColor: added ? c.accentSoft : c.fill }}
                        >
                          <Text style={{ color: added ? c.accent : c.ink, fontSize: size.small, fontWeight: weight.medium }}>{added ? `${w} ✓` : w}</Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              ),
            )}
            <Body soft>Tap a word to add a version of this line that ends with it.</Body>
          </>
        ) : rhymeWith.trim() ? (
          <Body soft>{rhymes ? `No rhymes found for "${rhymes.word}".` : `Tinpan doesn't know how "${rhymeWith.trim()}" is said, so it can't find rhymes for it. Try another word.`}</Body>
        ) : null}
      </View>
      <Field label="Another version" value={draft} onChangeText={setDraft} placeholder={stripChords(raw).trim() || 'e.g. Keep the kitchen light on'} onSubmitEditing={add} returnKeyType="done" />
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
            <VersionRow
              key={`${i}-${o}`}
              text={o}
              lead={null}
              onSave={(text) => change((s) => editAlternate(s, set.id, i, text, new Date()), { now: true })}
              onRemove={() => change((s) => removeAlternate(s, set.id, i, new Date()), { now: true })}
            />
          ))}
          {target.trim() ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => change((s) => moveAlternates(s, set.id, target, new Date()), { now: true })}
              style={({ pressed }) => ({ alignSelf: 'flex-start', paddingVertical: space.xs, paddingHorizontal: space.sm, borderRadius: radius.pill, backgroundColor: c.fill, opacity: pressed ? dim.pressed : 1 })}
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
