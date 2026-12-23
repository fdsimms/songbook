import React, { useEffect, useRef, useState } from 'react';
import { Text, View, useWindowDimensions, type GestureResponderEvent, type LayoutChangeEvent } from 'react-native';
import { followLetters, letterLabels, NOTE_LETTERS } from '../../core/keysInput';
import { instrumentOf, keysSoundOf, liveInstrumentNotice } from '../../core/instruments';
import { voiceOf } from '../../core/noteTrack';
import { pluginStatus } from '../../core/plugins';
import { SYNTH_VOICE_LABEL } from '../../core/synth';
import { LANDSCAPE_BELOW } from '../../core/layout';
import { BLACK_DEPTH, DEFAULT_LOW, canShift, touchVelocity, keyAt, keyboardLayout, moveFingers, shiftOctave, whiteKeysFor } from '../../core/playKeys';
import type { Song, Track } from '../../core/types';
import { keyDown, keyUp, keysHeard } from '../../state/keysSound';
import { deviceName, useInstalledPlugins, usePluginFailure } from '../../state/plugins';
import type { Storage } from '../../state/storage';
import { useKeysInput } from '../../state/useKeysInput';
import { usePlayKeys } from '../../state/usePlayKeys';
import { playedSurface } from '../../state/useTapToUndo';
import { useRecordKeys, type KeysPlayback } from '../../state/useRecordKeys';
import type { Change } from '../../state/useSong';
import { Body, Button, IconButton, Label } from '../kit';
import { radius, size, space, useColors, weight } from '../theme';
import { TrackSoundButton } from './TrackSound';

/**
 * A keyboard a Keys track is played on live (src/core/playKeys.ts lays it out, src/state/keysSound.ts makes
 * the sound): a key sounds while it's held, through the track's effects, and fingers can hold a chord or
 * slide along the keys. As many keys as fit the width, so a phone turned sideways, an iPad or the Mac gets
 * more of them. Shown in the note editor's Play view (NoteEntry.tsx) and under the Tracks tab
 * (LayersPane.tsx). Record plays the song and writes down what's played as the track's notes
 * (src/state/useRecordKeys.ts), and with Record off, Keep adds what was just played as if it had been on.
 * A computer's letters and a MIDI keyboard play it too, while it's the one on
 * top (src/state/useKeysInput.ts): the letters are printed on the keys they play, under a line in the song's
 * color, and the keys follow them when Z and X move them out of view.
 */
