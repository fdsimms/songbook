import React, { useContext, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, Text, View, type ViewStyle } from 'react-native';
import { copySources } from '../../core/copyEffects';
import { isUsualOrder, pluginStep, withStepMoved, withStepMovedTo, type EffectStep } from '../../core/effectOrder';
import { effectsOf } from '../../core/effects';
import { WIDE_SCALE } from '../../core/layout';
import { pluginsOf } from '../../core/plugins';
import { editTrack } from '../../core/song';
import { beatUnitOf } from '../../core/timeSignature';
import { EFFECT_NAME, ROOM_STEP, addableEffects, effectSummary, effectsNote, offersRoom, stripSteps, withStepsOn, type StripStep } from '../../core/trackPanel';
import { cardsAcross, cardSpans } from '../../core/order';
import { REAL_ROOM } from '../../core/realRoom';
import type { Song, Track, TrackEffects } from '../../core/types';
import { useInstalledPlugins } from '../../state/plugins';
import type { Storage } from '../../state/storage';
import type { Change } from '../../state/useSong';
import { useTextScale } from '../AppFont';
import { Body, Button, Icon, pressDim } from '../kit';
import type { MenuItem } from '../menu';
import { dim, radius, size, space, useColors, weight } from '../theme';
import { CardHandle, DragCard, useCardDrag } from './CardDrag';
import { CopyEffects } from './CopyEffects';
import { EffectCard } from './EffectCard';
import type { CardPlace } from './EffectCardParts';
import { SubLabel } from './EffectParts';
import { FindPlugins } from './FindPlugins';
import { PluginCard } from './PluginCard';
import { RealRoomCard } from './RealRoomCard';
import { PluginChoices, addPlugin, usePluginEdit, type PluginPlayback } from './Plugins';
import { HeldScrollView, ScrollHoldContext, useHoldFlag } from './ScrollHold';

/** Between cards. */
const GAP = space.smd;

/** How wide a card is in the drawer, by how many knobs and choices are on it. The last is the EQ's, whose graph takes what it's given. */
export const STRIP_W: Record<EffectStep, number> = {
  eq: 330,
  gate: 168,
  compression: 420,
  deEsser: 250,
  saturation: 214,
  distortion: 220,
  amp: 400,
  bitcrusher: 290,
  transientShaper: 268,
  autoWah: 420,
  chorus: 262,
  doubler: 262,
  tremolo: 262,
  phaser: 262,
  filter: 320,
  echo: 330,
  reverb: 330,
  width: 234,
};
const PLUGIN_W = { shut: 200, open: 380 };
const ROOM_W = 430;
/** A list opened at the end of the row: Add an effect, Copy effects from, Find plugins. */
const LIST_W = 340;

type Opened = 'adding' | 'copying' | 'finding' | null;

/** What's different about the Guitar tab's effects (src/ui/guitar/), whose track is what's being played and has no recordings. */
export interface LiveChain {
  /** Steps shown somewhere else on the screen (its amp), so they've no card here and aren't under Add an effect. */
  apart: readonly string[];
  /** Effects that always have a card, on or off. */
  always: readonly string[];
  /** Said under the cards in place of `effectsNote`. */
  note: string;
}

/**
 * A track's effects, as the panel they're in on a phone (EffectsPanel.tsx) and the drawer of a wide window
 * (EffectsTab.tsx) both show them: the plugins and effects in the order they play, numbered, each a card. Each is
 * dragged by its name to play earlier or later, but for Real room, which always comes first. Add an effect lists the rest, plugins included. Which cards there are
 * and what they say is src/core/trackPanel.ts.
 */
