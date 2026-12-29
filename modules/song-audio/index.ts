import { requireNativeView, requireOptionalNativeModule } from 'expo';
import type { ComponentType } from 'react';
import type { ViewProps } from 'react-native';
import type { NativeEffectLines, NativeEffects } from '../../src/core/effects';
import type { InputGroup, InputInfo, NativeInputOptions, RecordedInput } from '../../src/core/recordingInput';
import type { MasterPlan, MixMeasure } from '../../src/core/mixdown';
import type { NativePlugin, PluginInfo } from '../../src/core/plugins';
import type { NativeBeat } from '../../src/core/songBeat';
import type { GuitarRoute } from '../../src/core/guitarInput';
import type { NativeSongReverb } from '../../src/core/songReverb';
import type { NativeWholeMix } from '../../src/core/wholeMix';
import type { NowPlayingInfo } from '../../src/core/nowPlaying';
import type { OutputChange, OutputKind } from '../../src/core/output';

/** modules/song-audio/ios/SongAudioModule.swift. Null where it isn't built in (the web preview). */

export interface NativeClip {
  trackId: string;
  /** Absolute. */
  path: string;
  start: number;
  offset: number;
  length: number;
  /** The clip's own volume as a gain (src/core/timeline.ts `clipGain`), played before the track's effects. Absent is 1. */
  gain?: number;
}

/**
 * A track's level and pan, and its effects (src/core/effects.ts `nativeEffects`) and the lines that move
 * them over the song (`nativeEffectLines`); an effect left out is off, a line left out is none.
 */
export interface NativeMix extends Partial<NativeEffects>, Partial<NativeEffectLines> {
  trackId: string;
  /** A gain, up to src/core/volume.ts `MOST_VOLUME` (past 1 is louder than recorded). */
  gain: number;
  pan: number;
  /** src/core/duck.ts `trackLines`: time and dB, point after point, in song time, with any dips; empty or absent for none. */
  volumeLine?: number[];
  /** How much goes to the song reverb, 0 to 1, after the level and pan (src/core/songReverb.ts); absent is none. */
  send?: number;
  /** src/core/lines.ts `panLineOf`: time and pan, point after point, in song time, in place of `pan`; empty or absent for none. */
  panLine?: number[];
  /** src/core/lines.ts `sendLineOf`: time and send, point after point, in song time, in place of `send`; empty or absent for none. */
  sendLine?: number[];
  /** How much goes to the song echo, 0 to 1, after the level and pan (src/core/songEcho.ts); absent is none. */
  echoSend?: number;
  /** src/core/lines.ts `echoSendLineOf`: time and send, point after point, in song time, in place of `echoSend`; empty or absent for none. */
  echoSendLine?: number[];
  /**
   * Its effect plugins (src/core/plugins.ts `nativePlugins`), wired in where `order` puts them, each
   * `state` an absolute path (`withPluginPaths`); absent is none.
   */
  plugins?: NativePlugin[];
  /** Every step of its chain in the order it plays (src/core/effectOrder.ts `effectOrderOf`); empty or absent is the usual order. */
  order?: string[];
  /** The track id of the group it plays through (src/core/groups.ts); empty or absent is straight into the mix. */
  into?: string;
}

/** What the engine could find out about one plugin on a track, by opening it (`pluginDetails`). */
export interface NativePluginDetails {
  /** The plugin's own presets by name, the maker's first and then any the person saved in it. */
  presets: string[];
  /** The preset its settings are now, if they're one. */
  preset: string | null;
  /** Whether it has controls of its own to show (`showPlugin`). */
  hasControls: boolean;
}

/**
 * src/core/loop.ts `Segment`: a stretch of a loaded clip (by its index in `load`'s list) to play, its
 * level ramping from `gainFrom` to `gainTo` when it's part of a fade (both 1 when absent).
 */
export interface NativeSegment {
  clip: number;
  at: number;
  offset: number;
  length: number;
  gainFrom?: number;
  gainTo?: number;
}

