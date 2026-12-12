import React, { useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { failureText } from '../../core/failure';
import { replaceClipWith } from '../../core/song';
import {
  DEFAULT_GRID,
  DEFAULT_STRENGTH,
  ONSET_BUCKET,
  piecesIntact,
  rejoinTightened,
  STRENGTH_LEAST,
  STRENGTH_MOST,
  strengthName,
  strengthOf,
  TIGHTEN_GRIDS,
  tightenClip,
  tightenedText,
  tightenHint,
  type Tightened,
  type TightenGrid,
} from '../../core/tighten';
import { playedFile } from '../../core/timeline';
import type { Clip, Song } from '../../core/types';
import { newId } from '../../core/id';
import { readPeaks } from '../../state/peaks';
import type { Storage } from '../../state/storage';
import type { Change } from '../../state/useSong';
import { Body, Button, Segmented, Slider } from '../kit';
import { size, space, useColors, weight } from '../theme';

const sameClip = (a: Clip, b: Clip) => a.start === b.start && a.offset === b.offset && a.length === b.length && a.takeId === b.takeId;

/**
 * Tightening a clip to the beat, in its panel on Layers (src/core/tighten.ts): what the notes go
 * toward, how far, and the button. Needs the song's tempo.
 */
export function TightenClip({ song, clip, storage, change, disabled }: { song: Song; clip: Clip; storage: Storage | null; change: Change; disabled: boolean }) {
  const c = useColors();
  const [grid, setGrid] = useState<TightenGrid>(DEFAULT_GRID);
  const [strength, setStrength] = useState(DEFAULT_STRENGTH);
  const [busy, setBusy] = useState(false);
  // What the last press said, for the clip it was about, while the pieces it made are there: another clip, another
  // choice or an Undo says what it would do instead.
  const [said, setSaid] = useState<{ clipId: string; text: string; pieces?: Clip[] } | null>(null);
  // The tightenings made here, latest last: pressing again (with another strength, say) starts over from the clip
  // as it was, after an Undo too.
  const made = useRef<{ original: Clip; pieces: Clip[] }[]>([]);
  const gridName = TIGHTEN_GRIDS.find((g) => g.beats === grid)!.name;
  const bpm = song.bpm && song.bpm > 0 ? song.bpm : null;
  const shown = said && said.clipId === clip.id && (!said.pieces || piecesIntact(song, said.pieces));
  const hint = shown ? said.text : bpm ? tightenHint(strength, gridName) : "Tightening needs the song's tempo, set on its Lyrics tab.";

  const tighten = async () => {
    const track = song.tracks.find((t) => t.clips.some((x) => x.id === clip.id));
    const take = song.takes.find((t) => t.id === clip.takeId);
    if (!bpm || !track || !take || !storage) return;
    setBusy(true);
    try {
      const levels = await readPeaks(storage.library.path(song.id, playedFile(track, take)), storage.ensureDownloaded, ONSET_BUCKET);
      let result: Tightened | null = null;
      let pieces: Clip[] | undefined;
      change(
        (s) => {
          const now = s.tracks.flatMap((t) => t.clips).find((x) => x.id === clip.id);
          if (!now || !sameClip(now, clip)) return s;
          const earlier = [...made.current].reverse().find((m) => m.pieces[0].id === clip.id && piecesIntact(s, m.pieces));
          const rejoined = earlier ? rejoinTightened(s, earlier.original, earlier.pieces, new Date()) : null;
          const target = rejoined && earlier ? earlier.original : now;
          const r = tightenClip({ clip: target, levels, bucket: ONSET_BUCKET, bpm, beats: grid, strength, newId });
          result = r;
          if (r.moved === 0) return rejoined ?? s;
          pieces = r.clips;
          made.current = [...made.current, { original: target, pieces: r.clips }].slice(-20);
          return replaceClipWith(rejoined ?? s, target.id, r.clips, new Date());
        },
        { now: true },
      );
      const done = result as Tightened | null;
      setSaid({ clipId: clip.id, pieces, text: done ? tightenedText(done, gridName) : 'The clip changed while it was being read. Try again.' });
    } catch (e) {
      setSaid({ clipId: clip.id, text: failureText("Couldn't read the recording.", e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: space.md, borderTopWidth: 1, borderTopColor: c.border, paddingTop: space.md }}>
      <Text style={{ color: c.ink, fontSize: size.body, fontWeight: weight.semibold }}>Tighten to the beat</Text>
      <View style={{ gap: space.xs + 2 }}>
        <Text style={{ color: c.inkSoft, fontSize: size.small, fontWeight: weight.medium }}>Toward the nearest</Text>
        <Segmented
          options={TIGHTEN_GRIDS.map((g) => ({ value: String(g.beats), label: g.title }))}
          value={String(grid)}
          onChange={(v) => {
            setGrid(Number(v) as TightenGrid);
            setSaid(null);
          }}
        />
      </View>
      <View style={{ gap: space.xs }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text style={{ color: c.inkSoft, fontSize: size.small, fontWeight: weight.medium }}>Strength</Text>
          <Text style={{ color: c.ink, fontSize: size.small }}>{strengthName(strength)}</Text>
        </View>
        <Slider
          label="Strength"
          value={strength}
          min={STRENGTH_LEAST}
          max={STRENGTH_MOST}
          onChange={(v) => {
            setStrength(strengthOf(v));
            setSaid(null);
          }}
        />
      </View>
      <Body soft>{hint}</Body>
      <View style={{ flexDirection: 'row' }}>
        <Button title="Tighten" icon="metronome" small busy={busy} disabled={disabled || busy || !bpm || !storage} onPress={() => void tighten()} />
      </View>
    </View>
  );
}
