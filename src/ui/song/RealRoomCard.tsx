import React, { useEffect, useRef, useState } from 'react';
import { ScrollView, Text, View, type ScrollViewInstance } from 'react-native';
import { MOST_TIMES, REAL_ROOM, aboutTime, canHaveRoom, nextRoomName, pickedRoom, removeRoom, renameRoom, roomControls, roomNote, roomOutputText, roomSeconds, roomSettings, roomStretches, roomSummary, roomTimeText, setRoom } from '../../core/realRoom';
import type { Song, Track, TrackRoom } from '../../core/types';
import { useApp } from '../../state/AppState';
import { deviceName } from '../../state/plugins';
import { dismissRoomStatus, recordRoom, stopRoom, useOutputKind, useRoomStatus } from '../../state/realRoom';
import type { Storage } from '../../state/storage';
import type { Change } from '../../state/useSong';
import { Body, Button, Field, Label, Notice, Segmented } from '../kit';
import { MoreMenu } from '../MoreMenu';
import { radius, size, space, useColors, weight } from '../theme';
import { CardChoiceMenu, CardChoiceRow, CardFrame, CardPill, DIAL, Dial, Dials, useCardControls, useCardInk, type CardPlace } from './EffectCardParts';
import { CardNote } from './EqCard';
import { MakingRow } from './MakingRow';
import { OpensInView } from './PanelView';

/** What a card with no room recorded yet turns, so its knob is there from the start. Nothing is saved from it. */
const NO_ROOM: TrackRoom = { on: false, amount: 0, times: 1, roomId: '' };

type Asking = 'recording' | 'renaming' | null;

/** The card's name and switch, kept in view over what opens under them. */
const HEAD_H = 56;

/**
 * Real room's card (src/core/realRoom.ts), before a track's effects (EffectChain.tsx) or alone (RoomPanel.tsx): its
 * Amount and which time through plays, the rooms recorded for the track, and recording another, which goes on with
 * the card shut (src/state/realRoom.ts).
 */
