import React, { useRef, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { prettyAccidentals } from '../../core/chords';
import { detectableTakes, guessed, sureLine } from '../../core/detect';
import { editSong } from '../../core/song';
import { detectUnavailable, listenToTake, type Heard } from '../../state/detect';
import { useApp } from '../../state/AppState';
import type { Change } from '../../state/useSong';
import { Button, Card, Chips } from '../kit';
import { size, space, useColors, weight } from '../theme';

/**
 * "Work out from a take" in Song details: listens to a take (the newest, or one picked from the latest
 * few) and offers the tempo and key it hears, each with a Use button. It never changes the song by
 * itself (src/core/detect.ts, src/state/detect.ts).
 */
const PICKABLE = 4;

export function DetectPanel({ song, change, disabled }: { song: Parameters<typeof detectableTakes>[0] & Parameters<typeof editSong>[0]; change: Change; disabled: boolean }) {
  const c = useColors();
  const { storage } = useApp();
  const takes = detectableTakes(song);
  const [pickedId, setPickedId] = useState<string | null>(null);
  const take = takes.find((t) => t.id === pickedId) ?? takes[0] ?? null;
  const [busy, setBusy] = useState(false);
  const [heard, setHeard] = useState<Heard | null>(null);
  // A second tap, or a tap after the song changed, must not let an older answer land on a newer one.
  const run = useRef(0);
  const unavailable = detectUnavailable();

  async function listen() {
    if (!take || !storage || busy) return;
    const mine = ++run.current;
    setBusy(true);
    setHeard(null);
    const result = await listenToTake(song, take, storage);
    if (run.current !== mine) return;
    setBusy(false);
    setHeard(result);
  }

  const use = (changes: Parameters<typeof editSong>[1]) => change((s) => editSong(s, changes, new Date()));

  return (
    <View style={{ gap: space.sm }}>
      {takes.length > 1 ? (
        <Chips
          options={takes.slice(0, PICKABLE).map((t) => ({ value: t.id, title: t.name }))}
          value={take?.id ?? null}
          onPick={(id) => {
            run.current++;
            setBusy(false);
            setPickedId(id);
            setHeard(null);
          }}
          label={(t) => `Listen to ${t}`}
          disabled={busy}
        />
      ) : null}
      <Button
        title={busy ? 'Listening' : 'Work out from a take'}
        icon="waveform"
        kind="primary"
        accessibilityLabel={take ? `Work out the key and tempo from ${take.name}` : 'Work out the key and tempo from a take'}
        disabled={!take || !storage || busy || disabled || !!unavailable}
        onPress={() => void listen()}
      />
      {unavailable ? (
        <Text style={{ color: c.inkFaint, fontSize: size.small }}>{unavailable}</Text>
      ) : !take ? (
        <Text style={{ color: c.inkFaint, fontSize: size.small }}>Record a take first, then it can work out the key and tempo.</Text>
      ) : null}
      {busy ? <ActivityIndicator size="small" color={c.inkSoft} style={{ alignSelf: 'flex-start' }} /> : null}
      {heard && !heard.ok ? <Text style={{ color: c.danger, fontSize: size.small }}>{heard.reason}</Text> : null}
      {heard && heard.ok ? (
        <Card style={{ padding: space.md, gap: space.md }}>
          <Text style={{ color: c.inkFaint, fontSize: size.small }}>{`Heard in ${heard.take.name}`}</Text>
          <Result
            what="Key"
            guess={guessed(heard.key) ? { value: prettyAccidentals(heard.key.key), lines: [sureLine(heard.key.sure), ...(heard.key.alsoCouldBe ? [`Could also be ${prettyAccidentals(heard.key.alsoCouldBe)}.`] : [])] } : null}
            reason={guessed(heard.key) ? '' : heard.key.reason}
            used={guessed(heard.key) && song.key === heard.key.key}
            onUse={() => guessed(heard.key) && use({ key: heard.key.key })}
          />
          <Result
            what="Tempo"
            guess={guessed(heard.tempo) ? { value: `${heard.tempo.bpm} BPM`, lines: [sureLine(heard.tempo.sure)] } : null}
            reason={guessed(heard.tempo) ? '' : heard.tempo.reason}
            used={guessed(heard.tempo) && song.bpm === heard.tempo.bpm}
            onUse={() => guessed(heard.tempo) && use({ bpm: heard.tempo.bpm })}
          />
          <Text style={{ color: c.inkFaint, fontSize: size.small }}>Nothing changes until you tap Use.</Text>
        </Card>
      ) : null}
    </View>
  );
}

function Result({ what, guess, reason, used, onUse }: { what: string; guess: { value: string; lines: string[] } | null; reason: string; used: boolean; onUse: () => void }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ color: c.inkFaint, fontSize: size.small }}>{what}</Text>
        {guess ? (
          <>
            <Text style={{ color: c.ink, fontSize: size.heading, fontWeight: weight.semibold }}>{guess.value}</Text>
            {guess.lines.map((l) => (
              <Text key={l} style={{ color: c.inkSoft, fontSize: size.small }}>
                {l}
              </Text>
            ))}
          </>
        ) : (
          <Text style={{ color: c.inkSoft, fontSize: size.small }}>{reason}</Text>
        )}
      </View>
      {guess ? <Button title={used ? 'In use' : 'Use'} small kind="primary" accessibilityLabel={`Use ${guess.value} as the ${what.toLowerCase()}`} disabled={used} onPress={onUse} /> : null}
    </View>
  );
}
