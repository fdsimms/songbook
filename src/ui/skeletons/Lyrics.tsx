import React from 'react';
import { Text, View } from 'react-native';
import type { SongSummary } from '../../core/types';
import { Icon } from '../kit';
import { GhostPill, GhostText, NotYet, Skeleton } from '../Skeleton';
import { HEAD, HEAD_PLAY, LyricBlock, useLyricLooks } from '../song/LyricBlock';
import { GAP } from '../song/LineReorder';
import { LyricsPill } from '../song/LyricsPill';
import { lyricSize, radius, size, space, useColors, weight } from '../theme';
import { GhostRound } from './parts';

/** Lines of nothing in particular, for a song the song list doesn't have yet. */
const LINES = [
  'I kept your number in a coat I gave away',
  'And every winter it comes back',
  'Down the stairs and past the bakery',
  'With all the lights still on',
  'Say it slower this time',
  'Say it like you mean to stay',
  'The kettle and the radio',
  'Are all I hear today',
];
/** How many lines a section of the real ones is taken to have, since the song list doesn't keep where sections start. */
const SECTION = 4;
/** More than any window shows at once. */
const MOST = 24;
const CHORDS_ALONE = Array.from({ length: 3 * SECTION }, () => null);
const NAMES = ['Verse 1', 'Chorus', 'Verse 2', 'Bridge'];

/** The song's own lines where the song list has them (`SongSummary.lyricLines`), so each bar is as long as its line, in sections. An instrumental's are chords alone (null). */
function sectionsOf(known: SongSummary | undefined): (string | null)[][] {
  const lines = !known ? LINES : known.instrumental && known.lyricLines.length === 0 ? CHORDS_ALONE : known.lyricLines;
  return Array.from({ length: Math.ceil(Math.min(lines.length, MOST) / SECTION) }, (_, i) => lines.slice(i * SECTION, (i + 1) * SECTION));
}

/** A line as `ChordSheet` draws one: its chords over its words. */
function GhostLine({ text, scale = 1 }: { text: string | null; scale?: number }) {
  const words = lyricSize * scale;
  const chord = { fontSize: size.small * scale, lineHeight: size.small * scale * 1.4, fontWeight: weight.bold };
  return (
    <View>
      <View style={{ flexDirection: 'row' }}>
        <View style={{ width: '45%' }}>
          <GhostText style={chord}>G</GhostText>
        </View>
        <GhostText style={chord}>Em</GhostText>
      </View>
      {text === null ? null : <GhostText style={{ fontSize: words, lineHeight: words * 1.4 }}>{text}</GhostText>}
    </View>
  );
}

/** The song's key, tempo and time, wherever they're shown (`SongSummary` in src/ui/song/SongDetails.tsx, `PerformBar`). */
export function GhostFacts({ gap = space.lg }: { gap?: number }) {
  return (
    <Skeleton style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: gap, rowGap: space.xs }}>
      {['Key of G', '120 BPM', '4/4 time'].map((fact) => (
        <GhostText key={fact} style={{ fontSize: size.small, fontWeight: weight.medium }}>
          {fact}
        </GhostText>
      ))}
    </Skeleton>
  );
}

/**
 * The Lyrics tab (src/ui/song/LyricsPane.tsx) while the song is read, and the lyrics beside the takes and tracks in a roomy
 * window (`desk`). `facts` where the key, tempo and time are at the top of it. `fresh` is a song with no words yet, which
 * opens on the empty box to write them in.
 */
export function LyricsSkeleton({ known, fresh, desk, facts }: { known: SongSummary | undefined; fresh: boolean; desk: boolean; facts: boolean }) {
  const c = useColors();
  const { pale } = useLyricLooks();
  return (
    <View style={{ flex: 1, overflow: 'hidden', padding: space.lg }}>
      <View style={{ gap: space.lg, maxWidth: 720, width: '100%', alignSelf: 'center' }}>
        {facts ? <GhostFacts /> : null}
        <View style={{ gap: space.smd }}>
          <NotYet style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm }}>
            <View style={{ marginRight: 'auto', flexDirection: 'row', alignItems: 'center', gap: space.xs, minHeight: 36 }}>{fresh ? null : <MainLyrics />}</View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm, maxWidth: '100%' }}>
              <LyricsPill title="View" menu onPress={() => undefined} />
              {desk && !fresh ? <LyricsPill title="Edit" onPress={() => undefined} /> : null}
              <LyricsPill main title="Write" icon="pencil" fallback="✎" onPress={() => undefined} />
            </View>
          </NotYet>
          {fresh ? (
            <Skeleton label="Loading the lyrics">
              <View style={{ minHeight: 320, backgroundColor: c.surface, borderColor: c.border, borderWidth: 1, borderRadius: radius.sm }} />
            </Skeleton>
          ) : (
            <Skeleton label="Loading the lyrics" style={{ gap: GAP.section }}>
              {sectionsOf(known).map((lines, i) => (
                <LyricBlock key={i} look={pale} lines={{ from: 0, to: 0 }} heading={0} current={null}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: HEAD }}>
                    <GhostPill style={{ borderRadius: radius.xs, paddingHorizontal: space.sm, paddingVertical: space.xxs }} textStyle={{ fontSize: size.small, fontWeight: weight.bold }}>
                      {NAMES[i % NAMES.length]}
                    </GhostPill>
                    <GhostRound diameter={HEAD_PLAY} />
                  </View>
                  {lines.map((line, n) => (
                    <GhostLine key={n} text={line} />
                  ))}
                </LyricBlock>
              ))}
            </Skeleton>
          )}
        </View>
      </View>
    </View>
  );
}

/** The words in the performance view (src/ui/screens/Perform.tsx), at its text size (`scale`). */
export function PerformLyricsSkeleton({ known, scale }: { known: SongSummary | undefined; scale: number }) {
  return (
    <Skeleton label="Loading the lyrics" style={{ alignSelf: 'center', maxWidth: '100%', gap: space.xs * scale }}>
      {sectionsOf(known).map((lines, i) => (
        <View key={i} style={{ gap: space.xs * scale, paddingRight: space.xs, paddingBottom: space.md * scale }}>
          <View style={{ marginTop: space.sm, paddingVertical: space.xs * scale }}>
            <GhostText style={{ fontSize: size.small * scale, fontWeight: weight.bold }}>{NAMES[i % NAMES.length]}</GhostText>
          </View>
          {lines.map((line, n) => (
            <GhostLine key={n} text={line} scale={scale} />
          ))}
        </View>
      ))}
    </Skeleton>
  );
}

/** The picker of the song's drafts (src/ui/song/LyricsDrafts.tsx), which opens on the main lyrics. */
function MainLyrics() {
  const c = useColors();
  return (
    <>
      <Text numberOfLines={1} style={{ color: c.ink, fontSize: size.body, fontWeight: weight.semibold }}>Main lyrics</Text>
      <Icon name="chevron.down" color={c.inkFaint} size={12} fallback="⌄" />
    </>
  );
}
