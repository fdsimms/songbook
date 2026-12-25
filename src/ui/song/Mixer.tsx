import React, { useContext, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import type { ControlStep } from '../../core/effectOrder';
import { lineIsOn } from '../../core/lines';
import { mixVersionsSummary } from '../../core/mixVersions';
import { CHIP_GAP, mixerParts, stripWidth, type MixerParts } from '../../core/mixerLayout';
import { mixerStrips, type ReturnStrip, type TrackStrip, type WholeMixStrip } from '../../core/mixer';
import { compareSummary, type Comparing } from '../../core/reference';
import { rawSummary } from '../../core/hearRaw';
import { editSong, editTrack } from '../../core/song';
import { echoSendOf, songEchoLevelOf, songEchoOf, songEchoWithLevel } from '../../core/songEcho';
import { dropLabel, sendDropOf, type SendBus } from '../../core/sendDrop';
import { sendOf, songReverbLevelOf, songReverbOf, songReverbWithLevel } from '../../core/songReverb';
import type { Song } from '../../core/types';
import { typedDbOfVolume, volumeFromTypedDb } from '../../core/typedValue';
import { returnFaderOf, returnOfFader, volumeLabel } from '../../core/volume';
import { useMixCheck } from '../../state/mixCheck';
import type { Change } from '../../state/useSong';
import type { Transport } from '../../state/useTransport';
import { useHoldFlag, HeldScrollView, ScrollHoldContext } from './ScrollHold';
import { useTextScale } from '../AppFont';
import { pressDim } from '../kit';
import { MIXER_TITLES, MixerButtons, type MixerButton } from './MixerButtons';
import { TypedReadout } from '../TypedValue';
import { typedReturnDb } from './ReturnVolume';
import { dim, radius, size, space, tabular, useColors, useRoomy, weight } from '../theme';
import { KnobCell, panCell, PanKnob, sendCell, SendKnob } from './Knob';
import { LaneToggle } from './LaneToggle';
import { MixMeter } from './MixMeter';
import { mixCheckSummary } from './MixCheck';
import { DropOutline, LiftName, SendDragHint, useSendDrag, useSendDragHint, type LiftAction, type SendDrag } from './SendDrag';
import { SentFrom } from './SentFrom';
import { FADER_W, LevelFader, TrackFader } from './TrackFader';
import { Tile, TrackTile } from './TrackTile';
import { useTrackColor } from './trackColor';

/**
 * The mixer: a strip per track side by side, scrolling sideways, then the song reverb, the song echo and the whole
 * mix (src/core/mixer.ts says which and in what order). On a phone it takes the timeline's place on the Tracks tab
 * (`Settings.tracksView`); a roomy window has it in its drawer (DeskDrawer.tsx). A strip's fader, knobs, mute and solo
 * are the track header's own (TrackFader.tsx, Knob.tsx, LaneToggle.tsx) and make the same edits. A tap on a strip's
 * name or effect opens the same panel the timeline does, so LayersPane keeps one selection for both. Compare, Mix
 * versions and Check the mix, which act on the whole mix rather than one strip, are buttons (`useMixerButtons`).
 */

/** What a tap in the mixer opens. `trackEffects` is the track's panel showing its effects, for a plugin or pitch correction. */
export type MixerOpen =
  | { kind: 'track'; id: string }
  | { kind: 'trackEffects'; id: string }
  | { kind: 'effect'; track: string; effect: ControlStep }
  | { kind: 'songReverb' | 'songEcho' | 'wholeMix' | 'compare' | 'mixVersions' | 'mixCheck' };

/** What's open now, as LayersPane's selection has it: only these fields are read. */
export interface MixerSelected {
  kind: string;
  id?: string;
  track?: string;
  effect?: ControlStep;
}

export function Mixer({
  song,
  change,
  selected,
  onOpen,
  mono,
  onMono,
  room = null,
}: {
  song: Song;
  change: Change;
  selected: MixerSelected | null;
  onOpen: (open: MixerOpen) => void;
  /** Hear in mono, the transport's (not saved with the song). */
  mono: boolean;
  onMono: (on: boolean) => void;
  /** How tall the strips may be, in the drawer; null on a phone, whose page scrolls. */
  room?: number | null;
}) {
  const c = useColors();
  const roomy = useRoomy();
  const strips = mixerStrips(song);
  // The strips scroll sideways inside the page, so a fader or pan drag holds them as it holds the timeline.
  const outer = useContext(ScrollHoldContext);
  const held = useHoldFlag();
  const holds = useMemo(() => ({ down: outer.down, across: held.set }), [outer, held]);
  const scale = useTextScale();
  const [rowW, setRowW] = useState(0);
  const width = stripWidth(scale, roomy, rowW, strips.length);
  // As many effect chips as fit, the last of them "N more" when there are more.
  const parts = mixerParts(scale, room === null ? null : room - 2 * space.sm);
  // A track's name lifts and drags onto the song reverb or song echo (SendDrag.tsx).
  const hint = useSendDragHint(strips.some((s) => s.kind === 'track' && !s.track.reference));
  const isOpen = (kind: string) => selected?.kind === kind;
  const busesOn = { reverb: songReverbOf(song).on, echo: songEchoOf(song).on };
  const sendDrag = useSendDrag({ song, change, kinds: strips.map((s) => s.kind), width, onSent: hint.dismiss });
  return (
    <View style={{ gap: space.sm }}>
      {room === null && hint.show ? <SendDragHint onDismiss={hint.dismiss} /> : null}
      <ScrollHoldContext.Provider value={holds}>
        <View ref={sendDrag.frameRef} collapsable={false}>
        <HeldScrollView ref={sendDrag.scrollRef} onScroll={sendDrag.onScroll} scrollEventThrottle={16} flag={held} horizontal showsHorizontalScrollIndicator onLayout={(e) => setRowW(e.nativeEvent.layout.width)} style={room === null ? { borderTopWidth: 1, borderBottomWidth: 1, borderColor: c.border } : null} contentContainerStyle={{ paddingVertical: space.sm }}>
          {strips.map((strip) =>
            strip.kind === 'track' ? (
              <TrackColumn key={strip.track.id} song={song} strip={strip} change={change} selected={selected} onOpen={onOpen} width={width} parts={parts} busesOn={busesOn} sendDrag={sendDrag} />
            ) : strip.kind === 'wholeMix' ? (
              <WholeMixColumn key="wholeMix" strip={strip} selected={isOpen('wholeMix')} onOpen={() => onOpen({ kind: 'wholeMix' })} width={width} parts={parts} mono={mono} onMono={onMono} />
            ) : (
              <ReturnColumn key={strip.kind} strip={strip} song={song} change={change} selected={isOpen(strip.kind)} onOpen={() => onOpen({ kind: strip.kind })} width={width} parts={parts} sendDrag={sendDrag} />
            ),
          )}
        </HeldScrollView>
        {sendDrag.ghost}
        </View>
      </ScrollHoldContext.Provider>
    </View>
  );
}

/** The mixer in the timeline's place on a phone: the buttons for the whole mix over the strips. */
export function PhoneMixer({ song, change, transport, selected, onOpen }: { song: Song; change: Change; transport: Transport; selected: MixerSelected | null; onOpen: (open: MixerOpen) => void }) {
  const buttons = useMixerButtons({ song, selected, onOpen, comparing: transport.comparing, raw: transport.raw, onRaw: transport.setRaw });
  return (
    <View style={{ gap: space.sm }}>
      <MixerButtons buttons={buttons} />
      <Mixer song={song} change={change} selected={selected} onOpen={onOpen} mono={transport.mono} onMono={transport.setMono} />
    </View>
  );
}

/** What acts on the whole mix: Compare, Hear raw, Mix versions and Check the mix, above a phone's strips and in the drawer's top row. */
export function useMixerButtons({ song, selected, onOpen, comparing, raw, onRaw }: { song: Song; selected: MixerSelected | null; onOpen: (open: MixerOpen) => void; comparing: Comparing | null; /** Hear raw (src/core/hearRaw.ts), the transport's (not saved with the song). */ raw: boolean; onRaw: (on: boolean) => void }): MixerButton[] {
  const check = useMixCheck(song.id);
  const panel = (kind: 'compare' | 'mixVersions' | 'mixCheck') => ({ kind, on: selected?.kind === kind, onPress: () => onOpen({ kind }) });
  return [
    { ...panel('compare'), title: MIXER_TITLES.compare, icon: 'arrow.left.arrow.right', detail: compareSummary(song, comparing) },
    // A switch, not a panel: it changes how the song is heard and opens nothing.
    { kind: 'raw', title: MIXER_TITLES.raw, icon: 'waveform', detail: rawSummary(raw), on: raw, isSwitch: true, onPress: () => onRaw(!raw) },
    { ...panel('mixVersions'), title: MIXER_TITLES.mixVersions, icon: 'square.on.square', detail: mixVersionsSummary(song) },
    { ...panel('mixCheck'), title: MIXER_TITLES.mixCheck, icon: 'checklist', detail: mixCheckSummary(check, song) },
  ];
}

/** Around each strip, so they read as separate pieces, and inside one. */
export const STRIP_GAP = 3;
export const STRIP_PAD = 7;
/** A strip's tile. */
const TILE = 20;
/** What a strip's parts have across. */
const roomIn = (width: number) => width - 2 * STRIP_GAP - 2 * STRIP_PAD;

/** A strip's frame: a card with its tile and name, which opens its panel. */
function Column({
  nameH,
  tile,
  name,
  detail,
  label,
  bold,
  selected,
  dimmed,
  width,
  onName,
  lift,
  children,
}: {
  nameH: number;
  tile: React.ReactNode;
  name: string;
  detail: string;
  label: string;
  bold?: boolean;
  selected: boolean;
  dimmed?: boolean;
  width: number;
  onName: () => void;
  /** Set on a track's strip: its name lifts the track to drag onto the song reverb or song echo (SendDrag.tsx). */
  lift?: { drag: SendDrag['api']; id: string; lifted: boolean; actions: LiftAction[] };
  children: React.ReactNode;
}) {
  const c = useColors();
  const nameText = (
    <View style={{ flexDirection: 'row', gap: space.xsm }}>
      {tile}
      <View style={{ flex: 1, minHeight: TILE, justifyContent: 'center' }}>
        <Text numberOfLines={2} style={{ color: c.ink, fontSize: size.tiny, lineHeight: 15, fontWeight: bold ? weight.bold : weight.semibold }}>
          {name}
        </Text>
        {detail ? (
          <Text numberOfLines={1} style={{ color: c.inkSoft, fontSize: size.micro, lineHeight: 12 }}>
            {detail}
          </Text>
        ) : null}
      </View>
    </View>
  );
  return (
    <View
      style={{
        width: width - 2 * STRIP_GAP,
        marginHorizontal: STRIP_GAP,
        paddingVertical: space.smd,
        paddingHorizontal: STRIP_PAD,
        gap: space.sm,
        borderRadius: radius.lg,
        backgroundColor: selected ? c.fill : c.surface,
      }}
    >
      {lift ? (
        <LiftName drag={lift.drag} id={lift.id} label={label} selected={selected} dimmed={dimmed} lifted={lift.lifted} height={nameH} actions={lift.actions} onTap={onName}>
          {nameText}
        </LiftName>
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityState={{ selected }}
          onPress={onName}
          style={({ pressed }) => ({ height: nameH, opacity: pressed ? dim.pressed : dimmed ? 0.55 : 1 })}
        >
          {nameText}
        </Pressable>
      )}
      {children}
    </View>
  );
}

/** A strip's fader, with its knobs or what's sent to it in a column beside it. */
function Body({ height, fader, children }: { height: number; fader: React.ReactNode; children: React.ReactNode }) {
  return (
    <View style={{ height, flexDirection: 'row', gap: space.xsm }}>
      <View style={{ width: FADER_W }}>{fader}</View>
      <View style={{ flex: 1, justifyContent: 'space-around' }}>{children}</View>
    </View>
  );
}

/** An effect that's on, as a chip: a tap opens it. `open`: its panel is the one showing. */
function EffectChip({ height, name, open, label, onPress }: { height: number; name: string; open: boolean; label: string; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: open }}
      onPress={onPress}
      style={({ pressed }) => ({
        borderWidth: 1,
        borderColor: open ? c.accent : c.border,
        backgroundColor: open ? c.accentSoft : c.bg,
        borderRadius: radius.xs,
        height,
        justifyContent: 'center',
        paddingHorizontal: space.xs,
        opacity: pressed ? dim.pressed : 1,
      })}
    >
      <Text numberOfLines={1} style={{ color: c.ink, fontSize: size.micro, lineHeight: 13 }}>
        {name}
      </Text>
    </Pressable>
  );
}

