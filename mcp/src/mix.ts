import { rowEffectSummary, rowHasEffects, rowTrack } from '../../src/core/drumEffects';
import { soundLabel } from '../../src/core/drumRows';
import { attackLabel, brightnessLabel, panLabel as rowPanLabel, secondsLabel, tuneLabel } from '../../src/core/drumSamples';
import { bitsLabel, rateLabel } from '../../src/core/bitcrusher';
import { AMP_KIND_LABEL } from '../../src/core/amp';
import { shapeLabel } from '../../src/core/transientShaper';
import { WAH_DIRECTION_LABEL } from '../../src/core/autoWah';
import { HISS_LABELS, cleanActive } from '../../src/core/clean';
import { BASS_SLIDE_LABEL, bassSoundOf, hasBass } from '../../src/core/drums';
import { drumNoteName, noteOf, rowDb, rowHeard } from '../../src/core/drumRows';
import { rowsShown } from '../../src/core/drumTracks';
import { duckBack, duckOf, duckSound, hasDrumHits } from '../../src/core/duck';
import { effectOrderOf, heardOrder, STEP_LABEL, type EffectStep } from '../../src/core/effectOrder';
import {
  ATTACK_LABEL,
  DISTORTION_LABEL,
  compressionMakeup,
  compressionThreshold,
  makeupLabel,
  thresholdLabel,
  REVERB_LABEL,
  RELEASE_LABEL,
  echoTimeLabel,
  effectsOf,
  filterFrequency,
  frequencyLabel,
  gateLabel,
  reverbLengthLabel,
  reverbToneLabel,
  reverbWaitLabel,
  sweepLabel,
} from '../../src/core/effects';
import { DOUBLER_PLACE_LABEL, TREMOLO_SHAPE_LABEL, chorusSpeedLabel, phaserSpeedLabel, tremoloSpeedLabel } from '../../src/core/modulation';
import { fadeShapeName, fadeShapeOf } from '../../src/core/fadeShape';
import { bandName, boostLabel, pitchLabel, widthLabel } from '../../src/core/eq';
import { groupOf, layerRows, membersOf } from '../../src/core/groups';
import { EFFECT_LINE_KINDS, LINE_NAME, effectLineHeard, lineIsOn, lineOf, lineValueLabel, panLabel, sendLabel, type LineKind } from '../../src/core/lines';
import { currentMixVersion, mixChanged, mixVersionsOf } from '../../src/core/mixVersions';
import { pluginsOf } from '../../src/core/plugins';
import { songEchoLevelOf, songEchoOf, songEchoUsed } from '../../src/core/songEcho';
import { songReverbLevelOf, songReverbOf, songReverbUsed } from '../../src/core/songReverb';
import { beatUnitOf, signatureLabel } from '../../src/core/timeSignature';
import { AMOUNT_LABELS, SPEED_LABELS, STRENGTH_LABELS, scaleName } from '../../src/core/tune';
import { recordedPart, speedLabel } from '../../src/core/stretch';
import { songLength, tempoLabel } from '../../src/core/timeline';
import type { Clip, Eq, Song, Track, TrackEffects } from '../../src/core/types';
import { dbChangeLabel, trackGain, volumeLabel } from '../../src/core/volume';
import { widthName } from '../../src/core/width';
import { DEFAULT_WHOLE_MIX } from '../../src/core/wholeMix';
import { voiceOf } from '../../src/core/noteTrack';
import { compareSummary } from '../../src/core/reference';
import { savedSoundOf, type SavedSound } from '../../src/core/savedSounds';
import { SOUND_NAME, soundOf } from '../../src/core/sounds';
import { instrumentOf } from '../../src/core/instruments';
import { SYNTH_VOICE_LABEL } from '../../src/core/synth';
import { canHaveRoom, pickedRoom, roomSettings } from '../../src/core/realRoom';
import { hasSoundRow, stripSteps, type SummaryTimes } from '../../src/core/trackPanel';

