import React, { useMemo, useRef, useState } from 'react';
import { PanResponder, Text, View } from 'react-native';
import { effectsOf } from '../../core/effects';
import { lineIsOn } from '../../core/lines';
import { PAD_EFFECT_NAME, PAD_PAIRS, amountOf, padBase, padNeeds, padValue, thinned, withAmount, withPadLinesOff, withPadNeedsOn, writeSpan } from '../../core/padLines';
import type { editTrack } from '../../core/song';
import type { LinePoint, Track } from '../../core/types';
import { PanelSheet } from '../FloatingPanel';
import { Body, Button, Segmented } from '../kit';
import { radius, size, space, stroke, useColors, useRoomy } from '../theme';
import { Fold, SubLabel } from './EffectParts';
import { BigTitle, HeaderButton } from '../ScreenHeader';
import { useScrollHold } from './ScrollHold';

type Edit = (changes: Parameters<typeof editTrack>[2]) => void;

/** The pad's height, and how often a drag is written to the song (ms): each write is heard at once, and the run is one undo step. */
const PAD_H = 220;
const WRITE_EVERY = 80;

type Release = 'return' | 'hold';
const RELEASES: { value: Release; label: string }[] = [
  { value: 'return', label: 'Goes back' },
  { value: 'hold', label: 'Stays' },
];

/** What a touch has done so far: the lines it started from, the effects as they were, and the points it has written. */
interface Touch {
  startX: number;
  startY: number;
  samples: { at: number; x: number; y: number }[];
  lastWrite: number;
  orig: ReturnType<typeof effectsOf>;
  baseX: LinePoint[];
  baseY: LinePoint[];
}

/**
 * The Perform section of a track's panel: a pad where one finger sets two effects at once (the pair is picked
 * above it). With Record on and the song playing, a drag is written into both effects' lines
 * (src/core/padLines.ts `writeSpan`); with Record off it only sets the effects while the finger is down and,
 * when it lifts, leaves them there or puts them back. What the pad writes is the effects' lines, so it is
 * heard, seen in Change over the song and undone like any other edit.
 */
export function PerformFold({ track, playing, position, edit, disabled }: { track: Track; playing: boolean; position: number; edit: Edit; disabled: boolean }) {
  const roomy = useRoomy();
  const [open, setOpen] = useState(false);
  const [floating, setFloating] = useState(false);
  const [pairId, setPairId] = useState(PAD_PAIRS[0].id);
  const pair = PAD_PAIRS.find((p) => p.id === pairId) ?? PAD_PAIRS[0];
  const pad = <PerformPad track={track} playing={playing} position={position} edit={edit} disabled={disabled} pairId={pairId} onPair={setPairId} />;
  // A roomy window plays the pad in a panel beside the timeline, so the lanes can be watched while it is played.
  if (roomy) {
    return (
      <Fold title="Perform" summary={pair.name} open={open} onOpen={setOpen}>
        <Button title={floating ? 'Close pad' : 'Open pad'} kind="secondary" onPress={() => setFloating(!floating)} />
        <PanelSheet
          id="performPad"
          open={floating}
          onClose={() => setFloating(false)}
          size={{ width: 360, height: 560 }}
          header={
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
              <View style={{ flex: 1, gap: space.xs }}>
                <BigTitle>Perform</BigTitle>
                <Body soft>{track.name}</Body>
              </View>
              <HeaderButton icon="checkmark" label="Done" onPress={() => setFloating(false)} fallback="✓" />
            </View>
          }
        >
          {pad}
        </PanelSheet>
      </Fold>
    );
  }
  return (
    <Fold title="Perform" summary={pair.name} open={open} onOpen={setOpen}>
      {pad}
    </Fold>
  );
}

