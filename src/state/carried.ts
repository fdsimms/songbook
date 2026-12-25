import { SongAudio } from '../../modules/song-audio';
import { loopAfterMove } from '../core/loop';
import type { Comparing } from '../core/reference';
import { placeOf, playbackOver, restartAt, type Playing } from '../core/nowPlaying';
import { playbackSpeed, type Practice } from '../core/speed';
import { playbackEnd } from '../core/timeline';
import type { Settings, Song } from '../core/types';
import { letGoOfEngine, onEngineTaken, takeEngine } from './engineOwner';
import { clearNowPlaying, nowPlayingOf, showNowPlaying, updateNowPlaying, type NowPlayingSource, type PlaybackControls } from './nowPlaying';
import { playsOnAfter } from './output';
import { heardAlone } from '../core/volume';
import { seekOne, startOne, startSong, type OneRecording } from './playback';
import { seekSong } from './runs';
import type { Storage } from './storage';

/**
 * What is still playing after the screen that started it was closed: a song or a take from a song
 * screen, the song list's latest take, a scrap. The screen hands it over (`carryOn`) instead of stopping
 * it, and takes it back when it is opened again (`takeBack`). Until then this follows the engine to the
 * end, answers the lock screen (src/state/nowPlaying.ts) and the bar (src/ui/NowPlayingBar.tsx), and
 * goes once anything else plays or records (src/state/engineOwner.ts).
 */

/** What a screen hands over, and what it gets back. */
export interface Handoff {
  source: NowPlayingSource;
  /** The song `what` is of: needed to play the song, and to find a take in its folder. */
  song: Song | null;
  storage: Storage | null;
  settings: Settings;
  practice: Practice;
  mono: boolean;
  comparing: Comparing | null;
  what: Extract<Playing, { kind: 'song' | 'take' }>;
  /** The recording, when `what` is one played on its own. */
  one: OneRecording | null;
  /** False once paused from the lock screen: `at` is where it was paused. */
  playing: boolean;
  at: number;
  /** It played to its end and is held at its start (`at`): the lock screen can play it again, and the bar doesn't show it. */
  ended: boolean;
}

let carried: { key: string; hand(): Handoff } | null = null;

/** Goes on with what the screen was playing, or holds it paused. */
export function carryOn(handoff: Handoff): void {
  const engine = SongAudio;
  if (!engine) return;
  carried?.hand();
  const owner = {};
  let h: Handoff = { ...handoff };
  let timer: ReturnType<typeof setInterval> | null = null;
  let done = false;
  const length = () => (h.what.kind === 'song' ? (h.song ? playbackEnd(h.song) : 0) : h.what.until);

  const show = () =>
    showNowPlaying(
      owner,
      controls,
      nowPlayingOf({ source: h.source, what: h.what, label: h.one?.label, at: h.at, length: length(), speed: playbackSpeed(h.practice, h.what.kind).rate, playing: h.playing, bar: !h.ended }),
    );

  const end = () => {
    if (done) return;
    done = true;
    stopFollowing();
    offTaken();
    offStopped.remove();
    clearNowPlaying(owner);
    letGoOfEngine(owner);
    if (carried?.hand === hand) carried = null;
  };

  const stopEngine = async () => {
    await engine.stop().catch(() => null);
    // Whatever plays next isn't the loop.
    await engine.setSweepLoop(0, 0).catch(() => {});
  };

  const follow = () => {
    stopFollowing();
    timer = setInterval(() => {
      const p = engine.position();
      if (playbackOver(h.what, p, length())) {
        // Held paused at the start, so the lock screen's Play starts it again. The bar goes: it's over.
        stopFollowing();
        h = { ...h, playing: false, at: restartAt(h.what), ended: true };
        void stopEngine();
        show();
        return;
      }
      // Stopped without saying so: held where it was, never lost.
      if (!engine.isRunning()) {
        h = { ...h, playing: false };
        stopFollowing();
        updateNowPlaying(owner, { playing: false, rate: 0 }, true);
        return;
      }
      h = { ...h, at: placeOf(h.what, p) };
      updateNowPlaying(owner, { at: h.at }, false);
    }, 250);
  };
  const stopFollowing = () => {
    if (timer) clearInterval(timer);
    timer = null;
  };

  /** `resume` goes on round a loop from `from` when that's inside it, rather than from the loop's start. */
  const start = async (from: number, resume = false) => {
    try {
      let at: number;
      if (h.what.kind === 'take' && h.one) at = await startOne(engine, owner, h, h.one, from);
      else if (h.what.kind === 'song' && h.song) at = await startSong(engine, owner, { ...h, song: heardAlone(h.song, h.what.alone) }, from, h.what.loop, resume);
      else return end();
      if (done) return;
      h = { ...h, playing: true, at, ended: false };
      show();
      follow();
    } catch {
      // Nothing is on screen to say why: what was playing is let go of, and the bar goes with it.
      end();
    }
  };

  const pause = async () => {
    if (!h.playing || done) return;
    const at = placeOf(h.what, engine.position());
    stopFollowing();
    await stopEngine();
    h = { ...h, playing: false, at };
    show();
  };

  const controls: PlaybackControls = {
    at: () => (h.playing ? placeOf(h.what, engine.position()) : h.at),
    pause,
    play: async () => {
      if (h.playing || done) return;
      await start(h.at);
    },
    seek: async (to: number) => {
      if (done) return;
      // Moved outside the loop it goes round, it leaves the loop and plays on from there.
      const what: Handoff['what'] = h.what.kind === 'song' ? { ...h.what, loop: loopAfterMove(h.what.loop, to) } : h.what;
      if (h.playing) {
        // On from there without a stop when the engine still holds it (`seekSong`), else played again from there.
        const at =
          h.what.kind === 'take' && h.one
            ? await seekOne(engine, owner, h, h.one, to)
            : what.kind === 'song' && h.song
              ? await seekSong(engine, owner, { ...h, song: heardAlone(h.song, what.alone) }, to, what.loop)
              : null;
        if (done) return;
        h = { ...h, what, at: at ?? h.at };
        if (at == null) return start(to, true);
        updateNowPlaying(owner, { at }, true);
        return;
      }
      h = { ...h, what, at: to, ended: false };
      show();
    },
    stop: async () => {
      if (done) return;
      await stopEngine();
      end();
    },
  };

  // A call, Siri or headphones unplugged stops the engine: held paused, to go on from the lock screen.
  // A speaker that was picked or plugged in plays it on from where it stopped (src/core/output.ts).
  const offStopped = engine.addListener('onStopped', (e) => {
    if (done || !h.playing) return;
    if (playsOnAfter(e)) void start(placeOf(h.what, engine.position()));
    else void pause();
  });
  const offTaken = onEngineTaken(owner, end);
  takeEngine(owner);

  const hand = (): Handoff => {
    const back = h.playing ? { ...h, at: placeOf(h.what, engine.position()) } : h;
    end();
    return back;
  };
  carried = { key: h.source.key, hand };
  show();
  if (h.playing) follow();
}

/**
 * What is going on from the source `key` names, handed back to its screen, which carries on with it from
 * here; null when it isn't that screen's. The engine is left as it is.
 */
export function takeBack(key: (key: string) => boolean): Handoff | null {
  if (!carried || !key(carried.key)) return null;
  return carried.hand();
}

/** Stops whatever plays on from a closed screen (to record an idea from outside the app). Says whether there was one. */
export async function stopCarried(): Promise<boolean> {
  const engine = SongAudio;
  if (!carried || !engine) return false;
  carried.hand();
  await engine.stop().catch(() => null);
  return true;
}
