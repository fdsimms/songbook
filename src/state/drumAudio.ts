import { useEffect } from 'react';
import { useIsFocused } from 'expo-router';
import { AppState } from 'react-native';
import { SongAudio } from '../../modules/song-audio';
import { bassVoice, DRUM_SOUNDS, drumVoices } from '../core/drums';
import { readAudio, writeAudio } from './samples';
import { OUTPUT_RATE } from '../core/synth';
import { MAX_SAMPLE_SECONDS, isOwnSound } from '../core/drumRows';
import { sampleKey } from '../core/drumSamples';
import type { Drums, DrumSound, KitSound, Song } from '../core/types';
import { rowEffectsKey, rowHasEffects, rowMix, rowTail, rowTrack } from '../core/drumEffects';
import { rowSample } from './drumSamples';
import { throughEffects } from './drumEffects';
import type { Storage } from './storage';
import { NO_ENGINE } from './useTransport';

/**
 * Plays one hit of a drum sound, or one 808 note, on its own, so the sounds can be heard before they are
 * put in a beat (`drumVoices` and `bassVoice`, src/core/drums.ts, the same samples the Drums track is made
 * of). While a Drums editor is on screen (`useDrumHits`) the engine holds every drum sound and keeps
 * running (Hits.swift), so a tap plays at once and over whatever plays, without loading anything; an 808
 * note is held from the first time it's heard. Each sound's file is written once a session.
 * src/state/drumAudio.web.ts is the web preview's.
 */

let paths: string[] | null = null;
/** Each 808 note's file, by key, note and drive. */
const bassFiles = new Map<string, string>();
/** Each of the person's own sounds as it was last written for a tap, by song, how it's heard and where it sits. */
const sampleFiles = new Map<string, string>();
/** The Drums editors on screen now. */
let users = 0;
/** Whether the engine holds the sounds now. */
let held = false;

/** Every sound's file, in `DRUM_SOUNDS` order, written the first time. */
async function files(): Promise<string[]> {
  if (paths) return paths;
  const voices = drumVoices(OUTPUT_RATE);
  const made: string[] = [];
  for (const sound of DRUM_SOUNDS) made.push(await writeAudio(voices[sound], OUTPUT_RATE));
  paths = made;
  return made;
}

/** Holds the sounds while an editor is on screen and lets them go when none is, as the count is when it runs. */
async function apply(): Promise<void> {
  const engine = SongAudio;
  if (!engine) return;
  held = false;
  if (users > 0) {
    await engine.armHits(await files());
    held = true;
  } else await engine.disarmHits();
}

let queue: Promise<void> = Promise.resolve();

/** `apply`, one at a time: an arm still writing files can't finish after the disarm that followed it. */
function follow(): Promise<void> {
  queue = queue.then(apply, apply);
  return queue;
}

/** Keeps the drum sounds ready while this screen is in view, and again when the app comes back to the front (a call may have stopped the engine). */
export function useDrumHits(): void {
  const shown = useIsFocused();
  useEffect(() => {
    if (!shown || !SongAudio) return;
    users++;
    void follow().catch(() => undefined);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void follow().catch(() => undefined);
    });
    return () => {
      sub.remove();
      users--;
      void follow().catch(() => undefined);
    };
  }, [shown]);
}

/** Plays Tinpan's `sound` at `gain`, where 1 is a louder hit. Resolves once it has started. */
export function playDrum(sound: KitSound, gain = 1): Promise<void> {
  return play(async () => (await files())[DRUM_SOUNDS.indexOf(sound)], gain);
}

/** Plays a row as it sounds: the person's own sample when it has one, else Tinpan's sound. A row with neither plays nothing. */
export function playRow(storage: Storage | null, song: Song, drums: Drums, sound: DrumSound, gain = 1): Promise<void> {
  const row = drums.rows?.[sound];
  const sample = row?.sample;
  if (!sample && isOwnSound(sound)) return Promise.resolve();
  const effects = rowHasEffects(row);
  if (!sample && !effects) return playDrum(sound as KitSound, gain);
  return play(async () => {
    if (!storage) throw new Error("The songs folder isn't open yet.");
    const id = `${song.id} ${sample ? sampleKey(sample) : sound} ${row?.pan ?? 0} ${effects ? rowEffectsKey(row!.effects!, song.bpm) : ''}`;
    let path = sampleFiles.get(id);
    if (!path) {
      let channels = sample ? await rowSample(storage, song.id, drums, sound) : [drumVoices(OUTPUT_RATE)[sound as KitSound]];
      if (effects) {
        const seconds = channels[0].length / OUTPUT_RATE + rowTail(song, row);
        channels = await throughEffects(storage, song, channels, rowMix(song, rowTrack({ id: 'tap' }, drums, sound)), seconds);
      }
      path = await writeAudio(channels, OUTPUT_RATE);
      sampleFiles.set(id, path);
    }
    return path;
  }, gain);
}

/** Plays an audio file that isn't in a song yet, so it can be heard before it's added (src/ui/song/SoundFolderSheet.tsx). */
export function playFile(path: string): Promise<void> {
  return play(async () => {
    let made = sampleFiles.get(path);
    if (!made) {
      const read = await readAudio(path, OUTPUT_RATE, 0, MAX_SAMPLE_SECONDS, true);
      const channels = Array.from({ length: read.channels }, (_, c) => read.channels === 1 ? read.samples : read.samples.filter((_v, i) => i % read.channels === c));
      made = await writeAudio(channels, OUTPUT_RATE);
      sampleFiles.set(path, made);
    }
    return made;
  });
}

/** Plays the 808 at `note` half steps from `key`, driven as the track's is, as `playDrum` does. */
export function playBass(key: string, note: number, drive: number): Promise<void> {
  return play(async () => {
    const id = `${key} ${note} ${drive}`;
    let path = bassFiles.get(id);
    if (!path) {
      path = await writeAudio(bassVoice(key, note, drive, OUTPUT_RATE), OUTPUT_RATE);
      bassFiles.set(id, path);
    }
    return path;
  });
}

/** Plays the file `path` gives, through the held drum sounds. */
async function play(path: () => Promise<string>, gain = 1): Promise<void> {
  const engine = SongAudio;
  if (!engine) throw new Error(NO_ENGINE);
  if (users === 0) return;
  // A tap as the editor opens waits for the sounds to be held; one after an arm that failed (a file
  // that couldn't be written) tries again, and says why if it fails again.
  await queue.catch(() => undefined);
  if (!held) await follow();
  await engine.hit(await path(), gain);
}
