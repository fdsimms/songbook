import React, { useContext, useMemo, useState } from 'react';
import { Pressable, Text, useWindowDimensions, View } from 'react-native';
import type { EffectStep } from '../../core/effectOrder';
import { lineIsOn, panLabel } from '../../core/lines';
import { meterFill } from '../../core/meters';
import { mixVersionsSummary } from '../../core/mixVersions';
import { mixerStrips, type ReturnStrip, type TrackStrip, type WholeMixStrip } from '../../core/mixer';
import { compareSummary, type Comparing } from '../../core/reference';
import { rawSummary } from '../../core/hearRaw';
import { editSong, editTrack } from '../../core/song';
import { echoSendOf, songEchoLevelOf, songEchoOf, songEchoWithLevel } from '../../core/songEcho';
import { dropLabel, sendDropOf, type SendBus } from '../../core/sendDrop';
import { sendOf, songReverbLevelOf, songReverbOf, songReverbWithLevel } from '../../core/songReverb';
import type { Song } from '../../core/types';
import { panFromTypedPercent, typedDbOfVolume, volumeFromTypedDb } from '../../core/typedValue';
import { returnFaderOf, returnOfFader, volumeLabel } from '../../core/volume';
import { useMixMeter } from '../../state/meters';
import { useMixCheck } from '../../state/mixCheck';
import type { Change } from '../../state/useSong';
import { useHoldFlag, HeldScrollView, ScrollHoldContext } from './ScrollHold';
import { Icon, pressDim } from '../kit';
import { TypedReadout } from '../TypedValue';
import { typedReturnDb } from './ReturnVolume';
import { dim, radius, size, space, tabular, trackColors, useColors, useRoomy, weight } from '../theme';
import { LaneToggle } from './LaneToggle';
import { mixCheckSummary } from './MixCheck';
import { DropOutline, LiftName, SendDragHint, useSendDrag, useSendDragHint, type LiftAction, type SendDrag } from './SendDrag';
import { SendBar } from './SendBar';
import { SentFrom } from './SentFrom';
import { LevelFader, TrackFader, TrackPan } from './TrackFader';

/**
 * The mixer on the Tracks tab (Timeline | Mixer, `Settings.tracksView`): a strip per track side by side,
 * scrolling sideways, then the song reverb, the song echo and the whole mix (src/core/mixer.ts says which
 * and in what order). A strip's fader, pan, mute and solo are the track header's own (TrackFader.tsx,
 * LaneToggle.tsx) and make the same edits. A tap on a strip's name or effect opens the same panel the
 * timeline does, so LayersPane keeps one selection for both views. Compare, Mix versions and Check the mix,
 * which act on the whole mix rather than one strip, are buttons above the strips.
 */

/** What a tap in the mixer opens. `trackEffects` is the track's panel showing its effects, for a plugin or pitch correction. */
export type MixerOpen =
  | { kind: 'track'; id: string }
  | { kind: 'trackEffects'; id: string }
  | { kind: 'effect'; track: string; effect: EffectStep }
  | { kind: 'songReverb' | 'songEcho' | 'wholeMix' | 'compare' | 'mixVersions' | 'mixCheck' };

/** What's open now, as LayersPane's selection has it: only these fields are read. */
export interface MixerSelected {
  kind: string;
  id?: string;
  track?: string;
  effect?: EffectStep;
}

/** The fader's height on a phone: the same on every strip, so their 0 dB lines up. A roomy window grows it (`faderHeightFor`). */
const FADER_H = 170;
/** What the rest of the mixer and the screen above it take, so the faders can use the height left. */
const CHROME_H = 600;
const FADER_MAX = 420;
/** The fader's height for a window this tall: the phone's, or what a roomy window has left. */
function faderHeightFor(windowHeight: number, roomy: boolean): number {
  return roomy ? Math.max(FADER_H, Math.min(FADER_MAX, Math.round(windowHeight - CHROME_H))) : FADER_H;
}
/** The widest a strip grows when the row has room, so a two-track song isn't two slabs. */
const STRIP_MAX = 150;
/** The sends and pan, between the effects and the fader. */
const MIDDLE_H = 92;
const NAME_H = 50;
const CHIP_H = 23;
const BUTTONS_H = 28;