function TrackColumn({
  song,
  strip,
  change,
  selected,
  onOpen,
  width,
  parts,
  busesOn,
  sendDrag,
}: {
  song: Song;
  strip: TrackStrip;
  change: Change;
  selected: MixerSelected | null;
  onOpen: (open: MixerOpen) => void;
  width: number;
  parts: MixerParts;
  /** Whether the song reverb and song echo are on, so a send to one that's off reads as not heard. */
  busesOn: { reverb: boolean; echo: boolean };
  sendDrag: SendDrag;
}) {
  const c = useColors();
  const { track, group, effects } = strip;
  const shown = effects.length > parts.chips ? effects.slice(0, parts.chips - 1) : effects;
  const rest = effects.length - shown.length;
  const more = shown.length === 0 ? `${rest} effects` : `${rest} more`;
  const color = useTrackColor()(song, track).block;
  const open = (selected?.kind === 'track' && selected.id === track.id) || (selected?.kind === 'effect' && selected.track === track.id);
  const edit = (changes: { volume?: number; pan?: number; muted?: boolean; solo?: boolean; songReverbSend?: number; songEchoSend?: number }) => change((s) => editTrack(s, track.id, changes, new Date()));
  const detail = track.reference ? 'Reference' : track.isGroup ? 'Group' : group ? `Into ${group.name}` : '';
  const reverb = sendOf(track);
  const echo = echoSendOf(track);
  // A screen reader sends the track without dragging it: only to a strip it would send to.
  const sendActions: LiftAction[] = track.reference
    ? []
    : ([
        { bus: 'songReverb', name: 'sendReverb', label: 'Send to Song reverb' },
        { bus: 'songEcho', name: 'sendEcho', label: 'Send to Song echo' },
      ] as const)
        .filter((a) => sendDropOf(track, a.bus).kind === 'send')
        .map((a) => ({ name: a.name, label: a.label, run: () => sendDrag.api.sendTo(track.id, a.bus satisfies SendBus) }));
  return (
    <Column
      nameH={parts.name}
      tile={<TrackTile track={track} color={color} side={TILE} />}
      name={track.name}
      detail={detail}
      label={`${track.name}${detail ? `, ${detail}` : ''}, ${track.isGroup ? 'group' : 'track'} settings`}
      bold={track.isGroup}
      selected={open}
      dimmed={track.muted}
      width={width}
      onName={() => onOpen({ kind: 'track', id: track.id })}
      lift={track.reference ? undefined : { drag: sendDrag.api, id: track.id, lifted: sendDrag.lifted === track.id, actions: sendActions }}
    >
      <View style={{ height: parts.effects, gap: CHIP_GAP, overflow: 'hidden' }}>
        {shown.map((e) => (
          <EffectChip height={parts.chip}
            key={e.name}
            name={e.name}
            open={!!e.effect && selected?.kind === 'effect' && selected.track === track.id && selected.effect === e.effect}
            label={`${e.name} on ${track.name}`}
            onPress={() => onOpen(e.effect ? { kind: 'effect', track: track.id, effect: e.effect } : { kind: 'trackEffects', id: track.id })}
          />
        ))}
        {rest > 0 ? (
          <EffectChip height={parts.chip} name={more} open={false} label={`${shown.length === 0 ? more : `${rest} more effects`} on ${track.name}, show them`} onPress={() => onOpen({ kind: 'trackEffects', id: track.id })} />
        ) : null}
        {effects.length === 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Add an effect to ${track.name}`}
            onPress={() => onOpen({ kind: 'trackEffects', id: track.id })}
            style={({ pressed }) => ({ borderWidth: 1, borderStyle: 'dashed', borderColor: c.inkFaint, borderRadius: radius.xs, height: parts.chip, justifyContent: 'center', paddingHorizontal: space.xs, opacity: pressed ? dim.pressed : 1 })}
          >
            <Text style={{ color: c.inkSoft, fontSize: size.micro, lineHeight: 13 }}>Add an effect</Text>
          </Pressable>
        ) : null}
      </View>
      <Body height={parts.fader} fader={<TrackFader track={track} color={color} height={parts.fader} edit={edit} />}>
        <KnobCell name="Pan" {...panCell(track, edit)}>
          <PanKnob track={track} edit={edit} />
        </KnobCell>
        {track.reference ? (
          <Text style={{ color: c.inkFaint, fontSize: size.micro, lineHeight: 12, textAlign: 'center' }}>A reference: not in the mix</Text>
        ) : (
          <>
            <KnobCell name="Reverb" dimmed={!busesOn.reverb} {...sendCell(track, 'Reverb', reverb, lineIsOn(track, 'send'), (v) => edit({ songReverbSend: v }))}>
              <SendKnob track={track} name="Reverb" amount={reverb} heard={busesOn.reverb} follows={lineIsOn(track, 'send')} onSet={(v) => edit({ songReverbSend: v })} />
            </KnobCell>
            <KnobCell name="Echo" dimmed={!busesOn.echo} {...sendCell(track, 'Echo', echo, lineIsOn(track, 'echoSend'), (v) => edit({ songEchoSend: v }))}>
              <SendKnob track={track} name="Echo" amount={echo} heard={busesOn.echo} follows={lineIsOn(track, 'echoSend')} onSet={(v) => edit({ songEchoSend: v })} />
            </KnobCell>
          </>
        )}
      </Body>
      <TypedReadout
        label={`${track.name} volume`}
        unit="dB"
        shown={lineIsOn(track, 'volume') ? 'Follows the line' : volumeLabel(track.volume)}
        initial={typedDbOfVolume(track.volume)}
        hint="Silent to +12 dB."
        disabled={lineIsOn(track, 'volume')}
        onCommit={(db) => edit({ volume: volumeFromTypedDb(db) })}
        textStyle={{ color: c.inkSoft, fontSize: size.micro, lineHeight: 13, textAlign: 'center', ...tabular }}
      />
      <View style={{ height: parts.buttons, flexDirection: 'row', justifyContent: 'center', gap: space.xs }}>
        <LaneToggle
          letter="M"
          label={track.muted ? `Unmute ${track.name}` : `Mute ${track.name}`}
          on={!!track.muted}
          kind="mute"
          onPress={() => edit({ muted: !track.muted })}
          width={Math.floor((roomIn(width) - space.xs) / 2)}
          height={parts.buttons}
        />
        <LaneToggle
          letter="S"
          label={track.solo ? `Stop playing ${track.name} alone` : `Play only ${track.name}`}
          on={!!track.solo}
          kind="solo"
          onPress={() => edit({ solo: !track.solo })}
          width={Math.floor((roomIn(width) - space.xs) / 2)}
          height={parts.buttons}
        />
      </View>
    </Column>
  );
}

/** The song reverb or song echo: what it's set to, its volume, and the tracks sending to it. */
function ReturnColumn({ strip, song, change, selected, onOpen, width, parts, sendDrag }: { strip: ReturnStrip; song: Song; change: Change; selected: boolean; onOpen: () => void; width: number; parts: MixerParts; sendDrag: SendDrag }) {
  const c = useColors();
  const reverb = strip.kind === 'songReverb';
  const name = reverb ? 'Song reverb' : 'Song echo';
  const level = reverb ? songReverbLevelOf(song) : songEchoLevelOf(song);
  const color = reverb ? c.reverb : c.echo;
  const { settings } = strip;
  const dragged = sendDrag.lifted ? song.tracks.find((t) => t.id === sendDrag.lifted) : undefined;
  // What dropping the lifted track here does, said on the strip while it's over it.
  const veil = dragged ? dropLabel(sendDropOf(dragged, strip.kind)) : null;
  const setLevel = (p: number) => change((s) => editSong(s, reverb ? { songReverb: songReverbWithLevel(s, returnOfFader(p)) } : { songEcho: songEchoWithLevel(s, returnOfFader(p)) }, new Date()));
  return (
    <Column nameH={parts.name} tile={<Tile {...(reverb ? { name: 'dot.radiowaves.left.and.right', fallback: '≋' } : { name: 'repeat', fallback: '↻' })} color={color} ink={c.bg} side={TILE} />} name={name} detail="" label={name} selected={selected} dimmed={!strip.on} width={width} onName={onOpen}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${name}, ${settings.join(', ')}`} onPress={onOpen} style={pressDim({ height: parts.effects, gap: CHIP_GAP, overflow: 'hidden' })}>
        {settings.slice(0, parts.lines).map((s, i) => (
          <Text key={i} numberOfLines={parts.lines === 1 ? 1 : 2} style={{ color: i === 0 ? c.ink : c.inkSoft, fontSize: size.micro, lineHeight: 13 }}>
            {s}
          </Text>
        ))}
      </Pressable>
      <Body
        height={parts.fader}
        fader={
          <LevelFader label={`${name} volume`} position={returnFaderOf(level)} zero={1} shown={(p) => volumeLabel(returnOfFader(p))} onDone={setLevel} follows={false} meter={0} color={color} height={parts.fader} />
        }
      >
        <SentFrom strip={strip} song={song} change={change} />
      </Body>
      <TypedReadout
        label={`${name} volume`}
        unit="dB"
        shown={volumeLabel(level)}
        initial={typedReturnDb.initial(returnFaderOf(level))}
        hint={typedReturnDb.hint}
        onCommit={(db) => setLevel(typedReturnDb.toValue(db))}
        textStyle={{ color: c.inkSoft, fontSize: size.micro, lineHeight: 13, textAlign: 'center', ...tabular }}
      />
      <View style={{ height: parts.buttons }} />
      <DropOutline dragging={sendDrag.lifted !== null} over={sendDrag.over === strip.kind} />
      {veil && sendDrag.over === strip.kind ? (
        <View pointerEvents="none" style={{ position: 'absolute', left: space.xs, right: space.xs, bottom: space.xs, paddingVertical: space.sm, paddingHorizontal: space.xs, borderRadius: radius.md, backgroundColor: c.accent }}>
          <Text style={{ color: c.onAccent, fontSize: size.micro, lineHeight: 13, fontWeight: weight.semibold, textAlign: 'center' }}>{veil}</Text>
        </View>
      ) : null}
    </Column>
  );
}

