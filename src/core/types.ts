/**
 * The song model. A song is one folder (src/core/library.ts) holding `song.json` (a `Song`) and an
 * `audio/` folder with one file per take.
 *
 * Two ideas live side by side:
 * - **Takes** are every recording made for the song, the way Voice Memos keeps them: a riff, a verse
 *   idea, a full run-through. A take owns its audio file.
 * - **Tracks** are the layered arrangement: each holds clips placed on a timeline, and every clip
 *   points at a take (a part of it, from `offset` for `length` seconds). Recording on a track makes
 *   a new take and places a clip for it, so the take list stays the one place every recording is.
 *
 * Every time is in seconds. Dates are ISO strings.
 */

import type { HintId } from './hints';
import type { Amp } from './amp';
import type { NewTrackSound } from './newTrackSound';
import type { AppearanceSettings, FontId } from './appearance';
import type { SongColorKey } from './songColor';
import type { RecentControl } from './effectSearch';

import type { ChordView } from './chords';
import type { TrackHeight } from './trackHeight';
import type { SnapValue } from './grid';
import type { MixFormat, MixLoudness, StemSound } from './mixdown';
import type { AlbumMastering } from './albumMaster';
import type { SynthVoice } from './synth';
import type { DeskWidths, DrawerSizes, DrawerTab, PanelSize, TrackWidth } from './layout';
import type { WahDirection } from './autoWah';

export type SongStatus = 'idea' | 'writing' | 'demo' | 'done';

export const STATUSES: readonly SongStatus[] = ['idea', 'writing', 'demo', 'done'];

export interface Take {
  id: string;
  /** The audio file, relative to the song's folder (`audio/<id>.m4a`, or `.caf` when the lossless encoder wasn't available). */
  file: string;
  name: string;
  /** The whole file's length. */
  duration: number;
  recordedAt: string;
  starred: boolean;
  note: string;
  /**
   * Set on each pass of a loop recording (src/core/loop.ts): every pass is its own take, and the
   * takes of one recording share `id`, so a clip can switch between them. `at` is how far into this
   * take's file its pass begins (the first pass also holds the count-in before it).
   */
  loop?: { id: string; pass: number; at: number };
  /** Moments marked in the take ("great line"), in time order (src/core/marks.ts). Absent is none. */
  marks?: TakeMark[];
  /**
   * The words speech recognition heard in it, each `at` seconds into its file, in time order, kept from
   * the last time it was written down (src/core/transcript.ts) and shown along its clips. Absent is never written down.
   */
  words?: HeardWord[];
  /**
   * Someone else's recording: a cover's original to learn it from, or a finished song to compare the mix
   * with (src/core/cover.ts, src/core/reference.ts). It plays
   * with speed and key like any take. In Layers it goes on a reference track, which plays and loops but is left
   * out of Share mix and Merge tracks. Absent is a take of the person's own.
   */
  reference?: true;
  /** Made by the app, not recorded: by a Drums track from its beats (src/core/drums.ts) or a note track from its notes (src/core/noteSound.ts), and made again when they change: not listed in Takes. Absent is a recording.
   * Older song files wrote this as `drums: true`; `parseTake` still reads it and `serializeSong` still writes it beside `made`, so a device on an older version keeps hiding these takes. */
  made?: true;
  /** For a made take: the part of a recording it's stretched from (src/core/stretchedTakes.ts). Its file is in the song's `stretched/` folder. Absent is a take that isn't stretched. */
  stretched?: StretchedFrom;
  /** For a made take: how much of its sound the track's clips can play, the song's bars and their ring-out (a Drums track's file goes on past it into its run-on). Absent is a take made before this was written down (`playedOf`, src/core/madeClips.ts). */
  played?: number;
  /** For a Drums track's take: how much of the end of `played`, and of its run-on, is the last hits ringing out. Absent is `DRUM_TAIL` (src/core/drums.ts). */
  tail?: number;
  /**
   * How far the take plays turned up, in dB, with its file left exactly as recorded: a recording from the
   * phone's own microphone is turned up when it's made (src/core/boost.ts `recordingBoostDb`), and every
   * clip of it plays louder by this, along with its own volume (src/core/timeline.ts `clipGain`). Absent is 0.
   */
  db?: number;
}

/** The part of a recording a stretched take plays, and how fast (src/core/stretchedTakes.ts). */
export interface StretchedFrom {
  /** The recording, never a stretched take itself: stretching again starts from the recording. */
  takeId: string;
  /** Where the part begins in the recording, and how long it is there, in seconds. */
  offset: number;
  length: number;
  /** 0.93 plays it at 93% of the speed it was recorded at. */
  speed: number;
}

/** A word heard in a take, `at` seconds into its file, lasting `length` (src/core/transcript.ts). */
export interface HeardWord {
  text: string;
  at: number;
  length: number;
}

/** A moment in a take, `at` seconds into its file, with what it's about (blank is allowed). */
export interface TakeMark {
  id: string;
  at: number;
  text: string;
}

/** How a fade goes between silent and full (src/core/fadeShape.ts). */
export type FadeShape = 'round' | 'straight' | 'steep' | 's';

export interface Clip {
  id: string;
  takeId: string;
  /** Where the clip begins on the song's timeline. */
  start: number;
  /** How far into the take the clip begins (trimmed off its front). */
  offset: number;
  /** How much of the take plays. */
  length: number;
  /** Seconds the clip fades in over at its start, and out over at its end (src/core/timeline.ts `setFade`). Absent is none. */
  fadeIn?: number;
  fadeOut?: number;
  /** How each fade rises or falls (src/core/fadeShape.ts), kept only with a fade. Absent is Round. */
  fadeInShape?: FadeShape;
  fadeOutShape?: FadeShape;
  /** How much louder or quieter than as recorded the clip plays, in dB, before the track's effects (src/core/timeline.ts `setClipDb`). Absent is as recorded. */
  db?: number;
}

