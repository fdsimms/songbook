import React from 'react';
import { Text, View } from 'react-native';
import { gigLines, gigOf, moveSetlistRow, nudgeBreak, playingLength, removeBreak, removeFromSetlist, setlistRows, setlistTime, type SetlistRow } from '../core/setlist';
import { formatTime } from '../core/timeline';
import type { Setlist, SetlistGig, SongSummary } from '../core/types';
import { DragGrip, DragRow, useDragRows } from './DragRows';
import { Body, Card, Divider, Icon, IconButton } from './kit';
import { SongTile } from './SongTile';
import { size, space, tabular, useColors, weight } from './theme';

/**
 * A setlist's songs and breaks in playing order (SetlistScreen.tsx), dragged by their handles, each song with
 * what the set changes about it, its note and how long it takes, and how long the whole set takes under them.
 */
export function SetlistRows({ setlist, songs, change, onPlay, onGig }: { setlist: Setlist; songs: readonly SongSummary[]; change: (fn: (s: Setlist) => Setlist) => void; /** Opens the performance view on the song at this place in `songIds`. */ onPlay: (index: number) => void; onGig: (songId: string) => void }) {
  const c = useColors();
  const rows = setlistRows(setlist, songs);
  const move = (from: SetlistRow | undefined, to: SetlistRow | undefined) => from && to && change((s) => moveSetlistRow(s, from.at, to.at, new Date()));
  const ids = rows.map(idOf);
  const drag = useDragRows(ids, (from, to) => move(rows[from], rows[to]));
  const songCount = rows.filter((r) => r.kind === 'song').length;
  if (rows.length === 0) return <Body soft>No songs in it yet. Add them in the order you'll play them.</Body>;
  return (
    <>
      <Card>
        {rows.map((row, i) => {
          const id = ids[i];
          const name = row.kind === 'song' ? row.song.title : 'the break';
          return (
            <DragRow key={id} rows={drag} id={id}>
              {i > 0 ? <Divider inset={space.lg} /> : null}
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs, paddingRight: space.xs, minHeight: 56, paddingVertical: space.xs }}>
                <DragGrip rows={drag} id={id} name={name} hint="Drag up or down to change when it's played." onStep={(by) => move(row, rows[i + by])} />
                {row.kind === 'song' ? (
                  <SongRow row={row} gig={gigOf(setlist, row.song.id)} onPlay={() => onPlay(row.index)} onGig={() => onGig(row.song.id)} onRemove={() => change((s) => removeFromSetlist(s, row.index, new Date()))} />
                ) : (
                  <>
                    <View style={{ width: 36, marginRight: space.sm, alignItems: 'center' }}>
                      <Icon name="cup.and.saucer" color={c.inkSoft} size={20} fallback="☕" />
                    </View>
                    <View style={{ flex: 1, gap: space.xxs }}>
                      <Text style={{ color: c.ink, fontSize: size.body, fontWeight: weight.medium }}>Break</Text>
                      <Text style={{ color: c.inkSoft, fontSize: size.small, ...tabular }}>{`${row.rest.minutes} minutes`}</Text>
                    </View>
                    <IconButton icon="minus" label="Make the break shorter" color={c.accent} onPress={() => change((s) => nudgeBreak(s, row.rest.id, -1, new Date()))} fallback="−" />
                    <IconButton icon="plus" label="Make the break longer" color={c.accent} onPress={() => change((s) => nudgeBreak(s, row.rest.id, 1, new Date()))} fallback="+" />
                    <IconButton icon="minus.circle" label="Take the break out" color={c.danger} onPress={() => change((s) => removeBreak(s, row.rest.id, new Date()))} fallback="⊖" />
                  </>
                )}
              </View>
            </DragRow>
          );
        })}
      </Card>
      <SetTime setlist={setlist} songs={songs} />
      {songCount > 0 ? <Body soft>Tap a song to start the performance view from it.</Body> : null}
    </>
  );
}

/** A song listed twice has two rows, so its place is part of it. */
const idOf = (row: SetlistRow): string => (row.kind === 'song' ? `${row.index}:${row.song.id}` : row.rest.id);

function SongRow({ row, gig, onPlay, onGig, onRemove }: { row: Extract<SetlistRow, { kind: 'song' }>; gig: SetlistGig; onPlay: () => void; onGig: () => void; onRemove: () => void }) {
  const c = useColors();
  const { song } = row;
  const length = playingLength(song, gig);
  const lines = [...gigLines(gig), ...(length === null ? [] : [formatTime(length)])];
  const changed = Object.keys(gig).length > 0;
  return (
    <>
      {/* Its place among the songs, in the song's color. */}
      <View style={{ marginRight: space.sm }}>
        <SongTile color={song.color} text={String(row.place)} side={36} />
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: space.xxs }}>
        <Text style={{ color: c.ink, fontSize: size.body, fontWeight: weight.medium }} numberOfLines={2} onPress={onPlay}>
          {song.title}
        </Text>
        {lines.length > 0 ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: space.md }}>
            {lines.map((line) => (
              <Text key={line} style={{ color: c.inkSoft, fontSize: size.small, ...tabular }}>
                {line}
              </Text>
            ))}
          </View>
        ) : null}
        {gig.note ? (
          <Text numberOfLines={2} style={{ color: c.inkSoft, fontSize: size.small }}>
            {gig.note.trim()}
          </Text>
        ) : null}
      </View>
      <IconButton icon="slider.horizontal.3" label={`How ${song.title} is played here`} color={changed ? c.accent : c.inkSoft} onPress={onGig} fallback="♪" />
      <IconButton icon="minus.circle" label={`Take ${song.title} out`} color={c.danger} onPress={onRemove} fallback="⊖" />
    </>
  );
}

/** How long the set takes, and which songs that leaves out. */
function SetTime({ setlist, songs }: { setlist: Setlist; songs: readonly SongSummary[] }) {
  const c = useColors();
  const time = setlistTime(setlist, songs);
  if (time.songs === null && time.uncounted === 0) return null;
  const line = (label: string, value: string) => (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.md }}>
      <Text style={{ color: c.inkSoft, fontSize: size.small }}>{label}</Text>
      <Text style={{ color: c.ink, fontSize: size.small, fontWeight: weight.semibold, ...tabular }}>{value}</Text>
    </View>
  );
  return (
    <View style={{ gap: space.xs, paddingHorizontal: space.xs }}>
      {time.songs ? line('The songs', time.songs) : null}
      {time.withBreaks ? line('With breaks', time.withBreaks) : null}
      {time.uncounted > 0 ? (
        <Body soft>{time.uncounted === 1 ? "1 song has no recording, so its length isn't counted. Set it with the button beside the song." : `${time.uncounted} songs have no recording, so their length isn't counted. Set it with the button beside each song.`}</Body>
      ) : null}
    </View>
  );
}
