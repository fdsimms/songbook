import React, { useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { failureText } from '../../core/failure';
import { allTags, findScraps, insertScrap, markUsed, newScrap, type Scrap, type ScrapKind } from '../../core/scraps';
import { addTake, editSong } from '../../core/song';
import type { Song } from '../../core/types';
import { useApp } from '../../state/AppState';
import { scrapToTake, useScraps } from '../../state/useScraps';
import type { Transport } from '../../state/useTransport';
import { Body, Button, Card, Divider, IconButton, PanelHeader, SearchField, TagFilter } from '../kit';
import { ScrapView } from '../ScrapView';
import { ScrapKindFilter } from '../ScrapKindFilter';
import { space, useColors } from '../theme';

import type { Change } from '../../state/useSong';

/** How many scraps the panel lists before asking for a search. */
const SHOWN = 25;

/**
 * The rummage bin beside the lyrics (src/core/scraps.ts): search it, put a scrap's words into the
 * lyrics (at the cursor while editing, at the end while reading), or a recorded one into Takes.
 * Either way the scrap stays in the bin and notes this song. The line being written can be saved
 * to the bin from here too.
 */
export function ScrapsPanel({
  song,
  change,
  transport,
  editing,
  cursor,
  currentLine,
  onInserted,
  onClose,
}: {
  song: Song;
  change: Change;
  transport: Transport;
  /** Whether the lyrics are being edited (so there's a cursor to put words at). */
  editing: boolean;
  cursor: number;
  currentLine: string;
  /** Where the cursor goes after words were put in. */
  onInserted: (cursor: number) => void;
  onClose: () => void;
}) {
  const c = useColors();
  const { storage } = useApp();
  const { scraps, loaded, save } = useScraps();
  const [query, setQuery] = useState('');
  const [tag, setTag] = useState<string | null>(null);
  const [kind, setKind] = useState<ScrapKind>('all');
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const tags = useMemo(() => allTags(scraps), [scraps]);
  const shownTag = tag && tags.includes(tag) ? tag : null;
  const found = useMemo(() => findScraps(scraps, query, shownTag, kind), [scraps, query, shownTag, kind]);
  const now = new Date();
  const line = currentLine.trim();
  const saved = !!line && scraps.some((s) => s.text === line);

  async function used(scrap: Scrap) {
    // Onto the scrap as its file has it now: the other device may have changed it since this list was
    // read, or deleted it (then there's nothing to note).
    const fresh = storage ? await storage.library.loadScrap(scrap.id).catch(() => scrap) : scrap;
    if (fresh) await save(markUsed(fresh, { id: song.id, title: song.title }, new Date()), fresh);
  }

  async function putInLyrics(scrap: Scrap) {
    // Worked out on the lyrics as they are when the change lands, not as they were rendered.
    const at = editing ? cursor : Number.MAX_SAFE_INTEGER;
    let placed = at;
    change(
      (s) => {
        const r = insertScrap(s.lyrics, at, scrap.text);
        placed = r.cursor;
        return editSong(s, { lyrics: r.lyrics }, new Date());
      },
      { now: true },
    );
    onInserted(placed);
    setNote(editing ? 'Put in the lyrics at the cursor.' : 'Added to the end of the lyrics.');
    await used(scrap).catch(() => undefined);
  }

  async function addToTakes(scrap: Scrap) {
    if (!storage) return;
    setBusy(scrap.id);
    setNote(null);
    try {
      if (transport.mode !== 'stopped') await transport.stop();
      const now = new Date();
      const take = await scrapToTake(storage, scrap, song.id, now);
      change((s) => addTake(s, take, now), { now: true, history: false });
      setNote(`Added to Takes as "${take.name}".`);
      await used(scrap);
    } catch (e) {
      setNote(failureText("Couldn't add the recording to Takes.", e));
    } finally {
      setBusy(null);
    }
  }

  async function saveLine() {
    try {
      await save(newScrap(line, [], new Date()), null);
      // A line is lyrics, so Music would leave out what was just saved.
      setKind((k) => (k === 'music' ? 'all' : k));
      setNote('Saved the line to Scraps.');
    } catch (e) {
      setNote(failureText("Couldn't save the line.", e));
    }
  }

  return (
    <Card style={{ padding: space.lg, gap: space.md }}>
      <PanelHeader kind="Scraps" onClose={onClose} closeLabel="Close scraps" />
      {editing && line ? (
        <Button
          title={saved ? 'This line is in Scraps' : 'Save this line to Scraps'}
          icon={saved ? 'checkmark' : 'tray.and.arrow.down'}
          kind="secondary"
          disabled={saved}
          onPress={() => void saveLine()}
        />
      ) : null}
      {note ? <Body soft>{note}</Body> : null}
      {scraps.length > 0 ? (
        <>
          <SearchField value={query} onChangeText={setQuery} placeholder="Search scraps" label="Search scraps" />
          <ScrapKindFilter value={kind} onChange={setKind} />
          <TagFilter tags={tags} value={shownTag} onChange={setTag} />
        </>
      ) : null}
      {!loaded ? null : scraps.length === 0 ? (
        <Body soft>No scraps yet. Add lines, titles and recordings from Scraps on the song list, or save a line from here while writing.</Body>
      ) : found.length === 0 ? (
        <Body soft>{query.trim() ? 'No scraps match. Try other words, or choose All.' : 'No scraps match. Choose All to see every scrap.'}</Body>
      ) : (
        <View>
          {found.slice(0, SHOWN).map((s, i) => (
            <View key={s.id}>
              {i > 0 ? <Divider /> : null}
              <View style={{ paddingVertical: space.md, gap: space.sm }}>
                <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space.md }}>
                  {s.audio ? (
                    <IconButton
                      icon={transport.playingTakeId === s.id ? 'stop.fill' : 'play.fill'}
                      label={transport.playingTakeId === s.id ? 'Stop the recording' : 'Play the recording'}
                      onPress={() => void (transport.playingTakeId === s.id ? transport.stop() : transport.playScrap(s))}
                      disabled={transport.mode === 'recording' || !transport.available}
                      color={c.onAccent}
                      background={c.accent}
                      diameter={32}
                      fallback={transport.playingTakeId === s.id ? '■' : '▶'}
                    />
                  ) : null}
                  <ScrapView scrap={s} now={now} lines={4} />
                </View>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs, marginLeft: -space.lg }}>
                  {s.text ? <Button title={editing ? 'Put in lyrics' : 'Add to the end'} kind="ghost" icon="text.insert" onPress={() => void putInLyrics(s)} /> : null}
                  {s.audio ? (
                    <Button
                      title="Add to Takes"
                      kind="ghost"
                      icon="waveform.badge.plus"
                      busy={busy === s.id}
                      disabled={!transport.available || transport.mode === 'recording' || busy !== null}
                      onPress={() => void addToTakes(s)}
                    />
                  ) : null}
                </View>
              </View>
            </View>
          ))}
          {found.length > SHOWN ? (
            <Text style={{ color: c.inkFaint, paddingTop: space.sm }}>{found.length - SHOWN} more. Search or pick a tag to find them.</Text>
          ) : null}
        </View>
      )}
    </Card>
  );
}