export function useEffectChain({ song, track, storage, change, playing, playback, live }: { song: Song; track: Track; storage: Storage | null; change: Change; /** Whether the song is playing, for the EQ's spectrum. */ playing: boolean; playback: PluginPlayback; live?: LiveChain }) {
  const installed = useInstalledPlugins();
  const editPlugins = usePluginEdit(track, change);
  // The card that's open on a phone, or the plugin whose settings are, one at a time.
  const [open, setOpen] = useState<string | null>(null);
  const [opened, setOpened] = useState<Opened>(null);
  const edit = (changes: Parameters<typeof editTrack>[2]) => change((s) => editTrack(s, track.id, changes, new Date()));
  const sources = copySources(song.tracks, track);
  // Every card shown since the panel opened stays, so switching an effect off to hear the difference
  // doesn't take its card away; it's under Add an effect again the next time.
  const seen = useRef(new Set<string>(live?.always));
  const steps = stripSteps(track, seen.current).filter((s) => !live?.apart.includes(s.step));
  for (const s of steps) seen.current.add(s.step);
  // Real room is mixed in with the recordings, before any of the rest, so it isn't one of the places a card can take.
  const shown = steps.filter((s) => s.kind !== 'room').map((s) => s.step);
  const times = { bpm: song.bpm, beatsPerBar: song.beatsPerBar, beatUnit: beatUnitOf(song) };
  const drag = useCardDrag(shown, (from, to) => edit({ effectOrder: withStepMovedTo(track, shown[from], to, shown) }));

  // All off is for hearing the track without them: the button then turns the same ones back on, until one is turned on by hand.
  const [silenced, setSilenced] = useState<string[]>([]);
  const on = steps.filter((s) => s.on).map((s) => s.step);
  const allOff =
    on.length > 0
      ? {
          title: 'All off',
          run: () => {
            setSilenced(on);
            edit(withStepsOn(track, on, false));
          },
        }
      : silenced.some((s) => steps.some((x) => x.step === s))
        ? { title: 'Back on', run: () => edit(withStepsOn(track, silenced, true)) }
        : null;

  let heard = 0;
  // With one of them somewhere else, a count of the rest wouldn't be the order they play in.
  const numbers = live ? null : new Map(steps.map((s) => [s.step, s.on ? ++heard : null]));
  const card = (s: StripStep, place: Pick<CardPlace, 'shape' | 'style'>) => {
    const plugin = s.kind === 'plugin' ? pluginsOf(track).find((p) => p.id === s.pluginId) : undefined;
    // In the drawer every effect's card is open; a plugin's still opens to its settings.
    const opens = place.shape !== 'strip' || s.kind === 'plugin';
    const isOpen = open === s.step;
    const onOpen = opens ? () => setOpen(isOpen ? null : s.step) : undefined;
    const summary = s.kind === 'effect' ? effectSummary(track, s.effect, times) : undefined;
    const all: CardPlace = {
      ...place,
      number: numbers?.get(s.step),
      open: isOpen,
      onOpen,
      summary,
      handle:
        shown.length > 1 && s.kind !== 'room'
          ? (name, label) => (
              <CardHandle drag={drag} id={s.step} label={label} summary={summary} open={isOpen} onTap={onOpen} onStep={(by) => edit({ effectOrder: withStepMoved(track, s.step, by, shown) })}>
                {name}
              </CardHandle>
            )
          : undefined,
    };
    if (s.kind === 'room') return <RealRoomCard song={song} track={track} storage={storage} change={change} place={all} />;
    if (s.kind === 'plugin') return plugin ? <PluginCard song={song} home={{ id: track.id, name: track.name, edit: editPlugins }} plugin={plugin} installed={installed} storage={storage} place={all} playback={playback} /> : null;
    return <EffectCard track={track} effect={s.effect} times={times} onChange={(effects) => edit({ effects })} spectrum={{ kind: 'track', song, track, storage, live: playing }} place={all} />;
  };

  function addEffect(key: keyof TrackEffects) {
    const e = effectsOf(track);
    seen.current.add(key);
    edit({ effects: { ...e, [key]: { ...e[key], on: true } } });
    setOpened(null);
    setOpen(key);
  }

  function addRoomCard() {
    seen.current.add(ROOM_STEP);
    setOpened(null);
    setOpen(ROOM_STEP);
  }

  const list =
    opened === 'copying' && sources.length > 0 ? (
      <CopyEffects
        track={track}
        sources={sources}
        times={times}
        onCopy={(effects, copied) => {
          for (const k of copied) seen.current.add(k);
          edit({ effects });
          setOpened(null);
        }}
        onCancel={() => setOpened(null)}
      />
    ) : opened === 'finding' ? (
      <FindPlugins installed={installed} onDone={() => setOpened('adding')} />
    ) : opened === 'adding' ? (
      <AddList keys={addableEffects(track, seen.current).filter((k) => !live?.apart.includes(k))} onAdd={addEffect} onAddRoom={!live && offersRoom(track, seen.current) ? addRoomCard : undefined} onCancel={() => setOpened(null)}>
        <PluginChoices
          installed={installed}
          onFind={() => setOpened('finding')}
          onPick={(info) => {
            const id = addPlugin(editPlugins, info);
            setOpened(null);
            setOpen(pluginStep(id));
          }}
        />
      </AddList>
    ) : null;

  /** What's done to them all, beside or under the cards. */
  const actions: MenuItem[] = [
    ...(sources.length > 0 ? [{ title: 'Copy effects from...', icon: 'doc.on.doc' as const, onPress: () => setOpened('copying') }] : []),
    ...(isUsualOrder(track) ? [] : [{ title: 'Back to the usual order', onPress: () => edit({ effectOrder: undefined }) }]),
  ];

  return { steps, drag, card, open, list, add: () => setOpened('adding'), allOff, actions, note: live?.note ?? effectsNote(track) };
}

