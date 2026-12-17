import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import {
  BEATBOX_SOUNDS,
  beatWithHeard,
  beatboxBarChoices,
  beatboxLoop,
  chosenBeatboxPass,
  gridOf,
  type BeatboxPass,
  heardBars,
  soundsIn,
  type BeatboxUse,
} from '../../core/beatbox';
import { DRUM_SOUND_LABEL, DRUM_SOUNDS, barsOf, beatFor, drumBars, drumPlan, editBeat, placeDrums, rowOf, stepGroups } from '../../core/drums';
import { failureText } from '../../core/failure';
import type { DrumSound, Song, Track } from '../../core/types';
import { useApp } from '../../state/AppState';
import { listenToBeatbox, type Beatboxed } from '../../state/beatbox';
import { makeDrumsFile } from '../../state/useDrums';
import type { Change } from '../../state/useSong';
import { NO_ENGINE, type Transport } from '../../state/useTransport';
import { Body, Button, Chip, Chips, Label, Segmented } from '../kit';
import { HelpLabel } from './EffectParts';
import { radius, size, space, tabular, useColors, weight } from '../theme';

/**
 * Beatboxing a Drums track's beat (src/core/beatbox.ts): pick how many bars, beatbox over the part
 * going round on a loop, then see what was heard and add it to the beat or use it instead. The
 * recording is kept as a take ("Beatbox 1") whatever is picked. Shown in the Drums panel under the grid.
 */

/** How many bars are picked to start with: two where the part has them. */
const FIRST_BARS = 2;