export interface Track {
  id: string;
  name: string;
  /** A gain, 0 (silent) to `MOST_VOLUME` (+12 dB); 1 is the take as recorded (src/core/volume.ts). */
  volume: number;
  /** -1 (left) to 1 (right). */
  pan: number;
  muted: boolean;
  solo: boolean;
  clips: Clip[];
  /** A track made from a reference take (src/core/cover.ts): heard in playback and loops, but never in Share mix or Merge tracks, and nothing is recorded onto it. Absent is the person's own. */
  reference?: true;
  /** Reverb, echo, EQ, compression, a de-esser, a gate, distortion and a filter on everything the track plays (src/core/effects.ts). Absent is none. */
  effects?: TrackEffects;
  /** How the volume changes over the song, on top of `volume` (src/core/volume.ts). Absent is none. */
  volumeLine?: VolumeLine;
  /** How much of the track goes to the song reverb, 0 to 1, after its volume and pan (src/core/songReverb.ts). Absent is none. */
  songReverbSend?: number;
  /** Where it sits between left and right over the song, in place of `pan` while it's on (src/core/lines.ts). Absent is none. */
  panLine?: ValueLine;
  /** How much goes to the song reverb over the song, in place of `songReverbSend` while it's on (src/core/lines.ts). Absent is none. */
  sendLine?: ValueLine;
  /** How much of the track goes to the song echo, 0 to 1, after its volume and pan (src/core/songEcho.ts). Absent is none. */
  songEchoSend?: number;
  /** How much goes to the song echo over the song, in place of `songEchoSend` while it's on (src/core/lines.ts). Absent is none. */
  echoSendLine?: ValueLine;
  /** An effect's setting over the song, in place of that setting while the line is on (src/core/lines.ts). Absent is none. */
  effectLines?: Partial<Record<EffectLineKind, ValueLine>>;
  /**
   * Recordings a stretch of the track can be taken from (src/core/comp.ts), each placed whole: kept when
   * a newer recording went over them. They don't play; the clips do. Passes of a loop recording aren't
   * listed here, since they're found from the takes. Absent is none.
   */
  lanes?: Clip[];
  /** A Drums track's beats (src/core/drums.ts): its clips are windows onto the sound made from them (src/core/madeClips.ts), and nothing is recorded onto it. Absent is a track of recordings. */
  drums?: Drums;
  /** A note track's notes (src/core/noteTrack.ts), played by an instrument and made into a clip, as a Drums track's beats are. Absent is a track of recordings. */
  notes?: NoteTrack;
  /** The track's guitar tab, written by hand (src/core/tab.ts). It makes no sound in a mix. Absent is none. */
  tab?: TrackTab;
  /** Hiss and hum taken out of everything the track plays, before pitch correction (src/core/clean.ts). Absent is none. */
  clean?: TrackClean;
  /**
   * The cleaned copy of each take the track plays, by the take's id: `key` says what it was made from
   * (`cleanKey`), and `file` is where it is (`cleaned/<key>.m4a`). Played in the take's place, or tuned
   * in its place, while `clean` is on. Absent is none made.
   */
  cleaned?: Record<string, MadeCopy>;
  /** Pitch correction on everything the track plays (src/core/tune.ts). Absent is none. */
  tune?: TrackTune;
  /**
   * The tuned copy of each take the track plays, by the take's id: `key` says what it was made from
   * (`tuneKey`), and `file` is where it is (`tuned/<key>.m4a`). Played in the take's place while
   * `tune` is on. Absent is none made.
   */
  tuned?: Record<string, MadeCopy>;
  /** Real room: which of `rooms` it plays through, and how (src/core/realRoom.ts). Absent is none. */
  room?: TrackRoom;
  /** The rooms it has been recorded in, oldest first (src/core/realRoom.ts). Absent is none. */
  rooms?: RecordedRoom[];
  /** Effect plugins (Audio Units from other apps) on everything the track plays, in the order they play (src/core/plugins.ts). Absent is none. */
  plugins?: TrackPlugin[];
  /**
   * The order its plugins and effects play in, when it isn't the usual one (src/core/effectOrder.ts):
   * effects by name, plugins as `plugin:` and their id. Absent is the usual order.
   */
  effectOrder?: string[];
  /** Turned down while another track sounds (src/core/duck.ts). Absent is never. */
  duck?: TrackDuck;
  /**
   * A group (src/core/groups.ts): it has no clips and nothing is recorded onto it, and the tracks in
   * it play through its volume, effects and send as one sound. Absent is a track of its own.
   */
  isGroup?: true;
  /** The id of the group this track plays through (src/core/groups.ts `groupOf`). Absent is none: it plays straight into the mix. */
  group?: string;
  /** Which of the palette's colors it has, counted from 0 and round again past the last (src/core/trackOrder.ts `trackColorIndexes`). Absent is by its place in the song, until the tracks are first put in another order. */
  color?: number;
}

/** Turning a track down under another: `under` is that track's id, `db` how far down (src/core/duck.ts). */
export interface TrackDuck {
  on: boolean;
  under: string;
  db: number;
  /** Down on each hit of the other track and back up before the next, so this one pumps. Absent is for as long as the other sounds. */
  onHits?: boolean;
  /** Which sound of a Drums track counts as a hit. Absent is `DEFAULT_DUCK_SOUND`. */
  sound?: DrumSound;
  /** Beats it takes to come back up after a hit (`DUCK_BACK_BEATS`). Absent is `DEFAULT_DUCK_BACK`. */
  back?: number;
}

/** How a track plays through a room it was recorded in (src/core/realRoom.ts). */
export interface TrackRoom {
  on: boolean;
  /** 0 (only the track) to 1 (only the room). */
  amount: number;
  /** How many times it went through the room, 1 to `MOST_TIMES`: which of the room's `passes` plays. */
  times: number;
  /** Which of the track's `rooms`. */
  roomId: string;
}

/** A track played out loud in a room and recorded there (src/core/realRoom.ts). */
export interface RecordedRoom {
  id: string;
  name: string;
  recordedAt: string;
  /** What was played, one stretch after another with `ring` seconds of quiet after each. */
  parts: RoomPart[];
  /** Seconds the room was left to ring after each part. */
  ring: number;
  /** The recordings: the first of the track, and each after it of the one before. */
  passes: RoomPass[];
}

/** A stretch of a take (`from` to `to`, seconds into it) played in the room, `at` seconds into what was played. */
export interface RoomPart extends TakePart {
  takeId: string;
  at: number;
  /** The file it was played from: the take's own, or its cleaned or tuned copy at the time. */
  file: string;
  /** How far it was turned up to be played, in dB, which is taken off again when it's heard. */
  db: number;
}

/** One time through the room. */
export interface RoomPass {
  /** The microphone's recording, `rooms/<room>-<n>.m4a`. */
  file: string;
  /** How far into it what was played starts to be heard, in seconds. */
  start: number;
  /** How far it's turned up to be as loud as what was played, in dB. */
  db: number;
}

/** An effect plugin on a track, or the instrument a Keys track plays on: an Audio Unit another app installed, such as an amp sim (src/core/plugins.ts, src/core/instruments.ts). */
export interface TrackPlugin {
  /** This plugin on this track: the same plugin can be on a track twice. */
  id: string;
  /** Which Audio Unit it is: its type, subtype and maker codes, four characters each. */
  type: string;
  subtype: string;
  manufacturer: string;
  /** Its name and its maker's, as they were when it was added, for a device it isn't installed on. */
  name: string;
  maker: string;
  on: boolean;
  /** Its settings as the plugin saved them: `plugins/<file>` in the song's folder. Absent is how it starts. */
  state?: string;
  /** The preset last picked, until its controls are changed. Absent is none. */
  preset?: string;
  /** Picked as the guitar's amp in place of Tinpan's own, so the Guitar tab shows it where the amp goes (src/core/guitar.ts). Absent is an effect like any other. */
  amp?: true;
}