export function Mixer({
  song,
  change,
  selected,
  onOpen,
  comparing,
  mono,
  onMono,
  raw,
  onRaw,
}: {
  song: Song;
  change: Change;
  selected: MixerSelected | null;
  onOpen: (open: MixerOpen) => void;
  comparing: Comparing | null;
  /** Hear in mono, the transport's (not saved with the song). */
  mono: boolean;
  onMono: (on: boolean) => void;
  /** Hear raw (src/core/hearRaw.ts), the transport's (not saved with the song). */
  raw: boolean;
  onRaw: (on: boolean) => void;
}) {
  const c = useColors();
  const roomy = useRoomy();
  const strips = mixerStrips(song);
  const check = useMixCheck(song.id);
  // The strips scroll sideways inside the page, so a fader or pan drag holds them as it holds the timeline.
  const outer = useContext(ScrollHoldContext);
  const held = useHoldFlag();
  const holds = useMemo(() => ({ down: outer.down, across: held.set }), [outer, held]);
  const windowHeight = useWindowDimensions().height;
  const faderH = faderHeightFor(windowHeight, roomy);
  // A roomy window spreads the strips across the row instead of leaving it empty on the right.
  const [rowW, setRowW] = useState(0);
  const minWidth = roomy ? 96 : 82;
  const width = roomy && rowW > 0 ? Math.max(minWidth, Math.min(STRIP_MAX, Math.floor(rowW / strips.length))) : minWidth;
  // As many effect chips as fit, the last of them "N more" when there are more.
  const chips = roomy ? 4 : 3;
  const fxH = chips * CHIP_H + (chips - 1) * 4;
  const isOpen = (kind: string) => selected?.kind === kind;
  const lit = (kind: string) => (kind === 'raw' ? raw : isOpen(kind));
  const busesOn = { reverb: songReverbOf(song).on, echo: songEchoOf(song).on };
  // A track's name lifts and drags onto the song reverb or song echo (SendDrag.tsx).
  const hint = useSendDragHint(strips.some((s) => s.kind === 'track' && !s.track.reference));
  const sendDrag = useSendDrag({ song, change, kinds: strips.map((s) => s.kind), width, onSent: hint.dismiss });
  const wholeButtons = (
    [
      { kind: 'compare', title: 'Compare', icon: 'arrow.left.arrow.right', fallback: '⇄', detail: compareSummary(song, comparing) },
      { kind: 'raw', title: 'Hear raw', icon: 'waveform', fallback: '≈', detail: rawSummary(raw) },
      { kind: 'mixVersions', title: 'Mix versions', icon: 'square.on.square', fallback: '◧', detail: mixVersionsSummary(song) },
      { kind: 'mixCheck', title: 'Check the mix', icon: 'checklist', fallback: '✓', detail: mixCheckSummary(check, song) },
    ] as const
  ).map((b) => (
    <Pressable
      key={b.kind}
      accessibilityRole="button"
      accessibilityLabel={`${b.title}, ${b.detail}`}
      accessibilityState={b.kind === 'raw' ? { checked: raw } : { selected: isOpen(b.kind) }}
      // Hear raw is a switch, not a panel: it changes how the song is heard and opens nothing.
      onPress={() => (b.kind === 'raw' ? onRaw(!raw) : onOpen({ kind: b.kind }))}
      style={({ pressed }) => ({
        flex: 1,
        maxWidth: roomy ? 240 : undefined,
        paddingVertical: space.xsm,
        paddingHorizontal: space.sm,
        borderRadius: radius.sm,
        backgroundColor: lit(b.kind) ? c.accentSoft : c.fill,
        borderWidth: 1,
        borderColor: lit(b.kind) ? c.accent : 'transparent',
        opacity: pressed ? dim.pressed : 1,
        gap: space.xxs,
      })}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
        {/* A phone has room for the words only. */}
        {roomy ? <Icon name={b.icon} size={12} color={c.accent} fallback={b.fallback} /> : null}
        <Text numberOfLines={1} style={{ flexShrink: 1, color: c.ink, fontSize: size.small, fontWeight: weight.semibold }}>
          {b.title}
        </Text>
      </View>
      <Text numberOfLines={1} style={{ color: c.inkSoft, fontSize: size.tiny }}>
        {b.detail}
      </Text>
    </Pressable>
  ));
  return (
    <View style={{ gap: space.sm }}>
      <View style={{ flexDirection: 'row', gap: space.xsm, paddingHorizontal: space.lg }}>{wholeButtons}</View>
      {hint.show ? <SendDragHint onDismiss={hint.dismiss} /> : null}
      <ScrollHoldContext.Provider value={holds}>
        <View ref={sendDrag.frameRef} collapsable={false}>
        <HeldScrollView ref={sendDrag.scrollRef} onScroll={sendDrag.onScroll} scrollEventThrottle={16} flag={held} horizontal showsHorizontalScrollIndicator onLayout={(e) => setRowW(e.nativeEvent.layout.width)} style={{ borderTopWidth: 1, borderBottomWidth: 1, borderColor: c.border }}>
          {strips.map((strip) =>
            strip.kind === 'track' ? (
              <TrackColumn key={strip.track.id} strip={strip} change={change} selected={selected} onOpen={onOpen} width={width} fxH={fxH} faderH={faderH} chips={chips} busesOn={busesOn} sendDrag={sendDrag} />
            ) : strip.kind === 'wholeMix' ? (
              <WholeMixColumn key="wholeMix" strip={strip} selected={isOpen('wholeMix')} onOpen={() => onOpen({ kind: 'wholeMix' })} width={width} fxH={fxH} faderH={faderH} mono={mono} onMono={onMono} />
            ) : (
              <ReturnColumn key={strip.kind} strip={strip} song={song} change={change} selected={isOpen(strip.kind)} onOpen={() => onOpen({ kind: strip.kind })} width={width} fxH={fxH} faderH={faderH} sendDrag={sendDrag} />
            ),
          )}
        </HeldScrollView>
        {sendDrag.ghost}
        </View>
      </ScrollHoldContext.Provider>
    </View>
  );
}

