import { useCallback, useEffect, useRef, useState } from 'react';
import type { FinishedRecording, ListenedRecording, SongAudioNative } from '../../modules/song-audio';
import { failureText } from '../core/failure';
import { newId } from '../core/id';
import { keptText, listensOver, listensUnder, partOf, partToKeep, whereItLands, type Part } from '../core/listening';
import { loopTime } from '../core/loop';
import { outputKindOf } from '../core/output';
import { playedUnder, type PlayedUnder } from '../core/speakerTakes';
import { recordingDelay } from '../core/timeline';
import type { Clip, Section, Settings, Song } from '../core/types';
import { engineRun } from './engineLoad';
import { filesOf, heardPlaying } from './heardPlaying';
import { inputsToRecord } from './recordInputs';
import type { Storage } from './storage';

/**
 * Keeping what was just played without having pressed Record (src/core/listening.ts). While the song plays the
 * engine listens to the microphone, each time from one place in the song: a move of the playhead, or a loop
 * switched, ends one and begins the next. When one ends it's looked at, and if someone played along it's held, in the
 * temporary folder, in place of the last, until it's kept, put away, or the song is closed. `keep` hands it on to be
 * saved as a recording is.
 */

/** One time listening. */
interface Listen {
  /** Where the song played from, and what it went round. */
  from: number;
  loop: Section | null;
  /** The place in the song listening began, and which time round. */
  began: { at: number; pass: number };
  /** What was playing that the speaker lets the microphone hear, or null for nothing. */
  under: PlayedUnder | null;
  /** How loud the microphone was, evenly over the time from `since` to `until` (ms, null while it goes on). */
  levels: number[];
  since: number;
  until: number | null;
}

interface Held {
  listen: Listen;
  recording: ListenedRecording;
  part: Part;
}

/** What was just played, as it's shown before it's kept. */
export interface Offer {
  /** Where it would go on the timeline, its `offset` into `levels`; null when it would only be a take. */
  clip: Pick<Clip, 'start' | 'offset' | 'length'> | null;
  seconds: number;
  /** A step at a time (`LISTEN_STEP`). */
  levels: number[];
}

/** What's being played now, for the clip that grows (`growingClip`). */
export interface Growing {
  from: number;
  pass: number;
  /** How long it has listened for, and the levels heard in that time, evenly. */
  heard(): { seconds: number; levels: readonly number[] };
}

export interface Kept {
  text: string;
  /** Whether it went on the timeline, so Undo takes it off again. */
  landed: boolean;
}

export interface Listening {
  /** What's being heard while the song plays, and until it's been looked at after; null otherwise. */
  now: Growing | null;
  /** What was just played, once it's known that something was. */
  offer: Offer | null;
  /** Onto a track, or a new one for null, as if it had been recorded there. */
  keep(trackId: string | null): Promise<void>;
  /** Whether what was kept is still being saved. */
  keeping: boolean;
  dismiss(): void;
  /** What became of it once it's kept; a new one each time. */
  kept: Kept | null;
  clearKept(): void;
}

