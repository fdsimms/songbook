import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTextScale } from '../AppFont';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import {
  DRUM_SOUND_LABEL,
  DRUM_SOUNDS,
  MOST_SWING,
  swingLabel,
  OTHER_BARS,
  STARTER_BEATS,
  addBar,
  barOfBeat,
  barsOf,
  beatFor,
  editBar,
  removeBar,
  withBars,
  cycleStep,
  drumBars,
  drumPlayhead,
  drumsRefusal,
  editBeat,
  playingStep,
  bassRow,
  bassSoundOf,
  editBassSound,
  rollsOf,
  rowOf,
  setBass,
  setRoll,
  starterOf,
  stepGroups,
  stepsPerBar,
  tidySteps,
  withFill,
} from '../../core/drums';
import { barsLabel, beatLoop } from '../../core/barLoop';
import { editTrack } from '../../core/song';
import { rangeIsOn, rangeLoop, rangeOver, type LoopRange } from '../../core/loopRange';
import type { DrumBeat, DrumSound, Song, Track } from '../../core/types';
import { playBass, playDrum, useDrumHits } from '../../state/drumAudio';
import { failureText } from '../../core/failure';
import { drumsUnavailable, useDrumsStatus } from '../../state/useDrums';
import type { Transport } from '../../state/useTransport';
import type { Change } from '../../state/useSong';
import { clampTyped } from '../../core/typedValue';
import { swipeTarget } from '../../core/drumPaging';
import { Body, Button, Card, Chips, Icon, Label, Notice, pressDim, Segmented, Slider, tap } from '../kit';
import { TypedValue } from '../TypedValue';
import { useTermHelp } from '../TermHelp';
import { BeatboxPanel } from './BeatboxPanel';
import { BassLane } from './BassLane';
import { BassSoundRow } from './BassSoundRow';
import { DrumBars } from './DrumBars';
import { DrumPads } from './DrumPads';
import { DrumStrip } from './DrumStrip';
import { RollStrip } from './RollStrip';
import { SwipePages } from './SwipePages';
import { radius, size, space, stroke, useColors, weight } from '../theme';
import { songIsPlaying } from './LayerTransport';
import { LoopSoloBar } from './LoopSoloBar';
import { SetTempo } from './SetTempo';

/**
 * A Drums track's beats (src/core/drums.ts): one for each section and one for the bars outside them,
 * each a grid of steps for each of its bars (`DrumBars` picks the bar shown) with an optional fill for
 * the stretch's last bar (its own tab, added and removed there), and a beat can be beatboxed
 * (`BeatboxPanel`). Shown above the track's own panel. While the song plays the card follows the playhead
 * (the part, the fill, the bar and the page) until the person picks one themselves, and `DrumStrip` shows
 * every bar of the song with the playhead across it, so the playhead is never on a part that isn't shown. On a phone the grid shows half a bar (two beats) at a time, so each step is big enough to
 * tap; where there's room, the whole bar (the song screen's inspector opens wide enough for it while a Drums track is in it, `DRUMS_INSPECTOR_USUAL`).
 */

/** The sound names' column at the default text size; it grows with the text (`useTextScale`). */
const LABEL_W = 80;
const GAP = 3;
const BEAT_GAP = 8;
/** The narrowest a step is drawn before the grid goes to half a bar at a time: a phone pages, a Mac window shows the bar. */
const MIN_STEP = 20;
/** The narrowest a step is ever drawn: half a bar still fits the inspector at its least. */
const MIN_PAGED_STEP = 10;
/** Beats on one page of the grid when the whole bar doesn't fit. */
const PAGE_BEATS = 2;
/** The height of the status line under the beat, whichever of its messages shows. */
const STATUS_H = 24;