/** The notes pitch correction pulls to: a key's scale, or all twelve (src/core/tune.ts). */
export type TuneScale =
  | 'major'
  | 'minor'
  | 'majorPentatonic'
  | 'minorPentatonic'
  | 'blues'
  | 'dorian'
  | 'phrygian'
  | 'lydian'
  | 'mixolydian'
  | 'locrian'
  | 'chromatic';

/** How pitch correction pulls notes to pitch, for a track or a tuned version of a take. */
export interface TuneSettings {
  /** The key's note, 0 (C) to 11 (B). */
  tonic: number;
  scale: TuneScale;
  /** Shows Speed and Amount; otherwise one Strength slider, which sets both. */
  detailed: boolean;
  /** 0 (Natural) to 4 (Robot), as last picked in Simple. */
  strength: number;
  /** How quickly a note is pulled to pitch, 0 (Slow) to 4 (Instant). */
  speed: number;
  /** How far, 0 (20%) to 4 (all the way). */
  amount: number;
}

export interface TrackTune extends TuneSettings {
  on: boolean;
  /** Notes changed by hand in the Notes editor, by the take's id (src/core/notes.ts). Absent is none. */
  notes?: Record<string, TakeNotes>;
  /** Shows the track's notes in a row under it on the Layers tab. */
  showNotes?: boolean;
}

/** One note of a take changed by hand (src/core/notes.ts), found by where it is in the take. */
export interface NoteEdit {
  /** Where the note starts and ends in the take, in seconds. */
  start: number;
  end: number;
  /** The note it's moved to, as MIDI (60 is middle C); null keeps the note pitch correction pulls it to. */
  to: number | null;
  /** How much of its drift around the note is taken out: 0 (as sung) to 4 (flat). */
  drift: number;
  /** Its vibrato: 0 (none) to 4 (twice as much); 2 is as sung. */
  vibrato: number;
  /** Seconds it's moved, later (positive) or earlier. Absent is where it was sung. */
  move?: number;
  /** Seconds it's made longer (positive) or shorter. Absent is as long as it was sung. */
  lengthen?: number;
}

/** A stretch of a take, in seconds from its start. */
export interface TakePart {
  from: number;
  to: number;
}

/** A take's tuned or cleaned copy (`Track.tuned`, `Track.cleaned`). */
export interface MadeCopy {
  /** What it was made from. */
  key: string;
  file: string;
  /** For a take too long to make whole: the parts of it the file holds, one after another (src/core/takeParts.ts). Absent is the whole take. */
  parts?: TakePart[];
}

/** What's been changed by hand in one take's notes. */
export interface TakeNotes {
  edits: NoteEdit[];
  /** Where a note was split in two by hand, in seconds into the take. */
  splits: number[];
}

/** A mains hum's note: 60 Hz in North America, 50 Hz in most other places. */
export type HumAt = 50 | 60;

/** How a recording's hiss and hum are taken out, for a track or a cleaned version of a take (src/core/clean.ts). */
export interface CleanSettings {
  /** How much hiss is taken out: 0 (Off), 1 (Light), 2 (Medium) or 3 (Strong). */
  hiss: number;
  /** The hum's note, taken out with the notes above it; null leaves any hum alone. */
  hum: HumAt | null;
}

export interface TrackClean extends CleanSettings {
  on: boolean;
}

/** One note of a note track (src/core/noteTrack.ts). Times are seconds from the song's start, like a clip's. */
export interface Note {
  /** From `newId`, so two devices that each add a note keep both when they merge. */
  id: string;
  /** MIDI number, 0 to 127: 60 is middle C. */
  pitch: number;
  /** Seconds from the song's start. */
  start: number;
  /** Seconds it sounds for. */
  length: number;
  /** 1 (softest) to 127. */
  velocity: number;
}

/** How a note is played on a string, marked after its fret (src/core/tab.ts). */
export type TabTechnique = 'hammer' | 'pull' | 'slide' | 'bend';

/** One note of a track's tab (src/core/tab.ts). Its time is seconds from the song's start, like a clip's. */
export interface TabNote {
  /** From `newId`, so two devices that each add a note keep both when they merge. */
  id: string;
  /** Seconds from the song's start, on the grid of the bar and slot it was written at. */
  start: number;
  /** The string, 0 for the lowest and 5 for the highest. */
  string: number;
  /** The fret as played with the capo on, 0 (open) to `MOST_FRET`. */
  fret: number;
  /** Struck and deadened: written as an x, with no pitch. `fret` is then 0. */
  muted?: true;
  technique?: TabTechnique;
}

/** A track's tab: written by hand, shown as a row under the track (src/ui/song/TabLane.tsx). */
export interface TrackTab {
  /** Whether the row is shown on the Tracks tab. The notes stay when it's off. */
  on: boolean;
  notes: TabNote[];
}

/** What a note track holds. An object, not a bare list, so an instrument can be added beside the notes. */
export interface NoteTrack {
  /** By start, then pitch, as every edit leaves them. */
  notes: Note[];
  /** The synth sound the notes play on (src/core/synth.ts). Absent is `DEFAULT_NOTE_VOICE`, so a file from before there was a choice reads the same. */
  voice?: SynthVoice;
  /**
   * An instrument from another app the notes play on in place of `voice` while it's `on` (src/core/instruments.ts).
   * Kept, switched off, when one of Tinpan's sounds is picked, so going back to it finds its settings.
   */
  instrument?: TrackPlugin;
}

/** The sounds a Drums track plays, in the order the step editor lists them (src/core/drumRows.ts). */
export type KitSound = 'kick' | 'snare' | 'clap' | 'hat' | 'openHat' | 'tom' | 'crash' | 'tambourine' | 'shaker' | 'sleighBells';
/** A row: one of Tinpan's sounds, or a row of the person's own (`own-<id>`), which only ever plays its `DrumRow.sample`. */
export type DrumSound = KitSound | `own-${string}`;

/**
 * Each sound's steps through one bar, four to a beat: 0 is off, 1 a hit, 2 a louder hit. A hit can be a
 * roll, several hits inside the step: add 10 for each hit after the first (11 is a plain hit rolled twice,
 * 32 a louder hit rolled four times; `hitValue`, src/core/drums.ts). A hit set to a loudness of its own adds 100
 * for each step of MIDI velocity (3801 is a hit at 38), and keeps the 1 or 2 it's nearest to. A sound with no hits can be absent.
 * `bass` is the 808's row: 0 is off, else the note and whether it slides into the next (`bassValue`).
 */
export type DrumSteps = Partial<Record<DrumSound, number[]>> & { bass?: number[] };

/** The beat a stretch of the song plays. */
export interface DrumBeat {
  /** The beat's first bar. */
  steps: DrumSteps;
  /**
   * The bars after the first, for a beat longer than a bar (up to `MAX_BEAT_BARS` in all): the stretch
   * plays them in turn and starts over (`barsOf`). Kept apart from `steps` so a song saved here still
   * plays its first bar on a device running an older Tinpan.
   */
  moreBars?: DrumSteps[];
  /** What the stretch's last bar plays instead, leading into what comes next. Absent is the beat there too. */
  fill?: DrumSteps;
  /** How late every second 16th plays, as a share of a 16th, 0 to `MOST_SWING`. */
  swing: number;
}