export type ExportFormat = 'aac' | 'lossless' | 'wav' | 'wav24';

/**
 * What `export` and `measure` render, apart from the arguments of their own (SongAudioModule.swift's
 * `RenderRecord`). One object, because a native function takes ten arguments at most and rejects a call
 * with more (tests/nativeArguments.test.ts).
 */
export interface RenderOptions {
  /** Seconds to render. */
  length: number;
  /** The song time the mix starts at (a section's start, the first merged clip's), so filter sweeps and volume lines are where they are in the song. */
  from: number;
  /**
   * Seconds rendered before `from` and left out of what's kept and measured (src/core/plugins.ts
   * `withLeadIn`), so a track started early for its plugins' delay isn't cut. `from` is then that much earlier.
   */
  skip?: number;
  /** src/core/loudness.ts `kWeightingList` at `EXPORT_RATE`. */
  kWeights: number[];
  /** Its `truePeakFilter`; empty to skip the true peak, which is then the sample peak. */
  truePeak: number[];
}

/** A stretch of `path` placed in a joined file (SongAudioModule.swift `PieceRecord`, src/core/albumMaster.ts `Piece`). */
export interface JoinPiece {
  path: string;
  from: number;
  length: number;
  at: number;
  fadeIn: number;
  fadeOut: number;
}

/** The file `export` writes: `<temp>/Exports/<name>`, as AAC or ALAC in an .m4a, or 32-bit float WAV (stems, which can't clip). */
export interface ExportFile {
  name: string;
  format: ExportFormat;
}

/** The rate every mix is rendered at: SongAudioModule.swift's `exportRate`. Change one, change the other. */
export const EXPORT_RATE = 48000;

export interface NativeClick {
  time: number;
  accent: boolean;
  /** The first beat of a group inside a bar: a click between the accent and a plain beat. */
  medium?: boolean;
}

/** A word speech recognition heard (src/core/transcript.ts `HeardWord`). */
export interface NativeWord {
  text: string;
  at: number;
  length: number;
}

export interface AirPlayReport {
  airplay: boolean;
  name: string;
}

export interface RouteReport {
  /** src/core/output.ts `OutputKind`; read it through `outputKindOf`, which takes an unknown kind as 'other'. */
  output: OutputKind;
  inputLatency: number;
  outputLatency: number;
}

export interface FinishedRecording extends RouteReport {
  /** A temporary file, to be moved into the song (`Library.importRecording`). */
  path: string;
  duration: number;
  /** The timeline time the first recorded sample arrived, before the delay is taken off. */
  firstSampleAt: number;
  /**
   * Every file of a recording of several inputs (`recordInputs`), the first being `path`, all with the
   * same `duration` and `firstSampleAt`. Absent for a recording of the one input the phone gave.
   */
  inputs?: RecordedInput[];
  /** With `keepPlayed`, what the mixer played while it recorded: a temporary file, for `removeSong` and then to be deleted, and the timeline time it starts at. Absent when it couldn't be kept. */
  played?: { path: string; firstSampleAt: number };
  /** Whether it's of the guitar (`startGuitar`), and so of its input alone. */
  guitar?: boolean;
}

/** What the microphone heard while the song played without Record pressed (`listen`): a recording as `stop` returns one, in files left in the temporary folder. */
export interface ListenedRecording extends FinishedRecording {
  id: string;
}

/** Another arrangement for what's playing to turn into (src/core/run.ts `rearranged`). */
export interface NativeRearrange {
  /** Every clip of it, as `load` takes them. */
  clips: NativeClip[];
  /** For each, the clip loaded now that goes on playing it as it is, or -1 for one that starts afresh at `at`. */
  kept: number[];
  /** What the clips that start afresh play. */
  segments: NativeSegment[];
  /** When it changes over, in the new run's time, `shift` seconds on from the one playing. */
  at: number;
  shift: number;
  /** How long the clips that aren't kept take to fall silent from `at`; 0 for silent just before it. */
  fade: number;
}

