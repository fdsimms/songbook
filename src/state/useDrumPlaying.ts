import { useEffect, useMemo, useRef, useState } from 'react';
import { barSeconds, editBeat, stepsPerBar } from '../core/drums';
import { clampVelocity, loudnessVelocity, noteOf, rowGain, soundLabel, soundOfNote, velocityLoudness } from '../core/drumRows';
import { rowsShown } from '../core/drumTracks';
import { padTarget, tapOnBeat } from '../core/drumTap';
import { failureText } from '../core/failure';
import { instrumentKey, keysSoundOf } from '../core/instruments';
import { midiMessage } from '../core/keysInput';
import type { DrumSound, Song, Track } from '../core/types';
import { playRow, useDrumHits } from './drumAudio';
import { keyDown, keyUp } from './keysSound';
import { listenMidi, useMidiSources } from './midiKeys';
import { usePluginFailure } from './plugins';
import type { Storage } from './storage';
import { keysReady, useInstrumentOpening, usePlayKeys } from './usePlayKeys';
import type { Transport } from './useTransport';
import type { Change } from './useSong';

/**
 * Playing a Drums track by hand while its card is open: from the pads, a row's name, and a MIDI pad or keyboard.
 * The beats' own sound is what's heard, another app's drums held open on the live keys (usePlayKeys.ts) or
 * Tinpan's kit (drumAudio.ts), and while its take is being recorded (`transport.drumTake`) each hit goes in the beat too, on the step nearest
 * what's heard then, as hard as it was hit. The engine plays a MIDI pad on the app's drums by itself, before
 * JavaScript hears of it; on Tinpan's kit it's played from here.
 */
export interface DrumPlaying {
  /** Plays a row once, as loud as the row plays, over whatever is playing. Nothing into a recording, where the microphone would take it in. */
  hear(sound: DrumSound, velocity: number): void;
  /** Plays one note of the app's drums, for choosing a row's. */
  hearNote(note: number): void;
  /** `hear`, and the hit in the beat while a take is recorded. */
  play(sound: DrumSound, velocity: number): void;
  /** The row last played, for a moment, to light its pad. */
  lit: DrumSound | null;
  /** Whether the app's drums are what's heard; false on Tinpan's kit, and while they can't be used here. */
  onApp: boolean;
  opening: boolean;
  /** The MIDI pads and keyboards plugged in. */
  midi: string[];
  /** Waits for the next note from a MIDI pad for this row, in place of playing it; null stops waiting. */
  learn(sound: DrumSound | null): void;
  learning: DrumSound | null;
  failed: string | null;
}

/** How long a note is held on the app's drums: past the start of any drum, and short enough for a synth's note to stop. */
const HOLD_MS = 180;
const LIT_MS = 120;