export interface Drums {
  /**
   * The beat each section plays, by the section's id, and the bars outside every section under
   * `OTHER_BARS`. A section with no beat of its own plays the other bars' beat.
   */
  beats: Record<string, DrumBeat>;
  /** How hard the 808 is driven, 0 to 1, for every beat on the track. Absent is 0 (`bassSoundOf`, src/core/drums.ts). */
  bassDrive?: number;
  /** How long an 808 slide takes to reach its next note, for every beat on the track. Absent is medium. */
  bassSlide?: BassSlide;
  /** Each row's own settings (src/core/drumRows.ts). Absent, or a row absent, is as it starts. */
  rows?: Partial<Record<DrumSound, DrumRow>>;
  /**
   * Drums from another app the beats play on in place of Tinpan's kit while it's `on` (src/core/instruments.ts), as
   * a Keys track's notes play on one (`NoteTrack.instrument`). It has no 808, so those notes go on a track of their own (`separate808`).
   */
  instrument?: TrackPlugin;
}

export interface DrumRow {
  /** The MIDI note it plays on another app's drums. Absent is where General MIDI puts the sound (`STANDARD_NOTE`). */
  note?: number;
  muted?: boolean;
  solo?: boolean;
  /** How much louder or softer than its hits it plays. Absent is 0. */
  db?: number;
  /** Whether it's in the grid while it has no hits. Absent is yes for the rows a track starts with, and no for the rest. */
  shown?: boolean;
  /** Left (-1) or right (1) of the middle. Absent is the middle. */
  pan?: number;
  /** Effects on this row alone, inside its Drums track (src/core/drumEffects.ts). No plugins. */
  effects?: TrackEffects;
  /** The person's own recording this row plays in place of Tinpan's sound (src/core/drumSamples.ts). A row of their own has nothing else to play. */
  sample?: DrumSample;
}

/** A sound file the person brought, copied into the song's `samples/`, with how it's played. */
export interface DrumSample {
  /** Relative to the song's folder. */
  file: string;
  /** What the file was called, without its extension. */
  name: string;
  /** The whole file's length in seconds. */
  duration: number;
  /** Where it starts and ends, in seconds into the file. Absent is the file's own. */
  start?: number;
  end?: number;
  /** Half steps up or down; it plays faster or slower, as on a sampler. */
  tune?: number;
  /** Seconds it fades out over at its end. */
  fade?: number;
  /** Another row whose next hit cuts this one off, as a closed hat does an open one. */
  chokedBy?: DrumSound;
  /** Seconds it fades in over at its start. */
  attack?: number;
  /** A low-pass at this many Hz, which takes off the highs above it. Absent is as recorded. */
  cutoff?: number;
  /** Played backwards, after the trim. */
  reverse?: boolean;
  /** A softer hit also loses some of its highs. */
  soft?: boolean;
}

export type BassSlide = 'quick' | 'medium' | 'long';

/** A point on a track's volume line: `at` seconds on the timeline, `db` up or down from the track's volume. */
export interface VolumePoint {
  at: number;
  db: number;
}

/** The points stay while it's off, so turning it back on brings back the line that was drawn. */
export interface VolumeLine {
  on: boolean;
  /** By time; two at the same time make a jump. */
  points: VolumePoint[];
}

/** A point on a track's pan or send line: `at` seconds on the timeline, and the pan (-1 to 1) or send (0 to 1) there. */
export interface LinePoint {
  at: number;
  value: number;
}

/** A pan or send line (src/core/lines.ts). The points stay while it's off, as a volume line's do. */
export interface ValueLine {
  on: boolean;
  /** By time; two at the same time make a jump. */
  points: LinePoint[];
}

/**
 * The effects whose setting a line can change over the song (src/core/lines.ts): the amount of the
 * track's reverb, echo, distortion and saturation, and the filter's brightness. Each value is 0 to 1.
 */
export type EffectLineKind = 'reverb' | 'echo' | 'distortion' | 'saturation' | 'chorus' | 'doubler' | 'tremolo' | 'phaser' | 'filter';

/**
 * The echo every track can send to (`Track.songEchoSend`), as the song reverb is a reverb (src/core/songEcho.ts).
 * `on` false silences it and keeps every setting and each track's send, so turning it back on brings back what was set.
 */
export interface SongEcho {
  on: boolean;
  /** Beats between echoes, worked out at the song's tempo (src/core/effects.ts `ECHO_BEATS`). */
  beats: number;
  /** 0 (one echo) to 1 (many). */
  repeats: number;
  /** 0 (darker) to 1 (brighter). */
  tone: number;
  /** How loud the echoes come back into the mix, 0 to 1 (0 dB). Absent is 0 dB. */
  level?: number;
}

/** The reverb every track can send to (`Track.songReverbSend`): a space, and `on`, which silences it while keeping the space and each track's send. */
export interface SongReverb extends ReverbSpace {
  on: boolean;
  /** How loud the reverb comes back into the mix, 0 to 1 (0 dB). Absent is 0 dB. */
  level?: number;
}

export type ReverbKind = 'room' | 'hall' | 'plate' | 'cathedral';

/**
 * A distortion sound, one of Apple's distortion presets (src/core/effects.ts `DISTORTION_PRESET`). The
 * first four were the only ones once, so they keep their short names in saved songs.
 */
export type DistortionKind =
  | 'fuzz'
  | 'lofi'
  | 'radio'
  | 'robot'
  | 'bitBrush'
  | 'bufferBeats'
  | 'lofiDrums'
  | 'brokenSpeaker'
  | 'phoneSpeaker'
  | 'everythingBroken'
  | 'lofi1'
  | 'lofi3'
  | 'lofi4'
  | 'heavyFuzz'
  | 'funk'
  | 'echo1'
  | 'echo2'
  | 'tightEcho1'
  | 'tightEcho2'
  | 'interference'
  | 'goldenPi'
  | 'waves';

/** What an EQ band turns up or down: one spot (`bell`), or everything below (`low`) or above (`high`) its pitch. */
export type EqBandKind = 'bell' | 'low' | 'high';

/**
 * One band of an EQ (src/core/eq.ts): `at` Hz, `db` either way, and for a bell its `width` in octaves.
 * `on` false leaves the band out of the sound and the curve while it keeps its settings; a band saved
 * before the field existed is on.
 */
export interface EqBand {
  kind: EqBandKind;
  on: boolean;
  at: number;
  db: number;
  width: number;
}

/** A track's or the whole mix's EQ: up to eight bands, and `lowCut`, which takes out rumble and handling noise. */
export interface Eq {
  on: boolean;
  lowCut: boolean;
  bands: EqBand[];
}

/** Where a de-esser listens for s sounds, in Hz (src/core/deess.ts). */
export type DeEssAt = 4000 | 6000 | 8000;