type Chain = ReturnType<typeof useEffectChain>;

/** A card's place: one that's moved by dragging, or Real room's, which stays first. */
function ChainCard({ drag, step, style, children }: { drag: Chain['drag']; step: StripStep; style: ViewStyle; children: React.ReactNode }) {
  if (step.kind === 'room') return <View style={style}>{children}</View>;
  return (
    <DragCard drag={drag} id={step.step} style={style}>
      {children}
    </DragCard>
  );
}

/** The cards side by side in rows, for a phone (`cardsAcross`): half as wide as the panel until one is opened. */
export function EffectGrid({ chain }: { chain: Chain }) {
  const { steps, drag, card, open, list } = chain;
  const [w, setW] = useState(0);
  const across = cardsAcross(w, GAP, useTextScale());
  const tile = Math.floor((w - GAP * (across - 1)) / across);
  const spans = cardSpans(steps.length, steps.findIndex((s) => s.step === open), across);
  return (
    <View style={{ gap: space.md }}>
      <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'stretch', gap: GAP }}>
        {w > 0
          ? steps.map((s, i) => (
              <ChainCard key={s.step} drag={drag} step={s} style={{ width: (tile + GAP) * spans[i]! - GAP }}>
                {card(s, { shape: open === s.step ? 'sheet' : 'tile', style: { flexGrow: 1 } })}
              </ChainCard>
            ))
          : null}
      </View>
      {list ?? <AddButton onPress={chain.add} />}
      {list ? null : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          {chain.actions.map((a) => (
            <Button key={a.title} title={a.title} icon={a.icon} small onPress={a.onPress} />
          ))}
          {chain.allOff ? <Button title={chain.allOff.title} small onPress={chain.allOff.run} /> : null}
        </View>
      )}
      <Body soft>In the order they play. Each one hears what the one before it made. Touch and hold a name to move it.</Body>
      {steps.some((s) => s.kind === 'room') ? <Body soft>Real room always comes first.</Body> : null}
      <Body soft>{chain.note}</Body>
    </View>
  );
}

