import React, { useRef, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { detectableTakes, guessed, otherTempos, songTimeOfTake, sureLine } from '../../core/detect';
import { barOneOf } from '../../core/grid';
import { fastestBpm, formatTenths, storedTempo, tempoLabel } from '../../core/timeline';
import { gridRefusal } from '../../core/gridChange';
import { editSong } from '../../core/song';
import { detectUnavailable, listenToTake, type Heard } from '../../state/detect';
import { useApp } from '../../state/AppState';
import type { Change } from '../../state/useSong';
import type { Transport } from '../../state/useTransport';
import { Button, Card } from '../kit';
import { DetectTakePicker } from './DetectTakePicker';
import { size, space, useColors, weight } from '../theme';

/**
 * Working out the key and the tempo from a take, in Song details. The take is picked once (the newest,
 * or any of them, from a list) by `DetectTakes`; `DetectKey` sits under the Key field and `DetectTempo`
 * under the Tempo field, each with its own button and its own Use button. Both read the same listen:
 * tapping the second button for the same take shows what the first already heard instead of listening
 * again. It never changes the song by itself (src/core/detect.ts, src/state/detect.ts).
 */
type What = 'key' | 'tempo';

export function useDetect(song: Parameters<typeof detectableTakes>[0] & Parameters<typeof editSong>[0], change: Change, disabled: boolean) {
  const { storage } = useApp();
  const takes = detectableTakes(song);
  const [pickedId, setPickedId] = useState<string | null>(null);
  const take = takes.find((t) => t.id === pickedId) ?? takes[0] ?? null;
  // Which button is listening, and which have asked for what was heard (an error shows under the one that asked).
  const [busy, setBusy] = useState<What | null>(null);
  const [heard, setHeard] = useState<Heard | null>(null);
  const [asked, setAsked] = useState<What[]>([]);
  // Why the last tempo or bar 1 picked wasn't used (`gridRefusal`: a pickup note would go before the song's start).
  const [refused, setRefused] = useState<string | null>(null);
  // A second tap, or a tap after the song changed, must not let an older answer land on a newer one.
  const run = useRef(0);
  const unavailable = detectUnavailable();

  async function listen(what: What) {
    if (!take || !storage || busy) return;
    if (heard && heard.ok && heard.take.id === take.id) {
      setAsked((a) => (a.includes(what) ? a : [...a, what]));
      return;
    }
    const mine = ++run.current;
    setBusy(what);
    setHeard(null);
    setAsked([what]);
    const result = await listenToTake(song, take, storage);
    if (run.current !== mine) return;
    setBusy(null);
    setHeard(result);
  }

  function pick(id: string) {
    run.current++;
    setBusy(null);
    setPickedId(id);
    setHeard(null);
    setRefused(null);
    setAsked([]);
  }

  const use = (changes: Parameters<typeof editSong>[1]) => {
    const why = 'bpm' in changes || 'barOne' in changes ? gridRefusal(song, changes) : null;
    setRefused(why);
    if (!why) change((s) => editSong(s, changes, new Date()));
  };
  return { song, takes, take, busy, heard, asked, unavailable, disabled, storage, listen, pick, use, refused };
}

export type Detect = ReturnType<typeof useDetect>;

/** The take to listen to: a row naming it, which opens a list of every take, when there is more than one, else why there is none. */
export function DetectTakes({ detect }: { detect: Detect }) {
  const c = useColors();
  const { takes, take, busy, unavailable } = detect;
  if (unavailable) return <Text style={{ color: c.inkFaint, fontSize: size.small }}>{unavailable}</Text>;
  if (!take) return <Text style={{ color: c.inkFaint, fontSize: size.small }}>Record a take first, then it can work out the key and tempo.</Text>;
  if (takes.length < 2) return null;
  return <DetectTakePicker takes={takes} value={take.id} onPick={detect.pick} disabled={!!busy} />;
}

/** "Work out key", and what it heard, to go under the Key field. */
export function DetectKey({ detect }: { detect: Detect }) {
  const { heard, song, use } = detect;
  return (
    <DetectRow detect={detect} what="key" title="Work out key" label="Work out the key from">
      {(h) => (
        <Result
          what="Key"
          guess={guessed(h.key) ? { value: h.key.key, lines: [sureLine(h.key.sure), ...(h.key.alsoCouldBe ? [`Could also be ${h.key.alsoCouldBe}.`] : [])] } : null}
          reason={guessed(h.key) ? '' : h.key.reason}
          used={guessed(h.key) && song.key === h.key.key}
          onUse={() => heard && heard.ok && guessed(heard.key) && use({ key: heard.key.key })}
          takeName={h.take.name}
        />
      )}
    </DetectRow>
  );
}

/** "Work out tempo", and what it heard, to go under the Tempo field. */
export function DetectTempo({ detect, transport }: { detect: Detect; transport: Pick<Transport, 'clicking' | 'starting' | 'mode' | 'stop' | 'playClick'> }) {
  const c = useColors();
  const { heard, song, use } = detect;
  // What's heard is the pulse the song is felt in, so in 6/8 it's dotted quarters, stored as eighths (`storedTempo`).
  const stored = (bpm: number) => storedTempo(song, bpm);
  return (
    <DetectRow detect={detect} what="tempo" title="Work out tempo" label="Work out the tempo from">
      {(h) => (
        <Result
          what="Tempo"
          guess={guessed(h.tempo) ? { value: tempoLabel(song, stored(h.tempo.bpm)), lines: [sureLine(h.tempo.sure)] } : null}
          reason={guessed(h.tempo) ? '' : h.tempo.reason}
          used={guessed(h.tempo) && song.bpm === stored(h.tempo.bpm)}
          onUse={() => heard && heard.ok && guessed(heard.tempo) && use({ bpm: stored(heard.tempo.bpm) })}
          takeName={h.take.name}
          extra={
            guessed(h.tempo) ? (
              <View style={{ flex: 1, gap: space.sm }}>
                <View style={{ flexDirection: 'row' }}>
                  <ClickButton bpm={stored(h.tempo.bpm)} label={tempoLabel(song, stored(h.tempo.bpm))} transport={transport} />
                </View>
                {otherTempos(h.tempo.bpm)
                  .filter((t) => stored(t.bpm) <= fastestBpm(song))
                  .map((t) => (
                    <OtherTempo key={t.label} label={`${tempoLabel(song, stored(t.bpm))} (${t.label.toLowerCase()})`} used={song.bpm === stored(t.bpm)} onUse={() => use({ bpm: stored(t.bpm) })} />
                  ))}
                <FirstBeat song={song} takeId={h.take.id} firstBeat={h.tempo.firstBeat} onUse={(barOne) => use({ barOne })} />
                {detect.refused ? <Text style={{ color: c.danger, fontSize: size.small }}>{detect.refused}</Text> : null}
              </View>
            ) : null
          }
        />
      )}
    </DetectRow>
  );
}

/**
 * Where the first strong beat it heard is in the song, with a button that starts bar 1 there (src/core/grid.ts),
 * so the bars, the click and the drums line up with the take. A guess like the tempo, so it's only offered.
 * Nothing when it couldn't tell where the beats are, or the take isn't on the timeline.
 */
function FirstBeat({ song, takeId, firstBeat, onUse }: { song: Parameters<typeof songTimeOfTake>[0] & Parameters<typeof barOneOf>[0]; takeId: string; firstBeat: number | undefined; onUse: (barOne: number) => void }) {
  const c = useColors();
  const at = firstBeat === undefined ? null : songTimeOfTake(song, takeId, firstBeat);
  if (at === null) return null;
  const used = Math.abs(barOneOf(song) - at) < 0.002;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
      <Text style={{ flex: 1, color: c.inkSoft, fontSize: size.small }}>{`The first strong beat is at ${formatTenths(at)}. Start bar 1 there so the bars line up with the take.`}</Text>
      <Button title={used ? 'In use' : 'Start bar 1 there'} small accessibilityLabel={`Start bar 1 at ${formatTenths(at)}`} disabled={used} onPress={() => onUse(at)} />
    </View>
  );
}