export type CompressionAttack = 'fast' | 'medium' | 'slow';

export type CompressionRelease = 'short' | 'medium' | 'long';

/**
 * The space a reverb makes: `kind` a starting point, `length` seconds it rings on, `wait` seconds before
 * it starts, `tone` 0 (darker) to 1 (brighter). Picking a kind sets length and tone to suit it (src/core/effects.ts).
 */
export interface ReverbSpace {
  kind: ReverbKind;
  length: number;
  wait: number;
  tone: number;
}


/** Each effect keeps its settings while off, so turning it back on brings back what was set. */
export interface TrackEffects {
  /** `amount` 0 to 1, from dry to as wet as it goes. */
  reverb: { on: boolean; amount: number } & ReverbSpace;
  /** `beats` between echoes (worked out at the song's tempo), `repeats` 0 to 1 (how long they go on), `amount` 0 to 1. */
  echo: { on: boolean; beats: number; repeats: number; amount: number };
  eq: Eq;
  /**
   * `amount` 0 (gentle) to 1 (strong); `attack` how quickly it turns a loud note down, `release` how quickly it lets go.
   * `threshold` (dB) and `makeup` (dB) are set by hand; left out, Amount sets them
   * (src/core/effects.ts `compressionThreshold`, `compressionMakeup`). Moving Amount takes both out again.
   */
  compression: { on: boolean; amount: number; attack: CompressionAttack; release: CompressionRelease; threshold?: number; makeup?: number };
  /** Turns down sharp "s" and "t" sounds around `at` Hz, by `amount` 0 (gentle) to 1 (strong) (src/core/deess.ts). */
  deEsser: { on: boolean; amount: number; at: DeEssAt };
  /** Turns the track down to silence while it's quieter than `below` dB (between phrases). */
  gate: { on: boolean; below: number };
  /** `amount` 0 to 1, from dry to fully distorted. */
  distortion: { on: boolean; kind: DistortionKind; amount: number };
  /** Rounds off the loudest moments and adds warmth, `amount` 0 (a little) to 1 (driven) (src/core/saturation.ts). */
  saturation: { on: boolean; amount: number };
  /** A guitar amp and its speaker: Clean, Crunch or Lead, each knob 0 to 1, the tone knobs flat at 0.5 (src/core/amp.ts). */
  amp: Amp;
  /** Fewer bits and a lower sample rate, for a grainy, old-sampler sound: `crush` and `rate` 0 to 1, `amount` how much is heard (src/core/bitcrusher.ts). */
  bitcrusher: { on: boolean; crush: number; rate: number; amount: number };
  /** Turns the start of each note and its tail up or down without a threshold: `attack` and `sustain` -1 to 1 (src/core/transientShaper.ts). */
  transientShaper: { on: boolean; attack: number; sustain: number };
  /** A resonant low-pass that moves with how hard the part is played: `sensitivity`, `resonance` and `amount` 0 to 1, opening `up` or closing `down` (src/core/autoWah.ts). */
  autoWah: { on: boolean; sensitivity: number; resonance: number; direction: WahDirection; amount: number };
  /**
   * A synth's low-pass filter: `brightness` 0 (dark, muffled) to 1 (open), `resonance` 0 to 1 (how much it
   * rings at the cutoff), and `sweep` the bars it takes to sweep down from the brightness and back (0 holds still).
   */
  filter: { on: boolean; brightness: number; resonance: number; sweep: number };
  /** How far apart left and right are, `amount` 0 (mono) to 2, with 1 as recorded (src/core/width.ts). */
  width: { on: boolean; amount: number };
  /** Detuned copies drifting around the sound, once a `speed` (src/core/modulation.ts), `amount` 0 to 1. */
  chorus: { on: boolean; amount: number; speed: ChorusSpeed };
  /** The part as if played twice: the second take one on each side when `spread`, else in the middle. */
  doubler: { on: boolean; amount: number; spread: boolean };
  /** Turned down and up once every `beats`, smoothly or `choppy`. */
  tremolo: { on: boolean; amount: number; beats: number; choppy: boolean };
  /** A sweep through the sound once every `bars`. */
  phaser: { on: boolean; amount: number; bars: number };
}

/** How long one chorus cycle takes: a beat, two, a bar or two (src/core/modulation.ts). */
export type ChorusSpeed = 'beat' | 'twoBeats' | 'bar' | 'twoBars';

/**
 * A take that was deleted, kept for `TRASH_DAYS` (src/core/trash.ts) so it can be put back: the take
 * as it was, the clips that played it (with the track each was on), and when. Its audio file waits in
 * the song's `deleted/` folder. `id` is the take's id.
 */
export interface DeletedTake {
  id: string;
  take: Take;
  clips: { trackId: string; trackName: string; clip: Clip }[];
  /** The takes stretched from it that those clips played (src/core/stretchedTakes.ts). Absent is none. */
  stretched?: Take[];
  deletedAt: string;
}

/**
 * Another copy of the whole lyrics to try an idea in (src/core/drafts.ts), while the song's own lyrics
 * (the main lyrics) stay as they were until the person uses it.
 */
export interface LyricsDraft {
  id: string;
  name: string;
  lyrics: string;
  createdAt: string;
  updatedAt: string;
}

/**
 * Other versions of one line of the lyrics, kept to choose between (src/core/alternates.ts). `line` is
 * the line as it is in the lyrics now (trimmed), which is how the versions find their line.
 */
export interface LineAlternates {
  id: string;
  line: string;
  options: string[];
  /**
   * Where `line` sits among all the versions as they're listed (0 or absent: first), so choosing another
   * version moves the filled radio and leaves the rows where they are.
   */
  at?: number;
}

/**
 * A rhyme letter corrected by hand (src/core/rhymeOverrides.ts). `line` is the line's words with the
 * chords taken out and trimmed, which is how the correction finds its line (so it stops applying when
 * the line is reworded, and survives a transpose); it is also the id, so two devices correcting the
 * same line meet in one entry. `with` is the words of another line of the same section that this one
 * rhymes with, or null for no rhyme at all.
 */
export interface RhymeOverride {
  id: string;
  line: string;
  with: string | null;
}

/** How finished one line of the lyrics is, from a stand-in to settled (src/core/sureness.ts). */
export type SurenessLevel = 'placeholder' | 'unsure' | 'mostly' | 'done';

/**
 * How sure the writer is of one line (src/core/sureness.ts). `line` is the line's words with the chords
 * taken out and trimmed, which is how the mark finds its line (so it stops applying when the line is
 * reworded, and survives a transpose); it is also the id, so two devices marking the same line meet in
 * one entry. A line with no entry is not marked.
 */
export interface LineSureness {
  id: string;
  line: string;
  level: SurenessLevel;
}

/**
 * How well one line is known, from Learn's line by line (src/core/memorize.ts). `id` is what was
 * tested and the line (`recallId`); `streak` is how many times running it was got right (0 after a
 * miss); `at` is when it was last asked.
 */
export interface LineRecall {
  id: string;
  streak: number;
  at: string;
}

