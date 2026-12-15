import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { failureText } from '../../core/failure';
import { dbLabel } from '../../core/loudness';
import { CEILING_DB, LOUDNESS_TARGET, stemChoices, type MixLoudness, type MixReport, type StemSound } from '../../core/mixdown';
import { sectionLabels } from '../../core/sectionClip';
import type { Settings, Song } from '../../core/types';
import { shareMix, shareSection, shareStems, type MixShareResult } from '../../state/share';
import type { Storage } from '../../state/storage';
import { Body, Button, Card, Icon, Label, PanelHeader, Segmented } from '../kit';
import type { TermId } from '../../core/termHelp';
import { HelpLabel } from './EffectParts';
import { useTermHelp } from '../TermHelp';
import { size, space, tabular, trackColors, useColors, weight } from '../theme';

/**
 * Sharing from Layers: the whole mix at the loudness picked (src/core/mixdown.ts `masterPlan`), each
 * track as a file of its own (`stemsPlan`), or one section as an alarm sound (src/core/sectionClip.ts),
 * at the same loudness as the mix. The choices are remembered in Settings. Reference tracks (a cover's
 * original recording) are never offered.
 */

const LOUDNESS_HINT: Record<MixLoudness, string> = {
  asis: 'The tracks as they play, turned down only if they would distort.',
  streaming: 'About as loud as songs on Spotify and Apple Music. The loudest moments are turned down so nothing distorts.',
  loud: 'Louder, for playing next to finished records. The loudest moments are turned down more, so drums lose some punch.',
};

const SOUND_HINT: Record<StemSound, string> = {
  mix: "With each track's volume, left and right, and effects.",
  dry: 'Without volume, left and right, or effects, for mixing somewhere else.',
};

export function SharePanel({
  song,
  storage,
  settings,
  updateSettings,
  disabled,
  onClose,
}: {
  song: Song;
  storage: Storage | null;
  settings: Settings;
  updateSettings(changes: Partial<Settings>): Promise<void>;
  disabled: boolean;
  onClose: () => void;
}) {
  const c = useColors();
  const [mode, setMode] = useState<'mix' | 'stems' | 'alarm'>('mix');
  // Muted tracks start unpicked: they aren't part of the song as it sounds. Groups too, which would be
  // their tracks a second time.
  const [picked, setPicked] = useState<string[]>(() => stemChoices(song).filter((t) => !t.muted && !t.isGroup).map((t) => t.id));
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [report, setReport] = useState<MixReport | null>(null);
  const withClips = stemChoices(song);
  const labels = sectionLabels(song.sections);
  const chosen = withClips.filter((t) => picked.includes(t.id));

  async function run(work: () => Promise<void>, failure: string) {
    if (!storage) return;
    setBusy(true);
    setNote(null);
    try {
      await work();
    } catch (e) {
      setNote(failureText(failure, e));
    } finally {
      setBusy(false);
    }
  }

  const shareWith = (make: () => Promise<MixShareResult>) =>
    run(async () => {
      setReport(null);
      const result = await make();
      if (result.ok) setReport(result.report);
      else setNote(result.reason);
    }, "Couldn't make the mix.");

  const shareTracks = () =>
    run(async () => {
      const result = await shareStems(song, storage!, picked, settings.stemSound);
      if (!result.ok) setNote(result.reason);
    }, "Couldn't make the track files.");

  const loudness = (
    <Choice label="Loudness" help={LOUDNESS_HINT[settings.mixLoudness]}>
      <Segmented
        options={[
          { value: 'asis', label: 'As mixed' },
          { value: 'streaming', label: 'Streaming' },
          { value: 'loud', label: 'Loud' },
        ]}
        value={settings.mixLoudness}
        onChange={(mixLoudness) => {
          setReport(null);
          void updateSettings({ mixLoudness });
        }}
      />
    </Choice>
  );

  return (
    <Card style={{ padding: space.lg, gap: space.md }}>
      <PanelHeader kind="Share" onClose={onClose} />
      <Segmented
        options={[
          { value: 'mix', label: 'The mix' },
          { value: 'stems', label: 'Each track' },
          { value: 'alarm', label: 'Alarm sound' },
        ]}
        value={mode}
        onChange={(m) => {
          setMode(m);
          setNote(null);
          setReport(null);
        }}
      />

      {mode === 'mix' ? (
        <>
          {loudness}
          <Choice label="File">
            <Segmented
              options={[
                { value: 'aac', label: 'Smaller (AAC)' },
                { value: 'lossless', label: 'Lossless' },
                { value: 'wav', label: 'WAV' },
              ]}
              value={settings.mixFormat}
              onChange={(mixFormat) => void updateSettings({ mixFormat })}
            />
          </Choice>
          {note ? <Body>{note}</Body> : null}
          <Button title="Share mix" icon="square.and.arrow.up" kind="primary" busy={busy} disabled={disabled || !storage} onPress={() => void shareWith(() => shareMix(song, storage!, settings))} />
          {report ? <LastMix report={report} /> : null}
        </>
      ) : mode === 'alarm' ? (
        <>
          <Body soft>One section as a clip of up to 29 seconds that fades out at its end, to use as an alarm sound in dundundun.</Body>
          {loudness}
          {song.sections.length === 0 ? <Body>Add a section to share part of the song as an alarm sound.</Body> : null}
          {song.sections.map((section, i) => (
            <Button
              key={section.id}
              title={`Share ${labels[i]}`}
              icon="square.and.arrow.up"
              busy={busy}
              disabled={disabled || !storage}
              onPress={() => void shareWith(() => shareSection(song, section, labels[i], storage!, settings))}
            />
          ))}
          {note ? <Body>{note}</Body> : null}
          {report ? <LastMix report={report} /> : null}
        </>
      ) : (
        <>
          <Body soft>Each track or group as its own WAV file, all starting at the beginning of the song, so they line up when you drop them into Logic or another app.</Body>
          <Choice label="Sound" help={SOUND_HINT[settings.stemSound]}>
            <Segmented
              options={[
                { value: 'mix', label: 'As in the mix' },
                { value: 'dry', label: 'As recorded' },
              ]}
              value={settings.stemSound}
              onChange={(stemSound) => void updateSettings({ stemSound })}
            />
          </Choice>
          <View>
            {withClips.map((t) => {
              const on = picked.includes(t.id);
              // A group's own color is the soft ink, as on Layers.
              const color = t.isGroup ? c.inkSoft : trackColors[song.tracks.indexOf(t) % trackColors.length];
              return (
                <Pressable
                  key={t.id}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on }}
                  accessibilityLabel={t.name}
                  onPress={() => setPicked((p) => (on ? p.filter((id) => id !== t.id) : [...p, t.id]))}
                  style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 44, opacity: pressed ? 0.6 : 1 })}
                >
                  <Icon name={on ? 'checkmark.circle.fill' : 'circle'} color={on ? c.accent : c.inkFaint} size={22} fallback={on ? '☑' : '☐'} />
                  <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: color }} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: c.ink, fontSize: size.body }}>{t.name}</Text>
                    {t.isGroup ? <Text style={{ color: c.inkSoft, fontSize: size.tiny }}>Its tracks in one file</Text> : null}
                    {t.muted ? <Text style={{ color: c.inkSoft, fontSize: size.tiny }}>Muted</Text> : null}
                  </View>
                </Pressable>
              );
            })}
          </View>
          {note ? <Body>{note}</Body> : null}
          <Button
            title={chosen.length === 0 ? 'Pick a track' : chosen.length === 1 ? 'Share 1 file' : `Share ${chosen.length} files`}
            icon="square.and.arrow.up"
            kind="primary"
            busy={busy}
            disabled={disabled || chosen.length === 0 || !storage}
            onPress={() => void shareTracks()}
          />
        </>
      )}
    </Card>
  );
}

