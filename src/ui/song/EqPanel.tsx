import React, { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import {
  EQ_KINDS,
  EQ_KIND_HINT,
  EQ_KIND_LABEL,
  EQ_MOST_BANDS,
  EQ_NARROWEST,
  EQ_RANGE,
  EQ_WIDEST,
  STARTING_BANDS,
  boostLabel,
  pitchLabel,
  pitchToSlider,
  sliderToPitch,
  widthReadout,
  withBandAdded,
  withBandChanged,
  withBandRemoved,
} from '../../core/eq';
import { CUT_DEEPEST, cutFallsShort, cutFor, cutOffered } from '../../core/spectrum';
import type { Eq, EqBand, EqBandKind } from '../../core/types';
import { useSpectrum, type SpectrumSource } from '../../state/spectrum';
import { Button, Segmented } from '../kit';
import { radius, size, space, stroke, useColors, weight } from '../theme';
import { HelpLabel, Level, SubLabel, Toggle } from './EffectParts';
import { EqBandChips } from './EqBandChips';
import { EqGraph } from './EqGraph';

/**
 * The EQ a track has and the whole mix has (src/core/eq.ts), while it's on: the graph with the spectrum
 * behind it (src/state/spectrum.ts), a pitch that rings out with a button to cut it, the bands as chips
 * with the picked one's settings, and the low cut. A drag or a slider moves the curve as it goes and
 * saves once it's let go.
 */
export function EqControls({ eq, onChange, spectrum }: { eq: Eq; onChange: (eq: Eq) => void; spectrum: SpectrumSource }) {
  const c = useColors();
  const view = useSpectrum(spectrum);
  const [selected, setSelected] = useState(Math.min(1, eq.bands.length - 1));
  // What the curve shows while a dot or a slider is moving, before it's saved.
  const [draft, setDraftState] = useState<Eq | null>(null);
  const draftRef = useRef<Eq | null>(null);
  const setDraft = (next: Eq | null) => {
    draftRef.current = next;
    setDraftState(next);
  };
  useEffect(() => setDraft(null), [eq]);
  const shown = draft ?? eq;
  const index = Math.min(selected, eq.bands.length - 1);
  const band = index >= 0 ? eq.bands[index] : null;
  // Where a band of this kind starts, for two quick taps on its Pitch and Width to go back to.
  const start = band ? STARTING_BANDS.find((b) => b.kind === band.kind) : undefined;
  const move = (changes: Partial<EqBand>) => setDraft(withBandChanged(draftRef.current ?? eq, index, changes));
  const save = (changes: Partial<EqBand>) => onChange(withBandChanged(eq, index, changes));

  const ring = view.ringing && cutOffered(eq, view.ringing) ? view.ringing : null;
  const full = eq.bands.length >= EQ_MOST_BANDS;

  return (
    <>
      <View style={{ gap: space.xs }}>
        <EqGraph
          eq={shown}
          spectrum={view.spectrum}
          ringing={ring}
          selected={index}
          onSelect={setSelected}
          onDrag={(i, changes) => setDraft(withBandChanged(draftRef.current ?? eq, i, changes))}
          onDragEnd={() => {
            if (draftRef.current) onChange(draftRef.current);
          }}
        />
        <Text style={{ color: c.inkSoft, fontSize: size.small }}>{view.note}</Text>
      </View>

      {ring ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md, borderRadius: radius.sm, backgroundColor: c.accentSoft }}>
          <View style={{ flex: 1, gap: space.xxs }}>
            <Text style={{ color: c.ink, fontSize: size.body, fontWeight: weight.semibold }}>Rings out at {pitchLabel(ring.at)}</Text>
            <Text style={{ color: c.inkSoft, fontSize: size.small }}>
              {full ? 'The EQ has all eight bands already. Remove one to cut this.' : 'Louder than the pitches around it all through the song.'}
            </Text>
            {!full && cutFallsShort(ring) ? <Text style={{ color: c.inkSoft, fontSize: size.small }}>The cut takes off {CUT_DEEPEST} dB, so it may still stand out.</Text> : null}
          </View>
          {full ? null : (
            <Button
              title="Cut it"
              kind="primary"
              small
              onPress={() => {
                onChange(withBandAdded(eq, cutFor(ring)));
                setSelected(eq.bands.length);
              }}
            />
          )}
        </View>
      ) : null}

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
        <View style={{ flex: 1 }}>
          <EqBandChips bands={eq.bands} selected={band ? index : -1} onPick={setSelected} onToggle={(i, on) => onChange(withBandChanged(eq, i, { on }))} />
        </View>
        {full ? null : (
          <Button
            title="Add a band"
            kind="ghost"
            small
            onPress={() => {
              onChange(withBandAdded(eq));
              setSelected(eq.bands.length);
            }}
          />
        )}
      </View>

      {band ? (
        <View style={{ gap: space.md }}>
          {band.on ? null : <Text style={{ color: c.inkSoft, fontSize: size.small }}>This band is off. Tap its dot to turn it on. Its settings are kept.</Text>}
          <HelpLabel name="Band type" text={EQ_KIND_HINT[band.kind]}>
            <SubLabel>Band type</SubLabel>
          </HelpLabel>
          <Segmented<EqBandKind> options={EQ_KINDS.map((k) => ({ value: k, label: EQ_KIND_LABEL[k] }))} value={band.kind} onChange={(kind) => save({ kind })} />
          <Level label="Pitch" value={pitchToSlider(band.at)} shown={(v) => pitchLabel(sliderToPitch(v))} resetTo={start ? pitchToSlider(start.at) : undefined} onMove={(v) => move({ at: sliderToPitch(v) })} onDone={(v) => save({ at: sliderToPitch(v) })} />
          <Level
            label="Boost or cut"
            value={band.db}
            min={-EQ_RANGE}
            max={EQ_RANGE}
            shown={boostLabel}
            resetTo={0}
            onMove={(db) => move({ db })}
            onDone={(db) => save({ db: Math.round(db) })}
          />
          {band.kind === 'bell' ? (
            <Level label="Width" value={band.width} min={EQ_NARROWEST} max={EQ_WIDEST} shown={widthReadout} resetTo={start?.width} onMove={(width) => move({ width })} onDone={(width) => save({ width: Math.round(width * 100) / 100 })} />
          ) : null}
          <Button title="Remove band" kind="danger" small onPress={() => onChange(withBandRemoved(eq, index))} style={{ alignSelf: 'flex-start' }} />
        </View>
      ) : null}

      {/* Indented with a rule beside it: it belongs to the EQ above, not to the next effect's row. */}
      <View style={{ marginLeft: space.sm, paddingLeft: space.md, borderLeftWidth: stroke.ring, borderLeftColor: c.border }}>
        <Toggle title="Cut low rumble" on={eq.lowCut} onToggle={(lowCut) => onChange({ ...eq, lowCut })} />
      </View>
    </>
  );
}
