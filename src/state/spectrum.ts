import { useEffect, useRef, useState } from 'react';
import { SongAudio } from '../../modules/song-audio';
import { failureText } from '../core/failure';
import { pcmFromBase64 } from '../core/pcm';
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
import type { Song, Track } from '../core/types';
import type { Storage } from './storage';

/**
 * The spectrum behind an EQ's curve (src/core/spectrum.ts): while the song plays, what the engine
 * hears from the track or the whole mix (`setSpectrum`, `onSpectrum`); when it's stopped, a track's
 * recordings, read once and kept while their clips stay as they are.
 */

export type SpectrumSource =
  | { kind: 'track'; song: Song; track: Track; storage: Storage | null; live: boolean }
  | { kind: 'mix'; live: boolean };

export interface SpectrumView {
  spectrum: Spectrum | null;
  /** What the graph shows, or why it shows nothing. */
  note: string;
  /** A pitch that rings out in the recordings (only while stopped). */
  ringing: Ringing | null;
}

/** Recordings already read, by `readKey`. A few songs' worth. */
const read = new Map<string, Spectrum | null>();
const KEEP = 24;

/** What a track's spectrum depends on: its clips and the files they play. */
function readKey(song: Song, track: Track): string {
  const files = new Map(song.takes.map((t) => [t.id, t.file]));
  return `${song.id}:${track.id}:${track.clips.map((c) => `${files.get(c.takeId) ?? '?'}@${c.offset}+${c.length}`).join(',')}`;
}

async function readRecordings(song: Song, track: Track, storage: Storage): Promise<Spectrum | null> {
  const engine = SongAudio!;
  const takes = new Map(song.takes.map((t) => [t.id, t]));
  const clips = track.clips.filter((c) => takes.has(c.takeId));
  let sum = emptySpectrumSum(READ_RATE);
  const ready = new Set<string>();
  for (const r of spectrumReads(clips)) {
    const path = storage.library.path(song.id, takes.get(r.takeId)!.file);
    if (!ready.has(path)) {
      await storage.ensureDownloaded(path);
      ready.add(path);
    }
    sum = addToSpectrum(sum, pcmFromBase64(await engine.readSamples(path, READ_RATE, r.from, r.length)));
  }
  return spectrumDb(sum);
}

export function useSpectrum(source: SpectrumSource): SpectrumView {
  const engine = SongAudio;
  const target = source.kind === 'mix' ? 'mix' : source.track.id;
  const latest = useRef(source);
  latest.current = source;

  // While playing: each block blended into the last, so it moves smoothly.
  const [live, setLive] = useState<Spectrum | null>(null);
  useEffect(() => {
    setLive(null);
    if (!engine || !source.live) return;
    engine.setSpectrum(target);
    const sub = engine.addListener('onSpectrum', (e) => {
      const next = blockSpectrum(e.samples, e.rate);
      if (next) setLive((last) => blendSpectra(last, next));
    });
    return () => {
      sub.remove();
      engine.setSpectrum(null);
    };
  }, [engine, source.live, target]);

  // Stopped: the track's recordings, read in pieces through the song.
  const key = source.kind === 'track' ? readKey(source.song, source.track) : null;
  const hasClips = source.kind === 'track' && source.track.clips.length > 0;
  const [recordings, setRecordings] = useState<{ key: string; spectrum: Spectrum | null; error: string | null } | null>(null);
  useEffect(() => {
    const s = latest.current;
    if (!engine || !key || s.kind !== 'track' || !s.storage || !hasClips) return;
    if (read.has(key)) {
      setRecordings({ key, spectrum: read.get(key)!, error: null });
      return;
    }
    let current = true;
    void (async () => {
      try {
        const spectrum = await readRecordings(s.song, s.track, s.storage!);
        read.set(key, spectrum);
        if (read.size > KEEP) read.delete(read.keys().next().value!);
        // The panel may have closed, or the clips changed, while the recordings were read.
        if (current) setRecordings({ key, spectrum, error: null });
      } catch (e) {
        if (current) setRecordings({ key, spectrum: null, error: failureText("Couldn't read the recordings on this track.", e) });
      }
    })();
    return () => {
      current = false;
    };
  }, [engine, key, hasClips]);

  if (!engine) return { spectrum: null, ringing: null, note: 'The spectrum shows in the iPhone and Mac app, not in this preview.' };
  if (source.live) {
    return { spectrum: live, ringing: null, note: source.kind === 'mix' ? 'What you hear from the whole mix.' : 'What you hear from this track, after its effects.' };
  }
  if (source.kind === 'mix') return { spectrum: null, ringing: null, note: 'Play the song to see how loud each pitch is in the whole mix.' };
  if (!hasClips) return { spectrum: null, ringing: null, note: 'Record onto this track to see how loud each pitch is in it.' };
  const now = recordings?.key === key ? recordings : null;
  if (!now) return { spectrum: null, ringing: null, note: 'Reading the recordings on this track…' };
  if (now.error) return { spectrum: null, ringing: null, note: now.error };
  if (!now.spectrum) return { spectrum: null, ringing: null, note: 'The recordings on this track are too quiet to show.' };
  return { spectrum: now.spectrum, ringing: ringingPitch(now.spectrum), note: 'The recordings on this track, over the whole song.' };
}

/** How much each block already in the mix's average still counts as the next comes in (about ten a second): it follows the last few seconds. */
const MIX_KEEP = 0.98;

/**
 * The whole mix's spectrum averaged over the last few seconds it was heard, for comparing it with a
 * reference (CompareGraph.tsx): listened to only while `listening`, and kept, not cleared, while it
 * isn't (the reference playing instead), so the graph still shows the mix. Null until some is heard.
 */
export function useMixAverage(listening: boolean): Spectrum | null {
  const engine = SongAudio;
  const sum = useRef<SpectrumSum | null>(null);
  const [average, setAverage] = useState<Spectrum | null>(null);
  useEffect(() => {
    if (!engine || !listening) return;
    engine.setSpectrum('mix');
    const sub = engine.addListener('onSpectrum', (e) => {
      const last = sum.current && sum.current.rate === e.rate ? sum.current : emptySpectrumSum(e.rate);
      sum.current = addToSpectrum(fadedSpectrum(last, MIX_KEEP), e.samples);
      setAverage(spectrumDb(sum.current));
    });
    return () => {
      sub.remove();
      engine.setSpectrum(null);
    };
  }, [engine, listening]);
  return average;
}

