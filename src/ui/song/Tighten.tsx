import React, { useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { MOST_SWING, swingLabel } from '../../core/drums';
import { failureText } from '../../core/failure';
import {
  DEFAULT_GRID,
  DEFAULT_STRENGTH,
  gridName,
  ONSET_BUCKET,
  piecesIntact,
  STRENGTH_LEAST,
  STRENGTH_MOST,
  strengthReadout,
  strengthOf,
  swingApplies,
  TIGHTEN_GRIDS,
  tightenedText,
  tightenFiles,
  tightenHint,
  tightenInSong,
  type ClipTightening,
  type TightenGrid,
  type TrackTightened,
} from '../../core/tighten';
import type { Clip, Song } from '../../core/types';
import { newId } from '../../core/id';
import { readPeaks } from '../../state/peaks';
import type { Storage } from '../../state/storage';
import type { Change } from '../../state/useSong';
import { clampTyped } from '../../core/typedValue';
import { Body, Button, Segmented, Slider } from '../kit';
import { TypedValue } from '../TypedValue';
import { size, space, useColors, weight } from '../theme';
import { OpenSongDetails } from './SongDetails';

/**
 * Tightening a clip, or every clip on its track, to the beat, in the clip's panel on Layers
 * (src/core/tighten.ts): which clips, what the notes go toward (swung or not), how far, and the
 * button. Needs the song's tempo.
 */
export function TightenClip({ song, clip, storage, change, disabled }: { song: Song; clip: Clip; storage: Storage | null; change: Change; disabled: boolean }) {
  const c = useColors();
  const [whole, setWhole] = useState(false);
  const [grid, setGrid] = useState<TightenGrid>(DEFAULT_GRID);
  const [swing, setSwing] = useState(0);
  const [strength, setStrength] = useState(DEFAULT_STRENGTH);
  const [busy, setBusy] = useState(false);
  // What the last press said, for the clip it was about, while the pieces it made are there: another clip, another
  // choice or an Undo says what it would do instead.
  const [said, setSaid] = useState<{ clipId: string; text: string; pieces?: Clip[] } | null>(null);
  // The tightenings made here, latest last: pressing again (with another strength, say) starts over from the clips
  // as they were, after an Undo too.
  const made = useRef<ClipTightening[]>([]);
  const track = song.tracks.find((t) => t.clips.some((x) => x.id === clip.id));
  // With one clip on the track, the clip is the whole track: no choice to make.
  const canWhole = !!track && track.clips.length > 1;
  const isWhole = whole && canWhole;
  const name = gridName(grid, swing);
  const bpm = song.bpm && song.bpm > 0 ? song.bpm : null;
  const shown = said && said.clipId === clip.id && (!said.pieces || piecesIntact(song, said.pieces));
  const hint = shown
    ? said.text
    : bpm
      ? tightenHint(strength, name, isWhole && track ? track.name : null)
      : "Tightening needs the song's tempo. Set one in Song details.";
  const changed = () => setSaid(null);

  const tighten = async () => {
    if (!bpm || !storage) return;
    const files = tightenFiles(song, clip.id, isWhole);
    if (files.length === 0) return;
    setBusy(true);
    try {
      const read = await Promise.all(files.map((file) => readPeaks(storage.library.path(song.id, file), storage.ensureDownloaded, ONSET_BUCKET)));
      const levels = Object.fromEntries(files.map((file, i) => [file, read[i]]));
      let result: TrackTightened | null = null;
      let pieces: Clip[] = [];
      // The song as it is now: what changed while the recordings were read is tightened as it is.
      change(
        (s) => {
          const out = tightenInSong({ song: s, clipId: clip.id, whole: isWhole, made: made.current, levels, bpm, beats: grid, swing, strength, newId, now: new Date() });
          if (!out) return s;
          result = out.result;
          pieces = out.pieces;
          made.current = out.made;
          return out.song;
        },
        { now: true },
      );
      const done = result as TrackTightened | null;
      setSaid(
        done
          ? { clipId: clip.id, pieces: pieces.length > 0 ? pieces : undefined, text: tightenedText(done, name, isWhole) }
          : { clipId: clip.id, text: 'The clip was removed before it could be tightened, so nothing changed.' },
      );
    } catch (e) {
      setSaid({ clipId: clip.id, text: failureText("Couldn't read the recording.", e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: space.md, borderTopWidth: 1, borderTopColor: c.border, paddingTop: space.md }}>
      <Text style={{ color: c.ink, fontSize: size.body, fontWeight: weight.semibold }}>Tighten to the beat</Text>
      {canWhole ? (
        <View style={{ gap: space.xs + 2 }}>
          <Text style={{ color: c.inkSoft, fontSize: size.small, fontWeight: weight.medium }}>Tighten</Text>
          <Segmented
            options={[
              { value: 'clip', label: 'This clip' },
              { value: 'track', label: 'Whole track' },
            ]}
            value={isWhole ? 'track' : 'clip'}
            onChange={(v) => {
              setWhole(v === 'track');
              changed();
            }}
          />
        </View>
      ) : null}
      <View style={{ gap: space.xs + 2 }}>
        <Text style={{ color: c.inkSoft, fontSize: size.small, fontWeight: weight.medium }}>Toward the nearest</Text>
        <Segmented
          options={TIGHTEN_GRIDS.map((g) => ({ value: String(g.beats), label: g.title }))}
          value={String(grid)}
          onChange={(v) => {
            setGrid(Number(v) as TightenGrid);
            changed();
          }}
        />
      </View>
      {swingApplies(grid) ? (
        <View style={{ gap: space.xs }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={{ color: c.inkSoft, fontSize: size.small, fontWeight: weight.medium }}>Swing</Text>
            <TypedValue
              label="Swing"
              unit="%"
              shown={swingLabel(swing)}
              initial={String(Math.round(swing * 100))}
              onCommit={(percent) => {
                setSwing(Math.round(clampTyped(percent, 0, MOST_SWING * 100)) / 100);
                changed();
              }}
            />
          </View>
          <Slider
            label="Swing"
            value={swing}
            resetTo={0}
            min={0}
            max={MOST_SWING}
            onChange={(v) => {
              setSwing(Math.round(v * 100) / 100);
              changed();
            }}
          />
        </View>
      ) : null}
      <View style={{ gap: space.xs }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text style={{ color: c.inkSoft, fontSize: size.small, fontWeight: weight.medium }}>Strength</Text>
          <Text style={{ color: c.ink, fontSize: size.small }}>{strengthReadout(strength)}</Text>
        </View>
        <Slider
          label="Strength"
          value={strength}
          resetTo={DEFAULT_STRENGTH}
          min={STRENGTH_LEAST}
          max={STRENGTH_MOST}
          onChange={(v) => {
            setStrength(strengthOf(v));
            changed();
          }}
        />
      </View>
      <Body soft>{hint}</Body>
      {!bpm && !shown ? <OpenSongDetails /> : null}
      <View style={{ flexDirection: 'row' }}>
        <Button title="Tighten" icon="metronome" small busy={busy} disabled={disabled || busy || !bpm || !storage} onPress={() => void tighten()} />
      </View>
    </View>
  );
}
