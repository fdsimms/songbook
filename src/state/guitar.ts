import { useEffect, useSyncExternalStore } from 'react';
import { AppState as RNAppState } from 'react-native';
import { SongAudio } from '../../modules/song-audio';
import { errorDetail, failureText, NO_MICROPHONE } from '../core/failure';
import { GUITAR_SONG, guitarMix, parseGuitar, pickedSound, serializeGuitar, songWithAmps, trackWithGuitar, type Guitar } from '../core/guitar';
import { comesBack, guitarChannel, guitarInput, guitarInputs, turnsOnItself, wrongInput, type GuitarRoute } from '../core/guitarInput';
import { newId } from '../core/id';
import { Library, join } from '../core/library';
import { outputKindOf } from '../core/output';
import type { InputInfo } from '../core/recordingInput';
import { soundFromTrack } from '../core/savedSounds';
import type { Scrap } from '../core/scraps';
import type { Song, Track } from '../core/types';
import { demoInputs } from './demo';
import { engineMix } from './plugins';
import { loadGuitar, saveGuitar, type Storage } from './storage';
import type { Change } from './useSong';

/**
 * The guitar (src/core/guitar.ts), one for the whole app: it's turned on from the Guitar tab and stays on while songs are opened and
 * played, so every screen that shows it or records it reads the same one here. When it's on is `turnsOnItself`'s to say
 * (src/core/guitarInput.ts), asked again (`settle`) whenever something it depends on changes. `GuitarHost` (src/app/_layout.tsx)
 * keeps this going from the app's start.
 */

export type GuitarStatus = { kind: 'off' } | { kind: 'starting' } | { kind: 'on'; route: GuitarRoute } | { kind: 'failed'; reason: string };

interface Held {
  /** Null until it's been read. */
  guitar: Guitar | null;
  status: GuitarStatus;
  /** The inputs it could be on that are plugged in (`guitarInputs`), as last listed. */
  inputs: InputInfo[];
  /** Where in a song it was switched off, so its line stays there (`useGuitarLineShown`). */
  offAt: string | null;
}

let held: Held = { guitar: null, status: { kind: 'off' }, inputs: [], offAt: null };
const listeners = new Set<() => void>();