/** A named stretch of the timeline (a verse, a chorus), to loop while practicing or recording. */
export interface Section {
  id: string;
  name: string;
  start: number;
  end: number;
}

/**
 * The slowest and fastest tempo a song can have, in beats per minute: what the Tempo field, Tap tempo
 * and the MCP all accept, and what the metronome takes. A 6/8, 9/8 or 12/8 song's tempo is stored counting
 * its eighths, so it goes up to `FASTEST_COMPOUND_BPM`, 300 dotted quarters a minute, as fast as any other song (`fastestBpm`, src/core/timeline.ts).
 */
export const SLOWEST_BPM = 20;
export const FASTEST_BPM = 300;
export const FASTEST_COMPOUND_BPM = 3 * FASTEST_BPM;

/** A song on Apple Music to compare the mix with, and one moment that is the same in both, in seconds into each (src/core/streamReference.ts). */
export interface StreamReference extends OriginalRecording {
  mineAt: number;
  theirsAt: number;
}

/** A song on Apple Music, linked from a cover (src/core/original.ts). Only what's needed to show and play it; the audio is never kept. */
export interface OriginalRecording {
  /** Apple's id for the song, which Apple Music plays it by. */
  id: string;
  title: string;
  artist: string;
  album?: string;
  /** The album art's address at Apple. */
  artwork?: string;
  /** The song's page on Apple Music, for a device that can't play it here. */
  url?: string;
}

export interface Song {
  /** The version of this shape, so an older file can be read forward (`parseSong`). */
  version: 1;
  id: string;
  title: string;
  status: SongStatus;
  /** e.g. "G" or "F#m"; empty when not set. */
  key: string;
  /** Beats per minute for the metronome; null when not set. */
  bpm: number | null;
  /**
   * Where bar 1 starts, in seconds from the song's start (src/core/grid.ts), so a take hummed in free time
   * can have its bars lined up with it and a pickup can come before bar 1. Absent is 0.
   */
  barOne?: number;
  /** In 6/8, 9/8 and 12/8 (src/core/timeSignature.ts `isCompound`), the metronome clicks only the dotted quarter notes, the beat the song is felt in. Absent clicks every eighth. */
  dottedClick?: true;
  /** Bars of click before Play and Record start, for this song only (`countInBarsOf`, src/core/countIn.ts). Absent follows `Settings.countInBars`; 0 is none. */
  countInBars?: number;
  /** The fret a capo goes on, 1 to 11, for showing chords as played (src/core/chords.ts). Absent is none. */
  capo?: number;
  /** The six open strings as pitch classes, lowest first, for the chord diagrams (src/core/tuning.ts). Absent is standard tuning. */
  tuning?: number[];
  /** Whose song it is: `cover` is someone else's, kept for practice. Absent is the person's own (src/core/cover.ts). */
  kind?: 'cover';
  /** True for a song with no singing. Lyrics still hold its chords and sections; only the labels and hints change. Absent is a song with words. */
  instrumental?: true;
  /** Who wrote or recorded a cover, e.g. "Oasis". Absent is none. */
  artist?: string;
  /** The key the original recording is in, e.g. "F#m", for a cover played in another key (`key` is the one played). Absent is not set. */
  originalKey?: string;
  /** The original recording on Apple Music, to play while practicing a cover (src/core/original.ts). Absent is not linked. */
  original?: OriginalRecording;
  /** A reference on Apple Music to compare the mix with. Absent is none. */
  streamReference?: StreamReference;
  /** Beats in a bar: the top of the time signature. The tempo counts the `beatUnit` note, so a bar is this many beats of 60 / bpm seconds. */
  beatsPerBar: number;
  /** The bottom of the time signature: 2, 4, 8 or 16 (src/core/timeSignature.ts). Absent is 8 with 6 beats a bar and 4 otherwise, which is how songs from before it were played. */
  beatUnit?: number;
  /** How the beats of a bar group, e.g. [2, 2, 3] in 7/8, for the metronome's medium clicks. Absent, or not adding up to `beatsPerBar`, is the default for the signature (`groupsOf`). */
  grouping?: number[];
  /** Plain text, with chords written in brackets before the syllable they fall on: "[G]Hello [C]there". */
  lyrics: string;
  notes: string;
  tags: string[];
  takes: Take[];
  tracks: Track[];
  sections: Section[];
  /** How well each line is known, from Learn (src/core/memorize.ts). Absent is none. */
  recall?: LineRecall[];
  /** Other versions of lines of the lyrics (src/core/alternates.ts). Absent is none. */
  alternates?: LineAlternates[];
  /** Copies of the lyrics to try ideas in, oldest first (src/core/drafts.ts). Absent is none. */
  drafts?: LyricsDraft[];
  /** Rhyme letters corrected by hand (src/core/rhymeOverrides.ts). Absent is none. */
  rhymeOverrides?: RhymeOverride[];
  /** How sure the writer is of each marked line (src/core/sureness.ts). Absent is none. */
  sureness?: LineSureness[];
  /** The font this song's lyrics are in, picked in the Lyrics tab's View (src/core/appearance.ts). Absent follows the lyrics font in Settings. */
  lyricsFont?: FontId;
  /** How fast the performance view scrolls this song (src/core/perform.ts `setScrollSpeed`); 0 is off. Not here until it's set. */
  scrollSpeed?: number;
  /** Seconds of the song a note's loop in the Notes editor plays on each side of the note (src/core/notes.ts `NOTE_LOOP_SIDES`). Absent is just the note. */
  noteLoop?: number;
  /** The color picked in Song details (src/core/songColor.ts). Absent is the one the song's id gives. */
  color?: SongColorKey;
  /** Takes deleted in the last 30 days, newest last (src/core/trash.ts). Absent is none. */
  deletedTakes?: DeletedTake[];
  /** Things to work on next time it's played, in the order added (src/core/workOn.ts). Absent is none. */
  workOn?: WorkItem[];
  /** The reverb every track can send to (`Track.songReverbSend`), so they sound like one room (src/core/songReverb.ts). Absent is the default space, on. */
  songReverb?: SongReverb;
  /** The echo every track can send to (`Track.songEchoSend`) (src/core/songEcho.ts). Absent is the default, on. */
  songEcho?: SongEcho;
  /** Effects on the whole mix, after every track and the song reverb (src/core/wholeMix.ts). Absent is none. */
  wholeMix?: { eq: TrackEffects['eq']; saturation: TrackEffects['saturation']; glue: { on: boolean; amount: number }; width: TrackEffects['width']; plugins?: TrackPlugin[] };
  /** The mix kept under names, to switch between (src/core/mixVersions.ts). Absent is none. */
  mixVersions?: MixVersion[];
  /** The id of the version last saved or switched to. Absent is none. */
  mixVersion?: string;
  createdAt: string;
  updatedAt: string;
}

/** What a mix version keeps of a track's pitch correction: how it sounds, not the notes changed by hand or whether they're shown. */
export type MixTune = Omit<TrackTune, 'notes' | 'showNotes'>;

