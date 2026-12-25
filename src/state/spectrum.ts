import { useEffect, useRef, useState } from 'react';
import { SongAudio } from '../../modules/song-audio';
import { failureText } from '../core/failure';
import { readMono } from './samples';
import {
  READ_RATE,
  addToSpectrum,
  blendSpectra,
  blockSpectrum,
  emptySpectrumSum,
  fadedSpectrum,
  ringingPitch,
  spectrumDb,
  spectrumReads,
  type Ringing,
  type Spectrum,
  type SpectrumSum,
} from '../core/spectrum';
import type { Clip, Song, Track } from '../core/types';
import { membersOf } from '../core/groups';
import type { Storage } from './storage';

/**
 * The spectrum behind an EQ's curve (src/core/spectrum.ts): while the song plays, what the engine
 * hears from the track or the whole mix (`setSpectrum`, `onSpectrum`); when it's stopped, a track's
 * recordings, read once and kept while their clips stay as they are.
 */

export type SpectrumSource =
  | { kind: 'track'; song: Song; track: Track; storage: Storage | null; live: boolean }
  | { kind: 'mix'; live: boolean }
  /** A row of drums (src/core/drumEffects.ts), which has no spectrum: it isn't a track the engine plays. */
  | { kind: 'row'; live: false };

export interface SpectrumView {
  spectrum: Spectrum | null;
  /** What the graph shows, or why it shows nothing. */
  note: string;
  /** Set when the recordings couldn't be read: the note says why, and is shown even where there's little room. */
  failed?: boolean;
  /** Set while the recordings are being read, which the note says. */
  reading?: boolean;
  /** A pitch that rings out in the recordings (only while stopped). */
  ringing: Ringing | null;
}

/** A track's recordings read at places spread through its clips: how loud each pitch is, and the pitch that rings in them. */
interface Read {
  spectrum: Spectrum | null;
  ringing: Ringing | null;
}

/** Recordings already read, by `readKey`. A few songs' worth. */
const read = new Map<string, Read>();
const KEEP = 24;

/** The clips a track's spectrum reads when stopped: a group's tracks' (src/core/groups.ts), or its own. */
function clipsOf(song: Song, track: Track): Clip[] {
  return track.isGroup ? membersOf(song.tracks, track.id).flatMap((t) => t.clips) : track.clips;
}

/** What a track's spectrum depends on: its clips and the files they play. */
function readKey(song: Song, track: Track): string {
  const files = new Map(song.takes.map((t) => [t.id, t.file]));
  return `${song.id}:${track.id}:${clipsOf(song, track).map((c) => `${files.get(c.takeId) ?? '?'}@${c.offset}+${c.length}`).join(',')}`;
}

async function readRecordings(song: Song, track: Track, storage: Storage): Promise<Read> {
  const takes = new Map(song.takes.map((t) => [t.id, t]));
  const clips = clipsOf(song, track).filter((c) => takes.has(c.takeId));
  let sum = emptySpectrumSum(READ_RATE);
  const ready = new Set<string>();
  for (const r of spectrumReads(clips)) {
    const path = storage.library.path(song.id, takes.get(r.takeId)!.file);
    if (!ready.has(path)) {
      await storage.ensureDownloaded(path);
      ready.add(path);
    }
    sum = addToSpectrum(sum, await readMono(path, READ_RATE, r.from, r.length));
  }
  return { spectrum: spectrumDb(sum), ringing: ringingPitch(sum) };
}

/**
 * Who is listening to the engine's spectrum, which has one target at a time: an EQ in the drawer of a wide
 * window can be open beside the whole mix's in the inspector. The newest on the whole mix has it, or else the
 * newest on a track, and it goes back to the one before when that one is done.
 */
const listeners: { target: string }[] = [];
const heardTarget = () => (listeners.some((l) => l.target === 'mix') ? 'mix' : listeners.at(-1)?.target ?? null);

/** Hears `target` while the transport runs, until what it gives is called. */
function listenToSpectrum(engine: NonNullable<typeof SongAudio>, target: string, onSamples: (samples: number[], rate: number) => void): () => void {
  const me = { target };
  listeners.push(me);
  engine.setSpectrum(heardTarget());
  const sub = engine.addListener('onSpectrum', (e) => {
    if (heardTarget() === target) onSamples(e.samples, e.rate);
  });
  return () => {
    sub.remove();
    listeners.splice(listeners.indexOf(me), 1);
    engine.setSpectrum(heardTarget());
  };
}