/** What `recordInputs` started: the files being written, and which inputs went to each. */
export interface StartedRecording {
  /** The first file, the one a note of where the recording is headed is kept beside. */
  path: string;
  /** What the engine recorded, one entry per file: empty when it fell back to the one input the phone gives (the interface sent fewer inputs than asked for, or no float samples). */
  inputs: InputGroup[];
}

export interface SongAudioNative {
  requestMicrophone(): Promise<boolean>;
  /**
   * `songReverb` is the reverb every track's `send` goes to and the echo every `echoSend` goes to
   * (src/core/songReverb.ts `nativeSongReverb`, or `NO_SONG_REVERB`). `wholeMix` is the EQ and Glue every track and the song reverb go through
   * (src/core/wholeMix.ts `nativeWholeMix`, or `NO_WHOLE_MIX`); the click doesn't. Resolves once every
   * track's plugins have been opened, or have failed to.
   */
  load(clips: NativeClip[], mix: NativeMix[], songReverb: NativeSongReverb, wholeMix: NativeWholeMix): Promise<void>;
  setMix(mix: NativeMix[], songReverb: NativeSongReverb, wholeMix: NativeWholeMix): Promise<void>;
  /**
   * Sets the clips' own volumes (`gain` of each, src/core/timeline.ts `clipGain`) on the loaded clips while
   * they play. A clip is found by its track, `path`, `start` and `offset`; one not loaded is left alone.
   */
  setClipGains(clips: NativeClip[]): Promise<void>;
  play(startAt: number, clicks: NativeClick[], segments: NativeSegment[]): Promise<void>;
  /**
   * Makes the chains of tracks in `mix` that aren't loaded yet, while the rest plays on. Resolves once their
   * plugins have been opened, or have failed to, so their delay can be asked for before `rearrange`.
   */
  addTracks(mix: NativeMix[]): Promise<void>;
  /**
   * While playing: turns what plays into another arrangement a moment ahead, without stopping (src/core/run.ts
   * `rearranged`). Rejects when it can't (nothing playing, a track not loaded, the moment too close): play again
   * from there then.
   */
  rearrange(plan: NativeRearrange): Promise<void>;
  /** While playing or recording: `clicks` in place of those still to come, from `at` on (src/core/run.ts `clickChange`). Rejects when it's too close. */
  setClicks(clicks: NativeClick[], at: number): Promise<void>;
  /**
   * While playing (not recording): moves the playhead to `startAt` with no stop. The
   * music fades out, the loaded clips are queued again from `startAt` with these `segments` and `clicks`
   * (as `play` takes them), and play on a moment later. Rejects when it can't: play again from there then.
   */
  seek(startAt: number, clicks: NativeClick[], segments: NativeSegment[]): Promise<void>;
  /** While playing: swaps what plays for `segments` from `startAt` at once, with no fade of its own, for one grain of scrubbing (src/core/scrub.ts). Rejects when it can't. */
  scrub(startAt: number, segments: NativeSegment[]): Promise<void>;
  /**
   * With `monitor`, the microphone is heard through `monitorTrack`'s effects (the track being recorded
   * onto), or as it is when that's empty or not loaded. Resolves with the path of the temporary file
   * being written (a .caf until the recording stops, when it becomes an .m4a at the same name: see
   * src/core/recovery.ts), so a note of where it is headed can be kept beside it. With `keepPlayed`, what
   * the mixer plays is recorded beside it (`FinishedRecording.played`), for the song to be taken out of it after.
   */
  record(startAt: number, clicks: NativeClick[], monitor: boolean, segments: NativeSegment[], monitorTrack: string, keepPlayed: boolean): Promise<string>;
  /**
   * `record` for several inputs of an audio interface at once: one file per entry of `inputs` (each one
   * input, or two next to each other as a stereo file, counted from 0), written as it goes like the
   * single one, all sharing the same first-sample time. Entries the interface can't send are left out,
   * and it records the one input the phone gives when none can be (see `StartedRecording.inputs`).
   * `monitor` hears the interface's first two inputs.
   */
  recordInputs(startAt: number, clicks: NativeClick[], monitor: boolean, segments: NativeSegment[], monitorTrack: string, inputs: InputGroup[], keepPlayed: boolean): Promise<StartedRecording>;
  /**
   * Starts recording while the song goes on playing, which isn't touched: a `rearrange` then silences what the
   * recording replaces. Takes what `recordInputs` does (no `inputs` for the one the phone gives) and resolves
   * with the same once the first sample has arrived. Rejects, leaving the song playing and nothing behind,
   * when the microphone can't be started like this: stop and record from there then.
   */
  recordLive(monitor: boolean, monitorTrack: string, inputs: InputGroup[], keepPlayed: boolean): Promise<StartedRecording>;
  /**
   * Listens to the microphone while the song plays, without recording (src/state/useListening.ts), `inputs` and `keepPlayed`
   * as for `recordLive`. It ends by itself when the playhead is moved, the speed or key is changed, a recording starts or
   * anything stops, which `onListening` says, and what it heard is then `takeListened`'s. The playback isn't touched.
   * Rejects when the microphone can't be started beside it.
   */
  listen(id: string, inputs: InputGroup[], keepPlayed: boolean): Promise<void>;
  endListening(): Promise<void>;
  /** What was heard each time it listened since the last call, oldest first. Its files are the caller's to delete. */
  takeListened(): Promise<ListenedRecording[]>;
  /** Copies part of an audio file to a new temporary file in the same format (lossless from an uncompressed one); returns its path. */
  extract(path: string, from: number, length: number): Promise<string>;
  /** The section the next play or record loops round (start and length in seconds), so filter sweeps follow song time; 0 long for none. */
  setSweepLoop(start: number, length: number): Promise<void>;
  /**
   * Opens `length` seconds of an audio file from `from` (to its end when `length` is 0) to read a piece at
   * a time with `readMore`, as 32-bit float little-endian PCM (src/core/pcm.ts reads it) at `rate` (the
   * file's own when 0): mixed to mono, or with `stereo` its own one or two channels, interleaved left first
   * (a file with more is mixed to two). `frames` is about how many frames the whole read gives. Pieces, so a
   * long file never crosses the bridge as one string; src/state/samples.ts `readAudio` is the one caller.
   */
  openRead(path: string, rate: number, from: number, length: number, stereo: boolean): Promise<{ id: string; channels: number; rate: number; frames: number }>;
  /** The next `frames` frames or so of an `openRead` session, base64; empty once it's all read, which ends the session. */
  readMore(id: string, frames: number): Promise<string>;
  /** Ends an `openRead` session early. */
  closeRead(id: string): Promise<void>;
  /**
   * Starts a new temporary file written as a recording is, at `rate` with `channels` (1 or 2), filled a
   * piece at a time with `writeMore` (base64 float PCM, interleaved as `readMore` gives it) and ended by
   * `finishWrite`, which returns its path, or `cancelWrite`, which deletes it. src/state/samples.ts
   * `writeAudio` is the one caller.
   */
  openWrite(rate: number, channels: number): Promise<string>;
  writeMore(id: string, samples: string): Promise<void>;
  finishWrite(id: string): Promise<string>;
  cancelWrite(id: string): Promise<void>;
  /**
   * A fitted version of a clip (src/core/fit.ts `fitPlan`): `length` seconds of an audio file from `from`,
   * through Apple's time-pitch at `rate` (2 is twice as fast) and `cents`, rendered to a new temporary file
   * `outLength` seconds long, written as a recording is; returns its path. One or two channels, as the file has.
   */
  stretch(path: string, from: number, length: number, rate: number, cents: number, outLength: number): Promise<string>;
  /**
   * Mixes the segments of the clips into `<temp>/Exports/<name>` and returns its path, with what was
   * written measured (`measure`). `master` is the gain and limiter on the whole mix (src/core/mixdown.ts
   * `masterPlan`), `songReverb` and `wholeMix` are as for `load`, and `render` is the rest (`RenderOptions`).
   */
  export(
    clips: NativeClip[],
    mix: NativeMix[],
    segments: NativeSegment[],
    master: MasterPlan,
    songReverb: NativeSongReverb,
    wholeMix: NativeWholeMix,
    render: RenderOptions & ExportFile,
  ): Promise<MixMeasure & { path: string }>;
  /**
   * A new file in <temp>/Exports, `file.name` with the extension `export` gives `file.format`, put together
   * from pieces of other files (Join.swift): each copied to `at` with its ramps, overlapping ones added,
   * silence where none plays, `file.length` seconds in all. The pieces must be at `EXPORT_RATE`, as
   * `export` writes them. src/core/albumMaster.ts lays an album out. Returns the new file's path.
   */
  join(pieces: JoinPiece[], file: { length: number } & ExportFile): Promise<string>;
  /** The same mix measured without writing it: its loudest sample and true peak (over 1 where it would clip), and its 100 ms K-weighted mean squares. */
  measure(
    clips: NativeClip[],
    mix: NativeMix[],
    segments: NativeSegment[],
    master: MasterPlan,
    songReverb: NativeSongReverb,
    wholeMix: NativeWholeMix,
    render: RenderOptions,
  ): Promise<MixMeasure>;
  /** Whether this is the app running on a Mac (as an iPad app), for "on this Mac". */
  onMac(): boolean;
  /** The audio units installed on this device, as iOS lists them (src/core/plugins.ts `pluginChoices` picks which are offered as effects, src/core/instruments.ts `instrumentChoices` as instruments). */
  installedPlugins(): Promise<PluginInfo[]>;
  /**
   * How long each track's plugins that are on take to give back what they're given, in seconds, by
   * track id (src/core/plugins.ts `withLatency`): read from the loaded plugins, or from ones opened for
   * the purpose for a mix the engine hasn't loaded (Share mix), plus the few samples saturation
   * and the amp add (src/core/saturation.ts `SATURATION_DELAY`, src/core/amp.ts `AMP_DELAY`) where they're on. A track with none is left out.
   */
  pluginLatency(mix: NativeMix[]): Promise<Record<string, number>>;
  /** Seconds the whole mix's plugins that are on delay everything by, all told (src/core/plugins.ts `withWholeLatency`). */
  wholeMixLatency(wholeMix: NativeWholeMix): Promise<number>;
  /**
   * Opens `plugin` (the one on `trackId` while that's loaded, or a copy with its settings) and says what
   * it offers. Rejects with the reason when it can't be opened.
   */
  pluginDetails(trackId: string, plugin: NativePlugin): Promise<NativePluginDetails>;
  /** Sets the plugin to its preset named `preset`, and writes its settings to a new temporary file; returns its path. */
  setPluginPreset(trackId: string, plugin: NativePlugin, preset: string): Promise<string>;
  /**
   * Shows the plugin's own controls in a sheet titled `title`. Resolves when it's closed, with a new
   * temporary file of its settings as they are then. The sheet's Play/Stop button only asks for playback
   * to start or stop, and its power button for the plugin to be switched on or off (`onPluginSheet`): the
   * transport and the plugin's `on` are JS's. An instrument has no power button, and its Play asks for the
   * track's notes to be played on it (src/state/audition.ts).
   */
  showPlugin(trackId: string, plugin: NativePlugin, title: string): Promise<string>;
  /**
   * Starts sending the microphone for the tuner (`onSamples`). Does nothing while the transport runs, unless the guitar is on:
   * then it's the guitar that's sent, song or no song, with how loud it is (`onGuitarLevel`).
   */
  startTuner(): Promise<void>;
  stopTuner(): Promise<void>;
  /**
   * Gets the phone ready to hear a guitar on input `uid`, with a shorter delay than a song needs, and says what iOS gave. JS then turns
   * it on with the input of an interface it's on (`startGuitar`, src/core/guitarInput.ts), or leaves it (`stopGuitar`). Turns a guitar
   * that was on off. Rejects while something records.
   */
  openGuitar(uid: string): Promise<GuitarRoute>;
  /**
   * Turns the guitar on: input `channel`, counted from 0, through `mix`'s effects to the output (Guitar.swift). It has an engine of
   * its own, so what plays and stops on the other one leaves it alone. While it's on it's what everything that records or listens
   * hears, that input alone, whatever `monitor` says: it's heard already.
   */
  startGuitar(channel: number, mix: NativeMix): Promise<void>;
  /** Changes what the guitar is played through while it's on. Does nothing while it's off. */
  setGuitar(mix: NativeMix): Promise<void>;
  stopGuitar(): Promise<void>;
  /**
   * The microphones the phone can record from now (Bluetooth ones aren't: using one would turn what's
   * heard down to call quality). Sets the session's category to list them; doesn't start it.
   */
  inputs(): Promise<InputInfo[]>;
  /**
   * Which microphone records and how (src/core/recordingInput.ts `nativeInputOptions`). Kept, and
   * applied each time the transport or the tuner starts.
   */
  setInputOptions(options: NativeInputOptions): Promise<void>;
  /** How loud the metronome and count-in click, 0 to 1. */
  setClickVolume(volume: number): Promise<void>;
  /** Playback `rate` (1 is real time) and pitch change in `cents`, from src/core/speed.ts `playbackSpeed`. Takes effect at once. */
  setSpeed(rate: number, cents: number): Promise<void>;
  /** Hear in mono: the song summed to mono on its way out while on, for listening only (never in Share mix). Kept until set again. */
  setMono(on: boolean): Promise<void>;
  /**
   * Matches the song's loudness for listening: `master` is `liveMaster(plan)` (src/core/mixdown.ts), the music
   * going through the peak limiter and the main mixer's gain, or `NO_MASTER` for none. Set after `load`, which
   * puts it back to none, so whatever else loads (a take, a drum hit, the click) is heard as it is.
   */
  setMaster(master: MasterPlan): Promise<void>;
  /**
   * The spectrum behind an EQ: while the transport runs, `onSpectrum` sends what `target` plays (a track's
   * id, or 'mix' for the whole mix, without the click), after its effects. Null stops it.
   */
  setSpectrum(target: string | null): void;
  /** Asks to use speech recognition the first time; true when allowed. */
  requestSpeech(): Promise<boolean>;
  /** The words heard in an audio file, recognized on the device only (it refuses where that can't be done). */
  transcribe(path: string): Promise<NativeWord[]>;
  stop(): Promise<FinishedRecording | null>;
  /** Whether the audio hardware changed since the last `load`, so what's loaded should be loaded again. */
  loadIsStale(): boolean;
  /** Replaces the audio engine with a new one, with nothing loaded. Does nothing while playing, recording or tuning. */
  rebuildEngine(): Promise<void>;
  /**
   * What the lock screen, Control Center and AirPods show (src/core/nowPlaying.ts `nowPlayingInfo`),
   * with their buttons turned on; their presses come back as `onRemote`.
   */
  setNowPlaying(info: NowPlayingInfo): Promise<void>;
  /** Takes it off the lock screen and turns its buttons off. */
  clearNowPlaying(): Promise<void>;
  position(): number;
  isRunning(): boolean;
  /**
   * Opens the live synth a Keys track is played on (Synth.swift), on `trackId`'s chain when the loaded
   * arrangement has it, with `voice` 0 to 6 in src/core/synth.ts `SYNTH_VOICES` order, and keeps the engine
   * running while nothing plays. Again on the same track changes the voice. With `instrument` (its `state` an
   * absolute path) the keys play that instead (src/core/instruments.ts); rejects with the reason when it can't
   * be opened, and the keys are left as they were.
   */
  armKeys(trackId: string, voice: number, instrument: NativePlugin | null): Promise<void>;
  /**
   * Plays `events` (src/core/instruments.ts `instrumentEvents`) through a copy of `plugin` into a new temporary
   * file, stereo, faster than real time (Instrument.swift); returns its path, or null when `cancelInstrument`
   * stopped it. `id` is the caller's own, for that and for `onInstrument`. Rejects when it can't be opened or
   * makes no sound. Levels past `knee` are rounded off to `top`.
   */
  renderInstrument(id: string, plugin: NativePlugin, events: number[], options: { seconds: number; rate: number; knee: number; top: number; beat: NativeBeat | null }): Promise<string | null>;
  /** Stops a `renderInstrument`, going or waiting its turn. */
  cancelInstrument(id: string): void;
  /**
   * The recording at `path` without the song (src/core/songRemoval.ts), in a new temporary file: its path, and how loud the
   * recording and what was taken out of it were (their average levels, 1 at full scale). Null when the song can't be heard
   * in it or `stopSongRemoval` stopped it. `played` is `FinishedRecording.played`'s file and `from` how many seconds into
   * it was playing as the recording starts, before it when negative. `id` is the caller's own, for that and for `onSongRemoval`.
   */
  removeSong(id: string, path: string, played: string, from: number): Promise<{ path: string; recording: number; taken: number } | null>;
  /** Stops a `removeSong`, going or waiting its turn. */
  stopSongRemoval(id: string): void;
  /** Closes the live synth, letting every note go. */
  disarmKeys(): Promise<void>;
  /** One MIDI message to the live synth: 0x90 pitch velocity starts a note, 0x80 pitch 0 stops it. Synchronous, so a key sounds without waiting a turn. */
  keysMidi(status: number, data1: number, data2: number): void;
  /**
   * Holds the drum sounds in `paths` (Hits.swift), each a file of one sound, ready for `hit`, keeps
   * the engine running while nothing plays, and listens to MIDI pads (`onMidi`). Again restarts an engine an interruption stopped.
   */
  armHits(paths: string[]): Promise<void>;
  /** Lets the drum sounds go. */
  disarmHits(): Promise<void>;
  /** Plays the sound in `path` (one sound, in the drum sounds' format) at once and over whatever plays, `gain` times as loud as it's written, reading it first if `armHits` didn't. Nothing happens while the drum sounds aren't armed. */
  hit(path: string, gain: number): Promise<void>;
  /** The names of the MIDI keyboards plugged in now (MidiInput.swift). */
  midiSources(): string[];
  duration(path: string): Promise<number>;
  peaks(path: string, bucket: number): Promise<number[]>;
  route(): RouteReport;
  /** Whether the sound goes to an AirPlay speaker now, and the name iOS gives it (src/core/output.ts `airPlayLabel`). */
  airPlay(): AirPlayReport;
  /** The output changed (an AirPlay speaker connecting or going away, headphones in or out). */
  addListener(event: 'onRoute', listener: (e: AirPlayReport) => void): { remove(): void };
  addListener(event: 'onLevel', listener: (e: { level: number }) => void): { remove(): void };
  /** While recording several inputs: each input's loudest sample since the last report, 0 to 1, in the order of `StartedRecording.inputs`. */
  addListener(event: 'onInputLevels', listener: (e: { levels: number[] }) => void): { remove(): void };
  addListener(event: 'onMeters', listener: (e: MetersEvent) => void): { remove(): void };
  addListener(event: 'onStopped', listener: (e: StoppedEvent) => void): { remove(): void };
  addListener(event: 'onSamples', listener: (e: { samples: number[]; rate: number }) => void): { remove(): void };
  /** A change of microphone or output (headphones in or out) stopped the tuner. */
  addListener(event: 'onTunerStopped', listener: () => void): { remove(): void };
  /**
   * iOS stopped the guitar (`route` for an interface unplugged or another output, `interrupted` for a call), or the call that did is over
   * (`resume`). JS turns it on again where it should be (src/core/guitarInput.ts `turnsOnItself`).
   */
  addListener(event: 'onGuitar', listener: (e: { reason: 'route' | 'interrupted' | 'resume' }) => void): { remove(): void };
  /** While the guitar is on and the tuner is: its loudest sample since the last report as it comes in, before any effect. 1 is as loud as fits. */
  addListener(event: 'onGuitarLevel', listener: (e: { level: number }) => void): { remove(): void };
  addListener(event: 'onSpectrum', listener: (e: { samples: number[]; rate: number }) => void): { remove(): void };
  /**
   * A loaded track's plugin couldn't be opened (`reason`), or opened after failing before (`reason`
   * null), so the track plays without it or with it again.
   */
  addListener(event: 'onPlugin', listener: (e: { trackId: string; pluginId: string; reason: string | null }) => void): { remove(): void };
  /** The Play/Stop or the power button in a plugin's controls sheet was tapped (`showPlugin`). */
  addListener(event: 'onPluginSheet', listener: (e: { action: 'play' | 'stop' | 'on' | 'off' }) => void): { remove(): void };
  /** A button on the lock screen, in Control Center or on headphones was pressed (`setNowPlaying`). */
  addListener(event: 'onRemote', listener: (e: RemoteCommand) => void): { remove(): void };
  /**
   * A MIDI keyboard or pad played while the synth or the drum sounds are armed: a note on or off, the sustain pedal, or all notes
   * off (src/core/keysInput.ts `midiMessage`), already sent to the synth. `at` is the song time it arrived
   * at while the song plays, and null while it doesn't.
   */
  addListener(event: 'onMidi', listener: (e: MidiEvent) => void): { remove(): void };
  /** How far along a `renderInstrument` is, 0 to 1. */
  addListener(event: 'onInstrument', listener: (e: { id: string; done: number }) => void): { remove(): void };
  /** How far along a `removeSong` is, 0 to 1. */
  addListener(event: 'onSongRemoval', listener: (e: { id: string; done: number }) => void): { remove(): void };
  /** About 20 times a second while it listens (`listen`), with how loud the microphone is, 0 to 1, and once with `on` false when it ends. */
  addListener(event: 'onListening', listener: (e: { id: string; on: boolean; level: number }) => void): { remove(): void };
  /** The MIDI keyboards plugged in changed while the synth is armed. */
  addListener(event: 'onMidiSources', listener: (e: { names: string[] }) => void): { remove(): void };
}

