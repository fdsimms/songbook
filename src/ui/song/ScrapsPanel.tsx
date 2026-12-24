import React, { useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { failureText } from '../../core/failure';
import { ALL_SCRAPS, allTags, filterShowing, findScraps, insertScrap, markUsed, newScrap, type Scrap } from '../../core/scraps';
import { addTake, editSong } from '../../core/song';
import type { Song } from '../../core/types';
import { useApp } from '../../state/AppState';
import { scrapToTake, useScraps } from '../../state/useScraps';
import type { Transport } from '../../state/useTransport';
import { Body, Button, Card, PanelHeader, SearchField } from '../kit';
import { FaceButton, SCRAP_CORNER, ScrapFace, useScrapLook } from '../ScrapFace';
import { ScrapFilters } from '../ScrapFilters';
import { space, useColors } from '../theme';

import type { Change } from '../../state/useSong';

/** How many scraps the panel lists before asking for a search. */
const SHOWN = 25;
const PLAY = { play: 'Play the recording', playing: 'Stop the recording', icon: 'stop.fill', fallback: '■' } as const;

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
  const [filter, setFilter] = useState(ALL_SCRAPS);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const tags = useMemo(() => allTags(scraps), [scraps]);
  const { kind } = filter;
  const tag = filter.tag && tags.includes(filter.tag) ? filter.tag : null;
  const found = useMemo(() => findScraps(scraps, query, tag, kind), [scraps, query, tag, kind]);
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
      const scrap = newScrap(line, [], new Date());
      await save(scrap, null);
      setFilter((f) => filterShowing(f, scrap));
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
          <ScrapFilters value={{ kind, tag }} tags={tags} onChange={setFilter} bleed={space.lg} />
        </>
      ) : null}
      {!loaded ? null : scraps.length === 0 ? (
        <Body soft>No scraps yet. Add lines, titles and recordings from Scraps on the song list, or save a line from here while writing.</Body>
      ) : found.length === 0 ? (
        <Body soft>{query.trim() ? 'No scraps match. Try other words, or choose All.' : 'No scraps match. Choose All to see every scrap.'}</Body>
      ) : (
        <View style={{ gap: space.xsm }}>
          {found.slice(0, SHOWN).map((s) => (
            <PanelScrap
              key={s.id}
              scrap={s}
              now={now}
              transport={transport}
              editing={editing}
              busy={busy === s.id}
              canAdd={transport.available && transport.mode !== 'recording' && busy === null}
              onPutIn={() => void putInLyrics(s)}
              onAddToTakes={() => void addToTakes(s)}
            />
          ))}
          {found.length > SHOWN ? (
            <Text style={{ color: c.inkFaint, paddingTop: space.sm }}>{found.length - SHOWN} more. Search or pick a tag to find them.</Text>
          ) : null}
        </View>
      )}
    </Card>
  );
}

/** One scrap in the panel: its block as on the Scraps tab (`ScrapFace`), with what it can do for this song on it. */
function PanelScrap({ scrap, now, transport, editing, busy, canAdd, onPutIn, onAddToTakes }: { scrap: Scrap; now: Date; transport: Transport; editing: boolean; busy: boolean; canAdd: boolean; onPutIn: () => void; onAddToTakes: () => void }) {
  const look = useScrapLook(scrap);
  const playing = transport.playingTakeId === scrap.id;
  return (
    <View style={{ borderRadius: SCRAP_CORNER, overflow: 'hidden' }}>
      <ScrapFace
        scrap={scrap}
        look={look}
        now={now}
        lines={4}
        playing={playing}
        playhead={playing ? transport.position : null}
        canPlay={transport.mode !== 'recording' && transport.available}
        onPlay={() => void (playing ? transport.stop() : transport.playScrap(scrap))}
        playLabel={PLAY}
      >
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xsm }}>
          {scrap.text ? <FaceButton title={editing ? 'Put in lyrics' : 'Add to the end'} icon="text.insert" look={look} onPress={onPutIn} /> : null}
          {scrap.audio ? <FaceButton title={busy ? 'Adding…' : 'Add to Takes'} icon="waveform.badge.plus" look={look} disabled={!canAdd} onPress={onAddToTakes} /> : null}
        </View>
      </ScrapFace>
    </View>
  );
}