/** A strip's frame: its color along the top, then its name, which opens its panel. */
function Column({
  color,
  name,
  detail,
  label,
  bold,
  selected,
  dimmed,
  last,
  width,
  onName,
  lift,
  children,
}: {
  color: string;
  name: string;
  detail: string;
  label: string;
  bold?: boolean;
  selected: boolean;
  dimmed?: boolean;
  last?: boolean;
  width: number;
  onName: () => void;
  /** Set on a track's strip: its name lifts the track to drag onto the song reverb or song echo (SendDrag.tsx). */
  lift?: { drag: SendDrag['api']; id: string; lifted: boolean; actions: LiftAction[] };
  children: React.ReactNode;
}) {
  const c = useColors();
  const nameText = (
    <>
      <Text numberOfLines={2} style={{ color: c.ink, fontSize: size.tiny, lineHeight: 15, fontWeight: bold ? weight.bold : weight.semibold }}>
        {name}
      </Text>
      {detail ? (
        <Text numberOfLines={1} style={{ color: c.inkSoft, fontSize: size.micro, lineHeight: 12 }}>
          {detail}
        </Text>
      ) : null}
    </>
  );
  return (
    <View
      style={{
        width,
        paddingTop: space.sm,
        paddingBottom: space.smd,
        paddingHorizontal: space.xsm,
        gap: space.sm,
        borderRightWidth: last ? 0 : 1,
        borderRightColor: c.border,
        backgroundColor: selected ? c.fill : undefined,
      }}
    >
      <View style={{ height: 4, borderRadius: radius.pill, backgroundColor: color }} />
      {lift ? (
        <LiftName drag={lift.drag} id={lift.id} label={label} selected={selected} dimmed={dimmed} lifted={lift.lifted} height={NAME_H} actions={lift.actions} onTap={onName}>
          {nameText}
        </LiftName>
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityState={{ selected }}
          onPress={onName}
          style={({ pressed }) => ({ height: NAME_H, opacity: pressed ? dim.pressed : dimmed ? 0.55 : 1 })}
        >
          {nameText}
        </Pressable>
      )}
      {children}
    </View>
  );
}

