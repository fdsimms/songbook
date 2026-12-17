import React, { useState } from 'react';
import { Text, View } from 'react-native';
import {
  ATTACK_LABEL,
  COMPRESSION_ATTACKS,
  COMPRESSION_HIGHEST,
  COMPRESSION_LOWEST,
  COMPRESSION_RELEASES,
  DEFAULT_EFFECTS,
  MAKEUP_MOST,
  RELEASE_LABEL,
  compressionMakeup,
  compressionReadout,
  compressionSummary,
  compressionThreshold,
  makeupLabel,
  thresholdLabel,
  withCompressionAmount,
} from '../../core/effects';
import { squeezeFill, squeezeLabel } from '../../core/meters';
import type { TrackEffects } from '../../core/types';
import { useCompressionMeter } from '../../state/meters';
import { Body, Segmented } from '../kit';
import { radius, size, space, tabular, useColors } from '../theme';
import { Fold, HelpLabel, Level, SubLabel, typedDb } from './EffectParts';

type Compression = TrackEffects['compression'];

/**
 * The compression card's settings (Effects.tsx): Amount, the meter of how much it's turning down while
 * the song plays, and under More controls where it starts, how far it turns back up, attack and release.
 * Where it starts and how far it turns back up follow Amount until one is set by hand, and moving Amount
 * takes over both again (src/core/effects.ts `withCompressionAmount`).
 */
export function CompressionControls({ trackId, compression: comp, onChange }: { trackId: string; compression: Compression; onChange: (compression: Compression) => void }) {
  const [fine, setFine] = useState(false);
  const set = (changes: Partial<Compression>) => onChange({ ...comp, ...changes });
  const threshold = compressionThreshold(comp);
  const makeup = compressionMakeup(comp);
  const byHand = comp.makeup !== undefined;
  return (
    <>
      <Level label="Amount" value={comp.amount} shown={(v) => compressionReadout(comp, v)} resetTo={DEFAULT_EFFECTS.compression.amount} onDone={(amount) => onChange(withCompressionAmount(comp, amount))} />
      <CompressionMeter trackId={trackId} />
      <Fold plain title="More controls" summary={compressionSummary(comp)} open={fine} onOpen={setFine}>
        <View style={{ gap: space.xs }}>
          <Level
            typed={typedDb}
            label="Starts turning down at"
            value={threshold}
            min={COMPRESSION_LOWEST}
            max={COMPRESSION_HIGHEST}
            shown={thresholdLabel}
            resetTo={compressionThreshold({ amount: comp.amount })}
            onDone={(db) => set({ threshold: Math.round(db) })}
          />
          <Body soft>
            {comp.threshold === undefined
              ? 'Set by Amount. Anything louder than this is turned down.'
              : 'Set by hand. Anything louder than this is turned down. Moving Amount sets it again.'}
          </Body>
        </View>
        <View style={{ gap: space.xs }}>
          <HelpLabel
            name="Turn it back up"
            text={
              byHand
                ? 'Turns the whole track up by this much after the loud parts are turned down. Moving Amount goes back to turning it up by what it took off.'
                : "Turns the track up by about as much as it turns the loud parts down, so it isn't quieter."
            }
          >
            <SubLabel>Turn it back up</SubLabel>
          </HelpLabel>
          <Segmented
            options={[
              { value: 'auto', label: 'By what it took off' },
              { value: 'hand', label: 'By hand' },
            ]}
            value={byHand ? 'hand' : 'auto'}
            onChange={(v) => {
              if (v === 'hand') set({ makeup });
              else {
                const { makeup: _makeup, ...rest } = comp;
                onChange(rest);
              }
            }}
          />
          {byHand ? (
            <>
              <Level typed={typedDb} label="Turned back up by" value={makeup} max={MAKEUP_MOST} shown={makeupLabel} resetTo={compressionMakeup({ amount: comp.amount, threshold: comp.threshold })} onDone={(db) => set({ makeup: Math.round(db * 2) / 2 })} />
            </>
          ) : (
            <Body soft>{`Now ${makeupLabel(makeup)}.`}</Body>
          )}
        </View>
        <View style={{ gap: space.xs }}>
          <HelpLabel name="Attack" text="How quickly it turns a loud note down. Slow lets the start of each note through, so strums and drums keep their punch.">
            <SubLabel>Attack</SubLabel>
          </HelpLabel>
          <Segmented options={COMPRESSION_ATTACKS.map((a) => ({ value: a, label: ATTACK_LABEL[a] }))} value={comp.attack} onChange={(attack) => set({ attack })} />
        </View>
        <View style={{ gap: space.xs }}>
          <HelpLabel name="Release" text="How quickly it lets go after. Long sounds smoother. Short sounds livelier.">
            <SubLabel>Release</SubLabel>
          </HelpLabel>
          <Segmented options={COMPRESSION_RELEASES.map((r) => ({ value: r, label: RELEASE_LABEL[r] }))} value={comp.release} onChange={(release) => set({ release })} />
        </View>
      </Fold>
    </>
  );
}

/** "Turning down": how many dB the compressor takes off the loud parts right now, from the engine's meters. */
function CompressionMeter({ trackId }: { trackId: string }) {
  const c = useColors();
  const db = useCompressionMeter(trackId);
  return (
    <View style={{ gap: space.xs }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <SubLabel>Turning down</SubLabel>
        {db !== null ? <Text style={{ color: c.ink, fontSize: size.small, ...tabular }}>{squeezeLabel(db)}</Text> : null}
      </View>
      <View style={{ height: 8, borderRadius: radius.pill, backgroundColor: c.fill, overflow: 'hidden' }}>
        <View style={{ height: 8, borderRadius: radius.pill, width: `${Math.round(squeezeFill(db ?? 0) * 100)}%`, backgroundColor: c.accent }} />
      </View>
      <Body soft>{db !== null ? 'How much it is turning the loud parts down right now.' : 'Shows how much it turns down while the song plays.'}</Body>
    </View>
  );
}
