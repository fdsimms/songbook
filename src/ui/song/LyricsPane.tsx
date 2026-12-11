import React, { useRef, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { parseLine, transposeKey, transposeLyrics } from '../../core/chords';
import { editSong } from '../../core/song';
import { TAP_RESET, tapTempo } from '../../core/timeline';
import { STATUSES, type Settings, type Song } from '../../core/types';
import { lastWord, lineSyllables } from '../../core/words';
import type { Transport } from '../../state/useTransport';
import { Button, Field, Label, Segmented } from '../kit';
import { RhymePanel } from './RhymePanel';
import { STATUS_LABEL } from '../StatusBadge';
import { lyricSize, radius, size, space, useColors, weight } from '../theme';

type Change = (fn: (s: Song) => Song, opts?: { now?: boolean }) => void;

/**
 * The song's details, its lyrics (typed, or read with chords over the words) and notes. While writing,
 * the line being typed shows its syllable count, and Rhymes looks up its last word (src/core/words.ts).
 */
export function LyricsPane({
  song,
  change,
  settings,
  updateSettings,
  transport,
}: {
  song: Song;
  change: Change;
  settings: Settings;
  updateSettings(changes: Partial<Settings>): Promise<void>;
  transport: Transport;
}) {
  const c = useColors();
  const [mode, setMode] = useState<'edit' | 'read'>(song.lyrics.trim() ? 'read' : 'edit');
  // Where the cursor is in the lyrics while editing, for the current line's count and rhymes.
  const [cursor, setCursor] = useState(song.lyrics.length);
  const [rhymeWord, setRhymeWord] = useState<string | null>(null);
  const lineStart = song.lyrics.lastIndexOf('\n', Math.max(0, cursor - 1)) + 1;
  const lineEnd = song.lyrics.indexOf('\n', lineStart);
  const currentLine = song.lyrics.slice(lineStart, lineEnd < 0 ? undefined : lineEnd);
  const currentKind = parseLine(currentLine).kind;
  const currentCount = currentKind === 'lyric' ? lineSyllables(currentLine) : 0;
  const [bpmText, setBpmText] = useState(song.bpm ? String(song.bpm) : '');
  const edit = (changes: Parameters<typeof editSong>[1]) => change((s) => editSong(s, changes, new Date()));
  // When each Tap tempo tap landed, in seconds; `tapTempo` works the tempo out from the latest.
  const taps = useRef<number[]>([]);
  function tapAlong() {
    const now = Date.now() / 1000;
    const last = taps.current[taps.current.length - 1];
    taps.current = last !== undefined && now - last > TAP_RESET ? [now] : [...taps.current.slice(-15), now];
    const bpm = tapTempo(taps.current);
    if (bpm === null) return;
    setBpmText(String(bpm));
    edit({ bpm });
  }

  return (
    <View style={{ gap: space.xl, maxWidth: 720, width: '100%', alignSelf: 'center' }}>
      <View style={{ gap: space.md }}>
        <Field label="Title" value={song.title} onChangeText={(title) => edit({ title })} returnKeyType="done" />
        <View style={{ gap: space.xs }}>
          <Text style={{ color: c.inkSoft, fontSize: size.small, fontWeight: weight.medium }}>Where it's at</Text>
          <Segmented options={STATUSES.map((v) => ({ value: v, label: STATUS_LABEL[v] }))} value={song.status} onChange={(status) => edit({ status })} />
        </View>
        <View style={{ flexDirection: 'row', gap: space.md }}>
          <Field label="Key" optional value={song.key} onChangeText={(key) => edit({ key })} placeholder="e.g. G" autoCapitalize="characters" autoCorrect={false} style={{ flex: 1 }} />
          <Field
            label="Tempo (BPM)"
            optional
            value={bpmText}
            onChangeText={(t) => {
              setBpmText(t);
              const n = Number(t);
              edit({ bpm: t.trim() && Number.isFinite(n) && n >= 20 && n <= 300 ? Math.round(n) : null });
            }}
            placeholder="e.g. 92"
            keyboardType="number-pad"
            style={{ flex: 1 }}
          />
        </View>
        <View style={{ gap: space.xs }}>
          <Text style={{ color: c.inkSoft, fontSize: size.small, fontWeight: weight.medium }}>Beats in a bar</Text>
          <Segmented
            options={['2', '3', '4', '6'].map((v) => ({ value: v, label: v }))}
            value={String(song.beatsPerBar)}
            onChange={(v) => edit({ beatsPerBar: Number(v) })}
          />
          {!song.bpm ? <Text style={{ color: c.inkFaint, fontSize: size.small }}>Add a tempo for the metronome and count-in.</Text> : null}
        </View>
        <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
          <Button title="Tap tempo" icon="hand.tap" accessibilityLabel="Tap tempo. Tap along with the song at least three times to set the tempo." onPress={tapAlong} />
          <Button
            title={transport.clicking ? 'Stop click' : 'Play click'}
            icon={transport.clicking ? 'stop.fill' : 'metronome'}
            disabled={!song.bpm || transport.mode === 'recording'}
            onPress={() => void (transport.clicking ? transport.stop() : transport.playClick())}
          />
        </View>
      </View>

      <View style={{ gap: space.md }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md }}>
          <Label style={{ flex: 1 }}>Lyrics</Label>
          <Button
            title="Rhymes"
            kind="ghost"
            icon="text.magnifyingglass"
            onPress={() => setRhymeWord(rhymeWord === null ? (mode === 'edit' ? lastWord(currentLine) : '') : null)}
          />
          <View style={{ width: 160 }}>
            <Segmented
              options={[
                { value: 'edit', label: 'Edit' },
                { value: 'read', label: 'Read' },
              ]}
              value={mode}
              onChange={setMode}
            />
          </View>
        </View>
        {mode === 'edit' ? (
          <>
            <TextInput
              value={song.lyrics}
              onChangeText={(lyrics) => edit({ lyrics })}
              onSelectionChange={(e) => setCursor(e.nativeEvent.selection.start)}
              multiline
              scrollEnabled={false}
              placeholder={'e.g.\n[Verse]\n[G]Leave the porch light [Em]on for me'}
              placeholderTextColor={c.inkFaint}
              accessibilityLabel="Lyrics"
              autoCapitalize="sentences"
              style={{
                minHeight: 320,
                color: c.ink,
                fontSize: lyricSize,
                lineHeight: lyricSize * 1.5,
                backgroundColor: c.surface,
                borderColor: c.border,
                borderWidth: 1,
                borderRadius: radius.sm,
                padding: space.md,
                textAlignVertical: 'top',
              }}
            />
            {currentKind === 'lyric' ? (
              <Text style={{ color: c.inkSoft, fontSize: size.small }}>
                This line: {currentCount} {currentCount === 1 ? 'syllable' : 'syllables'}
              </Text>
            ) : null}
            {rhymeWord !== null ? <RhymePanel word={rhymeWord} onClose={() => setRhymeWord(null)} /> : null}
            <Text style={{ color: c.inkFaint, fontSize: size.small }}>
              Put a chord in brackets just before the word it falls on, like [G]. A line like [Chorus] starts a section.
            </Text>
          </>
        ) : (
          <>
            {rhymeWord !== null ? <RhymePanel word={rhymeWord} onClose={() => setRhymeWord(null)} /> : null}
            {song.lyrics.trim() ? (
              <Pressable
                accessibilityRole="switch"
                accessibilityState={{ checked: settings.syllables }}
                onPress={() => void updateSettings({ syllables: !settings.syllables })}
                style={{ alignSelf: 'flex-end' }}
              >
                <Text style={{ color: c.accent, fontSize: size.small, fontWeight: weight.medium }}>
                  {settings.syllables ? 'Hide syllable counts' : 'Show syllable counts'}
                </Text>
              </Pressable>
            ) : null}
            <ChordSheet lyrics={song.lyrics} syllables={settings.syllables} />
            {/\[[A-G]/.test(song.lyrics) ? (
              <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
                <Button
                  title="Down a half step"
                  icon="arrow.down"
                  onPress={() => change((s) => editSong(s, { lyrics: transposeLyrics(s.lyrics, -1), key: transposeKey(s.key, -1) }, new Date()), { now: true })}
                />
                <Button
                  title="Up a half step"
                  icon="arrow.up"
                  onPress={() => change((s) => editSong(s, { lyrics: transposeLyrics(s.lyrics, 1), key: transposeKey(s.key, 1) }, new Date()), { now: true })}
                />
              </View>
            ) : null}
          </>
        )}
      </View>

      <Field
        label="Notes"
        optional
        value={song.notes}
        onChangeText={(notes) => edit({ notes })}
        multiline
        placeholder="e.g. Try the chorus a step higher"
      />
    </View>
  );
}

/**
 * The lyrics with each chord printed over the word it falls on, and sections as headings. With
 * `syllables`, each line's syllable count sits at its right.
 */
export function ChordSheet({ lyrics, syllables = false }: { lyrics: string; syllables?: boolean }) {
  const c = useColors();
  if (!lyrics.trim()) {
    return <Text style={{ color: c.inkFaint, fontSize: size.body }}>No lyrics yet. Switch to Edit to write some.</Text>;
  }
  return (
    <View style={{ gap: space.xs }}>
      {lyrics.split('\n').map((raw, i) => {
        const line = parseLine(raw);
        if (line.kind === 'blank') return <View key={i} style={{ height: space.md }} />;
        if (line.kind === 'section') {
          return (
            <Text key={i} style={{ color: c.inkSoft, fontSize: size.small, fontWeight: weight.bold, textTransform: 'uppercase', letterSpacing: 0.8, marginTop: space.sm }}>
              {line.name}
            </Text>
          );
        }
        const hasChords = line.segments.some((s) => s.chord);
        // Each word can wrap on its own; a chord stays with the first word after it.
        const pieces: { chord: string | null; text: string }[] = [];
        for (const seg of line.segments) {
          const words = seg.text.match(/\S+\s*|\s+/g) ?? [''];
          words.forEach((w, n) => pieces.push({ chord: n === 0 ? seg.chord : null, text: w }));
        }
        const words = (
          <View style={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end' }}>
            {pieces.map((p, n) => (
              <View key={n}>
                {hasChords ? (
                  <Text style={{ color: c.chord, fontSize: size.small, fontWeight: weight.bold, minHeight: size.small * 1.4, paddingRight: p.chord ? space.xs : 0 }}>
                    {p.chord ?? ' '}
                  </Text>
                ) : null}
                <Text style={{ color: c.ink, fontSize: lyricSize, lineHeight: lyricSize * 1.4 }}>{p.text.replace(/ /g, ' ')}</Text>
              </View>
            ))}
          </View>
        );
        const count = syllables ? lineSyllables(raw) : 0;
        return (
          <View key={i} style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space.sm }}>
            {words}
            {syllables && count > 0 ? (
              <Text style={{ width: 28, textAlign: 'right', color: c.inkFaint, fontSize: size.small, lineHeight: lyricSize * 1.4, fontVariant: ['tabular-nums'] }}>{count}</Text>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}