export function BeatboxPanel({
  song,
  track,
  beatKey,
  partName,
  color,
  change,
  transport,
  disabled,
  onShowPart,
}: {
  song: Song;
  track: Track;
  /** The beat shown in the panel: a section's id or `OTHER_BARS`. */
  beatKey: string;
  /** The section's name, or null for the bars outside every section. */
  partName: string | null;
  color: string;
  change: Change;
  transport: Transport;
  disabled: boolean;
  /** Shows the beat a finished beatbox was for, which may not be the one shown now. */
  onShowPart: (key: string) => void;
}) {
  const c = useColors();
  const { storage } = useApp();
  const [phase, setPhase] = useState<'idle' | 'choosing' | 'started'>('idle');
  const choices = beatboxBarChoices(song, beatKey);
  const [bars, setBars] = useState<number | null>(null);
  const picked = choices.find((ch) => ch.bars === bars)?.bars ?? choices.find((ch) => ch.bars === FIRST_BARS)?.bars ?? choices[choices.length - 1]?.bars ?? 1;
  const [heard, setHeard] = useState<{ key: string; takeId: string; origin: number; result: Beatboxed } | null>(null);
  const listening = useRef<string | null>(null);
  const recording = phase === 'started' && transport.mode === 'recording';
  const rec = transport.beatboxed;

  // A beatbox for this track, once it's a take: listen to it, and show the part it was for.
  useEffect(() => {
    // The take reaches the song in the same change as `rec`; wait for it rather than read a song without it.
    if (!rec || rec.trackId !== track.id || !storage || listening.current === rec.takeId || !song.takes.some((t) => t.id === rec.takeId)) return;
    listening.current = rec.takeId;
    setPhase('idle');
    setHeard(null);
    onShowPart(rec.key);
    void listenToBeatbox(song, rec, storage).then((result) => {
      // Recorded again, or let go of, while listening: this answer is for a take nobody's waiting on.
      if (listening.current !== rec.takeId) return;
      setHeard({ key: rec.key, takeId: rec.takeId, origin: rec.origin, result });
    });
  }, [rec, track.id, storage, song, onShowPart]);

  // Started, but the recording ended without becoming a beatbox take (it went to Scraps, or never began).
  useEffect(() => {
    if (phase === 'started' && !transport.busy && !rec) setPhase('idle');
  }, [phase, transport.busy, rec]);

  const close = () => {
    listening.current = null;
    setHeard(null);
    transport.clearBeatboxed();
  };

  const name = partName ?? (song.sections.length > 0 ? 'bars outside parts' : 'song');
  const unavailable = transport.available ? null : NO_ENGINE;

  if (heard || (rec && rec.trackId === track.id)) {
    if (!heard) {
      return (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <ActivityIndicator size="small" color={c.inkSoft} />
          <Body soft style={{ fontSize: size.small }}>Listening to the beatbox</Body>
        </View>
      );
    }
    return <Heard key={heard.takeId} song={song} track={track} heard={heard} color={color} change={change} transport={transport} disabled={disabled} onClose={close} onAgain={() => { close(); setPhase('choosing'); }} />;
  }

  if (recording || (phase === 'started' && transport.busy)) {
    const loop = transport.looping;
    const { bar } = gridOf(song);
    const at = loop && bar > 0 ? Math.min(picked, Math.max(1, Math.floor((transport.position - loop.start) / bar) + 1)) : 1;
    return (
      <View style={{ gap: space.md, padding: space.lg, borderRadius: radius.md, backgroundColor: c.recordSoft }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <View style={{ width: 10, height: 10, borderRadius: radius.pill, backgroundColor: c.record }} />
          <Label style={{ color: c.record }}>Recording</Label>
        </View>
        <View style={{ gap: 4 }}>
          <Text style={{ color: c.ink, fontSize: size.title, fontWeight: weight.bold }}>{transport.countingIn ? 'Count-in' : `Bar ${at} of ${picked}`}</Text>
          {transport.pass > 0 ? <Text style={{ color: c.inkSoft, fontSize: size.small, ...tabular }}>Loop {transport.pass}</Text> : null}
        </View>
        <Body style={{ fontSize: size.small }}>Every time round is kept. Stop once you've played one you like.</Body>
        <Button title="Stop" icon="stop.fill" kind="record" onPress={() => void transport.stop()} />
      </View>
    );
  }

  if (phase === 'choosing') {
    const start = () => {
      const loop = beatboxLoop(song, beatKey, picked, partName ?? 'Beatbox');
      if (!loop) return;
      setPhase('started');
      void transport.recordBeatbox(track.id, beatKey, loop);
    };
    return (
      <View style={{ gap: space.md }}>
        <HelpLabel name="Beatbox" text="Beatbox along with the click. The bars go round until you stop, and you pick which time round to use.">
          <Text style={{ color: c.inkSoft, fontSize: size.small, fontWeight: weight.medium }}>Beatbox</Text>
        </HelpLabel>
        <Text style={{ color: c.inkSoft, fontSize: size.small, fontWeight: weight.medium }}>Bars to beatbox</Text>
        <Chips
          options={choices.map((ch) => ({ value: ch.bars, title: ch.whole ? `All ${ch.bars}` : ch.bars === 1 ? '1 bar' : `${ch.bars} bars` }))}
          value={picked}
          onPick={setBars}
          label={(t) => `Beatbox ${t}`}
        />
        <Body soft style={{ fontSize: size.small }}>Wear headphones if you can. Then the microphone hears only you, not the song.</Body>
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <Button title="Cancel" onPress={() => setPhase('idle')} style={{ flex: 1 }} />
          <Button title="Start beatboxing" icon="record.circle" kind="record" disabled={disabled || choices.length === 0 || transport.busy} onPress={start} style={{ flex: 2 }} />
        </View>
      </View>
    );
  }

  return (
    <View style={{ gap: space.sm }}>
      <Text style={{ color: c.inkSoft, fontSize: size.small, fontWeight: weight.medium }}>Beatbox</Text>
      <Body soft style={{ fontSize: size.small }}>
        {partName ? `Beatbox over the ${partName}, then add what you played to this beat or use it instead.` : 'Beatbox over the song, then add what you played to this beat or use it instead.'}
      </Body>
      {unavailable ? <Body soft style={{ fontSize: size.small }}>{unavailable}</Body> : null}
      <Button
        title="Beatbox a beat"
        icon="mic.fill"
        disabled={disabled || !!unavailable || choices.length === 0 || transport.busy}
        accessibilityLabel={`Beatbox the ${name} beat`}
        onPress={() => setPhase('choosing')}
      />
    </View>
  );
}

/**
 * What was heard: which pass, add or replace, which sounds, and the beat it makes, bar by bar. Listen
 * plays the part with the beat it makes, as a version of the song that isn't saved
 * (`Transport.playSong`'s `as`); its drums are made as `useDrums` makes them, so keeping the beat
 * then finds them already made. A change to the choices while it plays is heard from where it is.
 */
function Heard({
  song,
  track,
  heard,
  color,
  change,
  transport,
  disabled,
  onClose,
  onAgain,
}: {
  song: Song;
  track: Track;
  heard: { key: string; takeId: string; origin: number; result: Beatboxed };
  color: string;
  change: Change;
  transport: Transport;
  disabled: boolean;
  onClose: () => void;
  onAgain: () => void;
}) {
  const c = useColors();
  const passes = heard.result.ok ? heard.result.passes : [];
  const first = chosenBeatboxPass(passes);

  if (!heard.result.ok || first === null) {
    return (
      <View style={{ gap: space.md }}>
        <Text style={{ color: c.ink, fontSize: size.heading, fontWeight: weight.semibold }}>Didn't hear any hits</Text>
        <Body soft style={{ fontSize: size.small }}>{heard.result.ok ? 'Try again closer to the microphone, or with headphones on.' : heard.result.reason}</Body>
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <Button title="Close" onPress={onClose} style={{ flex: 1 }} />
          <Button title="Try again" icon="mic.fill" disabled={disabled} onPress={onAgain} style={{ flex: 1 }} />
        </View>
        <Body soft style={{ fontSize: size.small }}>The recording stays in Takes.</Body>
      </View>
    );
  }
  return <HeardPasses song={song} track={track} heard={heard} passes={passes} first={first} color={color} change={change} transport={transport} disabled={disabled} onClose={onClose} />;
}

function HeardPasses({
  song,
  track,
  heard,
  passes,
  first,
  color,
  change,
  transport,
  disabled,
  onClose,
}: {
  song: Song;
  track: Track;
  heard: { key: string; takeId: string };
  passes: BeatboxPass[];
  /** The pass shown to start with (`chosenBeatboxPass`). */
  first: number;
  color: string;
  change: Change;
  transport: Transport;
  disabled: boolean;
  onClose: () => void;
}) {
  const c = useColors();
  const { storage } = useApp();
  const [chosen, setChosen] = useState(first);
  const [use, setUse] = useState<BeatboxUse>('add');
  const [off, setOff] = useState<DrumSound[]>([]);
  const [shownBar, setShownBar] = useState(0);
  const [width, setWidth] = useState(0);
  const [making, setMaking] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  // Counts each Listen, so drums still being made for an earlier one are let go of.
  const listenFor = useRef(0);
  const proposalWas = useRef('');
  const listening = previewing && transport.mode === 'playing';

  useEffect(() => {
    if (transport.mode === 'stopped' && !making) setPreviewing(false);
  }, [transport.mode, making]);

  const pass = passes[chosen];
  const drums = song.tracks.find((t) => t.id === track.id)?.drums;
  const n = gridOf(song).stepsPerBar;
  const groups = stepGroups(song);
  const starts = groups.reduce((a, g) => [...a, a[a.length - 1] + g], [0]);
  const sounds = soundsIn(pass);
  const kept = sounds.filter((s) => !off.includes(s));
  const heardSteps = heardBars(pass, kept, n);
  const beat = drums ? beatFor(drums, heard.key) : { steps: {}, swing: 0 };
  const had = barsOf(beat);
  const made = barsOf(beatWithHeard(beat, heardSteps, use, n));
  const bar = Math.min(shownBar, made.length - 1);
  const section = song.sections.find((s) => s.id === heard.key) ?? null;
  const theBeat = section ? `the ${section.name} beat` : song.sections.length > 0 ? 'the beat outside parts' : 'the beat';
  const barsText = (k: number) => (k === 1 ? '1 bar' : `${k} bars`);
  const hint =
    use === 'add'
      ? `Your hits go into ${theBeat}, and the hits already there stay.${made.length !== had.length ? ` The beat was ${barsText(had.length)}, so it becomes ${barsText(made.length)}.` : ''}`
      : `${theBeat[0].toUpperCase()}${theBeat.slice(1)} becomes what you beatboxed, ${barsText(heardSteps.length)} long.`;
  const rows = DRUM_SOUNDS.filter((s) => (use === 'add' && had.some((b) => rowOf(b, s, n).some((v) => v > 0))) || (kept.includes(s) && pass.bars.some((b) => rowOf(b, s, n).some((v) => v > 0))));
  const labelW = 62;
  const cellW = width > 0 ? Math.max(4, (width - labelW - (groups.length - 1) * 6 - (n - groups.length) * 2) / n) : 0;
  const take = song.takes.find((t) => t.id === heard.takeId) ?? null;
  const proposal = JSON.stringify([use, made]);
  const playFrom = section ? section.start : (drumBars(song).find((b) => b.beat === heard.key)?.start ?? 0);

  const listen = async (from: number) => {
    if (!storage) return;
    const ticket = ++listenFor.current;
    setMaking(true);
    setFailed(null);
    try {
      const now = new Date();
      const proposed = editBeat(song, track.id, heard.key, (b) => beatWithHeard(b, heardBars(pass, kept, n), use, n), now);
      const t = proposed.tracks.find((x) => x.id === track.id);
      const plan = t ? drumPlan(proposed, t) : null;
      if (!plan) return;
      const file = (await storage.library.findMadeTake(song.id, plan.key)) ?? (await makeDrumsFile(storage, song.id, plan, () => listenFor.current !== ticket));
      if (!file || listenFor.current !== ticket) return;
      proposalWas.current = proposal;
      setPreviewing(true);
      await transport.playSong(from, section, placeDrums(proposed, track.id, plan, file, now));
    } catch (e) {
      setFailed(failureText("Couldn't make the drums.", e));
    } finally {
      if (listenFor.current === ticket) setMaking(false);
    }
  };
  const stopListening = () => {
    listenFor.current++;
    setMaking(false);
    setPreviewing(false);
    if (transport.mode === 'playing') void transport.stop();
  };
  // Changed while it plays: heard from where it is, with the new beat.
  const listenAgain = useRef(listen);
  listenAgain.current = listen;
  useEffect(() => {
    if (!listening || making || proposalWas.current === proposal) return;
    proposalWas.current = proposal;
    void listenAgain.current(transport.position);
    // Only a new beat starts it again, not the playhead moving.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [proposal, listening, making]);

  const apply = () => {
    const key = heard.key;
    change((s) => editBeat(s, track.id, key, (b) => beatWithHeard(b, heardBars(pass, kept, n), use, n), new Date()), { now: true });
    onClose();
  };

  return (
    <View style={{ gap: space.md }}>
      <View style={{ gap: 2 }}>
        <Label>Beatbox</Label>
        <Text style={{ color: c.ink, fontSize: size.heading, fontWeight: weight.semibold }}>Heard {barsText(pass.bars.length)}</Text>
      </View>

      {passes.length > 1 ? (
        <>
          <Text style={{ color: c.inkSoft, fontSize: size.small, fontWeight: weight.medium }}>Which time round</Text>
          <Chips
            options={passes.map((p, i) => ({ value: i, title: `Loop ${p.pass}` }))}
            value={chosen}
            onPick={(i) => {
              setChosen(i);
              setOff([]);
            }}
            label={(t) => `Use ${t}`}
          />
        </>
      ) : null}

      <Segmented
        options={[
          { value: 'add', label: 'Add to the beat' },
          { value: 'replace', label: 'Replace the beat' },
        ]}
        value={use}
        onChange={(v) => {
          setUse(v);
          setShownBar(0);
        }}
      />
      <Body soft style={{ fontSize: size.small }}>{hint}</Body>

      {sounds.length > 0 ? (
        <>
          <Text style={{ color: c.inkSoft, fontSize: size.small, fontWeight: weight.medium }}>Sounds to use</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {BEATBOX_SOUNDS.filter((s) => sounds.includes(s)).map((s) => (
              <Chip key={s} title={DRUM_SOUND_LABEL[s]} icon={off.includes(s) ? undefined : 'checkmark'} on={!off.includes(s)} onPress={() => setOff((o) => (o.includes(s) ? o.filter((x) => x !== s) : [...o, s]))} />
            ))}
          </View>
          <Body soft style={{ fontSize: size.small }}>Tap a sound to leave it out, e.g. to keep only your hats.</Body>
        </>
      ) : null}

      {made.length > 1 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
          {made.map((_, b) => (
            <Button key={b} title={`Bar ${b + 1}`} small kind={b === bar ? 'primary' : 'secondary'} onPress={() => setShownBar(b)} style={{ flexGrow: 1, flexBasis: 64 }} />
          ))}
        </View>
      ) : null}

      <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ gap: 5 }} accessible accessibilityLabel={`Bar ${bar + 1}: ${rows.map((s) => DRUM_SOUND_LABEL[s]).join(', ') || 'no hits'}`}>
        {width > 0
          ? rows.map((sound) => (
              <HeardRow key={sound} sound={sound} made={rowOf(made[bar], sound, n)} heard={rowOf(heardSteps[bar % heardSteps.length] ?? {}, sound, n)} starts={starts} labelW={labelW} cellW={cellW} color={color} />
            ))
          : null}
      </View>
      <View style={{ gap: 4 }}>
        <Key color={color} text="What you beatboxed" />
        {use === 'add' ? <Key color={`${c.inkFaint}99`} text="Already in the beat" /> : null}
      </View>
      <Body soft style={{ fontSize: size.small }}>You can change any step afterward on the grid.</Body>

      {failed ? <Body soft style={{ fontSize: size.small }}>{failed}</Body> : null}
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        <Button
          title={listening || making ? 'Stop' : 'Listen'}
          icon={listening || making ? 'stop.fill' : 'play.fill'}
          busy={making && !listening}
          disabled={!storage || kept.length === 0 || transport.mode === 'recording'}
          accessibilityLabel={listening ? 'Stop listening' : making ? 'Making the drums to listen to' : `Listen to ${theBeat} with your beatbox`}
          onPress={() => (listening || making ? stopListening() : void listen(playFrom))}
          style={{ flex: 1 }}
        />
        <Button title={use === 'add' ? `Add to ${theBeat}` : `Use as ${theBeat}`} kind="primary" disabled={disabled || kept.length === 0} onPress={apply} style={{ flex: 2 }} />
      </View>
      <Button
        title="Discard"
        kind="ghost"
        small
        onPress={() => {
          if (previewing || making) stopListening();
          onClose();
        }}
      />
      <Body soft style={{ fontSize: size.small }}>The recording stays in Takes{take ? ` as ${take.name}` : ''}.</Body>
    </View>
  );
}

