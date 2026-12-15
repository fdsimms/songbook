import React from 'react';
import { Text, View } from 'react-native';
import { capoOf } from '../../core/chords';
import { isCover } from '../../core/cover';
import { STATUSES, type Song } from '../../core/types';
import { editSong } from '../../core/song';
import { TEMPO_RANGE } from '../../core/timeline';
import type { Change } from '../../state/useSong';
import { Button, Field, NudgeRow, Segmented, Switch } from '../kit';
import { STATUS_LABEL } from '../StatusBadge';
import { radius, size, space, useColors, weight } from '../theme';
import { DetectKey, DetectTakes, DetectTempo, type Detect } from './DetectPanel';
import { KeyField } from './KeyPicker';
import { TimeSignature } from './TimeSignature';

/** The badge on the folded Song details row that was tapped: it opens only its own fields, in a card under the row. */
export type PillFocus = 'status' | 'tempo' | 'signature' | 'cover' | 'instrumental' | 'key' | 'capo';

/**
 * The fields behind one badge of the folded Song details row, so a
 * tap on a badge doesn't have to open the whole form. The tempo's typed text and Tap tempo live in
 * SongDetails, which the full form shares, so they come in as props rather than a second copy.
 */
export function PillEditor({
  focus,
  song,
  change,
  bpmText,
  onBpmText,
  bpmRefused,
  tapAlong,
  clickButton,
  detect,
  onDone,
}: {
  focus: PillFocus;
  song: Song;
  change: Change;
  bpmText: string;
  onBpmText: (text: string) => void;
  bpmRefused: boolean;
  tapAlong: () => void;
  clickButton: React.ReactNode;
  detect: Detect;
  onDone: () => void;
}) {
  const c = useColors();
  const edit = (changes: Parameters<typeof editSong>[1]) => change((s) => editSong(s, changes, new Date()));
  return (
    <View style={{ gap: space.md, backgroundColor: c.surface, borderRadius: radius.md, padding: space.md }}>
      {focus === 'status' ? (
        <View style={{ gap: space.xs }}>
          <Text style={{ color: c.inkSoft, fontSize: size.small, fontWeight: weight.medium }}>Status</Text>
          <Segmented options={STATUSES.map((v) => ({ value: v, label: STATUS_LABEL[v] }))} value={song.status} onChange={(status) => edit({ status })} />
        </View>
      ) : null}
      {focus === 'tempo' ? (
        <>
          <DetectTakes detect={detect} />
          <Field label="Tempo (BPM)" optional value={bpmText} onChangeText={onBpmText} placeholder="e.g. 92" keyboardType="number-pad" autoFocus />
          {bpmRefused ? <Text style={{ color: c.danger, fontSize: size.small }}>{TEMPO_RANGE}</Text> : null}
          <DetectTempo detect={detect} />
          <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
            <Button title="Tap tempo" icon="hand.tap" accessibilityLabel="Tap tempo. Tap along with the song at least three times to set the tempo." onPress={tapAlong} />
            {clickButton}
          </View>
        </>
      ) : null}
      {focus === 'signature' ? <TimeSignature song={song} change={change} /> : null}
      {focus === 'cover' ? (
        <>
          <WhoseSongField song={song} edit={edit} />
          {isCover(song) ? (
            <>
              <ArtistField song={song} edit={edit} />
              <OriginalKeyField song={song} edit={edit} />
              <CoverKeyHint />
            </>
          ) : null}
        </>
      ) : null}
      {focus === 'instrumental' ? <InstrumentalRow song={song} edit={edit} /> : null}
      {focus === 'key' ? (
        <>
          <DetectTakes detect={detect} />
          <SongKeyField song={song} edit={edit} />
          <DetectKey detect={detect} />
        </>
      ) : null}
      {focus === 'capo' ? <CapoRow song={song} edit={edit} /> : null}
      <View style={{ flexDirection: 'row' }}>
        <View style={{ flex: 1 }} />
        <Button title="Done" kind="ghost" onPress={onDone} />
      </View>
    </View>
  );
}

// The fields below are shared with the full Song details form, so the two can't drift apart.
type Edit = (changes: Parameters<typeof editSong>[1]) => void;

export function WhoseSongField({ song, edit }: { song: Song; edit: Edit }) {
  const c = useColors();
  return (
    <View style={{ gap: space.xs }}>
      <Text style={{ color: c.inkSoft, fontSize: size.small, fontWeight: weight.medium }}>Whose song</Text>
      <Segmented
        options={[
          { value: 'original', label: 'Original' },
          { value: 'cover', label: 'Cover' },
        ]}
        value={isCover(song) ? 'cover' : 'original'}
        onChange={(v) => edit({ kind: v === 'cover' ? 'cover' : undefined })}
      />
    </View>
  );
}

export function InstrumentalRow({ song, edit }: { song: Song; edit: Edit }) {
  const c = useColors();
  return (
    <View style={{ gap: space.xs }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <Text style={{ flex: 1, color: c.ink, fontSize: size.body }}>Instrumental</Text>
        <Switch accessibilityLabel="Instrumental" value={!!song.instrumental} onValueChange={(instrumental) => edit({ instrumental: instrumental || undefined })} />
      </View>
      <Text style={{ color: c.inkFaint, fontSize: size.small }}>For a song with no singing. The Lyrics tab keeps its chords and sections.</Text>
    </View>
  );
}

export function ArtistField({ song, edit }: { song: Song; edit: Edit }) {
  return <Field label="Artist" optional value={song.artist ?? ''} onChangeText={(artist) => edit({ artist })} placeholder="e.g. Oasis" autoCorrect={false} returnKeyType="done" />;
}

export function OriginalKeyField({ song, edit }: { song: Song; edit: Edit }) {
  return <KeyField label="Original key" value={song.originalKey ?? ''} onChange={(originalKey) => edit({ originalKey })} placeholder="None" />;
}

export function CoverKeyHint() {
  const c = useColors();
  return <Text style={{ color: c.inkFaint, fontSize: size.small }}>Key below is the key you play it in. Original key is the key the recording is in.</Text>;
}

export function SongKeyField({ song, edit, style }: { song: Song; edit: Edit; style?: object }) {
  return <KeyField label="Key" value={song.key} onChange={(key) => edit({ key })} placeholder="None" style={style} />;
}

export function CapoRow({ song, edit }: { song: Song; edit: Edit }) {
  return (
    <NudgeRow
      label="Capo"
      value={capoOf(song.capo) > 0 ? `Fret ${capoOf(song.capo)}` : 'None'}
      buttons={[
        { title: 'Lower', label: 'Move the capo down a fret', onPress: () => edit({ capo: capoOf(song.capo) - 1 }) },
        { title: 'Higher', label: 'Move the capo up a fret', onPress: () => edit({ capo: capoOf(song.capo) + 1 }) },
      ]}
    />
  );
}
