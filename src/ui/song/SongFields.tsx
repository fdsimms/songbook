import React from 'react';
import { Text, View } from 'react-native';
import { capoOf } from '../../core/chords';
import { isCover } from '../../core/cover';
import type { Song } from '../../core/types';
import { editSong } from '../../core/song';
import { Field, NudgeRow, Segmented, Switch } from '../kit';
import { size, space, useColors, weight } from '../theme';
import { KeyField } from './KeyPicker';
import { TuningField } from './TuningPicker';

/** The Song details sheet's fields (`SongDetailsSheet`), kept apart so the sheet's own file stays its layout. */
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

export function TuningRow({ song, edit }: { song: Song; edit: Edit }) {
  return <TuningField value={song.tuning} onChange={(tuning) => edit({ tuning })} />;
}
