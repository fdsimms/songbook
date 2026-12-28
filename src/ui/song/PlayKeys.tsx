import React, { useEffect, useRef, useState } from 'react';
import { Text, View, type GestureResponderEvent, type LayoutChangeEvent } from 'react-native';
import { followLetters, letterLabels, NOTE_LETTERS } from '../../core/keysInput';
import { instrumentOf, keysSoundOf, liveInstrumentNotice } from '../../core/instruments';
import { justPlayed } from '../../core/keysCapture';
import { voiceOf } from '../../core/noteTrack';
import { pluginStatus } from '../../core/plugins';
import { SYNTH_VOICE_LABEL } from '../../core/synth';
import { BLACK_DEPTH, DEFAULT_LOW, canShift, touchVelocity, keyAt, keyboardLayout, keysLine, moveFingers, shiftOctave, whiteKeyName, whiteKeysFor } from '../../core/playKeys';
import type { Song, Track } from '../../core/types';
import { keyDown, keyUp, keysHeard } from '../../state/keysSound';
import { deviceName, useInstalledPlugins, usePluginFailure } from '../../state/plugins';
import type { Storage } from '../../state/storage';
import { useKeysInput } from '../../state/useKeysInput';
import { useKeysMix, usePlayKeys } from '../../state/usePlayKeys';
import { playedSurface } from '../../state/useTapToUndo';
import { useRecordKeys, type KeysPlayback, type KeysRecorder } from '../../state/useRecordKeys';
import type { Change } from '../../state/useSong';
import { useTextScale } from '../AppFont';
import { Body, Button, IconButton, SMALL_BUTTON } from '../kit';
import { radius, size, space, tabular, useColors, weight } from '../theme';

/** The room "C-1 to F0" takes, the longest the octave says, so its arrows stay put as it changes. */
const RANGE_W = 64;

/** One line of the text over the keys. */
const LINE_H = 17;

/** The keyboard and what goes with it, for the editor to lay out: the keys, the buttons over them, and a line that says what's going on. */
export interface KeysParts {
  /**
   * Records what's played as notes, in a wide window: with its word where there's room, and a round red button where
   * there isn't. On a phone the transport's own Record does it (`onRecorder`), so there aren't two.
   */
  record: (word: boolean) => React.ReactNode;
  /** The arrows that move the keys an octave, with which are shown ("C3 to F4") between them where there's room. */
  octave: (range: boolean) => React.ReactNode;
  keep: React.ReactNode;
  /** The line over the keys (`keysLine`), under anything that's wrong with the sound. It always takes the room of `lines` lines, so the keys stay put whatever it says. */
  status: (lines: 1 | 2) => React.ReactNode;
  /** Fills the room it's given. */
  keys: React.ReactNode;
}

/**
 * A keyboard a Keys track is played on live (src/core/playKeys.ts lays it out, src/state/keysSound.ts makes
 * the sound): a key sounds while it's held, through the track's effects, and fingers can hold a chord or
 * slide along the keys. As many keys as fit the width, so a phone turned sideways, an iPad or the Mac gets
 * more of them. It's the notes' Play view (NoteEntryPanel.tsx on a phone, NoteEntryTab.tsx in a wide window). Record
 * (the transport's own on a phone) plays the song and writes down what's played as the track's notes
 * (src/state/useRecordKeys.ts), and with Record off, Keep adds what was just played as if it had been on.
 * A computer's letters and a MIDI keyboard play it too, while it's the one on
 * top (src/state/useKeysInput.ts): the letters are printed on the keys they play, under a line in the track's
 * color, and the keys follow them when Z and X move them out of view. A key the song is playing lights up as well.
 */