/** The whole mix: what's on, how loud the mix plays, and Hear in mono. */
function WholeMixColumn({ strip, selected, onOpen, width, parts, mono, onMono }: { strip: WholeMixStrip; selected: boolean; onOpen: () => void; width: number; parts: MixerParts; mono: boolean; onMono: (on: boolean) => void }) {
  const c = useColors();
  return (
    <Column nameH={parts.name} tile={<Tile name="slider.vertical.3" fallback="≡" color={c.ink} ink={c.bg} side={TILE} />} name="Whole mix" detail="" label="Whole mix" bold selected={selected} width={width} onName={onOpen}>
      <View style={{ height: parts.effects, gap: CHIP_GAP, overflow: 'hidden' }}>
        {strip.effects.map((e) => (
          <EffectChip height={parts.chip} key={e} name={e} open={false} label={`${e} on the whole mix`} onPress={onOpen} />
        ))}
        {strip.effects.length === 0 ? <Text style={{ color: c.inkFaint, fontSize: size.micro, lineHeight: 13 }}>Nothing on</Text> : null}
      </View>
      <MixMeter height={parts.fader} />
      <Pressable
        accessibilityRole="switch"
        accessibilityLabel="Hear in mono"
        accessibilityState={{ checked: mono }}
        onPress={() => onMono(!mono)}
        style={({ pressed }) => ({ height: parts.buttons, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center', backgroundColor: mono ? c.accentSoft : c.key, opacity: pressed ? dim.pressed : 1 })}
      >
        <Text numberOfLines={1} style={{ color: mono ? c.accent : c.ink, fontSize: size.micro, fontWeight: mono ? weight.semibold : weight.regular }}>
          Hear in mono
        </Text>
      </Pressable>
    </Column>
  );
}
