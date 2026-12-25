import { SongAudio } from '../../modules/song-audio';
import { renderSound, type Sound } from '../core/ear';
import { writeAudio } from './samples';
import { OUTPUT_RATE } from '../core/synth';
import { engineLoaded } from './engineLoad';
import { ownsEngine, takeEngine } from './engineOwner';
import { NO_ENGINE } from './useTransport';
import { NO_SONG_REVERB } from '../core/songReverb';
import { NO_WHOLE_MIX } from '../core/wholeMix';

/**
 * Plays ear training's sounds (src/core/ear.ts decides them): rendered on the synth here, written to a
 * temporary file by the engine and played like a scrap. Only the latest call plays; one made while an
 * earlier one is still rendering takes its place. src/state/earAudio.web.ts is the web preview's.
 */

/** The files already made, by what they hold, so hearing something again doesn't render it again. */
const made = new Map<string, { path: string; duration: number }>();
const KEEP = 24;
let latest = 0;
/** Ear training, as src/state/engineOwner.ts knows it. */
const EAR = {};

const breather = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** The track's level on the way down, one step every `DUCK_STEP_MS`, so cutting a sound short doesn't stop it mid-wave (a click). */
const DUCK_LEVELS = [0.5, 0.2, 0.05, 0];
const DUCK_STEP_MS = 4;

/** Turns what ear training is playing down to nothing over about 15 ms, ahead of `engine.stop()`. Best effort: the stop follows either way. */
async function duck(engine: NonNullable<typeof SongAudio>): Promise<void> {
  try {
    for (const gain of DUCK_LEVELS) {
      await engine.setMix([{ trackId: 'ear', gain, pan: 0 }], NO_SONG_REVERB, NO_WHOLE_MIX);
      await new Promise<void>((resolve) => setTimeout(resolve, DUCK_STEP_MS));
    }
  } catch {
    // The engine had already stopped by itself.
  }
}

async function render(s: Sound): Promise<Float32Array | null> {
  const work = renderSound(s, OUTPUT_RATE);
  for (;;) {
    const step = work.next();
    if (step.done) return step.value;
    // Every piece: rendering runs on the JS thread, and the screen can't move while it does.
    await breather();
  }
}

/** The files being made, so a sound asked for while it's still being made ahead (`prepareSound`) isn't made twice. */
const making = new Map<string, Promise<{ path: string; duration: number } | null>>();

/** What a sound's file is kept under: only what's heard, since the same sound may light something as it plays, or not (`Sound.parts`). */
const keyOf = (s: Sound) => JSON.stringify([s.tones, s.duration]);

/** Renders `s` into a file. Null when `wanted` says it no longer is by the time it's rendered. */
async function make(s: Sound, key: string, wanted: () => boolean): Promise<{ path: string; duration: number } | null> {
  const samples = await render(s);
  if (!samples || !wanted()) return null;
  const file = { path: await writeAudio(samples, OUTPUT_RATE), duration: samples.length / OUTPUT_RATE };
  made.set(key, file);
  if (made.size > KEEP) made.delete(made.keys().next().value!);
  return file;
}

/** Makes `s` ahead of time, for one that has to start the moment something on the screen does. One that can't be made says so when it's played. */
export function prepareSound(s: Sound): void {
  const key = keyOf(s);
  if (!SongAudio || made.has(key) || making.has(key)) return;
  making.set(
    key,
    make(s, key, () => true)
      .catch(() => null)
      .finally(() => making.delete(key)),
  );
}

/** Plays `s`, stopping whatever plays now. Resolves once it has started, or at once when a later call took its place. */
export async function playSound(s: Sound): Promise<void> {
  const engine = SongAudio;
  if (!engine) throw new Error(NO_ENGINE);
  const mine = ++latest;
  const key = keyOf(s);
  const file = (await making.get(key)) ?? made.get(key) ?? (await make(s, key, () => mine === latest));
  if (!file || mine !== latest) return;
  // Before taking the engine: only a sound of ear training's own is ducked, a song's is stopped as it was.
  const mineNow = ownsEngine(EAR);
  takeEngine(EAR);
  if (engine.isRunning()) {
    if (mineNow) await duck(engine);
    await engine.stop();
  }
  engineLoaded(null);
  await engine.load([{ trackId: 'ear', path: file.path, start: 0, offset: 0, length: file.duration }], [{ trackId: 'ear', gain: 1, pan: 0 }], NO_SONG_REVERB, NO_WHOLE_MIX);
  await engine.setSpeed(1, 0);
  if (mine !== latest) return;
  await engine.play(0, [], [{ clip: 0, at: 0, offset: 0, length: file.duration }]);
  // A start that went through without the engine running would otherwise be silence with no message.
  if (mine === latest && !engine.isRunning()) throw new Error("The audio engine didn't start.");
}

/** Stops what's playing, and anything still being made: only a sound of ear training's own (src/state/engineOwner.ts). */
export async function stopSound(): Promise<void> {
  latest++;
  const engine = SongAudio;
  if (ownsEngine(EAR) && engine?.isRunning()) {
    await duck(engine);
    await engine.stop();
  }
}