/**
 * A song's mix described the way its screens show it ("−3.0 dB", "30% left", "Hall"), for an agent
 * teaching someone to mix: it reads what is set and explains it, and the person makes every change on
 * the phone. Read only, and built from the same label functions the screens call, so the words match
 * what the person sees. Effects that are off are listed by name under `effectsOff` without settings
 * (they keep their settings, which the app brings back when one is turned on again).
 */

const pct = (x: number) => `${Math.round(x * 100)}%`;

function eqOf(eq: Eq) {
  return {
    lowCut: eq.lowCut ? 'On' : 'Off',
    // A bell is named by its pitch; a shelf is Bass or Treble, so its pitch is given beside it. Flat bands do nothing, so they are only counted. A band with state Off keeps its settings but isn't heard (the dot on its chip), so don't count its boost or cut as part of the sound.
    flatBands: eq.bands.filter((b) => Math.round(b.db) === 0).length,
    bands: eq.bands.filter((b) => Math.round(b.db) !== 0).map((b) => ({ band: bandName(b), boost: boostLabel(b.db), ...(b.on ? {} : { state: 'Off' }), ...(b.kind === 'bell' ? { width: widthLabel(b.width) } : { from: pitchLabel(b.at) }) })),
  };
}

/** One effect's settings in the screens' words. */
function effectSettings(song: Song, e: TrackEffects, effect: keyof TrackEffects): Record<string, unknown> {
  switch (effect) {
    case 'reverb':
      return { amount: pct(e.reverb.amount), space: REVERB_LABEL[e.reverb.kind], length: reverbLengthLabel(e.reverb.length), wait: reverbWaitLabel(e.reverb.wait), tone: reverbToneLabel(e.reverb.tone) };
    case 'echo':
      return { amount: pct(e.echo.amount), time: echoTimeLabel(e.echo.beats, song.bpm, beatUnitOf(song)), repeats: pct(e.echo.repeats) };
    case 'eq':
      return eqOf(e.eq);
    case 'compression': {
      const c = e.compression;
      return {
        amount: pct(c.amount),
        startsTurningDownAt: `${thresholdLabel(compressionThreshold(c))}, set by ${c.threshold === undefined ? 'Amount' : 'hand'}`,
        turnItBackUp: c.makeup === undefined ? `By what it took off (${makeupLabel(compressionMakeup(c))})` : `By hand (${makeupLabel(c.makeup)})`,
        attack: ATTACK_LABEL[c.attack],
        release: RELEASE_LABEL[c.release],
      };
    }
    case 'deEsser':
      return { amount: pct(e.deEsser.amount), listensAt: pitchLabel(e.deEsser.at) };
    case 'gate':
      return { closesBelow: gateLabel(e.gate.below) };
    case 'distortion':
      return { kind: DISTORTION_LABEL[e.distortion.kind], amount: pct(e.distortion.amount) };
    case 'saturation':
      return { amount: pct(e.saturation.amount) };
    case 'amp':
      return { sound: AMP_KIND_LABEL[e.amp.kind], drive: pct(e.amp.drive), bass: pct(e.amp.bass), mid: pct(e.amp.mid), treble: pct(e.amp.treble), volume: pct(e.amp.volume) };
    case 'autoWah':
      return { sensitivity: pct(e.autoWah.sensitivity), resonance: pct(e.autoWah.resonance), asYouPlayHarder: WAH_DIRECTION_LABEL[e.autoWah.direction], amount: pct(e.autoWah.amount) };
    case 'transientShaper':
      return { attack: shapeLabel(e.transientShaper.attack), sustain: shapeLabel(e.transientShaper.sustain) };
    case 'bitcrusher':
      return { crush: bitsLabel(e.bitcrusher.crush), sampleRate: rateLabel(e.bitcrusher.rate), amount: pct(e.bitcrusher.amount) };
    case 'filter':
      return {
        brightness: frequencyLabel(filterFrequency(e.filter.brightness)),
        resonance: pct(e.filter.resonance),
        sweep: e.filter.sweep > 0 ? sweepLabel(e.filter.sweep, song.bpm, song.beatsPerBar) : 'Off',
      };
    case 'width':
      return { width: widthName(e.width.amount) };
    case 'chorus':
      return { amount: pct(e.chorus.amount), speed: chorusSpeedLabel(e.chorus.speed, song.bpm, song.beatsPerBar) };
    case 'doubler':
      return { amount: pct(e.doubler.amount), secondTake: DOUBLER_PLACE_LABEL[e.doubler.spread ? 'spread' : 'middle'] };
    case 'tremolo':
      return { amount: pct(e.tremolo.amount), speed: tremoloSpeedLabel(e.tremolo.beats, song.bpm, beatUnitOf(song)), shape: TREMOLO_SHAPE_LABEL[e.tremolo.choppy ? 'choppy' : 'smooth'] };
    case 'phaser':
      return { amount: pct(e.phaser.amount), speed: phaserSpeedLabel(e.phaser.bars, song.bpm, song.beatsPerBar) };
  }
}