export function PlayKeys({
  song,
  storage,
  track,
  change,
  title,
  onClose,
  height,
  hint,
  playback,
  frame,
}: {
  song: Song;
  storage: Storage | null;
  track: Track;
  change: Change;
  /** A name over the keys, beside their buttons (the Tracks tab's); none in the note editor, whose header names the track. */
  title?: string;
  /** Hides the keyboard (the Tracks tab's); none in the note editor. */
  onClose?: () => void;
  /** The keys' height in points; without it they fill the height they're given. */
  height?: number;
  /** Says how to play under the keys, where there's room (not in a short window). */
  hint?: boolean;
  /** The song's playback, to record along with; none where the song can't be played from here. */
  playback: KeysPlayback | null;
  /**
   * Lays out the keyboard inside the screen that has a bar under it, and hands that bar the Record button (the
   * note editor's Play view). Null in a short window, where Record stays beside the keys so they keep the height.
   */
  frame?: (keys: React.ReactElement, record: React.ReactNode) => React.ReactElement;
}) {
  const c = useColors();
  const win = useWindowDimensions();
  // A phone turned sideways: the buttons go beside the keys, so the keys keep the height.
  const short = shortWindow(win);
  const active = usePlayKeys(song, storage, track.id, keysSoundOf(track));
  const instead = useInstead(track);
  const rec = useRecordKeys(playback, track.id, change);
  const input = useKeysInput(active, rec);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [low, setLow] = useState(DEFAULT_LOW);
  const whites = whiteKeysFor(box.w);
  const layout = keyboardLayout(box.w, low);
  const [touched, setHeld] = useState<ReadonlySet<number>>(new Set());
  const held = new Set([...touched, ...input.held]);
  const letters = active && input.typing ? letterLabels(input.base) : null;
  // The letters' line over the white keys they reach, as far as they're in view.
  const lettered = letters ? layout.keys.filter((k) => !k.black && k.pitch >= input.base && k.pitch < input.base + NOTE_LETTERS.length) : [];
  const reach = lettered.length > 0 ? { x: lettered[0].x, w: lettered[lettered.length - 1].x + lettered[lettered.length - 1].w - lettered[0].x } : null;
  const fingers = useRef<ReadonlyMap<string, number>>(new Map());
  // Where the keyboard's top left is on the page, taken from the first finger down: a touch's own
  // `locationX` is measured from whatever it's over, which drifts as it slides, so every finger is read
  // from its page position instead.
  const origin = useRef<{ x: number; y: number } | null>(null);
  // The layout and size a touch is read against, as they are when it lands, without waiting for a render.
  const now = useRef({ layout, h: box.h });
  now.current = { layout, h: box.h };

  // Z and X moving the letters out of view take the keys with them.
  useEffect(() => {
    if (letters && box.w > 0) setLow((l) => followLetters(l, whites, input.base));
  }, [input.base, whites, !!letters]);

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height: h } = e.nativeEvent.layout;
    if (width !== box.w || h !== box.h) setBox({ w: width, h });
  };

  const touch = (e: GestureResponderEvent, ending: boolean) => {
    const n = e.nativeEvent;
    // A mouse in the web preview reports no touches, only where it is.
    const list = n.touches && n.touches.length > 0 ? n.touches : ending ? [] : [n];
    const { layout: l, h } = now.current;
    if (!origin.current && list.length > 0) origin.current = { x: list[0].pageX - list[0].locationX, y: list[0].pageY - list[0].locationY };
    const o = origin.current ?? { x: 0, y: 0 };
    // Where along its key each finger is, so a key that starts sounds as loud as that spot plays it.
    const along = new Map<number, number>();
    const next = moveFingers(
      fingers.current,
      list.map((t) => {
        const x = t.pageX - o.x;
        const y = t.pageY - o.y;
        const pitch = y < 0 || y > h ? null : keyAt(l, x, y, h);
        if (pitch !== null) along.set(pitch, y);
        return { id: String(t.identifier ?? 'mouse'), pitch };
      }),
    );
    for (const p of next.off) {
      keyUp(p);
      rec.up(p, null);
    }
    for (const p of next.on) {
      const velocity = touchVelocity(along.get(p) ?? h, h, l.keys.find((k) => k.pitch === p)?.black ?? false);
      keyDown(p, velocity);
      rec.down(p, velocity, null);
    }
    fingers.current = next.fingers;
    if (next.fingers.size === 0) origin.current = null;
    if (next.on.length > 0 || next.off.length > 0) setHeld(new Set(next.fingers.values()));
  };
  const lift = () => {
    for (const p of new Set(fingers.current.values())) {
      keyUp(p);
      rec.up(p, null);
    }
    fingers.current = new Map();
    origin.current = null;
    setHeld(new Set());
  };

  const move = (by: -1 | 1) => {
    lift();
    setLow(shiftOctave(layout.low, by, whites));
    // The letters go with the keys, so they stay on the same ones.
    input.shift(by);
  };

  const lower = <Button title="Lower" small disabled={!canShift(layout.low, -1, whites)} onPress={() => move(-1)} accessibilityLabel="Show the octave below" />;
  const higher = <Button title="Higher" small disabled={!canShift(layout.low, 1, whites)} onPress={() => move(1)} accessibilityLabel="Show the octave above" />;
  const sound = <TrackSoundButton song={song} storage={storage} track={track} change={change} disabled={rec.recording} />;
  const hide = onClose && !rec.recording ? <Button title="Hide" icon="xmark" kind="ghost" small accessibilityLabel="Hide the keyboard" onPress={onClose} /> : null;
  const recordLabel = rec.recording ? 'Stop recording' : 'Record what you play as notes';
  const onRecord = rec.recording ? rec.stop : rec.start;
  const recordOff = !rec.recording && !playback?.available;
  // A round button beside the keys in a short window; otherwise red with its word, big where a bar takes it (`frame`).
  const barred = !!frame && !short;
  const record = playback ? (
    short ? (
      <IconButton icon={rec.recording ? 'stop.fill' : 'record.circle.fill'} label={recordLabel} color={rec.recording ? c.onAccent : c.record} background={rec.recording ? c.record : c.fill} diameter={34} disabled={recordOff} onPress={onRecord} fallback={rec.recording ? '■' : '●'} />
    ) : (
      // The bar's says what it stops, since Play beside it reads Stop while the song plays.
      <Button title={!rec.recording ? 'Record' : barred ? 'Stop recording' : 'Stop'} icon={rec.recording ? 'stop.fill' : 'record.circle.fill'} kind="record" small={!barred} style={barred ? { minHeight: 52 } : undefined} accessibilityLabel={recordLabel} disabled={recordOff} onPress={onRecord} />
    )
  ) : null;
  // Keep: the last run played with Record off, added as if Record had been on (src/core/keysCapture.ts).
  const keepLabel = rec.keepable === 0 ? 'Keep what you just played' : rec.keepable === 1 ? 'Keep the note you just played' : `Keep the ${rec.keepable} notes you just played`;
  const keepOff = rec.keepable === 0;
  const keep = rec.recording ? null : short ? (
    <IconButton icon="square.and.arrow.down" label={keepLabel} color={c.ink} background={c.fill} diameter={34} disabled={keepOff} onPress={rec.keep} fallback="↓" />
  ) : (
    <Button title="Keep" icon="square.and.arrow.down" small accessibilityLabel={keepLabel} disabled={keepOff} onPress={rec.keep} />
  );
  // Beside the keys, two rows of two and no name, so they take no more height than the keys.
  const controls = short ? (
    <View style={{ gap: space.sm, justifyContent: 'center' }}>
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        {record}
        {keep}
        {lower}
        {higher}
      </View>
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        {sound}
        {hide}
      </View>
    </View>
  ) : (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm }}>
      {title ? <Label style={{ flexGrow: 1 }}>{title}</Label> : null}
      {barred ? null : record}
      {keep}
      {lower}
      {higher}
      {sound}
      {hide}
    </View>
  );
  const notes = (
    <>
      {keysHeard() ? null : <Body soft style={{ fontSize: size.small }}>Keys can't be heard on this device.</Body>}
      {instead ? <Body soft style={{ fontSize: size.small }}>{instead}</Body> : null}
      {rec.recording ? <Body style={{ fontSize: size.small, color: c.record }}>Recording. What you play is added to the track's notes when you stop.</Body> : null}
      {rec.recording || rec.keepable > 0 || !rec.told ? null : <Body soft style={{ fontSize: size.small }}>{rec.told}</Body>}
    </>
  );
  // Over the keys: the MIDI keyboard playing them, and how the letters play them where there's room.
  const playedFrom = (
    <>
      {input.midi ? <Body style={{ fontSize: size.small, fontWeight: weight.semibold }}>{input.midi}</Body> : null}
      {letters && !short ? <Body soft style={{ fontSize: size.small }}>Your keyboard's letters play the keys. Z and X change the octave.</Body> : null}
      {short ? null : <Body soft style={{ fontSize: size.small }}>Touch nearer the bottom of a key to play it louder.</Body>}
    </>
  );

  const keys = (
    <View style={{ gap: space.sm, flex: height === undefined ? 1 : undefined }}>
      {short ? null : controls}
      {notes}
      <View style={{ flexDirection: 'row', gap: space.sm, flex: height === undefined ? 1 : undefined }}>
      {short ? controls : null}
      <View style={{ flex: 1, gap: space.xs }}>
      {playedFrom}
      <View
        onLayout={onLayout}
        accessibilityLabel="Keyboard"
        {...playedSurface}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderTerminationRequest={() => false}
        onResponderGrant={(e) => touch(e, false)}
        onResponderStart={(e) => touch(e, false)}
        onResponderMove={(e) => touch(e, false)}
        onResponderEnd={(e) => touch(e, true)}
        onResponderRelease={lift}
        onResponderTerminate={lift}
        style={{ height, flex: height === undefined ? 1 : undefined, minHeight: 100, borderRadius: radius.sm, overflow: 'hidden', borderWidth: 1, borderColor: c.border, backgroundColor: c.keyWhite }}
      >
        {box.w > 0
          ? layout.keys.map((k) => {
              const down = held.has(k.pitch);
              const letter = letters?.get(k.pitch);
              return (
                <View
                  key={k.pitch}
                  pointerEvents="none"
                  style={{
                    position: 'absolute',
                    left: k.x,
                    width: k.w,
                    top: 0,
                    height: k.black ? `${BLACK_DEPTH * 100}%` : '100%',
                    backgroundColor: down ? c.accent : k.black ? c.keyBlack : c.keyWhite,
                    borderRightWidth: k.black ? 0 : 1,
                    borderRightColor: c.border,
                    borderBottomLeftRadius: k.black ? 5 : 0,
                    borderBottomRightRadius: k.black ? 5 : 0,
                    zIndex: k.black ? 1 : 0,
                    alignItems: 'center',
                    justifyContent: 'flex-end',
                    paddingBottom: space.sm,
                  }}
                >
                  {letter ? (
                    <Text selectable={false} style={{ color: down ? c.onAccent : k.black ? c.keyWhite : c.ink, opacity: down ? 1 : 0.8, fontSize: size.tiny, fontWeight: weight.bold, marginBottom: k.label ? 2 : 0 }}>
                      {letter}
                    </Text>
                  ) : null}
                  {k.label ? <Text selectable={false} style={{ color: down ? c.onAccent : c.keyLabel, fontSize: size.tiny, fontWeight: weight.semibold }}>{k.label}</Text> : null}
                  {/* The C labels' row kept on every lettered white key, so the letters line up. */}
                  {letter && !k.black && !k.label ? <Text selectable={false} style={{ fontSize: size.tiny, opacity: 0 }}>C</Text> : null}
                </View>
              );
            })
          : null}
        {reach ? <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: reach.x, width: reach.w, height: 3, backgroundColor: c.accent, zIndex: 2 }} /> : null}
      </View>
      </View>
      </View>
      {hint && !short ? <Body soft style={{ fontSize: size.small }}>Touch a key to hear it. Hold it to hold the note.</Body> : null}
    </View>
  );
  return frame ? frame(keys, barred ? record : null) : keys;
}