/** Half or double the heard tempo (`otherTempos`), which listening can't tell from it, with its own Use. */
function OtherTempo({ label, used, onUse }: { label: string; used: boolean; onUse: () => void }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
      <Text style={{ flex: 1, color: c.inkSoft, fontSize: size.small }}>{`Could also be ${label}.`}</Text>
      <Button title={used ? 'In use' : 'Use'} small accessibilityLabel={`Use ${label} as the tempo`} disabled={used} onPress={onUse} />
    </View>
  );
}

/** Plays the heard tempo on the metronome before it's used, so it can be checked by ear. */
function ClickButton({ bpm, label, transport }: { bpm: number; label: string; transport: Pick<Transport, 'clicking' | 'starting' | 'mode' | 'stop' | 'playClick'> }) {
  return (
    <Button
      title={transport.clicking ? 'Stop click' : 'Play click'}
      icon={transport.clicking ? 'stop.fill' : 'metronome'}
      small
      accessibilityLabel={transport.clicking ? 'Stop the click' : `Play a click at ${label} to check it by ear`}
      busy={!transport.clicking && transport.starting === 'click'}
      disabled={!transport.clicking && transport.mode === 'recording'}
      onPress={() => void (transport.clicking ? transport.stop() : transport.playClick(bpm))}
    />
  );
}

function DetectRow({ detect, what, title, label, children }: { detect: Detect; what: What; title: string; label: string; children: (heard: Extract<Heard, { ok: true }>) => React.ReactNode }) {
  const c = useColors();
  const { take, storage, busy, heard, asked, unavailable, disabled } = detect;
  const mine = asked.includes(what);
  return (
    <View style={{ gap: space.sm }}>
      <Button
        title={busy === what ? 'Listening' : title}
        icon="waveform"
        small
        // A helper beside the field it fills in, so a quiet button sized to its words, not the form's main action.
        style={{ alignSelf: 'flex-start' }}
        accessibilityLabel={take ? `${label} ${take.name}` : `${label} a take`}
        disabled={!take || !storage || !!busy || disabled || !!unavailable}
        onPress={() => void detect.listen(what)}
      />
      {busy === what ? <ActivityIndicator size="small" color={c.inkSoft} style={{ alignSelf: 'flex-start' }} /> : null}
      {mine && heard && !heard.ok ? <Text style={{ color: c.danger, fontSize: size.small }}>{heard.reason}</Text> : null}
      {mine && heard && heard.ok ? <Card style={{ padding: space.md, gap: space.md }}>{children(heard)}</Card> : null}
    </View>
  );
}

function Result({ what, guess, reason, used, onUse, takeName, extra }: { what: string; guess: { value: string; lines: string[] } | null; reason: string; used: boolean; onUse: () => void; takeName: string; extra?: React.ReactNode }) {
  const c = useColors();
  return (
    <View style={{ gap: space.xs }}>
      <Text style={{ color: c.inkFaint, fontSize: size.small }}>{`Heard in ${takeName}`}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <View style={{ flex: 1, gap: space.xxs }}>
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
      {extra ? <View style={{ flexDirection: 'row' }}>{extra}</View> : null}
      {guess && !used ? <Text style={{ color: c.inkFaint, fontSize: size.small }}>Nothing changes until you tap Use.</Text> : null}
    </View>
  );
}