function kindOf(t: Track): string {
  if (t.isGroup) return 'group';
  if (t.reference) return 'reference';
  if (t.drums) return 'drums';
  if (t.notes) return 'keys';
  return 'recordings';
}

const seconds = (x: number) => Math.round(x * 100) / 100;

/** A clip as the timeline shows it: where it plays, which take, and its own volume before the track's effects. */
function clipOf(song: Song, c: Clip) {
  // A stretched clip plays a sound made from part of its take: where that part begins, and how fast it plays.
  const part = recordedPart(song, c);
  const into = part?.offset ?? c.offset;
  return {
    start: seconds(c.start),
    end: seconds(c.start + c.length),
    take: song.takes.find((x) => x.id === c.takeId)?.name ?? '',
    // How far into the take it begins, when the front of the take is trimmed off.
    ...(into > 0.005 ? { startsIntoTake: seconds(into) } : {}),
    ...(part && part.speed !== 1 ? { stretchedToSpeed: speedLabel(part.speed) } : {}),
    volume: dbChangeLabel(c.db ?? 0),
    ...(c.fadeIn ? { fadeIn: seconds(c.fadeIn), fadeInShape: fadeShapeName(fadeShapeOf(c, 'in')) } : {}),
    ...(c.fadeOut ? { fadeOut: seconds(c.fadeOut), fadeOutShape: fadeShapeName(fadeShapeOf(c, 'out')) } : {}),
  };
}

const LINES: readonly LineKind[] = ['volume', 'pan', 'send', 'echoSend', ...EFFECT_LINE_KINDS];

/** The lines drawn over the song on a track, on or off, with their points. A line that is off keeps its points. */
function linesOf(t: Track) {
  return LINES.filter((k) => (lineOf(t, k)?.points.length ?? 0) > 0).map((k) => {
    const line = lineOf(t, k)!;
    return {
      line: LINE_NAME[k],
      on: line.on,
      // An effect's line is only heard while the effect is on; the others while the line is.
      ...(line.on && k !== 'volume' && k !== 'pan' && k !== 'send' && k !== 'echoSend' && !effectLineHeard(t, k) ? { heard: false } : {}),
      points: line.points.map((p) => ({ at: seconds(p.at), value: lineValueLabel(k, p.value) })),
    };
  });
}

/**
 * What the track's Sound menu has picked: a saved sound of the owner's, a starting sound, As recorded
 * (its effects off), or settings of the owner's own that match none of them. A Keys track has no Sound
 * row; it names the synth sound, or the instrument from another app, it plays on instead. A Drums
 * track names another app's drums the same way, and Tinpan's kit when it's on that. Groups and references have neither.
 */