/**
 * A lock screen press: Play, Pause, the play/pause toggle (headphones), Back or Forward by `by`
 * seconds (negative is back), or the bar dragged to `to` seconds.
 */
/** A MIDI message a keyboard played (`onMidi`). */
export interface MidiEvent {
  status: number;
  data1: number;
  data2: number;
  at: number | null;
}

export type RemoteCommand = { command: 'play' | 'pause' | 'toggle' } | { command: 'skip'; by: number } | { command: 'seek'; to: number };

/**
 * Each track's loudest sample since the last report (by track id) and the whole mix's, 0 to 1, about
 * 20 times a second while the transport runs. `done` comes once when it stops: the meters go blank.
 */
export interface MetersEvent {
  levels: Record<string, number>;
  mix: number;
  /** How many dB each track's compressor is turning down now (by track id), for tracks with compression on (src/core/meters.ts `squeezeOf`). */
  squeeze?: Record<string, number>;
  done?: boolean;
}

/**
 * Why the engine stopped by itself: a call or another app took the sound, the output changed (an AirPlay
 * or Bluetooth speaker, headphones in or out), the device ran out of space while recording (what was
 * written is kept).
 */
export type StopReason = 'interrupted' | 'route' | 'storage';

/** `onStopped`: why, and for 'route', the output before and after (src/core/output.ts decides what follows). */
export type StoppedEvent = { reason: StopReason } & OutputChange;

export const SongAudio = requireOptionalNativeModule<SongAudioNative>('SongAudio');

/**
 * AirPlayPicker.swift: an invisible tap target that opens iOS's list of AirPlay speakers, drawn over a button
 * of the app's (src/ui/song/AirPlayButton.tsx). Null where it isn't built in (the web preview).
 */
export const AirPlayPicker: ComponentType<ViewProps> | null = SongAudio ? requireNativeView<ViewProps>('SongAudio', 'AirPlayPickerView') : null;
