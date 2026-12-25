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
} from '../../core/tighten';
import { pickedToStart, tightenTogether, togetherHint, togetherText, tracksUnder } from '../../core/tightenTogether';
import type { Clip, Song } from '../../core/types';
import { newId } from '../../core/id';
import { readPeaks } from '../../state/peaks';
import type { Storage } from '../../state/storage';
import type { Change } from '../../state/useSong';
import { clampTyped } from '../../core/typedValue';
import { Body, Button, Label, Segmented, Slider } from '../kit';
import { TypedValue } from '../TypedValue';
import { size, space, useColors, weight } from '../theme';
import { SetTempo } from './SetTempo';
import { TightenTracks } from './TightenTracks';

/**
 * Tightening a clip, every clip on its track, or the clip and what's under it on other tracks
 * (src/core/tightenTogether.ts), to the beat, in the clip's panel on Layers (src/core/tighten.ts): which clips, what the notes go toward (swung or not), how far, and the
 * button. Needs the song's tempo.
 */
export function TightenClip({ song, clip, storage, change, disabled }: { song: Song; clip: Clip; storage: Storage | null; change: Change; disabled: boolean }) {
  const c = useColors();
  const [scope, setScope] = useState<'clip' | 'track' | 'tracks'>('clip');
  // The other tracks picked, by the clip they were picked for: another clip has others under it.
  const [picks, setPicks] = useState<{ clipId: string; ids: string[] } | null>(null);
  const [grid, setGrid] = useState<TightenGrid>(DEFAULT_GRID);
  const [swing, setSwing] = useState(0);
  const [strength, setStrength] = useState(DEFAULT_STRENGTH);
  const [busy, setBusy] = useState(false);
  // What the last press said, for the clip it was about, while the pieces it made are there: another clip, another
  // choice or an Undo says what it would do instead.
  const [said, setSaid] = useState<{ clipId: string; text: string; pieces?: Clip[][] } | null>(null);
  // The tightenings made here, latest last: pressing again (with another strength, say) starts over from the clips
  // as they were, after an Undo too.
  const made = useRef<ClipTightening[]>([]);
  const track = song.tracks.find((t) => t.clips.some((x) => x.id === clip.id));
  const others = tracksUnder(song, clip);
  // With one clip on the track, the clip is the whole track, and with nothing under it no other track can go with it: only the choices there are.
  const scopes = [
    { value: 'clip' as const, label: 'This clip' },
    ...(track && track.clips.length > 1 ? [{ value: 'track' as const, label: 'Whole track' }] : []),
    ...(others.length > 0 ? [{ value: 'tracks' as const, label: 'Several tracks' }] : []),
  ];
  const doing = scopes.some((s) => s.value === scope) ? scope : 'clip';
  const isWhole = doing === 'track';
  const picked = (picks?.clipId === clip.id ? picks.ids : pickedToStart(song, clip)).filter((id) => others.some((t) => t.id === id));
  const name = gridName(grid, swing);
  const bpm = song.bpm && song.bpm > 0 ? song.bpm : null;
  const shown = said && said.clipId === clip.id && (!said.pieces || said.pieces.every((p) => piecesIntact(song, p)));
  const hint = shown
    ? said.text
    : bpm
      ? doing === 'tracks' && track
        ? togetherHint(strength, name, track.name, picked.length)
        : tightenHint(strength, name, isWhole && track ? track.name : null)
      : "Tightening needs the song's tempo.";
  const changed = () => setSaid(null);

  const tighten = async () => {
    if (!bpm || !storage) return;
    const files = tightenFiles(song, clip.id, isWhole);
    if (files.length === 0) return;
    setBusy(true);
    try {
      const read = await Promise.all(files.map((file) => readPeaks(storage.library.path(song.id, file), storage.ensureDownloaded, ONSET_BUCKET)));
      const levels = Object.fromEntries(files.map((file, i) => [file, read[i]]));
      let text: string | null = null;
      let pieces: Clip[][] = [];
      // The song as it is now: what changed while the recordings were read is tightened as it is.
      change(
        (s) => {
          const how = { song: s, clipId: clip.id, made: made.current, levels, bpm, grid, swing, strength, newId, now: new Date() };
          if (doing === 'tracks') {
            const out = tightenTogether({ ...how, trackIds: picked });
            if (!out) return s;
            text = togetherText(out.result, name);
            pieces = out.pieces;
            made.current = out.made;
            return out.song;
          }
          const out = tightenInSong({ ...how, whole: isWhole });
          if (!out) return s;
          text = tightenedText(out.result, name, isWhole);
          pieces = out.pieces.length > 0 ? [out.pieces] : [];
          made.current = out.made;
          return out.song;
        },
        { now: true },
      );
      setSaid({ clipId: clip.id, pieces: pieces.length > 0 ? pieces : undefined, text: text ?? 'The clip was removed before it could be tightened, so nothing changed.' });
    } catch (e) {
      setSaid({ clipId: clip.id, text: failureText("Couldn't read the recording.", e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: space.md, borderTopWidth: 1, borderTopColor: c.border, paddingTop: space.md }}>
      <Text style={{ color: c.ink, fontSize: size.body, fontWeight: weight.semibold }}>Tighten to the beat</Text>
      {scopes.length > 1 ? (
        <View style={{ gap: space.xsm }}>
          <Label>Tighten</Label>
          <Segmented
            options={scopes}
            value={doing}
            onChange={(v) => {
              setScope(v);
              changed();
            }}
          />
          {doing === 'tracks' && track ? (
            <TightenTracks
              song={song}
              own={track}
              others={others}
              picked={picked}
              disabled={disabled || busy}
              onPick={(ids) => {
                setPicks({ clipId: clip.id, ids });
                changed();
              }}
            />
          ) : null}
        </View>
      ) : null}
      <View style={{ gap: space.xsm }}>
        <Label>Toward the nearest</Label>
        <Segmented
          options={TIGHTEN_GRIDS.map((g) => ({ value: String(g.grid), label: g.title }))}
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
            <Label>Swing</Label>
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
          <Label>Strength</Label>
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
      {!bpm && !shown ? <SetTempo song={song} change={change} disabled={disabled} /> : null}
      <View style={{ flexDirection: 'row' }}>
        <Button title="Tighten" icon="metronome" small busy={busy} disabled={disabled || busy || !bpm || !storage || (doing === 'tracks' && picked.length === 0)} onPress={() => void tighten()} />
      </View>
    </View>
  );
}