export function useDrumPlaying({ song, storage, track, change, transport, onLearn }: { song: Song; storage: Storage | null; track: Track; change: Change; transport: Transport; onLearn: (sound: DrumSound, note: number) => void }): DrumPlaying {
  // Tinpan's kit is held ready whichever is picked, for the 808 and for an app that isn't on this device.
  useDrumHits();
  const sound = keysSoundOf(track);
  const active = usePlayKeys(song, storage, track.id, sound, 'asMixed');
  const instrument = sound.instrument;
  const failure = usePluginFailure(track.id, instrument?.id ?? '');
  const opening = useInstrumentOpening();
  const [onApp, setOnApp] = useState(false);
  const [lit, setLit] = useState<DrumSound | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [learning, setLearning] = useState<DrumSound | null>(null);
  const midi = useMidiSources(active);
  const key = instrument ? `${instrument.id}|${instrumentKey(instrument)}` : '';

  // After `usePlayKeys`, whose own effect has asked for the instrument by the time this waits for it.
  useEffect(() => {
    let live = true;
    if (!key || !active) {
      setOnApp(false);
      return;
    }
    void keysReady().then((ready) => live && setOnApp(ready));
    return () => {
      live = false;
    };
  }, [key, active, failure]);

  // Read when a pad is hit, not when it was drawn: the song can change between renders.
  const latest = useRef({ song, storage, track, transport, onApp, opening: false, learning, change, onLearn });
  latest.current = { song, storage, track, transport, onApp, opening: opening && !!instrument, learning, change, onLearn };
  const held = useRef(new Map<number, ReturnType<typeof setTimeout>>());
  const unlight = useRef<ReturnType<typeof setTimeout> | null>(null);

  const acts = useMemo(() => {
    const strike = (note: number, velocity: number) => {
      const was = held.current.get(note);
      if (was) {
        clearTimeout(was);
        keyUp(note);
      }
      keyDown(note, velocity);
      held.current.set(
        note,
        setTimeout(() => {
          held.current.delete(note);
          keyUp(note);
        }, HOLD_MS),
      );
    };
    const light = (s: DrumSound) => {
      setLit(s);
      if (unlight.current) clearTimeout(unlight.current);
      unlight.current = setTimeout(() => setLit(null), LIT_MS);
    };
    const hear = (s: DrumSound, velocity: number) => {
      const now = latest.current;
      const drums = now.track.drums;
      if (!drums || now.transport.mode === 'recording' || now.opening) return;
      const gain = velocityLoudness(velocity) * rowGain(drums, s);
      if (now.onApp) return strike(noteOf(drums, s), loudnessVelocity(gain));
      setFailed(null);
      playRow(now.storage, now.song, drums, s, gain).catch((e) => setFailed(failureText(`Couldn't play ${soundLabel(drums, s)}.`, e)));
    };
    const tapIn = (s: DrumSound, velocity: number) => {
      const { song: at, track: t, transport: tr, change: apply } = latest.current;
      const take = tr.drumTake;
      if (!t.drums || take?.trackId !== t.id || tr.mode !== 'playing') return;
      // The engine's playhead at the hit: `transport.position` is a render behind, up to a step late at a fast tempo.
      const position = tr.playheadNow();
      const target = position === null ? null : padTarget(at, t.drums, position);
      // Not a hit in the count-in, though one a hair early for the first step counts.
      if (!target || position === null || position < take.from - barSeconds(at) / stepsPerBar(at) / 2) return;
      const n = stepsPerBar(at);
      apply((song) => editBeat(song, t.id, target.bar.beat, (b) => tapOnBeat(b, target, s, n, velocity), new Date()), { now: true, group: take.group });
    };
    return {
      hear,
      hearNote: (note: number) => {
        const now = latest.current;
        if (now.onApp && !now.opening && now.transport.mode !== 'recording') strike(note, 110);
      },
      play: (s: DrumSound, velocity: number) => {
        light(s);
        hear(s, velocity);
        tapIn(s, velocity);
      },
      light,
      tapIn,
    };
  }, []);

  useEffect(() => {
    if (!active) return;
    return listenMidi((e) => {
      const m = midiMessage(e.status, e.data1, e.data2);
      const now = latest.current;
      if (m?.kind !== 'on' || !now.track.drums || now.transport.mode === 'recording') return;
      if (now.learning) {
        now.onLearn(now.learning, m.pitch);
        setLearning(null);
        return;
      }
      const s = soundOfNote(now.track.drums, rowsShown(now.track.drums), m.pitch, now.onApp);
      if (!s) return;
      const velocity = clampVelocity(m.velocity);
      // Already sounding on the app's drums (MidiInput.swift sends it straight there).
      if (now.onApp) {
        acts.light(s);
        acts.tapIn(s, velocity);
      } else acts.play(s, velocity);
    });
  }, [active, acts]);

  // Nothing left sounding, or waiting, once the card is closed.
  useEffect(
    () => () => {
      for (const [note, timer] of held.current) {
        clearTimeout(timer);
        keyUp(note);
      }
      held.current.clear();
      if (unlight.current) clearTimeout(unlight.current);
    },
    [],
  );

  return { hear: acts.hear, hearNote: acts.hearNote, play: acts.play, lit, onApp, opening: opening && !!instrument, midi, learn: setLearning, learning, failed };
}