function PerformPad({ track, playing, position, edit, disabled, pairId, onPair }: { track: Track; playing: boolean; position: number; edit: Edit; disabled: boolean; pairId: string; onPair: (id: string) => void }) {
  const c = useColors();
  const holdDown = useScrollHold('down');
  const holdAcross = useScrollHold('across');
  const pair = PAD_PAIRS.find((p) => p.id === pairId) ?? PAD_PAIRS[0];
  const [armed, setArmed] = useState(false);
  const [release, setRelease] = useState<Release>('return');
  const [dot, setDot] = useState<{ x: number; y: number; down: boolean } | null>(null);
  const [w, setW] = useState(1);
  const latest = useRef({ track, position, edit, pair, armed, playing, release, w, disabled });
  latest.current = { track, position, edit, pair, armed, playing, release, w, disabled };
  const touch = useRef<Touch | null>(null);

  const needs = padNeeds(track, pair);
  const ready = needs.length === 0;
  const recording = armed && playing;
  const followsLine = !armed && ready && (lineIsOn(track, pair.x) || lineIsOn(track, pair.y));

  const responder = useMemo(() => {
    const hold = (held: boolean) => {
      holdDown(held);
      holdAcross(held);
    };
    const at = (e: { nativeEvent: { locationX: number; locationY: number } }, g?: { dx: number; dy: number }) => {
      const t = touch.current;
      const l = latest.current;
      const x = (t ? t.startX + (g?.dx ?? 0) : e.nativeEvent.locationX) / l.w;
      const y = 1 - (t ? t.startY + (g?.dy ?? 0) : e.nativeEvent.locationY) / PAD_H;
      return { x: padValue(x), y: padValue(y) };
    };
    // Writes what the finger has done so far: into the lines while recording, or onto the effects themselves.
    const write = (mode: Release | 'live', x: number, y: number) => {
      const t = touch.current;
      const l = latest.current;
      if (!t) return;
      if (l.armed && t.samples.length > 0) {
        const lineMode = mode === 'live' ? 'hold' : mode;
        const xs = writeSpan(t.baseX, thinned(t.samples.map((s) => ({ at: s.at, value: s.x }))), lineMode);
        const ys = writeSpan(t.baseY, thinned(t.samples.map((s) => ({ at: s.at, value: s.y }))), lineMode);
        l.edit({ effectLines: { ...l.track.effectLines, [l.pair.x]: { on: true, points: xs }, [l.pair.y]: { on: true, points: ys } } });
        return;
      }
      if (!l.armed) l.edit({ effects: withAmount(withAmount(effectsOf(l.track), l.pair.x, x), l.pair.y, y) });
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => !latest.current.disabled && padNeeds(latest.current.track, latest.current.pair).length === 0 && (!latest.current.armed || latest.current.playing),
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        hold(true);
        const l = latest.current;
        touch.current = {
          startX: e.nativeEvent.locationX,
          startY: e.nativeEvent.locationY,
          samples: [],
          lastWrite: 0,
          orig: effectsOf(l.track),
          baseX: padBase(l.track, l.pair.x).points,
          baseY: padBase(l.track, l.pair.y).points,
        };
        const p = at(e);
        setDot({ ...p, down: true });
        if (l.armed) touch.current.samples.push({ at: l.position, ...p });
        touch.current.lastWrite = Date.now();
        write('live', p.x, p.y);
      },
      onPanResponderMove: (e, g) => {
        const t = touch.current;
        if (!t) return;
        const p = at(e, g);
        setDot({ ...p, down: true });
        if (latest.current.armed) t.samples.push({ at: latest.current.position, ...p });
        const now = Date.now();
        if (now - t.lastWrite < WRITE_EVERY) return;
        t.lastWrite = now;
        write('live', p.x, p.y);
      },
      onPanResponderRelease: (e, g) => {
        hold(false);
        const t = touch.current;
        const l = latest.current;
        const p = at(e, g);
        if (t && l.armed && t.samples.length > 0) t.samples.push({ at: l.position, ...p });
        write(l.release, p.x, p.y);
        // Off Record the effects were set live: back to what they were, unless it stays.
        if (t && !l.armed && l.release === 'return') l.edit({ effects: t.orig });
        touch.current = null;
        setDot(null);
      },
      onPanResponderTerminate: () => {
        hold(false);
        const t = touch.current;
        const l = latest.current;
        if (t && !l.armed) l.edit({ effects: t.orig });
        touch.current = null;
        setDot(null);
      },
    });
  }, [holdDown, holdAcross]);

  const rest = { x: amountOf(effectsOf(track), pair.x), y: amountOf(effectsOf(track), pair.y) };
  const shown = dot ?? rest;
  const needText = needs.map((k) => PAD_EFFECT_NAME[k] ?? k).join(' and ');
  return (
    <View style={{ gap: space.md }}>
      <View style={{ gap: space.xs }}>
        <SubLabel>Left and right (up and down is reverb)</SubLabel>
        <Segmented options={PAD_PAIRS.map((p) => ({ value: p.id, label: p.short }))} value={pair.id} onChange={onPair} />
      </View>
      {ready ? (
        <>
          <View
            accessible
            accessibilityRole="adjustable"
            accessibilityLabel={`${pair.name} pad`}
            accessibilityHint="Drag to set both effects. Left and right sets the first, up and down the second."
            onLayout={(e) => setW(Math.max(1, e.nativeEvent.layout.width))}
            style={{ height: PAD_H, borderRadius: radius.md, backgroundColor: c.fill, overflow: 'hidden', opacity: recording || !armed ? 1 : 0.5 }}
            {...responder.panHandlers}
          >
            <View pointerEvents="none" style={{ position: 'absolute', left: '50%', top: 0, bottom: 0, width: 1, backgroundColor: c.border }} />
            <View pointerEvents="none" style={{ position: 'absolute', top: '50%', left: 0, right: 0, height: 1, backgroundColor: c.border }} />
            <Text pointerEvents="none" style={{ position: 'absolute', left: space.sm, bottom: space.xs, color: c.inkSoft, fontSize: size.tiny }}>{pair.xLow}</Text>
            <Text pointerEvents="none" style={{ position: 'absolute', right: space.sm, bottom: space.xs, color: c.inkSoft, fontSize: size.tiny }}>{pair.xHigh}</Text>
            <Text pointerEvents="none" style={{ position: 'absolute', left: space.sm, top: space.xs, color: c.inkSoft, fontSize: size.tiny }}>{pair.yHigh}</Text>
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                left: shown.x * w - 22,
                top: (1 - shown.y) * PAD_H - 22,
                width: 44,
                height: 44,
                borderRadius: radius.pill,
                borderWidth: stroke.ring,
                borderColor: c.accent,
                backgroundColor: dot?.down ? c.accentSoft : 'transparent',
              }}
            />
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
            <Button title="Record" icon={armed ? 'record.circle.fill' : 'record.circle'} kind={armed ? 'primary' : 'secondary'} onPress={() => setArmed(!armed)} />
            <View style={{ flex: 1 }} />
          </View>
          <View style={{ gap: space.xs }}>
            <SubLabel>When you lift your finger</SubLabel>
            <Segmented options={RELEASES} value={release} onChange={setRelease} />
          </View>
          {armed && !playing ? <Body soft>Press Play to record. The pad writes both lines while the song plays.</Body> : null}
          {followsLine ? (
            <View style={{ gap: space.sm, alignItems: 'flex-start' }}>
              <Body soft>That effect follows its line, so the pad can't be heard. Turn on Record to write to the line, or turn the line off.</Body>
              <Button title="Turn off the line" kind="secondary" disabled={disabled} onPress={() => edit(withPadLinesOff(track, pair))} />
            </View>
          ) : null}
          {armed && playing ? <Body soft>Recording. A drag is written into both lines and can be undone as one step.</Body> : null}
        </>
      ) : (
        track.reference ? (
          <Body soft>A reference track has no effects to play here.</Body>
        ) : (
          <View style={{ gap: space.sm, alignItems: 'flex-start' }}>
            <Body soft>{`${needText} ${needs.length > 1 ? 'are' : 'is'} off on this track.`}</Body>
            <Button title={`Turn on ${needText}`} kind="secondary" disabled={disabled} onPress={() => edit({ effects: withPadNeedsOn(effectsOf(track), needs) })} />
          </View>
        )
      )}
    </View>
  );
}