export function RealRoomCard({ song, track, storage, change, place }: { song: Song; track: Track; storage: Storage | null; change: Change; place: CardPlace }) {
  const room = pickedRoom(track);
  const settings = roomSettings(track);
  const status = useRoomStatus(track.id);
  const [asking, setAsking] = useState<Asking>(null);
  const [nudged, setNudged] = useState(false);
  const { shape } = place;
  const open = shape === 'strip' || !!place.open || !place.onOpen;
  const set = (changes: Partial<TrackRoom>) => change((s) => setRoom(s, track.id, changes, new Date()));
  const card = useCardControls(settings ?? NO_ROOM, (s) => roomControls(s, room?.passes.length ?? 0), set);
  const recording = status?.kind === 'recording' ? status : null;
  const said = status?.kind === 'said' ? status.text : null;
  /** What the card has in place of the rooms, which is brought into view as it takes their place. */
  const opens = recording ? 'progress' : (asking ?? (room ? null : 'first'));

  // Why recording didn't start is brought into view too. Why one stopped isn't: by then something else may be being turned.
  const [asked, setAsked] = useState(false);
  useEffect(() => {
    if (recording) setAsked(false);
  }, [recording]);
  const strip = useRef<ScrollViewInstance>(null);
  useEffect(() => strip.current?.scrollTo({ y: 0, animated: false }), [opens, said]);

  function toggle(on: boolean) {
    if (room) return set({ on });
    // Nothing to switch on yet, so it opens on what there is to do first.
    setNudged(true);
    if (!open) place.onOpen?.();
  }

  const menu =
    room && open ? (
      <RoomMenu
        name={room.name}
        onRename={() => setAsking('renaming')}
        onDelete={() => {
          setAsking(null);
          change((s) => removeRoom(s, track.id, room.id, new Date()));
        }}
      />
    ) : undefined;

  const body = recording ? (
    <Sheet>
      <MakingRow label="Recording the room" done={recording.done} />
      <Body soft style={{ fontSize: size.small }}>{`Time through ${recording.n} of ${recording.of}. Keep quiet and leave the ${deviceName()} where it is.`}</Body>
      <View style={{ alignSelf: 'flex-start' }}>
        <Button title="Stop" icon="stop.fill" small onPress={() => stopRoom(recording.job)} />
      </View>
    </Sheet>
  ) : asking === 'renaming' && room ? (
    <Rename name={room.name} onCancel={() => setAsking(null)} onSave={(name) => {
      setAsking(null);
      change((s) => renameRoom(s, track.id, room.id, name, new Date()));
    }} />
  ) : asking === 'recording' || !room ? (
    <RecordRoom song={song} track={track} storage={storage} change={change} first={nudged && !room} onStarted={() => {
      setAsking(null);
      setAsked(true);
    }} onCancel={room ? () => setAsking(null) : undefined} />
  ) : (
    <Rooms song={song} track={track} onPick={(roomId) => set({ roomId, on: true })} onRecord={() => setAsking('recording')} />
  );
  const notice = said ? <Notice text={said} onDismiss={() => dismissRoomStatus(track.id)} /> : null;

  return (
    <CardFrame title={REAL_ROOM} help="realRoom" on={!!settings?.on} onToggle={toggle} {...place} menu={menu} summary={roomSummary(track)}>
      {!open ? (
        room ? (
          <Dial knob={card.controls.knobs[0]} of={REAL_ROOM} turns={card} beside diameter={DIAL.tile} onPress={place.onOpen} />
        ) : (
          <View style={{ flex: 1, justifyContent: 'flex-end' }}>
            <CardNote text={recording ? 'Recording the room' : 'No room recorded yet'} />
          </View>
        )
      ) : shape === 'strip' ? (
        <View style={{ flex: 1, flexDirection: 'row', gap: space.md }}>
          {room ? (
            <View style={{ width: 104, gap: space.sm, justifyContent: 'center' }}>
              <Dials knobs={card.controls.knobs} of={REAL_ROOM} turns={card} diameter={DIAL.strip} />
              {card.controls.choices.map((ch) => (
                <CardChoiceMenu key={ch.id} choice={ch} of={REAL_ROOM} turns={card} />
              ))}
            </View>
          ) : null}
          <ScrollView ref={strip} style={{ flex: 1 }} contentContainerStyle={{ gap: space.sm }}>
            {notice}
            {body}
          </ScrollView>
        </View>
      ) : (
        <>
          {room ? (
            <>
              <Dials knobs={card.controls.knobs} of={REAL_ROOM} turns={card} diameter={DIAL.sheet} />
              {card.controls.choices.map((ch) => (
                <CardChoiceRow key={ch.id} choice={ch} turns={card} />
              ))}
            </>
          ) : null}
          {notice && asked ? <OpensInView key={said}>{notice}</OpensInView> : notice}
          {opens ? (
            <OpensInView key={opens} above={room ? 0 : HEAD_H}>
              {body}
            </OpensInView>
          ) : (
            body
          )}
        </>
      )}
    </CardFrame>
  );
}

/** Buttons, fields and progress are the page's, so they're on a piece of it rather than on the track's color. */
function Sheet({ children }: { children: React.ReactNode }) {
  const c = useColors();
  return <View style={{ gap: space.md, padding: space.md, borderRadius: radius.md, backgroundColor: c.surface }}>{children}</View>;
}

function RoomMenu({ name, onRename, onDelete }: { name: string; onRename: () => void; onDelete: () => void }) {
  const card = useCardInk();
  return (
    <MoreMenu
      label={`More for ${name}`}
      title={name}
      icon="ellipsis"
      fallback="⋯"
      color={card.ink}
      background={card.wash}
      diameter={26}
      items={[
        { title: 'Rename this room', icon: 'pencil', onPress: onRename },
        { title: 'Delete this room', icon: 'trash', destructive: true, onPress: onDelete },
      ]}
    />
  );
}

