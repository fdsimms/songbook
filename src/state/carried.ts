import { SongAudio } from '../../modules/song-audio';
import { placeOf, playbackOver, type Playing } from '../core/nowPlaying';
import { songLength } from '../core/timeline';
import { letGoOfEngine, onEngineTaken, takeEngine } from './engineOwner';
import { clearNowPlaying, nowPlayingOf, showNowPlaying, updateNowPlaying } from './nowPlaying';
import { startOne, startSong, type OneRecording, type PlaybackSetup } from './playback';

/**
 * The song or take still playing after its song screen was closed. The song screen hands it over
 * (`carryOn`) instead of stopping, and takes it back when that song is opened again (`takeBack`). Until
 * then this follows the engine to the end, answers the lock screen (src/state/nowPlaying.ts) and the
 * bar (src/ui/NowPlayingBar.tsx), and goes once anything else plays or records (src/state/engineOwner.ts).
 */

/** What the song screen hands over, and what it gets back. */
export interface Handoff extends PlaybackSetup {
  what: Extract<Playing, { kind: 'song' | 'take' }>;
  /** The recording, when `what` is a take or a scrap. */
  one: OneRecording | null;
  /** False once paused from the lock screen: `at` is where it was paused. */
  playing: boolean;
  at: number;
}

let carried: { songId: string; hand(): Handoff } | null = null;

/** Goes on with what the song screen was playing, or holds it paused. */
export function carryOn(handoff: Handoff): void {
  const engine = SongAudio;
  if (!engine) return;
  carried?.hand();
  const owner = {};
  let h: Handoff = { ...handoff };
  let timer: ReturnType<typeof setInterval> | null = null;
  let done = false;

  const show = () =>
    showNowPlaying(owner, controls, nowPlayingOf({ song: h.song, what: h.what, label: h.one?.label, at: h.at, playing: h.playing, practice: h.practice, carried: true }));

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
      if (playbackOver(h.what, p, songLength(h.song))) {
        void stopEngine();
        end();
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

  const start = async (from: number) => {
    try {
      const at =
        h.what.kind === 'take' && h.one
          ? await startOne(engine, owner, h, h.one, from)
          : await startSong(engine, owner, h, from, h.what.kind === 'song' ? h.what.loop : null);
      if (done) return;
      h = { ...h, playing: true, at };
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

  const controls = {
    at: () => (h.playing ? placeOf(h.what, engine.position()) : h.at),
    pause,
    play: async () => {
      if (h.playing || done) return;
      await start(h.at);
    },
    seek: async (to: number) => {
      if (done) return;
      if (h.playing) return start(to);
      h = { ...h, at: to };
      show();
    },
    stop: async () => {
      if (done) return;
      await stopEngine();
      end();
    },
  };

  // A call, Siri or headphones unplugged stops the engine: held paused, to go on from the lock screen.
  const offStopped = engine.addListener('onStopped', () => {
    if (!done && h.playing) void pause();
  });
  const offTaken = onEngineTaken(owner, end);
  takeEngine(owner);

  const hand = (): Handoff => {
    const back = h.playing ? { ...h, at: placeOf(h.what, engine.position()) } : h;
    end();
    return back;
  };
  carried = { songId: h.song.id, hand };
  show();
  if (h.playing) follow();
}

/**
 * What is going on for the song with `songId`, handed back to its screen, which carries on with it from
 * here; null when it isn't this song's. The engine is left as it is.
 */
export function takeBack(songId: string): Handoff | null {
  if (!carried || carried.songId !== songId) return null;
  return carried.hand();
}