/** The cards side by side, for the drawer of a wide window: every one open, as tall as the row. */
export function EffectRow({ chain }: { chain: Chain }) {
  const c = useColors();
  const { steps, drag, card, open, list } = chain;
  // Larger text needs wider cards; the widths are for the size a wide window draws at.
  const scale = Math.max(1, useTextScale() / WIDE_SCALE);
  const outer = useContext(ScrollHoldContext);
  const held = useHoldFlag();
  const holds = useMemo(() => ({ down: outer.down, across: held.set }), [outer, held]);
  const widthOf = (s: StripStep) => Math.round(scale * (s.kind === 'effect' ? STRIP_W[s.effect] : s.kind === 'room' ? ROOM_W : open === s.step ? PLUGIN_W.open : PLUGIN_W.shut));
  return (
    <ScrollHoldContext.Provider value={holds}>
      <HeldScrollView flag={held} horizontal showsHorizontalScrollIndicator={false} style={{ flex: 1 }} contentContainerStyle={{ gap: space.sm, paddingHorizontal: space.lg, paddingBottom: space.md, alignItems: 'stretch' }}>
        {steps.map((s) => (
          <ChainCard key={s.step} drag={drag} step={s} style={{ width: widthOf(s) }}>
            {card(s, { shape: 'strip', style: { flex: 1 } })}
          </ChainCard>
        ))}
        {list ? (
          <View style={{ width: Math.round(LIST_W * scale), borderRadius: radius.lg, backgroundColor: c.fill, overflow: 'hidden' }}>
            <ScrollView contentContainerStyle={{ padding: space.md }}>{list}</ScrollView>
          </View>
        ) : (
          <AddButton tall onPress={chain.add} />
        )}
      </HeldScrollView>
    </ScrollHoldContext.Provider>
  );
}

/** "Add an effect", as wide as the phone's panel or, `tall`, a card at the end of the row. */
function AddButton({ tall, onPress }: { tall?: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Add an effect"
      onPress={onPress}
      style={pressDim({ width: tall ? 100 : undefined, minHeight: 48, flexDirection: tall ? 'column' : 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm, padding: space.sm, borderRadius: tall ? radius.lg : radius.md, backgroundColor: c.fill, cursor: 'pointer' })}
    >
      <Icon name="plus" size={18} color={c.ink} fallback="+" />
      <Text style={{ color: c.ink, fontSize: size.small, fontWeight: weight.semibold, textAlign: 'center' }}>Add an effect</Text>
    </Pressable>
  );
}

/** Every effect the track doesn't have, with Real room last, then the plugins (`children`). */
function AddList({ keys, onAdd, onAddRoom, onCancel, children }: { keys: (keyof TrackEffects)[]; onAdd: (key: keyof TrackEffects) => void; onAddRoom?: () => void; onCancel: () => void; children: React.ReactNode }) {
  const c = useColors();
  const rows = [...keys.map((key) => ({ name: EFFECT_NAME[key], add: () => onAdd(key) })), ...(onAddRoom ? [{ name: REAL_ROOM, add: onAddRoom }] : [])];
  return (
    <View style={{ gap: space.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <SubLabel>Add an effect</SubLabel>
        <Button title="Cancel" kind="ghost" small onPress={onCancel} />
      </View>
      <View style={{ borderWidth: 1, borderColor: c.border, borderRadius: radius.md, overflow: 'hidden', backgroundColor: c.bg }}>
        {rows.map((row, i) => (
          <Pressable
            key={row.name}
            accessibilityRole="button"
            accessibilityLabel={`Add ${row.name}`}
            onPress={row.add}
            style={({ pressed }) => ({ minHeight: 48, paddingHorizontal: space.md, flexDirection: 'row', alignItems: 'center', borderBottomWidth: i < rows.length - 1 ? 1 : 0, borderBottomColor: c.border, opacity: pressed ? dim.pressed : 1, cursor: 'pointer' })}
          >
            <Text style={{ flex: 1, color: c.ink, fontSize: size.body }}>{row.name}</Text>
            <Icon name="plus" color={c.accent} size={18} fallback="+" />
          </Pressable>
        ))}
      </View>
      <Text style={{ color: c.inkSoft, fontSize: size.small, fontWeight: weight.medium, marginTop: space.sm }}>Plugins</Text>
      {children}
    </View>
  );
}