function Choice({ label, help, children }: { label: string; /** What the option picked does, behind a mark beside the label. */ help?: string; children: React.ReactNode }) {
  const c = useColors();
  return (
    <View style={{ gap: space.xs + 2 }}>
      <HelpLabel name={label} text={help}>
        <Text style={{ color: c.inkSoft, fontSize: size.small, fontWeight: weight.medium }}>{label}</Text>
      </HelpLabel>
      {children}
    </View>
  );
}

/** One reading of the last mix: its name with a mark for its explanation, and its value. */
function LastMixRow({ name, value, term }: { name: string; value: string; term: TermId }) {
  const c = useColors();
  const note = useTermHelp(term);
  return (
    <View style={{ gap: space.xs + 2 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
          <Text style={{ color: c.ink, fontSize: size.small }}>{name}</Text>
          {note.button}
        </View>
        <Text style={{ color: c.inkSoft, fontSize: size.small, ...tabular }}>{value}</Text>
      </View>
      {note.panel}
    </View>
  );
}

/** What the last mix came out as, one fact a line. */
function LastMix({ report }: { report: MixReport }) {
  const c = useColors();
  const rows: [string, string, TermId][] = [];
  if (report.loudness !== null) rows.push(['Loudness', `${dbLabel(report.loudness)} LUFS`, 'loudness']);
  if (report.truePeakDb !== null) rows.push(['Loudest peak', `${dbLabel(report.truePeakDb)} dBTP`, 'loudestPeak']);
  if (report.limited !== null) rows.push(['Limiter', report.limited < 0.05 ? 'Not needed' : `Up to ${dbLabel(report.limited)} dB`, 'limiter']);
  if (rows.length === 0) return null;
  return (
    <View style={{ borderTopWidth: 1, borderTopColor: c.border, paddingTop: space.sm + 2, gap: space.xs + 2 }}>
      <Label style={{ fontSize: size.tiny }}>Last mix</Label>
      {rows.map(([k, v, term]) => (
        <LastMixRow key={k} name={k} value={v} term={term} />
      ))}
      {report.loudness !== null ? (
        <Text style={{ color: c.inkSoft, fontSize: size.tiny }}>{`Streaming services play songs at about ${dbLabel(LOUDNESS_TARGET.streaming)} LUFS and ask for peaks no higher than ${dbLabel(CEILING_DB)} dBTP. A lower number is quieter.`}</Text>
      ) : null}
    </View>
  );
}