/** Says which of Tinpan's sounds the keys play while the track's instrument can't be opened here; null when they play what it's on. */
function useInstead(track: Track): string | null {
  const instrument = instrumentOf(track);
  const installed = useInstalledPlugins(!!instrument);
  const failure = usePluginFailure(track.id, instrument?.id ?? '');
  return instrument ? liveInstrumentNotice(instrument, pluginStatus(instrument, installed, failure, false), SYNTH_VOICE_LABEL[voiceOf(track)], deviceName()) : null;
}

/** A phone turned sideways (src/core/layout.ts `LANDSCAPE_BELOW`), where height is what's short. */
function shortWindow(win: { width: number; height: number }): boolean {
  return win.width > win.height && win.height < LANDSCAPE_BELOW;
}

/**
 * The keyboard under the Tracks tab, in place of a Keys track's panel (below it, in a roomy window's inspector), so the lanes stay in view above it
 * while playing along. Its keys take a third of the window's height, within reason, so a phone turned
 * sideways keeps room for the lanes. It runs the whole width, under the timeline and its panel or inspector,
 * so every window gets as many keys as it has room for.
 */
export function KeysPanel({ song, storage, track, change, onClose, playback }: { song: Song; storage: Storage | null; track: Track; change: Change; onClose: () => void; playback: KeysPlayback | null }) {
  const c = useColors();
  const win = useWindowDimensions();
  const height = shortWindow(win) ? 100 : Math.round(Math.min(260, Math.max(120, win.height * 0.28)));
  return (
    <View style={{ paddingHorizontal: space.md, paddingVertical: space.sm, backgroundColor: c.surface, borderTopWidth: 1, borderTopColor: c.border }}>
      <PlayKeys song={song} storage={storage} track={track} change={change} title={track.name} onClose={onClose} height={height} playback={playback} />
    </View>
  );
}