export function DrumBeats({ song, track, color, change, transport, disabled, loopRange, onLoop }: { song: Song; track: Track; color: string; change: Change; transport: Transport; disabled: boolean; loopRange: LoopRange | null; onLoop: (range: LoopRange | null) => void }) {
  const c = useColors();
  const labelW = Math.round(LABEL_W * useTextScale());
  const status = useDrumsStatus(track.id);
  const [section, setSection] = useState<string>(song.sections[0]?.id ?? OTHER_BARS);
  const [part, setPart] = useState<'beat' | 'fill'>('beat');
  const [picking, setPicking] = useState(false);
  const [page, setPage] = useState(0);
  const [shownBar, setShownBar] = useState(0);
  const [width, setWidth] = useState(0);
  const [swing, setSwing] = useState<number | null>(null);
  const [hearFailed, setHearFailed] = useState<string | null>(null);
  // The pads and a row's name play a hit at once while this is open (src/state/drumAudio.ts).
  useDrumHits();
  // The hit whose roll is being chosen (touch and hold a hit), under the grid.
  const [rolling, setRolling] = useState<{ sound: DrumSound; step: number } | null>(null);
  const drums = track.drums;
  const key = section === OTHER_BARS || song.sections.some((s) => s.id === section) ? section : OTHER_BARS;
  const names = [...song.sections.map((s) => ({ value: s.id, title: s.name })), { value: OTHER_BARS, title: song.sections.length > 0 ? 'Bars outside parts' : 'Every bar' }];
  const name = names.find((n) => n.value === key)!.title;
  const showing = part;
  const n = stepsPerBar(song);
  // The grid groups its steps by beat, or by the song's groups of beats (the two threes of 6/8).
  const groups = stepGroups(song);
  const starts = groups.reduce((a, g) => [...a, a[a.length - 1] + g], [0]);
  const beats = groups.length;

  // The whole bar where every step can be at least MIN_STEP wide; otherwise two beats at a time.
  const room = width - labelW;
  const fitsWhole = width > 0 && (room - (beats - 1) * BEAT_GAP - (n - beats) * GAP) / n >= MIN_STEP;
  const pageGroups = fitsWhole ? beats : PAGE_BEATS;
  const pages = Math.ceil(beats / pageGroups);
  const shownPage = Math.min(page, pages - 1);
  const firstGroup = shownPage * pageGroups;
  const lastGroup = Math.min(beats, firstGroup + pageGroups);
  const from = starts[firstGroup];
  const shown = starts[lastGroup] - from;
  const shownBeats = lastGroup - firstGroup;
  const cellW = width > 0 ? Math.max(MIN_PAGED_STEP, (room - (shownBeats - 1) * BEAT_GAP - (shown - shownBeats) * GAP) / shown) : 0;

  // The step the playhead is on, while the song or a recording runs (not a take playing on its own).
  const running = transport.mode !== 'stopped';
  const now = drums && running && transport.playingTakeId === null ? playingStep(song, drums, key, transport.position) : null;
  // Only on the grid being shown: the main beat's marker waits while the fill plays, and the other way round, and waits for its bar.
  const onShown = !!now && now.fill === (showing === 'fill') && (now.fill || now.bar === shownBar);
  const marker = now && onShown ? now.step : null;
  // The bar the song is in, whichever beat it plays: the card follows it, and the strip draws it.
  const head = drums && running && transport.playingTakeId === null ? drumPlayhead(song, drums, transport.position) : null;
  const markerPage = now ? Math.floor(starts.findIndex((st, i) => now.step >= st && now.step < starts[i + 1]) / pageGroups) : null;
  // The grid turns to the page the playhead is on, until the person picks a page themselves; the next Play follows again.
  const following = useRef(true);
  useEffect(() => {
    if (!running) following.current = true;
  }, [running]);
  useEffect(() => {
    if (markerPage !== null && following.current) setPage(markerPage);
  }, [markerPage]);
  // So do the part and the fill: the playhead is never on a part that isn't shown.
  const headKey = head ? head.key : null;
  const headFill = head ? head.fill : null;
  useEffect(() => {
    if (headKey === null || !following.current) return;
    setSection(headKey);
    setPart(headFill ? 'fill' : 'beat');
    setPicking(false);
  }, [headKey, headFill]);
  // The bar shown follows the playhead the same way.
  const playingBar = now && !now.fill ? now.bar : null;
  useEffect(() => {
    if (playingBar !== null && following.current) setShownBar(playingBar);
  }, [playingBar]);
  // A roll is chosen for one hit: another bar, part or fill is another grid.
  useEffect(() => setRolling(null), [shownBar, part, section]);
  const showPart = useCallback((k: string) => {
    setSection(k);
    setPart('beat');
    setPicking(false);
    setShownBar(0);
  }, []);
  // The explanation behind the info button: fixed text, then how the beat on screen plays through its stretch.
  const helpBars = drums ? barsOf(beatFor(drums, key)).length : 1;
  const help = useTermHelp('drums', helpBars > 1 ? barsHint(sectionNameOf(song, key), helpBars) : null);

  // The bars Loop goes round: all of the beat shown (src/core/barLoop.ts), its fill included while the fill is shown.
  const win = drums ? beatLoop(song, drums, key, showing === 'fill') : null;
  const loopOn = !!win && rangeIsOn(loopRange, win.start, win.end);
  // A loop this card switched on follows the beat shown (another part, the fill, a bar added), until the range is changed anywhere else.
  const ownsLoop = useRef(false);
  const lastWin = useRef(win);
  useEffect(() => {
    const was = lastWin.current;
    lastWin.current = win;
    if (!ownsLoop.current) return;
    if (!loopRange?.on || !win) {
      ownsLoop.current = false;
      return;
    }
    if (rangeIsOn(loopRange, win.start, win.end)) return;
    if (was && rangeIsOn(loopRange, was.start, was.end)) onLoop(rangeOver(win.start, win.end));
    else ownsLoop.current = false;
    // Only a change of the bars or of the range matters, not the callback.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [win?.start, win?.end, loopRange]);
  if (!drums) return null;

  const beat = beatFor(drums, key);
  const bars = barsOf(beat);
  const bar = Math.min(shownBar, bars.length - 1);
  const noFill = showing === 'fill' && !beat.fill;
  const steps = showing === 'fill' ? (beat.fill ?? beat.steps) : bars[bar];
  // A bar of the strip tapped: its part, its bar of the beat, and its fill when it plays one.
  const openBar = (i: number) => {
    const b = drumBars(song)[i];
    if (!b) return;
    const opened = beatFor(drums, b.beat);
    if (running) following.current = false;
    setSection(b.beat);
    setPicking(false);
    setPart(b.last && opened.fill ? 'fill' : 'beat');
    setShownBar(barOfBeat(opened, b.index));
  };
  const edit = (fn: (b: DrumBeat) => DrumBeat) => change((s) => editBeat(s, track.id, key, fn, new Date()), { now: true });
  const editSteps = (fn: (steps: typeof beat.steps) => typeof beat.steps) =>
    edit((b) => (showing === 'fill' && b.fill ? { ...b, fill: fn(b.fill) } : editBar(b, bar, fn)));

  // A swipe on the grid turns the page, and past a bar's last page goes on to the next bar (the fill is one bar).
  const barCount = showing === 'beat' ? bars.length : 1;
  const spot = { bar: showing === 'beat' ? bar : 0, page: shownPage };
  const swipe = (direction: 'next' | 'previous') => {
    const to = swipeTarget(spot, pages, barCount, direction);
    if (!to) return;
    if (running) following.current = false;
    setPage(to.page);
    if (to.bar !== spot.bar) setShownBar(to.bar);
  };

  const sectionOf = song.sections.find((s) => s.id === key) ?? null;
  const playFrom = sectionOf ? sectionOf.start : (drumBars(song).find((b) => b.beat === OTHER_BARS)?.start ?? 0);
  const refusal = drumsRefusal(song) ?? drumsUnavailable();
  const shownSwing = swing ?? beat.swing;
  const loopLocked = running && !songIsPlaying(transport);
  const toggleLoop = () => {
    if (!win) return;
    ownsLoop.current = !loopOn;
    onLoop(loopOn && loopRange ? { ...loopRange, on: false } : rangeOver(win.start, win.end));
  };
  const play = () => {
    if (running) return void transport.stop();
    // Round the loop when it is on; else the section the beat belongs to goes round, and the bars outside parts play on.
    if (loopOn && win) return void transport.playSong(win.start, rangeLoop(loopRange));
    void transport.playSong(playFrom, sectionOf);
  };

  return (
    <Card style={{ padding: space.lg, gap: space.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <View style={{ flex: 1, gap: space.xxs }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
            <Label>Drums</Label>
            {help.button}
          </View>
          <Text numberOfLines={1} style={{ color: c.ink, fontSize: size.heading, fontWeight: weight.semibold }}>
            {showing === 'fill' ? `${name} fill` : `${name} beat`}
          </Text>
        </View>
      </View>

      {help.panel}

      <LoopSoloBar
        solo={track.solo}
        onSolo={() => change((s) => editTrack(s, track.id, { solo: !track.solo }, new Date()))}
        soloLabel={track.solo ? `Stop playing ${track.name} alone` : `Play only ${track.name}`}
        soloLine={`Playing ${track.name} alone`}
        loop={loopOn}
        onLoop={toggleLoop}
        loopLabel={loopOn ? 'Loop is on. Turn it off.' : win ? `Loop ${barsLabel(win)}` : 'Loop'}
        loopLine={win ? `Looping ${barsLabel(win)}` : ''}
        loopDisabled={!win || loopLocked}
        playing={running}
        onPlay={play}
        playLabel={running ? 'Stop' : loopOn && win ? `Play ${barsLabel(win)} on a loop` : sectionOf ? `Play ${sectionOf.name} on a loop` : 'Play from the first of the other bars'}
        playDisabled={transport.mode === 'recording'}
      />

      {names.length > 1 ? (
        <Chips
          options={names}
          value={key}
          onPick={(k) => {
            if (running) following.current = false;
            showPart(k);
          }}
          label={(t) => `Beats for ${t}`}
        />
      ) : null}

      {head ? <Text style={{ color: c.ink, fontSize: size.small, fontWeight: weight.semibold }}>{playingLine(head, names.find((nm) => nm.value === head.key)?.title ?? '', song.sections.length > 0)}</Text> : null}

      <DrumStrip
        song={song}
        drums={drums}
        color={color}
        selectedKey={key}
        head={head}
        nameOf={(k) => (k === OTHER_BARS ? (song.sections.length > 0 ? 'Other' : 'Bars') : (song.sections.find((sec) => sec.id === k)?.name ?? ''))}
        onOpen={openBar}
      />

      <Segmented
        options={[
          { value: 'beat', label: 'Main beat' },
          { value: 'fill', label: 'Fill for last bar' },
        ]}
        value={showing}
        onChange={(p) => {
          if (running) following.current = false;
          setPart(p);
        }}
      />

      {showing === 'beat' ? (
        <View style={{ gap: space.sm }}>
          <DrumBars
            bars={bars}
            shown={bar}
            starts={starts}
            color={color}
            disabled={disabled}
            onShow={(b) => {
              if (running) following.current = false;
              setShownBar(b);
            }}
            onAdd={() => {
              edit((b) => addBar(b, bar));
              setShownBar(bars.length);
            }}
          />
        </View>
      ) : null}

      {noFill ? (
        <View style={{ gap: space.sm }}>
          <Body soft style={{ fontSize: size.small }}>
            {sectionOf ? `No fill yet. A fill plays instead of the main beat in the last bar of the ${sectionOf.name}.` : 'No fill yet. A fill plays instead of the main beat in the last bar before each part.'}
          </Body>
          <Button title="Add a fill" icon="plus" disabled={disabled} onPress={() => edit((b) => withFill(b, true))} />
        </View>
      ) : (
        <>
      {pages > 1 ? (
        <View style={{ flexDirection: 'row', gap: space.xs }}>
          {Array.from({ length: pages }, (_, p) => (
            <PageButton key={p} first={p * pageGroups} last={Math.min(beats, p * pageGroups + pageGroups)} starts={starts} steps={steps} on={p === shownPage} color={color} onPress={() => {
                if (running) following.current = false;
                setPage(p);
              }}
            />
          ))}
        </View>
      ) : null}

      <SwipePages canSwipe={(d) => swipeTarget(spot, pages, barCount, d) !== null} onSwipe={swipe}>
      <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ gap: pages > 1 ? 6 : 4 }}>
        {width > 0 ? <BeatNumbers labelW={labelW} sizes={groups.slice(firstGroup, lastGroup)} first={firstGroup + 1} cellW={cellW} /> : null}
        {width > 0
          ? DRUM_SOUNDS.map((sound) => (
              <StepRow
                labelW={labelW}
                key={sound}
                sound={sound}
                row={rowOf(steps, sound, n)}
                rolls={rollsOf(steps, sound, n)}
                rolling={rolling && rolling.sound === sound ? rolling.step : null}
                onRoll={(s) => setRolling({ sound, step: s })}
                from={from}
                shown={shown}
                starts={starts}
                cellW={cellW}
                cellH={pages > 1 ? 34 : 28}
                color={color}
                disabled={disabled}
                marker={marker}
                onTap={(s) => editSteps((st) => cycleStep(st, sound, s, n))}
                onHear={() => {
                  setHearFailed(null);
                  playDrum(sound).catch((e) => setHearFailed(failureText(`Couldn't play ${DRUM_SOUND_LABEL[sound]}.`, e)));
                }}
              />
            ))
          : null}
      </View>
      {hearFailed ? <Notice text={hearFailed} /> : null}
      {rolling && rowOf(steps, rolling.sound, n)[rolling.step] > 0 ? (
        <RollStrip
          sound={rolling.sound}
          step={rolling.step}
          beatName={beatName(rolling.step, starts)}
          roll={rollsOf(steps, rolling.sound, n)[rolling.step]}
          disabled={disabled}
          onPick={(roll) => editSteps((st) => setRoll(st, rolling.sound, rolling.step, roll, n))}
        />
      ) : null}
      {width > 0 ? (
        <BassLane
          row={bassRow(steps, n)}
          songKey={song.key}
          layout={{ labelW, cellW, from, shown, starts, gap: GAP, beatGap: BEAT_GAP }}
          color={color}
          marker={marker}
          disabled={disabled}
          onSet={(step, note) => editSteps((st) => setBass(st, step, note, n))}
          onHear={(note) => {
            // Heard over the song too, but not into a recording, where the microphone would take it in from the speaker.
            if (transport.mode === 'recording') return;
            setHearFailed(null);
            playBass(song.key, note, bassSoundOf(drums).drive).catch((e) => setHearFailed(failureText("Couldn't play the 808.", e)));
          }}
        />
      ) : null}
      </SwipePages>
      <BassSoundRow sound={bassSoundOf(drums)} disabled={disabled} onChange={(patch) => change((s) => editBassSound(s, track.id, patch, new Date()), { now: true })} />
      {showing === 'beat' && bars.length > 1 ? (
        <View style={{ alignItems: 'flex-end' }}>
          <Button
            title={`Remove bar ${bar + 1}`}
            kind="ghost"
            small
            disabled={disabled}
            onPress={() => {
              edit((b) => removeBar(b, bar));
              setShownBar(Math.max(0, bar - 1));
            }}
          />
        </View>
      ) : null}

        </>
      )}

      <View style={{ borderTopWidth: 1, borderTopColor: c.border, paddingTop: space.md }}>
        {/* Not `disabled`, which is set while the song plays: the pads are for tapping a beat in while it does. */}
        <DrumPads song={song} track={track} color={color} change={change} transport={transport} disabled={transport.mode === 'recording' || !!refusal} />
      </View>

      {showing === 'beat' && drums ? (
        <View style={{ borderTopWidth: 1, borderTopColor: c.border, paddingTop: space.md }}>
          <BeatboxPanel
            song={song}
            track={track}
            beatKey={key}
            partName={sectionOf?.name ?? null}
            color={color}
            change={change}
            transport={transport}
            disabled={disabled || !!refusal}
            onShowPart={showPart}
          />
        </View>
      ) : null}

      {showing === 'beat' ? (
      <View style={{ gap: space.xs }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Label>Swing</Label>
          <TypedValue
            label="Swing"
            unit="%"
            shown={swingLabel(shownSwing)}
            initial={String(Math.round(shownSwing * 100))}
            disabled={disabled}
            onCommit={(percent) => {
              const swing = Math.round(clampTyped(percent, 0, MOST_SWING * 100) / 5) / 20;
              edit((b) => ({ ...b, swing }));
            }}
          />
        </View>
        <Slider
          label="Swing"
          value={shownSwing}
          resetTo={0}
          min={0}
          max={MOST_SWING}
          onChange={setSwing}
          onDone={(v) => {
            setSwing(null);
            edit((b) => ({ ...b, swing: Math.round(v * 20) / 20 }));
          }}
        />
      </View>
      ) : null}

      {showing === 'beat' ? (
        <View style={{ gap: space.sm }}>
          <Button title="Replace with a ready-made beat" disabled={disabled} onPress={() => setPicking((p) => !p)} />
          {picking ? (
            <>
              <Body soft style={{ fontSize: size.small }}>Choose one. This replaces the {name} beat.</Body>
              <Chips
                options={STARTER_BEATS.map((st) => ({ value: st.name, title: st.name }))}
                value={bars.length === 1 ? starterOf(beat.steps, n) : null}
                disabled={disabled}
                onPick={(v) => {
                  const starter = STARTER_BEATS.find((st) => st.name === v)!;
                  setPicking(false);
                  edit((b) => ({ ...withBars(b, [tidySteps(starter.steps, n)]), swing: starter.swing }));
                  setShownBar(0);
                }}
                label={(t) => `Replace ${name} with ${t}`}
              />
            </>
          ) : null}
        </View>
      ) : !noFill ? (
        <Button title="Remove fill" disabled={disabled} onPress={() => { setPart('beat'); edit((b) => withFill(b, false)); }} />
      ) : null}

      {/* Every state has the same minimum height: each edit flips this line between "Updating" (a spinner) and
          plain text, and a height that changes under a scrolled panel moves the grid with it. */}
      <View style={{ minHeight: STATUS_H, justifyContent: 'center' }}>
        {refusal ? (
          <View style={{ gap: space.sm }}>
            <Body soft style={{ fontSize: size.small }}>{refusal}</Body>
            {!song.bpm ? <SetTempo song={song} change={change} disabled={disabled} /> : null}
          </View>
        ) : status?.making ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            <ActivityIndicator size="small" color={c.inkSoft} style={{ height: STATUS_H }} />
            <Body soft style={{ fontSize: size.small }}>Updating the Drums track</Body>
          </View>
        ) : status && !status.making ? (
          <Body soft style={{ fontSize: size.small }}>Couldn't make the drums. {status.failed}</Body>
        ) : (
          <Body soft style={{ fontSize: size.small }}>The Drums track updates by itself after each change.</Body>
        )}
      </View>
    </Card>
  );
}

/** Which bar the song is in: "Playing the Chorus, bar 2 of 4". */
function playingLine(head: { inStretch: number; stretchBars: number; bar: number }, title: string, hasParts: boolean): string {
  if (!hasParts) return `Playing bar ${head.bar + 1}`;
  const where = title === 'Bars outside parts' ? 'the bars outside parts' : `the ${title}`;
  return `Playing ${where}, bar ${head.inStretch + 1} of ${head.stretchBars}`;
}

/** What a beat is called in a sentence: the section's name, or the bars outside every section. */
function sectionNameOf(song: Song, key: string): string {
  const section = song.sections.find((s) => s.id === key);
  return section ? `The ${section.name}` : song.sections.length > 0 ? 'The bars outside parts' : 'The song';
}

/** How a beat of `count` bars plays through its stretch, e.g. "The Verse plays bar 1, then bar 2, and starts over." */
function barsHint(who: string, count: number): string {
  const plays = who === 'The bars outside parts' ? 'play' : 'plays';
  const start = who === 'The bars outside parts' ? 'start' : 'starts';
  return count === 2 ? `${who} ${plays} bar 1, then bar 2, and ${start} over.` : `${who} ${plays} bars 1 to ${count} in turn, then ${start} over.`;
}

/** The beat numbers over the grid's columns, lined up with the steps below (the grid's own gaps). */
function BeatNumbers({ labelW, sizes, first, cellW }: { labelW: number; sizes: number[]; first: number; cellW: number }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', paddingLeft: labelW }} accessible={false} importantForAccessibility="no-hide-descendants">
      {sizes.map((k, b) => (
        <Text key={b} style={{ width: k * cellW + (k - 1) * GAP, marginLeft: b === 0 ? 0 : BEAT_GAP, color: c.inkSoft, fontSize: size.small }}>
          {first + b}
        </Text>
      ))}
    </View>
  );
}

/** "beat 2, and": where a step falls, by the grid's groups, with the usual counting inside a group of four steps. */
function beatName(step: number, starts: number[]): string {
  const g = starts.findIndex((s, i) => step >= s && step < starts[i + 1]);
  const at = step - starts[g];
  const size = starts[g + 1] - starts[g];
  return at === 0 ? `beat ${g + 1}` : size === 4 ? `beat ${g + 1}, ${['', 'e', 'and', 'a'][at]}` : `beat ${g + 1}, step ${at + 1}`;
}

function StepRow({
  labelW,
  sound,
  row,
  rolls,
  rolling,
  onRoll,
  from,
  shown,
  starts,
  cellW,
  cellH,
  color,
  disabled,
  marker,
  onTap,
  onHear,
}: {
  labelW: number;
  sound: DrumSound;
  row: number[];
  /** How many hits each step makes (1 unless it rolls). */
  rolls: number[];
  /** The step whose roll is being chosen, or null. */
  rolling: number | null;
  /** Touch and hold on a hit. */
  onRoll: (step: number) => void;
  from: number;
  shown: number;
  /** Where each group of steps starts, then the bar's length (`stepGroups`). */
  starts: number[];
  cellW: number;
  cellH: number;
  color: string;
  disabled: boolean;
  /** The step the playhead is on, or null. Drawn as an outline down every row. */
  marker: number | null;
  onTap: (step: number) => void;
  /** Plays one hit of the sound, from tapping its name. */
  onHear: () => void;
}) {
  const c = useColors();
  const label = DRUM_SOUND_LABEL[sound];
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Hear ${label}`}
        hitSlop={{ top: 4, bottom: 4 }}
        onPress={() => {
          tap();
          onHear();
        }}
        style={pressDim({ width: labelW, flexDirection: 'row', alignItems: 'center', gap: space.xs, minHeight: cellH })}
      >
        <Icon name="speaker.wave.2.fill" color={c.inkSoft} size={12} fallback="♪" />
        <Text numberOfLines={1} style={{ flexShrink: 1, color: c.inkSoft, fontSize: size.small }}>
          {label}
        </Text>
      </Pressable>
      {Array.from({ length: shown }, (_, i) => {
        const s = from + i;
        const v = row[s];
        return (
          <Pressable
            key={s}
            accessibilityRole="button"
            accessibilityLabel={`${label}, ${beatName(s, starts)}`}
            accessibilityValue={{ text: `${v === 2 ? 'Louder hit' : v === 1 ? 'Hit' : 'Off'}${v > 0 && rolls[s] > 1 ? `, rolled ${rolls[s]} times` : ''}` }}
            accessibilityHint={v > 0 ? 'Touch and hold to roll it' : undefined}
            disabled={disabled}
            onPress={() => {
              tap();
              onTap(s);
            }}
            onLongPress={v > 0 ? () => {
              tap();
              onRoll(s);
            } : undefined}
            style={{
              width: cellW,
              height: cellH,
              marginLeft: i === 0 ? 0 : starts.includes(s) ? BEAT_GAP : GAP,
              borderRadius: cellW > 20 ? radius.xs : 4,
              backgroundColor: v === 2 ? color : v === 1 ? `${color}80` : c.fill,
              borderWidth: s === marker || s === rolling ? stroke.ring : v === 0 && starts.includes(s) ? 1 : 0,
              borderColor: s === marker || s === rolling ? c.ink : c.border,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {v > 0 && rolls[s] > 1 ? <Text style={{ color: c.onColor, fontSize: size.tiny, fontWeight: weight.bold }}>{rolls[s]}</Text> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

/** Switches the grid to one page (two beats): its beats, and a dot for each step with a hit, so the other half's beat shows too. */
function PageButton({ first, last, starts, steps, on, color, onPress }: { first: number; last: number; starts: number[]; steps: DrumBeat['steps']; on: boolean; color: string; onPress: () => void }) {
  const c = useColors();
  const from = starts[first];
  const to = starts[last];
  // `first` and `last` count groups from 0, `last` past the end; the person counts from 1.
  const a = first + 1;
  const b = last;
  const title = a === b ? `Beat ${a}` : b === a + 1 ? `Beats ${a} and ${b}` : `Beats ${a} to ${b}`;
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected: on }}
      accessibilityLabel={title}
      onPress={() => {
        if (!on) tap();
        onPress();
      }}
      style={pressDim({
        flex: 1,
        minHeight: 44,
        borderRadius: radius.sm,
        alignItems: 'center',
        justifyContent: 'center',
        gap: space.xs,
        backgroundColor: on ? c.raised : c.fill,
        borderWidth: 1,
        borderColor: on ? color : 'transparent',
      })}
    >
      <Text style={{ color: on ? c.ink : c.inkSoft, fontSize: size.small, fontWeight: weight.semibold }}>{title}</Text>
      <View style={{ flexDirection: 'row', gap: space.xxs }}>
        {Array.from({ length: to - from }, (_, i) => {
          const s = from + i;
          const hit = DRUM_SOUNDS.some((sound) => (steps[sound]?.[s] ?? 0) > 0);
          return <View key={s} style={{ width: 6, height: 6, borderRadius: radius.xxs, marginLeft: i > 0 && starts.includes(s) ? 3 : 0, backgroundColor: hit ? color : c.border }} />;
        })}
      </View>
    </Pressable>
  );
}