/** What a mix version keeps of a track: its mix, pitch correction and Real room, not its clips, the rooms it was recorded in, Clean up or the notes changed by hand. */
export type TrackMix = Pick<Track, 'volume' | 'pan' | 'muted'> &
  Partial<Pick<Track, 'volumeLine' | 'panLine' | 'sendLine' | 'echoSendLine' | 'effectLines' | 'effects' | 'effectOrder' | 'plugins' | 'songReverbSend' | 'songEchoSend' | 'duck' | 'group' | 'room'>> & {
    /** Its pitch correction, on or off (src/core/mixVersions.ts). Absent is none, in a version that `keepsTune`. */
    tune?: MixTune;
  };

/** The mix kept under a name (src/core/mixVersions.ts). */
export interface MixVersion {
  id: string;
  name: string;
  savedAt: string;
  /** Each track's mix, by the track's id. */
  tracks: Record<string, TrackMix>;
  /**
   * Keeps each track's pitch correction (`TrackMix.tune`), so a track without it had none. Absent on a
   * version saved before versions kept it: switching to one leaves pitch correction as it is.
   */
  keepsTune?: true;
  /** Keeps each track's Real room (`TrackMix.room`), so a track without it had none. Absent on a version from before, as `keepsTune` is. */
  keepsRoom?: true;
  songReverb?: Song['songReverb'];
  songEcho?: Song['songEcho'];
  wholeMix?: Song['wholeMix'];
}

/** Something to work on in a song ("rushed the second chorus"), shown when it's played until it's fixed. */
export interface WorkItem {
  id: string;
  text: string;
  addedAt: string;
  /** When it was checked off as fixed. Absent while it's still open. */
  fixedAt?: string;
}

/** What the song list shows, read from each song's file without keeping the whole song around. */
export interface SongSummary {
  id: string;
  title: string;
  status: SongStatus;
  takeCount: number;
  trackCount: number;
  updatedAt: string;
  /** The song's color, picked or given by its id (src/core/songColor.ts `songColorOf`). */
  color: SongColorKey;
  /** `cover` for someone else's song (`Song.kind`). */
  kind: 'cover' | 'original';
  /** A cover's artist; empty when there's none. */
  artist: string;
  /** `Song.instrumental`. */
  instrumental: boolean;
  /** The newest take, for playing it from the song list; null when there's none. */
  latestTake: { file: string; duration: number; db?: number } | null;
  /** How long the song's mix runs (src/core/timeline.ts `songLength`), for playing it from the song list; null when no track has a clip to play. */
  mix: { length: number } | null;
  /** The first line of the lyrics with chords taken out, for the row. */
  firstLine: string;
  /** Every line of the lyrics with chords taken out, blank lines and section names left out, for search. */
  lyricLines: string[];
  tags: string[];
}

/** Where sound is going, which decides how late a recording arrives (src/core/timeline.ts). */
export type { OutputKind } from './output';
import type { OutputKind } from './output';

/** Songs in the order they'll be played, kept in the songs folder (`Setlists/<id>.json`, src/core/setlist.ts). */
export interface Setlist {
  version: 1;
  id: string;
  name: string;
  /** In playing order. A song can be in it twice; one deleted since is skipped when shown. */
  songIds: string[];
  /** Notes on the set as a whole ("ran long, cut a song"); empty when there are none. */
  notes: string;
  /** The key and capo a song is played in for this setlist, by song id (src/core/setlist.ts `setGig`); a song not here is played as it is. */
  gigs?: Record<string, SetlistGig>;
  /** The breaks between its songs, in playing order; not here when there are none. */
  breaks?: SetlistBreak[];
  createdAt: string;
  updatedAt: string;
}

/** What a setlist changes about how one of its songs is played: the key and capo for the gig. A field left out is the song's own. */
export interface SetlistGig {
  key?: string;
  capo?: number;
  /** Shown above the words in the performance view ("Start on the riff, wait for the drums"). */
  note?: string;
  /** How long it takes to play, in seconds, in place of what its recordings say. */
  length?: number;
}

/** A break in a setlist: `after` is how many of `songIds` come before it, so a Tinpan that doesn't know breaks can still reorder the songs. */
export interface SetlistBreak {
  id: string;
  after: number;
  minutes: number;
}

export type AlbumKind = 'album' | 'ep';

/** An album or EP: songs in track order, kept in the songs folder (`Albums/<id>.json`, src/core/album.ts). */
export interface Album {
  version: 1;
  id: string;
  name: string;
  kind: AlbumKind;
  /** In track order, each song once. One deleted since is skipped when shown. */
  songIds: string[];
  notes: string;
  /** When it comes out or came out, as a calendar day ("2027-05-01", `dayKeyOf`); null when not set. */
  releaseDate: string | null;
  /** The cover art's file name, beside the album's own file in `Albums`; null when there's none. */
  cover: string | null;
  /** How the album is shared: one loudness, trims, what goes between songs (src/core/albumMaster.ts). Absent until set. */
  mastering?: AlbumMastering;
  createdAt: string;
  updatedAt: string;
}