export function useListening(args: {
  engine: SongAudioNative | null;
  /** As they are this moment. */
  latest: { current: { song: Song | null; storage: Storage | null; settings: Settings } };
  /** Whether what plays now is listened to (`listensTo`). */
  on: boolean;
  /** Where the song played from, and what it goes round. */
  playing(): { from: number; loop: Section | null };
  /** Saves it as a recording is saved, and says what the takes are called and which track they're on (`keptText`). */
  save(recording: FinishedRecording, onto: { trackId: string | null; from: number; loop: Section | null }, under: PlayedUnder | null): Promise<{ names: string[]; track: string | null | undefined }>;
  say(message: string): void;
  /** What's said once when iOS refuses the microphone. */
  noMicrophone: string;
}): Listening & { again(): void } {
  const { engine, on } = args;
  const given = useRef(args);
  given.current = args;
  const listens = useRef(new Map<string, Listen>()).current;
  const [current, setCurrent] = useState<Listen | null>(null);
  const [offer, setOffer] = useState<Offer | null>(null);
  const [kept, setKept] = useState<Kept | null>(null);
  const held = useRef<Held | null>(null);
  const open = useRef(true);
  const refused = useRef(false);
  /** Heard and handed over by the engine, until it's looked at; one at a time, in the order they were played. */
  const collected = useRef(new Map<string, ListenedRecording>()).current;
  const looking = useRef(Promise.resolve());
  /** Counts the moves of the playhead while it plays: listening begins again from each. */
  const [moves, setMoves] = useState(0);
  const turn = useRef(0);

  const drop = useCallback((run: ListenedRecording) => {
    const { storage } = given.current.latest.current;
    for (const path of filesOf(run)) void storage?.files.remove(path).catch(() => {});
  }, []);

  const hold = useCallback((next: Held | null, shown: Offer | null = null) => {
    if (held.current) drop(held.current.recording);
    held.current = next;
    setOffer(shown);
  }, [drop]);

  /** Collects what was heard the time called `id`, and offers it when someone played along. */
  const look = useCallback(
    async (id: string, listen: Listen) => {
      if (!engine) return;
      for (const run of await engine.takeListened().catch(() => [])) collected.set(run.id, run);
      const run = collected.get(id);
      collected.delete(id);
      const { storage, settings } = given.current.latest.current;
      try {
        if (!run || !storage) return;
        const wanted = () => open.current && given.current.latest.current.settings.listen;
        const heard = wanted() ? await heardPlaying(engine, run, storage).catch(() => null) : null;
        if (!heard || !wanted()) return drop(run);
        const delay = recordingDelay(run, settings);
        const part = partToKeep(run, delay, listen.loop, heard.alone ? heard.levels : null);
        const clip = whereItLands(partOf(run, part), delay, listen.from, listen.loop);
        const seconds = clip && !listen.loop ? clip.length : part.length;
        hold({ listen, recording: run, part }, { clip: clip && { ...clip, offset: clip.offset + part.from }, seconds, levels: heard.levels });
      } finally {
        // Drawn until now, so it doesn't go and come back while it's looked at.
        setCurrent((c) => (c === listen ? null : c));
      }
    },
    [collected, drop, engine, hold],
  );

  useEffect(() => {
    const heard = engine?.addListener('onListening', (e) => {
      const listen = listens.get(e.id);
      if (!listen) return;
      if (e.on) return void listen.levels.push(e.level);
      listens.delete(e.id);
      listen.until = Date.now();
      looking.current = looking.current.then(() => look(e.id, listen));
    });
    return () => heard?.remove();
  }, [engine, listens, look]);

  /** Listens from here on. Never holds playing up. */
  const begin = async () => {
    const { latest, say, noMicrophone, playing } = given.current;
    const mine = ++turn.current;
    const wanted = () => open.current && turn.current === mine && given.current.on;
    if (!engine) return;
    const id = newId(new Date());
    try {
      const over = outputKindOf(engine.route().output);
      if (!listensOver(over)) return;
      if (!(await engine.requestMicrophone())) {
        if (!refused.current) say(noMicrophone);
        refused.current = true;
        return;
      }
      const inputs = await inputsToRecord(engine, latest.current.settings);
      const { song } = latest.current;
      if (!song || !wanted()) return;
      const { from, loop } = playing();
      const p = engine.position();
      const round = loop ? loopTime(p, loop) : null;
      const run = engineRun();
      const under = run ? playedUnder(run, song.tracks, p) : null;
      const listen: Listen = { from, loop, began: { at: round ? round.time : p, pass: round ? round.pass : 0 }, under, levels: [], since: Date.now(), until: null };
      listens.set(id, listen);
      await engine.listen(id, inputs, under !== null && listensUnder(over, inputs.length));
      if (listens.has(id)) setCurrent(listen);
    } catch {
      // Stopped meanwhile, or a microphone that can't be opened beside the song: it plays on, and Record says what's wrong with it.
      listens.delete(id);
    }
  };

  useEffect(() => {
    if (!engine) return;
    if (on) void begin();
    else if (listens.size > 0) void engine.endListening().catch(() => {});
    // Only when it's to begin, or begin again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine, on, moves]);

  // Turned off, what it had goes.
  const setting = args.latest.current.settings.listen;
  useEffect(() => {
    if (!setting) hold(null);
  }, [hold, setting]);

  // Closing the song: it may play on without this screen, but nobody is there to keep anything.
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
      if (held.current) drop(held.current.recording);
      held.current = null;
      if (!engine || listens.size === 0) return;
      listens.clear();
      void engine.endListening().then(() => engine.takeListened()).then((runs) => runs.forEach(drop)).catch(() => {});
    };
  }, [drop, engine, listens]);

  const keepingNow = useRef(false);
  const [keeping, setKeeping] = useState(false);
  const keep = async (trackId: string | null) => {
    const it = held.current;
    const { storage, settings } = given.current.latest.current;
    if (!engine || !it || !storage || keepingNow.current) return;
    keepingNow.current = true;
    setKeeping(true);
    const { recording, listen, part } = it;
    const made: string[] = [];
    const cut = async (path: string) => {
      const out = await engine.extract(path, part.from, part.length);
      made.push(out);
      return out;
    };
    try {
      const { played, inputs, ...rest } = partOf(recording, part);
      const cuts = inputs ? await Promise.all(inputs.map(async (i) => ({ ...i, path: await cut(i.path) }))) : null;
      const path = cuts ? cuts[0].path : await cut(recording.path);
      // What played under it goes along only to be taken out again, and is deleted once it has been.
      const under = settings.songOut ? played : undefined;
      const saved = await given.current.save({ ...rest, path, ...(cuts ? { inputs: cuts } : {}), ...(under ? { played: under } : {}) }, { trackId, from: listen.from, loop: listen.loop }, listen.under);
      drop(under ? { ...recording, played: undefined } : recording);
      if (held.current === it) {
        held.current = null;
        setOffer(null);
      }
      // None when it couldn't go in the song, which has been said.
      if (saved.names.length > 0) setKept({ text: keptText(saved.names, saved.track), landed: saved.track !== undefined });
    } catch (e) {
      for (const file of made) void storage.files.remove(file).catch(() => {});
      given.current.say(failureText("Couldn't keep what you played.", e));
    } finally {
      keepingNow.current = false;
      setKeeping(false);
    }
  };

  return {
    now: current && {
      from: current.began.at,
      pass: current.began.pass,
      heard: () => ({ seconds: ((current.until ?? Date.now()) - current.since) / 1000, levels: current.levels }),
    },
    offer,
    keep,
    keeping,
    dismiss: () => hold(null),
    kept,
    clearKept: () => setKept(null),
    again: () => setMoves((n) => n + 1),
  };
}