function set(changes: Partial<Held>): void {
  held = { ...held, ...changes };
  for (const l of listeners) l();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useGuitar(): Held {
  return useSyncExternalStore(
    subscribe,
    () => held,
    () => held,
  );
}

/** The guitar as it is now, null until it's been read. */
export function currentGuitar(): Guitar | null {
  return held.guitar;
}

/** Whether the guitar is heard now: what records then records it. */
export function guitarIsOn(): boolean {
  return held.status.kind === 'on';
}

/** Whether a song's screen at `path` has the guitar's line (src/ui/GuitarLine.tsx): it's on, or it was switched off right there and its interface is still plugged in. */
export function useGuitarLineShown(path: string): boolean {
  const { status, offAt, inputs } = useGuitar();
  return status.kind === 'on' || (offAt === path && inputs.length > 0);
}

export function useGuitarOn(): boolean {
  return useGuitar().status.kind === 'on';
}

// ==== Where it's kept ====

let main: Storage | null = null;
let own: Storage | null = null;

/** The storage its cards and plugins are given: the same files, with a library of its own on this device, whose one song is the guitar's. */
export function guitarStorage(): Storage | null {
  return own;
}

/** Both libraries, for copying a sound's plugin settings between them: `songs` has the saved sounds, `guitar` the guitar's own song. */
export function guitarLibraries(): { songs: Library; guitar: Library } | null {
  return main && own ? { songs: main.library, guitar: own.library } : null;
}

let writing: ReturnType<typeof setTimeout> | null = null;

function write(): void {
  if (writing) clearTimeout(writing);
  writing = null;
  if (held.guitar) void saveGuitar(serializeGuitar(held.guitar)).catch(() => undefined);
}

/** A knob being turned changes it many times a second: written once it rests. */
function writeSoon(): void {
  if (writing) clearTimeout(writing);
  writing = setTimeout(write, 500);
}

async function read(storage: Storage): Promise<void> {
  main = storage;
  own = { ...storage, library: new Library(storage.files, join(storage.localRoot, 'Guitar')) };
  if (held.guitar) return;
  const guitar = parseGuitar(await loadGuitar().catch(() => null), new Date());
  await storage.files.makeDir(own.library.folder(GUITAR_SONG)).catch(() => undefined);
  if (held.guitar) return;
  set({ guitar });
  void settle();
  void own.library.cleanPluginStates(songWithAmps(guitar), new Date()).catch(() => undefined);
}

// ==== Changing it ====

function engineGuitar(guitar: Guitar) {
  return engineMix(guitar.song, [{ ...guitarMix(guitar), plugins: guitarMix(guitar).plugins ?? [] }], own!)[0];
}

/** Changes the guitar, heard at once while it's on. `fn` is given it as it is then. */
export function changeGuitar(fn: (guitar: Guitar) => Guitar): void {
  const before = held.guitar;
  if (!before) return;
  const after = fn(before);
  if (after === before) return;
  set({ guitar: after });
  writeSoon();
  if (SongAudio && own && guitarIsOn() && (after.song !== before.song || after.sound !== before.sound)) void SongAudio.setGuitar(engineGuitar(after)).catch(() => undefined);
}

/** A change to its song (a sound's effects, the tempo), as the cards for a song's track make them. */
export const changeGuitarSong: Change = (fn) => changeGuitar((g) => ({ ...g, song: fn(g.song) }));

/** Its switch, on the tab or, given the `place` of a song's screen, in the line there, which then stays to switch it on again. */
export function switchGuitar(on: boolean, place: string | null = null): void {
  changeGuitar((g) => ({ ...g, on }));
  // Switched on by hand, it's on wherever that was; by itself it only comes on in the tab (`turnsOnItself`).
  was = on && held.guitar ? (guitarInput(held.inputs, held.guitar.input)?.uid ?? null) : null;
  set({ offAt: on ? null : place });
  void settle();
}

/** Picks which input it's on, and which of an interface's inputs. */
export function pickGuitarInput(uid: string, channel?: number): void {
  changeGuitar((g) => ({ ...g, on: true, input: uid, ...(channel === undefined ? {} : { channels: { ...g.channels, [uid]: channel } }) }));
  void settle(true);
}

// ==== Turning it on and off ====

/** Whether the Guitar tab is open. */
let onTab = false;
/** The input it was last on, until it's switched off, for coming back by itself. */
let was: string | null = null;
/** When it was turned on again after iOS stopped it. */
let cameBack: number[] = [];
/** How many things need the phone's own microphone now (`withoutGuitar`). */
let away = 0;
let queue: Promise<void> = Promise.resolve();

export function guitarTabOpen(open: boolean): void {
  onTab = open;
  if (open) void settle();
}

/** Turns it on or off to match where things stand, one at a time and in order. `again` turns it off first, for a change it has to start over with. */
export function settle(again = false): Promise<void> {
  queue = queue.then(() => settleNow(again)).catch(() => undefined);
  return queue;
}

async function settleNow(again: boolean): Promise<void> {
  const guitar = held.guitar;
  // Nothing to do with a guitar: listing the inputs would set the phone's audio up for recording.
  if (!guitar || (!onTab && was === null && held.offAt === null && !guitarIsOn())) return;
  if (!SongAudio) return preview(guitar);
  if (guitarIsOn() && (again || !guitar.on || away > 0)) await turnOff();
  if (away > 0) return;
  const inputs = guitarInputs(await SongAudio.inputs().catch(() => []));
  const input = guitarInput(inputs, guitar.input);
  set({ inputs });
  if (held.status.kind === 'on') {
    const { route } = held.status;
    if (input?.uid === route.uid) {
      // Headphones changed: what the tab says about hearing it late follows.
      const output = outputKindOf(SongAudio.route().output);
      if (output !== route.output) set({ status: { kind: 'on', route: { ...route, output } } });
      return;
    }
    await turnOff();
  }
  if (!input || !turnsOnItself(input, { wanted: guitar.on, onTab, was })) return set({ status: { kind: 'off' } });
  await turnOn(input);
}

async function turnOff(): Promise<void> {
  set({ status: { kind: 'off' } });
  await SongAudio?.stopGuitar().catch(() => undefined);
}

async function turnOn(input: InputInfo): Promise<void> {
  const engine = SongAudio;
  if (!engine) return;
  set({ status: { kind: 'starting' } });
  try {
    if (!(await engine.requestMicrophone())) return set({ status: { kind: 'failed', reason: NO_MICROPHONE } });
    const route = await engine.openGuitar(input.uid);
    const guitar = held.guitar!;
    const wrong = wrongInput(route, input);
    // Switched off, or something needs the microphone, while iOS was getting it ready.
    if (wrong || !guitar.on || away > 0) {
      await engine.stopGuitar().catch(() => undefined);
      return set({ status: wrong ? { kind: 'failed', reason: wrong } : { kind: 'off' } });
    }
    await engine.startGuitar(guitarChannel(route, guitar.channels[route.uid]), engineGuitar(guitar));
    was = route.uid;
    set({ status: { kind: 'on', route } });
    // Changed while it was starting.
    if (held.guitar !== guitar) await engine.setGuitar(engineGuitar(held.guitar!)).catch(() => undefined);
  } catch (e) {
    await engine.stopGuitar().catch(() => undefined);
    set({ status: { kind: 'failed', reason: failureText("Couldn't turn the guitar on.", e) } });
  }
}

/** The web preview, which hears nothing, shows it on with an interface plugged in. */
function preview(guitar: Guitar): void {
  const inputs = guitarInputs(demoInputs());
  const input = guitarInput(inputs, guitar.input);
  const on = guitar.on && input ? { kind: 'on' as const, route: { uid: input.uid, name: input.name, kind: input.kind, channels: input.channels, output: 'usb' as const } } : { kind: 'off' as const };
  if (guitar.on) was = input?.uid ?? null;
  set({ inputs, status: on });
}

/** Runs `use`, which needs the phone's own microphone and nothing else heard, with the guitar off, and turns it on again after. */
export async function withoutGuitar<T>(use: () => Promise<T>): Promise<T> {
  away++;
  await settle();
  try {
    return await use();
  } finally {
    away--;
    void settle();
  }
}

/** Keeps it read, saved and turned on when it should be, for as long as the app is open. */
export function useGuitarHost(storage: Storage | null): void {
  useEffect(() => {
    if (storage) void read(storage);
  }, [storage]);

  useEffect(() => {
    const active = RNAppState.addEventListener('change', (s) => {
      if (s === 'active') void settle();
      else if (writing) write();
    });
    if (!SongAudio) return () => active.remove();
    let later: ReturnType<typeof setTimeout> | null = null;
    // An interface settles for a moment after it's plugged in, and iOS says several things as it does.
    const soon = () => {
      if (later) clearTimeout(later);
      later = setTimeout(() => void settle(), 300);
    };
    const routed = SongAudio.addListener('onRoute', soon);
    const stopped = SongAudio.addListener('onGuitar', ({ reason }) => {
      if (reason === 'resume') return soon();
      set({ status: { kind: 'off' } });
      // A call: it comes back once that's over.
      if (reason === 'interrupted') return;
      const now = Date.now();
      if (!comesBack(cameBack, now)) return set({ status: { kind: 'failed', reason: 'iOS keeps stopping it. Unplug the interface and plug it in again.' } });
      cameBack = [...cameBack.slice(-8), now];
      soon();
    });
    return () => {
      if (later) clearTimeout(later);
      active.remove();
      routed.remove();
      stopped.remove();
    };
  }, []);
}

// ==== Recording it ====

/**
 * `track`, a new one a recording of the guitar is about to make in `song`, with the guitar's sound on it. A plugin's settings that
 * can't be copied never stop a recording: the track starts as recorded, and `problem` says why.
 */
export async function asGuitarTrack(track: Track, song: Song): Promise<{ track: Track; problem: string | null }> {
  const guitar = held.guitar;
  if (!guitar || !main || !own) return { track, problem: null };
  const now = new Date();
  const made = trackWithGuitar(guitar, track, song.key, () => newId(now), now);
  try {
    const from = own.library;
    await main.library.copyIn(song.id, made.copies, (file) => from.path(GUITAR_SONG, file));
    return { track: made.track, problem: null };
  } catch (e) {
    return { track, problem: `Couldn't use your guitar's sound, so the new track is as recorded. ${errorDetail(e)}` };
  }
}

/**
 * `scrap`, about to be saved from `result`, with the sound the guitar was heard through when that's what was recorded, so it plays
 * back as it was played (`Scrap.sound`). As it is when the sound can't be kept: the recording is what matters.
 */
export async function withGuitarSound(scrap: Scrap, result: { guitar?: boolean }): Promise<Scrap> {
  const guitar = held.guitar;
  if (!result.guitar || !guitar || !main || !own) return scrap;
  const now = new Date();
  const track = pickedSound(guitar);
  const { sound, copies } = soundFromTrack(track, newId(now), track.name, now);
  try {
    if (copies.length > 0) await main.library.saveSoundFiles(sound.id, GUITAR_SONG, copies, own.library);
    // The echo's time is counted in beats, so the tempo it was played at goes along.
    return { ...scrap, sound: { ...sound, guitar: true }, bpm: guitar.song.bpm ?? undefined };
  } catch {
    return scrap;
  }
}