/** An effect that's on, as a chip: a tap opens it. `open`: its panel is the one showing. */
function EffectChip({ name, open, label, onPress }: { name: string; open: boolean; label: string; onPress: () => void }) {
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
        height: CHIP_H,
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
  strip,
  change,
  selected,
  onOpen,
  width,
  fxH,
  faderH,
  chips,
  busesOn,
  sendDrag,
}: {
  strip: TrackStrip;
  change: Change;
  selected: MixerSelected | null;
  onOpen: (open: MixerOpen) => void;
  width: number;
  fxH: number;
  faderH: number;
  chips: number;
  /** Whether the song reverb and song echo are on, so a send to one that's off reads as not heard. */
  busesOn: { reverb: boolean; echo: boolean };
  sendDrag: SendDrag;
}) {
  const c = useColors();
  const { track, group, effects } = strip;
  const shown = effects.length > chips ? effects.slice(0, chips - 1) : effects;
  const color = track.isGroup ? c.inkSoft : trackColors[strip.index % trackColors.length];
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
      color={color}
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
      <View style={{ height: fxH, gap: space.xs, overflow: 'hidden' }}>
        {shown.map((e) => (
          <EffectChip
            key={e.name}
            name={e.name}
            open={!!e.effect && selected?.kind === 'effect' && selected.track === track.id && selected.effect === e.effect}
            label={`${e.name} on ${track.name}`}
            onPress={() => onOpen(e.effect ? { kind: 'effect', track: track.id, effect: e.effect } : { kind: 'trackEffects', id: track.id })}
          />
        ))}
        {effects.length > shown.length ? (
          <EffectChip name={`${effects.length - shown.length} more`} open={false} label={`${effects.length - shown.length} more effects on ${track.name}, show them`} onPress={() => onOpen({ kind: 'trackEffects', id: track.id })} />
        ) : null}
        {effects.length === 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Add an effect to ${track.name}`}
            onPress={() => onOpen({ kind: 'trackEffects', id: track.id })}
            style={({ pressed }) => ({ borderWidth: 1, borderStyle: 'dashed', borderColor: c.inkFaint, borderRadius: radius.xs, padding: space.xs, opacity: pressed ? dim.pressed : 1 })}
          >
            <Text style={{ color: c.inkSoft, fontSize: size.micro, lineHeight: 13 }}>Add an effect</Text>
          </Pressable>
        ) : null}
      </View>
      <View style={{ height: MIDDLE_H, gap: space.xsm, justifyContent: 'flex-end' }}>
        {track.reference ? (
          <Text style={{ color: c.inkFaint, fontSize: size.micro, lineHeight: 12, marginBottom: 'auto' }}>A reference: not in the mix</Text>
        ) : (
          <View style={{ gap: space.xsm, marginBottom: 'auto' }}>
            <SendBar name="Reverb" amount={reverb} color={color} heard={busesOn.reverb} follows={lineIsOn(track, 'send')} onSet={(v) => edit({ songReverbSend: v })} />
            <SendBar name="Echo" amount={echo} color={color} heard={busesOn.echo} follows={lineIsOn(track, 'echoSend')} onSet={(v) => edit({ songEchoSend: v })} />
          </View>
        )}
        <TrackPan track={track} selected={open} edit={edit} />
        <TypedReadout
          label={`${track.name} left and right`}
          unit="%"
          shown={lineIsOn(track, 'pan') ? 'Follows the line' : panLabel(track.pan)}
          initial={Math.abs(track.pan) < 0.05 ? '0' : String(Math.round(track.pan * 100))}
          hint="Minus is left, plus is right. 0 is the center."
          disabled={lineIsOn(track, 'pan')}
          onCommit={(p) => edit({ pan: panFromTypedPercent(p) })}
          textStyle={{ color: c.inkSoft, fontSize: size.micro, lineHeight: 12, textAlign: 'center' }}
        />
      </View>
      <View style={{ alignItems: 'center' }}>
        <TrackFader track={track} color={color} height={faderH} selected={open} edit={edit} readout="above" />
      </View>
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
      <View style={{ height: BUTTONS_H, flexDirection: 'row', justifyContent: 'center', gap: space.xs }}>
        <LaneToggle
          letter="M"
          label={track.muted ? `Unmute ${track.name}` : `Mute ${track.name}`}
          on={!!track.muted}
          kind="mute"
          onPress={() => edit({ muted: !track.muted })}
          width={Math.floor((width - 16) / 2)}
        />
        <LaneToggle
          letter="S"
          label={track.solo ? `Stop playing ${track.name} alone` : `Play only ${track.name}`}
          on={!!track.solo}
          kind="solo"
          onPress={() => edit({ solo: !track.solo })}
          width={Math.floor((width - 16) / 2)}
        />
      </View>
    </Column>
  );
}

/** The song reverb or song echo: what it's set to, its volume, and the tracks sending to it. */
function ReturnColumn({ strip, song, change, selected, onOpen, width, fxH, faderH, sendDrag }: { strip: ReturnStrip; song: Song; change: Change; selected: boolean; onOpen: () => void; width: number; fxH: number; faderH: number; sendDrag: SendDrag }) {
  const c = useColors();
  const reverb = strip.kind === 'songReverb';
  const name = reverb ? 'Song reverb' : 'Song echo';
  const level = reverb ? songReverbLevelOf(song) : songEchoLevelOf(song);
  const { settings } = strip;
  const dragged = sendDrag.lifted ? song.tracks.find((t) => t.id === sendDrag.lifted) : undefined;
  // What dropping the lifted track here does, said on the strip while it's over it.
  const veil = dragged ? dropLabel(sendDropOf(dragged, strip.kind)) : null;
  const setLevel = (p: number) => change((s) => editSong(s, reverb ? { songReverb: songReverbWithLevel(s, returnOfFader(p)) } : { songEcho: songEchoWithLevel(s, returnOfFader(p)) }, new Date()));
  return (
    <Column color={c.accent} name={name} detail="" label={name} selected={selected} dimmed={!strip.on} width={width} onName={onOpen}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${name}, ${settings.join(', ')}`} onPress={onOpen} style={pressDim({ height: fxH, gap: space.xs })}>
        {settings.map((s, i) => (
          <Text key={i} numberOfLines={2} style={{ color: i === 0 ? c.ink : c.inkSoft, fontSize: size.micro, lineHeight: 13 }}>
            {s}
          </Text>
        ))}
      </Pressable>
      <SentFrom strip={strip} song={song} change={change} height={MIDDLE_H} veil={sendDrag.over === strip.kind ? veil : null} />
      <View style={{ alignItems: 'center' }}>
        <LevelFader
          label={`${name} volume`}
          position={returnFaderOf(level)}
          zero={1}
          shown={(p) => volumeLabel(returnOfFader(p))}
          onDone={setLevel}
          follows={false}
          meter={0}
          color={c.accent}
          height={faderH}
          selected={selected}
          readout="above"
        />
      </View>
      <TypedReadout
        label={`${name} volume`}
        unit="dB"
        shown={volumeLabel(level)}
        initial={typedReturnDb.initial(returnFaderOf(level))}
        hint={typedReturnDb.hint}
        onCommit={(db) => setLevel(typedReturnDb.toValue(db))}
        textStyle={{ color: c.inkSoft, fontSize: size.micro, lineHeight: 13, textAlign: 'center', ...tabular }}
      />
      <View style={{ height: BUTTONS_H }} />
      <DropOutline dragging={sendDrag.lifted !== null} over={sendDrag.over === strip.kind} />
    </Column>
  );
}