function soundRowOf(t: Track, effects: TrackEffects, sounds: readonly SavedSound[]) {
  const instrument = instrumentOf(t);
  if (instrument) return { instrument: { name: instrument.name, maker: instrument.maker, ...(instrument.preset ? { preset: instrument.preset } : {}) } };
  if (t.drums) return { drumSound: 'Tinpan kit' };
  if (t.notes) return { synthSound: SYNTH_VOICE_LABEL[voiceOf(t)] };
  if (!hasSoundRow(t)) return {};
  const saved = savedSoundOf(t, sounds);
  if (saved) return { sound: `${saved.name} (saved)` };
  const starting = soundOf(effects);
  return { sound: starting === null ? 'As recorded' : starting === undefined ? 'Own settings' : SOUND_NAME[starting] };
}

/** A drum row's own effects that are on, each in a few words. */
function rowEffects(row: Track, times: SummaryTimes) {
  return Object.fromEntries(stripSteps(row, new Set()).map((s) => [s.name, rowEffectSummary(row, s.step as EffectStep, times)]));
}

/** A Drums track's rows, each with what differs from how a row starts, and on another app's drums the note it plays there. */
function drumRowsOf(t: Track, times: SummaryTimes) {
  const drums = t.drums;
  if (!drums) return {};
  return {
    rows: rowsShown(drums).map((s) => {
      const row = drums.rows?.[s];
      const note = noteOf(drums, s);
      return {
        name: soundLabel(drums, s),
        ...(row?.sample ? { ownFile: row.sample.name, ...(row.sample.tune ? { tune: tuneLabel(row.sample.tune) } : {}), ...(row.sample.attack ? { attack: attackLabel(row.sample.attack) } : {}), ...(row.sample.fade ? { fadeOut: secondsLabel(row.sample.fade) } : {}), ...(row.sample.cutoff !== undefined ? { brightness: brightnessLabel(row.sample.cutoff) } : {}), ...(row.sample.reverse ? { reversed: true } : {}), ...(row.sample.soft ? { dullerWhenSoft: true } : {}), ...(row.sample.start || row.sample.end ? { trimmed: true } : {}), ...(row.sample.chokedBy ? { stoppedBy: soundLabel(drums, row.sample.chokedBy) } : {}) } : {}),
        ...(row?.pan ? { leftOrRight: rowPanLabel(row.pan) } : {}),
        ...(rowHasEffects(row) ? { effects: rowEffects(rowTrack({ id: '' }, drums, s), times) } : {}),
        ...(rowDb(drums, s) !== 0 ? { loudness: dbChangeLabel(rowDb(drums, s)) } : {}),
        ...(row?.muted ? { muted: true } : {}),
        ...(row?.solo ? { solo: true } : {}),
        ...(rowHeard(drums, s) ? {} : { heard: false }),
        ...(drums.instrument?.on ? { note, ...(drumNoteName(note) ? { usualNoteName: drumNoteName(note) } : {}) } : {}),
      };
    }),
  };
}