export interface Settings {
  version: 1;
  /** Keep songs in iCloud Drive (shared with the Mac) rather than only on this device. */
  useICloud: boolean;
  /** Whether the songs were in iCloud Drive the last time it could be reached, so a device signed out of iCloud says where they are instead of showing none. */
  songsInICloud: boolean;
  /** Extra delay to take off a new recording, per kind of output, in seconds, on top of what iOS reports. */
  extraDelay: Record<OutputKind, number>;
  /** Bars of clicks before recording starts on a track. */
  countInBars: number;
  metronome: boolean;
  /** Clips dragged on Layers land on the song's grid (when it has a tempo), at `snapValue`. */
  snapToGrid: boolean;
  /** What Snap puts things on: a bar, a beat or a note value (src/core/grid.ts). */
  snapValue: SnapValue;
  /** A clip moved or copied takes what its track's lines (volume, pan, sends, effects) do over it along (src/core/clipLines.ts). */
  linesFollowClips: boolean;
  /** How much of Layers' track controls shows, dragged wider or narrower. null until chosen, then the window's default applies (`trackColumn`, src/core/layout.ts). */
  trackWidth: TrackWidth | null;
  /** How tall the rows on Layers are: pinched up and down on the timeline (src/core/trackHeight.ts). */
  trackHeight: TrackHeight;
  /** The song's words and chords along the top of the timeline, with the bouncing ball over the lines that were heard (src/core/wordsRow.ts). */
  wordsLane: boolean;
  /** In a roomy window (an iPad, a Mac window), the lyrics shown in a sidebar beside Takes and Tracks (src/core/layout.ts). */
  deskLyrics: boolean;
  /** In a roomy window, the inspector shown at the right of Tracks and Takes, holding the selected track's, clip's or section's panel, or the open take's details. */
  deskInspector: boolean;
  /** Where the dividers beside the lyrics sidebar and the inspector left their widths; null is the usual width (`deskPanes`, src/core/layout.ts). */
  deskWidths: DeskWidths;
  /** In a roomy window, the drawer shown along the bottom of Tracks, with the mixer, the picked track's effects and its beat or notes. */
  deskDrawer: boolean;
  /** Which of those it's on. `'part'` on a track with no beat or notes shows its effects. */
  drawerTab: DrawerTab;
  /** How tall its edge was dragged; null is the usual height (`drawerPane`, src/core/layout.ts). */
  drawerSizes: DrawerSizes;
  /** How loud the metronome and count-in click, 0 to 1. */
  clickVolume: number;
  /** Hear the microphone in headphones while recording (wired ones only, `shouldMonitor`). */
  monitor: boolean;
  /** After recording over the speaker, take the song the microphone heard out of the recording (src/core/speakerTakes.ts). */
  songOut: boolean;
  /** Listen to the microphone while the song plays, so what was just played can be kept without having pressed Record (src/core/listening.ts). */
  listen: boolean;
  /** The microphone to record from (iOS's id for it), or null for the phone's own choice (src/core/recordingInput.ts). */
  input: string | null;
  /** Record in stereo where the microphone can (the iPhone's own). */
  stereo: boolean;
  /** Record without the phone's processing for speech (iOS's measurement mode). */
  rawInput: boolean;
  /** The level set for each microphone, 0 to 1, by its id; one not listed keeps the phone's own. */
  inputGains: Record<string, number>;
  /** The inputs of each audio interface recorded together, by its id, each onto its own track (src/core/recordingInput.ts `InputGroup`). None listed records the one input the phone gives. */
  armedInputs: Record<string, number[][]>;
  /** The sound a track recorded onto New track starts with, and is heard through as it records; null as recorded (src/core/newTrackSound.ts). */
  newTrackSound: NewTrackSound | null;
  /** Show how many syllables each line of lyrics has (src/core/words.ts). */
  syllables: boolean;
  /** Show which syllables of each line are stressed (src/core/words.ts `lineStresses`). */
  stresses: boolean;
  /** Show each line's letter in the rhyme scheme (src/core/rhymeScheme.ts). */
  rhymeScheme: boolean;
  /** Show the strip of chords to drag onto a word under the lyrics (src/ui/song/ChordDrag.tsx). */
  chordTray: boolean;
  /** While typing on the lyrics, fade every line but the one being typed (WritingBar.tsx). */
  spotlight: boolean;
  /** While typing on the lyrics, color the words that sound alike (src/core/soundMarks.ts). */
  focusSounds: boolean;
  /** How the chord sheet shows chords: as written, as capo shapes, or as numbers (src/core/chords.ts). */
  chordView: ChordView;
  /** How loud Share mix comes out (src/core/mixdown.ts `masterPlan`). */
  mixLoudness: MixLoudness;
  /** Plays the song matched to streaming loudness on the Tracks tab (src/core/mixdown.ts `MATCHED_LOUDNESS`). The song list always does. */
  matchLoudness: boolean;
  /** The file Share mix writes: smaller AAC, lossless ALAC or 24-bit WAV (src/core/mixdown.ts `MixFormat`). */
  mixFormat: MixFormat;
  /** How shared stems sound (src/core/mixdown.ts `stemsPlan`). */
  stemSound: StemSound;
  /** How the song list is ordered (src/core/search.ts `sortSongs`). */
  songSort: SongSort;
  /** Text size in the performance view, as a multiple of the usual (src/core/perform.ts `PERFORM_SIZES`). */
  performSize: number;
  /** The tuner's reference pitch, A4 in Hz (src/core/tuner.ts `tunerA4`). */
  tunerA4: number;
  /** Light or dark, the fonts and the text size (src/core/appearance.ts). */
  appearance: AppearanceSettings;
  /** Which section of a track's panel on Layers is open, as it was last left; null when all are shut (src/core/trackPanel.ts). */
  trackPanel: TrackPanelSection | null;
  /** What the Tracks tab shows on a phone, as it was last left: the timeline, or the mixer (src/core/mixer.ts). A roomy window has the mixer in its drawer. */
  tracksView: 'timeline' | 'mixer';
  /** Where the handle of a panel on Tracks (a track's, a clip's) left it, under the timeline and beside it (src/core/layout.ts `sheetPlacement`). */
  panelSize: PanelSize;
  /** Look up and play a cover's original on Apple Music. Off sends nothing to Apple (src/core/original.ts). */
  appleMusic: boolean;
  /** Find plugins may open an effect app's page in the App Store, which connects to Apple. Off opens nothing (src/core/findPlugins.ts). */
  findPlugins: boolean;
  /** Shaking the phone on a song offers to undo or redo its last change (src/core/shake.ts, src/state/useShakeToUndo.ts). */
  shakeToUndo: boolean;
  /** A two-finger tap on a song undoes its last change and a three-finger tap redoes it (src/core/tapGesture.ts, src/state/useTapToUndo.ts). */
  tapToUndo: boolean;
  /** Dragging the playhead along the ruler while the song plays lets you hear the song under the finger (src/core/scrub.ts). */
  scrubToHear: boolean;
  /** While recording, a moment is marked this many seconds before the tap, since it's tapped after it's heard (src/core/marks.ts `markTime`). */
  markBackUp: number;
  /** This device was used with a version that opened the walkthrough by itself, so it isn't new (src/core/sampleSong.ts `addsSample`). Read, no longer set. */
  walkthroughSeen: boolean;
  /** The sample song has been offered to this device: put in the list, or passed over for songs already there (src/core/sampleSong.ts). */
  sampleAdded: boolean;
  /** The hint above the mixer's strips, about dragging a track's name onto the song reverb or song echo, has been dismissed or followed (src/ui/song/SendDrag.tsx). */
  sendDragHintSeen: boolean;
  /** Notes shown once that the person has put away (src/core/hints.ts). */
  hintsSeen: HintId[];
  /** Spotlight's latest searches, newest first, offered while its field is empty (src/core/spotlight.ts `rememberSearch`). */
  recentSearches: string[];
  /** Effects opened from Spotlight, newest first, the picked track's offered while its field is empty (src/core/effectSearch.ts `rememberControl`). */
  recentControls: RecentControl[];
  /** Which of a song's groups on the Takes tab the person opened or closed, by song id then group id (src/core/takeGroups.ts). One not listed follows `isGroupOpen`. */
  takeGroups: Record<string, Record<string, boolean>>;
  /** Where each floating panel was left in a roomy window, by the panel's id (src/core/floatingPanel.ts). One not listed opens at its starting place. */
  panels: Record<string, { x: number; y: number; width: number; height: number }>;
}

/** The sections of a track's panel that fold shut, below the controls that are always shown, and on a phone its effects and a Keys track's notes, which have the whole panel. */
export type TrackPanelSection = 'routing' | 'fix' | 'tab' | 'effects' | 'notes' | 'lines';

export type SongSort = 'edited' | 'title' | 'status';