function Key({ color, text }: { color: string; text: string }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }} accessible={false} importantForAccessibility="no-hide-descendants">
      <View style={{ width: 12, height: 12, borderRadius: radius.xxs, backgroundColor: color }} />
      <Text style={{ color: c.inkSoft, fontSize: size.small }}>{text}</Text>
    </View>
  );
}

/** One sound's row of the beat as it would be: what was beatboxed in the track's color, what was there already in gray. */
function HeardRow({ sound, made, heard, starts, labelW, cellW, color }: { sound: DrumSound; made: number[]; heard: number[]; starts: number[]; labelW: number; cellW: number; color: string }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }} accessible={false} importantForAccessibility="no-hide-descendants">
      <Text numberOfLines={1} style={{ width: labelW, color: c.inkSoft, fontSize: size.small }}>
        {DRUM_SOUND_LABEL[sound]}
      </Text>
      {made.map((v, s) => (
        <View
          key={s}
          style={{
            width: cellW,
            height: 24,
            borderRadius: radius.xxs,
            marginLeft: s === 0 ? 0 : starts.includes(s) ? 6 : 2,
            backgroundColor: heard[s] > 0 ? (v === 2 ? color : `${color}A6`) : v > 0 ? `${c.inkFaint}99` : c.fill,
          }}
        />
      ))}
    </View>
  );
}