export function useSpectrum(source: SpectrumSource): SpectrumView {
  const engine = SongAudio;
  const target = source.kind === 'mix' ? 'mix' : source.kind === 'track' ? source.track.id : '';
  const latest = useRef(source);
  latest.current = source;

  // While playing: each block blended into the last, so it moves smoothly.
  const [live, setLive] = useState<Spectrum | null>(null);
  useEffect(() => {
    setLive(null);
    if (!engine || !source.live) return;
    return listenToSpectrum(engine, target, (samples, rate) => {
      const next = blockSpectrum(samples, rate);
      if (next) setLive((last) => blendSpectra(last, next));
    });
  }, [engine, source.live, target]);

  // Stopped: the track's recordings, read in pieces through the song.
  const key = source.kind === 'track' ? readKey(source.song, source.track) : null;
  const hasClips = source.kind === 'track' && clipsOf(source.song, source.track).length > 0;
  const group = source.kind === 'track' && !!source.track.isGroup;
  const [recordings, setRecordings] = useState<({ key: string; error: string | null } & Read) | null>(null);
  useEffect(() => {
    const s = latest.current;
    if (!engine || !key || s.kind !== 'track' || !s.storage || !hasClips) return;
    if (read.has(key)) {
      setRecordings({ key, ...read.get(key)!, error: null });
      return;
    }
    let current = true;
    void (async () => {
      try {
        const got = await readRecordings(s.song, s.track, s.storage!);
        read.set(key, got);
        if (read.size > KEEP) read.delete(read.keys().next().value!);
        // The panel may have closed, or the clips changed, while the recordings were read.
        if (current) setRecordings({ key, ...got, error: null });
      } catch (e) {
        if (current) setRecordings({ key, spectrum: null, ringing: null, error: failureText(s.track.isGroup ? "Couldn't read the recordings in this group." : "Couldn't read the recordings on this track.", e) });
      }
    })();
    return () => {
      current = false;
    };
  }, [engine, key, hasClips]);

  if (!engine) return { spectrum: null, ringing: null, note: 'The spectrum shows in the iPhone and Mac app, not in this preview.' };
  if (source.live) {
    return { spectrum: live, ringing: null, note: source.kind === 'mix' ? 'What you hear from the whole mix.' : group ? 'What you hear from this group, after its effects.' : 'What you hear from this track, after its effects.' };
  }
  if (source.kind === 'mix') return { spectrum: null, ringing: null, note: 'Play the song to see how loud each pitch is in the whole mix.' };
  if (source.kind === 'row') return { spectrum: null, ringing: null, note: "A drum row doesn't show which pitches are loud." };
  if (!hasClips) return { spectrum: null, ringing: null, note: group ? 'Put a track with recordings in this group to see how loud each pitch is in it.' : 'Record onto this track to see how loud each pitch is in it.' };
  const where = group ? 'in this group' : 'on this track';
  const now = recordings?.key === key ? recordings : null;
  if (!now) return { spectrum: null, ringing: null, note: `Reading the recordings ${where}…`, reading: true };
  if (now.error) return { spectrum: null, ringing: null, note: now.error, failed: true };
  if (!now.spectrum) return { spectrum: null, ringing: null, note: `The recordings ${where} are too quiet to show.` };
  return { spectrum: now.spectrum, ringing: now.ringing, note: `The recordings ${where}, over the whole song.` };
}

/** How much each block already in the mix's average still counts as the next comes in (about ten a second): it follows the last few seconds. */
const MIX_KEEP = 0.98;

/**
 * The whole mix's spectrum averaged over the last few seconds it was heard, for comparing it with a
 * reference (CompareGraph.tsx): listened to only while `listening`, and kept, not cleared, while it
 * isn't (the reference playing instead), so the graph still shows the mix. Null until some is heard.
 * It starts again when `since` changes (Match putting an EQ on the whole mix), so what it shows is the
 * mix as it sounds now, and `seconds` says how much of that has been heard.
 */
export function useMixAverage(listening: boolean, since: string): { spectrum: Spectrum | null; seconds: number } {
  const engine = SongAudio;
  const sum = useRef<SpectrumSum | null>(null);
  const heard = useRef(0);
  const [average, setAverage] = useState<{ since: string; spectrum: Spectrum | null; seconds: number }>({ since, spectrum: null, seconds: 0 });
  const started = useRef(since);
  if (started.current !== since) {
    started.current = since;
    sum.current = null;
    heard.current = 0;
  }
  useEffect(() => {
    if (!engine || !listening) return;
    return listenToSpectrum(engine, 'mix', (samples, rate) => {
      const last = sum.current && sum.current.rate === rate ? sum.current : emptySpectrumSum(rate);
      sum.current = addToSpectrum(fadedSpectrum(last, MIX_KEEP), samples);
      heard.current += rate > 0 ? samples.length / rate : 0;
      setAverage({ since: started.current, spectrum: spectrumDb(sum.current), seconds: heard.current });
    });
  }, [engine, listening]);
  // What was heard before `since` changed is the mix as it was: none of it counts.
  return average.since === since ? average : { spectrum: null, seconds: 0 };
}