/** The whole mix: what's on, how loud the mix plays, and Hear in mono. */
function WholeMixColumn({ strip, selected, onOpen, width, fxH, faderH, mono, onMono }: { strip: WholeMixStrip; selected: boolean; onOpen: () => void; width: number; fxH: number; faderH: number; mono: boolean; onMono: (on: boolean) => void }) {
  const c = useColors();
  const mix = useMixMeter();
  return (
    <Column color={c.ink} name="Whole mix" detail="" label="Whole mix" bold selected={selected} last width={width} onName={onOpen}>
      <View style={{ height: fxH, gap: space.xs, overflow: 'hidden' }}>
        {strip.effects.map((e) => (
          <EffectChip key={e} name={e} open={false} label={`${e} on the whole mix`} onPress={onOpen} />
        ))}
        {strip.effects.length === 0 ? <Text style={{ color: c.inkFaint, fontSize: size.micro, lineHeight: 13 }}>Nothing on</Text> : null}
      </View>
      <View style={{ height: MIDDLE_H }} />
      <View style={{ alignItems: 'center' }}>
        <View accessible accessibilityLabel={mix?.wentOver ? 'Mix level, went over full volume' : 'Mix level'} style={{ width: 30, height: faderH, borderRadius: radius.xs, backgroundColor: c.fill, overflow: 'hidden' }}>
          <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: `${(mix ? meterFill(mix.meter.level) : 0) * 100}%`, backgroundColor: mix?.wentOver ? c.danger : c.accent, opacity: 0.7 }} />
        </View>
      </View>
      <Text style={{ color: c.inkSoft, fontSize: size.micro, lineHeight: 13, textAlign: 'center' }}>Mix</Text>
      <Pressable
        accessibilityRole="switch"
        accessibilityLabel="Hear in mono"
        accessibilityState={{ checked: mono }}
        onPress={() => onMono(!mono)}
        style={({ pressed }) => ({ height: BUTTONS_H, borderRadius: radius.xs, alignItems: 'center', justifyContent: 'center', backgroundColor: mono ? c.accentSoft : c.fill, opacity: pressed ? dim.pressed : 1 })}
      >
        <Text numberOfLines={1} style={{ color: mono ? c.accent : c.ink, fontSize: size.micro, fontWeight: mono ? weight.semibold : weight.regular }}>
          Hear in mono
        </Text>
      </Pressable>
    </Column>
  );
}