export function PlayKeys({ song, storage, track, change, playback, color, sounding, onRecorder, children }: {
  song: Song;
  storage: Storage | null;
  track: Track;
  change: Change;
  /** The song's playback, to record along with. */
  playback: KeysPlayback;
  /** The track's color, which a key held down takes. */
  color: string;
  /** The pitches the song is playing now. */
  sounding: readonly number[];
  /** Told how to record on it, and whether it's recording, when the sound can't be changed; null once it's closed. */
  onRecorder: (recorder: KeysRecorder | null) => void;
  children: (parts: KeysParts) => React.ReactElement;
}) {
  const c = useColors();
  const textScale = useTextScale();
  const active = usePlayKeys(song, storage, track.id, keysSoundOf(track), 'always');
  useKeysMix(song, storage, track.id, playback.playing);
  const instead = useInstead(track);
  const rec = useRecordKeys(playback, track.id, change);
  const input = useKeysInput(active, rec);
  const { recording } = rec;
  const latest = useRef(rec);
  latest.current = rec;
  useEffect(() => {
    onRecorder({ trackId: track.id, recording, start: () => latest.current.start(), stop: () => latest.current.stop() });
    return () => onRecorder(null);
    // Only the recording starting or stopping matters, not the callback.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recording]);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [low, setLow] = useState(DEFAULT_LOW);
  const whites = whiteKeysFor(box.w);
  const layout = keyboardLayout(box.w, low);
  const [touched, setHeld] = useState<ReadonlySet<number>>(new Set());
  const held = new Set([...touched, ...input.held, ...sounding]);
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

  const octave = (range: boolean) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', borderRadius: radius.pill, backgroundColor: c.fill }}>
      <IconButton icon="chevron.left" label="Show the octave below" color={c.ink} diameter={SMALL_BUTTON} disabled={!canShift(layout.low, -1, whites)} fallback="‹" onPress={() => move(-1)} />
      {range ? <Text numberOfLines={1} style={{ minWidth: RANGE_W * textScale, textAlign: 'center', color: c.ink, fontSize: size.small, fontWeight: weight.semibold, ...tabular }}>{`${whiteKeyName(layout.low)} to ${whiteKeyName(layout.high)}`}</Text> : null}
      <IconButton icon="chevron.right" label="Show the octave above" color={c.ink} diameter={SMALL_BUTTON} disabled={!canShift(layout.low, 1, whites)} fallback="›" onPress={() => move(1)} />
    </View>
  );
  const recordLabel = recording ? 'Stop recording' : 'Record what you play as notes';
  const recordOff = !recording && !playback.available;
  const onRecord = recording ? rec.stop : rec.start;
  const record = (word: boolean) =>
    word ? (
      // It says what it stops, since the song's own Play reads Pause meanwhile.
      <Button title={recording ? 'Stop recording' : 'Record'} icon={recording ? 'stop.fill' : 'record.circle.fill'} kind="record" small accessibilityLabel={recordLabel} disabled={recordOff} onPress={onRecord} />
    ) : (
      <IconButton icon={recording ? 'stop.fill' : 'record.circle.fill'} label={recordLabel} color={recording ? c.onRecord : c.record} background={recording ? c.record : c.fill} diameter={36} disabled={recordOff} onPress={onRecord} fallback={recording ? '■' : '●'} />
    );
  // Keep: the last run played with Record off, added as if Record had been on (src/core/keysCapture.ts).
  const keepLabel = `Keep ${rec.keepable === 0 ? 'what you just played' : justPlayed(rec.keepable)}`;
  const keep = <Button title="Keep" small accessibilityLabel={keepLabel} disabled={recording || rec.keepable === 0} onPress={rec.keep} />;

  const line = keysLine({ recording, told: rec.told, keepable: rec.keepable, midi: input.midi, letters: !!letters });
  const status = (lines: 1 | 2) => (
    <View style={{ gap: space.xs }}>
      {keysHeard() ? null : <Body soft style={{ fontSize: size.small }}>Keys can't be heard on this device.</Body>}
      {instead ? <Body soft style={{ fontSize: size.small }}>{instead}</Body> : null}
      <View style={{ height: Math.ceil(lines * LINE_H * textScale), justifyContent: 'center' }}>
        <Text numberOfLines={lines} adjustsFontSizeToFit minimumFontScale={0.75} style={{ fontSize: size.caption, lineHeight: LINE_H, color: { recording: c.record, said: c.ink, hint: c.inkSoft }[line.tone] }}>{line.text}</Text>
      </View>
    </View>
  );

  const keys = (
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
      style={{ flex: 1, minHeight: 80, overflow: 'hidden', backgroundColor: c.keyBlack }}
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
                  // A sliver of the dark behind shows between two white keys.
                  left: k.black ? k.x : k.x + 0.5,
                  width: k.black ? k.w : k.w - 1,
                  top: 0,
                  height: k.black ? `${BLACK_DEPTH * 100}%` : '100%',
                  backgroundColor: down ? color : k.black ? c.keyBlack : c.keyWhite,
                  borderBottomLeftRadius: k.black ? radius.xs : radius.sm,
                  borderBottomRightRadius: k.black ? radius.xs : radius.sm,
                  zIndex: k.black ? 1 : 0,
                  alignItems: 'center',
                  justifyContent: 'flex-end',
                  paddingBottom: space.sm,
                }}
              >
                {letter ? <Text selectable={false} style={{ color: down ? c.onTrack : k.black ? c.keyWhite : c.keyLabel, fontSize: size.tiny, fontWeight: weight.bold, marginBottom: space.xxs }}>{letter}</Text> : null}
                {k.label ? <Text selectable={false} style={{ color: down ? c.onTrack : c.keyBlack, fontSize: size.tiny, fontWeight: weight.semibold }}>{k.label}</Text> : null}
              </View>
            );
          })
        : null}
      {reach ? <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: reach.x, width: reach.w, height: 3, backgroundColor: color, zIndex: 2 }} /> : null}
    </View>
  );
  return children({ record, octave, keep, status, keys });
}

/** Says which of Tinpan's sounds the keys play while the track's instrument can't be opened here; null when they play what it's on. */
function useInstead(track: Track): string | null {
  const instrument = instrumentOf(track);
  const installed = useInstalledPlugins(!!instrument);
  const failure = usePluginFailure(track.id, instrument?.id ?? '');
  return instrument ? liveInstrumentNotice(instrument, pluginStatus(instrument, installed, failure, false), SYNTH_VOICE_LABEL[voiceOf(track)], deviceName()) : null;
}