/** The rooms recorded for the track, the one it plays through picked. */
function Rooms({ song, track, onPick, onRecord }: { song: Song; track: Track; onPick: (roomId: string) => void; onRecord: () => void }) {
  const card = useCardInk();
  const picked = pickedRoom(track);
  const note = roomNote(song, track);
  return (
    <View style={{ gap: space.sm }}>
      <Text style={{ color: card.ink, fontSize: size.caption, fontWeight: weight.medium }}>Rooms recorded for this track</Text>
      <View accessibilityRole="tablist" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xsm }}>
        {(track.rooms ?? []).map((r) => (
          <CardPill key={r.id} title={r.name} on={r.id === picked?.id} onPress={() => onPick(r.id)} />
        ))}
      </View>
      {note ? <CardNote text={note} /> : null}
      <View style={{ alignSelf: 'flex-start', paddingTop: space.xs }}>
        <CardPill title="Record another room" icon="plus" onPress={onRecord} />
      </View>
    </View>
  );
}

function Rename({ name, onSave, onCancel }: { name: string; onSave: (name: string) => void; onCancel: () => void }) {
  const [text, setText] = useState(name);
  const save = () => (text.trim() ? onSave(text) : undefined);
  return (
    <Sheet>
      <Field label="Name" value={text} onChangeText={setText} placeholder="e.g. Stairwell" autoFocus returnKeyType="done" onSubmitEditing={save} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        <Button title="Save" kind="primary" small disabled={!text.trim()} onPress={save} />
        <Button title="Cancel" kind="ghost" small onPress={onCancel} />
      </View>
    </Sheet>
  );
}

const TIMES = Array.from({ length: MOST_TIMES }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }));

/** What recording a room will do and how long it takes, before it starts. */
function RecordRoom({ song, track, storage, change, first, onStarted, onCancel }: { song: Song; track: Track; storage: Storage | null; change: Change; /** The switch was tapped with nothing to switch on. */ first: boolean; onStarted: () => void; onCancel?: () => void }) {
  const { settings } = useApp();
  const [times, setTimes] = useState(MOST_TIMES);
  const [name, setName] = useState('');
  const stretches = roomStretches(song, track);
  const output = roomOutputText(useOutputKind());
  const device = deviceName();
  return (
    <Sheet>
      {first ? <Body style={{ fontSize: size.small }}>Record a room first. Real room is switched on when it's done.</Body> : null}
      <Body style={{ fontSize: size.small }}>{`Put the ${device} where you want the track to be heard, and turn the volume up. Tinpan plays ${track.name} out loud and records it back.`}</Body>
      {output ? <Body style={{ fontSize: size.small }}>{output}</Body> : null}
      <View style={{ gap: space.xs }}>
        <Label>Times through</Label>
        <Segmented fit options={TIMES} value={String(times)} onChange={(v) => setTimes(Number(v))} />
        <Body soft style={{ fontSize: size.small }}>Each time through plays the last recording back into the room, so the room takes over a little more.</Body>
      </View>
      <Field label="Name" optional value={name} onChangeText={setName} placeholder="e.g. Stairwell" returnKeyType="done" />
      {stretches.length > 0 ? <Body soft style={{ fontSize: size.small }}>{roomTimeText(stretches, times)}</Body> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        <Button
          title="Record the room"
          kind="record"
          small
          disabled={!storage}
          accessibilityLabel={stretches.length > 0 ? `Record the room, ${aboutTime(roomSeconds(stretches, times))}` : undefined}
          onPress={() => {
            if (!storage) return;
            dismissRoomStatus(track.id);
            onStarted();
            void recordRoom({ song, trackId: track.id, name: name || nextRoomName(track), times, storage, settings, change });
          }}
        />
        {onCancel ? <Button title="Cancel" kind="ghost" small onPress={onCancel} /> : null}
      </View>
    </Sheet>
  );
}

/** What there is to say where a track can't have a room, for the panel that follows the picked track. */
export function noRoomText(track: Pick<Track, 'isGroup' | 'reference'>): string | null {
  if (canHaveRoom(track)) return null;
  return track.isGroup ? 'A group has no recordings of its own to play in a room. Open Real room on one of its tracks.' : "A reference plays as it is, so it can't be played in a room.";
}