function trackOf(song: Song, t: Track, sounds: readonly SavedSound[]) {
  const tracks = song.tracks;
  const effects = effectsOf(t);
  const group = groupOf(tracks, t);
  const duck = duckOf(t, tracks);
  const lines = linesOf(t);
  // Every effect and plugin that is not on, in the order they would play: there, and unused.
  const off = effectOrderOf(t)
    .filter((s) => !heardOrder(t).some((h) => h.step === s))
    .map((s) => (s.startsWith('plugin:') ? `${pluginsOf(t).find((p) => `plugin:${p.id}` === s)?.name ?? 'Plugin'} (plugin)` : STEP_LABEL[s as EffectStep]));
  return {
    id: t.id,
    name: t.name,
    kind: kindOf(t),
    ...(t.isGroup ? { tracksInGroup: membersOf(tracks, t.id).map((m) => m.name) } : { clips: t.clips.map((c) => clipOf(song, c)) }),
    ...(group ? { playsThroughGroup: group.name } : {}),
    volume: volumeLabel(t.volume),
    leftAndRight: panLabel(t.pan),
    ...(t.muted ? { muted: true } : {}),
    ...(t.solo ? { solo: true } : {}),
    // Silent because it, its group or another track's solo says so, though its own volume is up.
    ...(t.volume > 0 && trackGain(t, tracks) === 0 ? { heard: false } : {}),
    ...(t.reference ? {} : { reverbSend: sendLabel(t.songReverbSend ?? 0), echoSend: sendLabel(t.songEchoSend ?? 0) }),
    ...soundRowOf(t, effects, sounds),
    ...drumRowsOf(t, { bpm: song.bpm, beatsPerBar: song.beatsPerBar, beatUnit: beatUnitOf(song) }),
    ...(t.drums && hasBass(t.drums) ? { bass808: { drive: pct(bassSoundOf(t.drums).drive), slide: BASS_SLIDE_LABEL[bassSoundOf(t.drums).slide] } } : {}),
    // On, in the order they play, as their cards are numbered. A plugin's preset is the one last picked, until its controls were changed.
    effects: heardOrder(t).map((s) => (s.kind === 'plugin' ? pluginRow(t, s.pluginId, s.name) : { name: s.name, ...effectSettings(song, effects, s.effect) })),
    ...(off.length > 0 ? { effectsOff: off } : {}),
    ...(lines.length > 0 ? { linesOverTheSong: lines } : {}),
    ...(duck ? { turnedDownUnder: { track: tracks.find((x) => x.id === duck.under)?.name ?? '', by: dbChangeLabel(-duck.db), when: duck.onHits ? 'On each hit' : 'While it sounds', ...(duck.onHits ? { ...(hasDrumHits(tracks, duck.under) ? { hits: soundLabel(tracks.find((x) => x.drums?.rows?.[duckSound(duck)])?.drums ?? {}, duckSound(duck)) } : {}), backUpInBeats: duckBack(duck) } : {}) } } : {}),
    ...(cleanActive(t) && t.clean ? { cleanUp: { hiss: HISS_LABELS[t.clean.hiss] ?? 'Off', hum: t.clean.hum ? `${t.clean.hum} Hz` : 'Off' } } : {}),
    ...roomOf(t),
    ...(t.tune?.on ? { pitchCorrection: { scale: scaleName(t.tune.tonic, t.tune.scale), ...(t.tune.detailed ? { speed: SPEED_LABELS[t.tune.speed], amount: AMOUNT_LABELS[t.tune.amount] } : { strength: STRENGTH_LABELS[t.tune.strength] }) } } : {}),
  };
}

/** Real room: the room the track plays through and how it's set, `off` while it's switched off, and any others recorded for it. */
function roomOf(t: Track) {
  const room = canHaveRoom(t) ? pickedRoom(t) : null;
  if (!room) return {};
  const others = (t.rooms ?? []).filter((r) => r.id !== room.id).map((r) => r.name);
  const { on, amount, times } = roomSettings(t)!;
  return { realRoom: { ...(on ? {} : { off: true }), room: room.name, amount: pct(amount), timesThrough: times, timesRecorded: room.passes.length, ...(others.length > 0 ? { otherRooms: others } : {}) } };
}

function pluginRow(t: Track, pluginId: string, name: string) {
  const p = pluginsOf(t).find((x) => x.id === pluginId);
  return { name, plugin: p?.maker ?? '', ...(p?.preset ? { preset: p.preset } : {}) };
}

/** The song reverb or echo as get_mix tells it: its settings, `off` while it's turned off (and silent), or that nothing is sent to it. */
function busOf<T extends object>(on: boolean, used: boolean, settings: T): T | (T & { off: true }) | 'No tracks sent to it' {
  if (!on) return { off: true, ...settings };
  return used ? settings : 'No tracks sent to it';
}

/** The whole mix's effects that are switched off with settings changed from where they start, so a mix turned off to compare reads as there. */
function wholeMixOff(whole: Song['wholeMix']): string[] {
  if (!whole) return [];
  const names = { eq: 'EQ', saturation: 'Saturation', glue: 'Glue', width: 'Stereo width' } as const;
  return (Object.keys(names) as (keyof typeof names)[])
    .filter((k) => !whole[k].on && JSON.stringify({ ...whole[k], on: false }) !== JSON.stringify({ ...DEFAULT_WHOLE_MIX[k], on: false }))
    .map((k): string => names[k])
    .concat(pluginsOf(whole).filter((p) => !p.on).map((p) => `${p.name} (plugin)`));
}

/** The whole mix's plugins that are on, in the order they play: after its own effects. */
function wholeMixPlugins(whole: Song['wholeMix']) {
  return pluginsOf(whole ?? {}).filter((p) => p.on).map((p) => ({ name: p.name, plugin: p.maker, ...(p.preset ? { preset: p.preset } : {}) }));
}

/** `sounds` are the owner's saved sounds (`Library.listSounds`), to name the one a track is set from. */
export function describeMix(song: Song, sounds: readonly SavedSound[]) {
  const reverb = songReverbOf(song);
  const echo = songEchoOf(song);
  const whole = song.wholeMix;
  const versions = mixVersionsOf(song);
  const current = currentMixVersion(song);
  return {
    id: song.id,
    title: song.title,
    tempo: song.bpm ? tempoLabel(song) : undefined,
    timeSignature: signatureLabel(song),
    // In the order the Tracks tab lists them: a group with its tracks right under it.
    tracks: layerRows(song.tracks).map((t) => trackOf(song, t, sounds)),
    songSeconds: seconds(songLength(song)),
    // Which tracks have a clip playing in each marked section, so "where the drums are" can be read from here.
    sections: song.sections.map((x) => ({
      name: x.name,
      start: seconds(x.start),
      end: seconds(x.end),
      tracksPlaying: song.tracks.filter((t) => !t.isGroup && t.clips.some((c) => c.start < x.end && c.start + c.length > x.start)).map((t) => t.name),
    })),
    // Turned off, it's silent, but its settings and every track's send stay to come back when it's turned on.
    songReverb: busOf(reverb.on, songReverbUsed(song), { space: REVERB_LABEL[reverb.kind], length: reverbLengthLabel(reverb.length), wait: reverbWaitLabel(reverb.wait), tone: reverbToneLabel(reverb.tone), volume: volumeLabel(songReverbLevelOf(song)) }),
    songEcho: busOf(echo.on, songEchoUsed(song), { time: echoTimeLabel(echo.beats, song.bpm, beatUnitOf(song)), repeats: pct(echo.repeats), tone: reverbToneLabel(echo.tone), volume: volumeLabel(songEchoLevelOf(song)) }),
    wholeMix: {
      ...(whole?.eq.on ? { eq: eqOf(whole.eq) } : {}),
      ...(whole?.saturation.on ? { saturation: { amount: pct(whole.saturation.amount) } } : {}),
      ...(whole?.glue.on ? { glue: { amount: pct(whole.glue.amount) } } : {}),
      ...(whole?.width.on ? { width: widthName(whole.width.amount) } : {}),
      ...(wholeMixPlugins(whole).length > 0 ? { plugins: wholeMixPlugins(whole) } : {}),
      ...(wholeMixOff(whole).length > 0 ? { effectsOff: wholeMixOff(whole) } : {}),
    },
    // What Compare plays beside the mix, as its button says: a song on Apple Music, a reference track, or none.
    compare: compareSummary(song, null),
    ...(versions.length > 0
      ? { mixVersions: { names: versions.map((v) => v.name), current: current?.name ?? null, ...(current ? { changedSinceSaved: mixChanged(song, current) } : {}) } }
      : {}),
  };
}
