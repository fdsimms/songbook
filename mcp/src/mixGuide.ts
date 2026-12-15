/**
 * The mixing guide `mixing_guide` serves: Tinpan's mixing controls by the names its screens give them
 * and where each is, and the sounds someone might ask for ("the vocal is buried") mapped to the controls
 * that get there. It's for teaching: an agent explains, the person makes the change on the phone.
 *
 * Every name and `where` is read off the screens, and `tests/mcp/mixGuide.test.ts` checks that each
 * label in `shown` is still written in the file named beside it, so renaming a control on a screen fails
 * the build until this guide follows. The advice in GOALS is general mixing practice, worded as starting
 * points: it describes how to get to a sound the person asked for, never what the song should be.
 */

import { DUCK_LEAST, DUCK_MOST } from '../../src/core/duck';
import { EFFECT_STEPS, STEP_LABEL } from '../../src/core/effectOrder';
import { DE_ESS_AT } from '../../src/core/deess';
import { COMPRESSION_HIGHEST, COMPRESSION_LOWEST, DEFAULT_EFFECTS, FILTER_HIGHEST, MAKEUP_MOST, FILTER_LOWEST, GATE_HIGHEST, GATE_LOWEST, REVERB_LABEL, REVERB_LONGEST, REVERB_MOST_WAIT, REVERB_SHORTEST, REVERB_START, SWEEP_BARS, compressionMakeup, compressionThreshold, filterFrequency, frequencyLabel, nativeEffects, reverbSpaceOf, REVERB_KINDS } from '../../src/core/effects';
import { EQ_HIGHEST, EQ_LOWEST, EQ_MOST_BANDS, EQ_NARROWEST, EQ_RANGE, EQ_WIDEST, LOW_CUT_AT } from '../../src/core/eq';
import { DEFAULT_SONG_ECHO } from '../../src/core/songEcho';
import { DEFAULT_WHOLE_MIX, nativeWholeMix } from '../../src/core/wholeMix';
import { CEILING_DB, LOUDNESS_TARGET } from '../../src/core/mixdown';
import { CROWD_HIGHEST, CROWD_LOWEST, CROWD_WITHIN, LEAN_DB, MONO_MIX_DB, MONO_TRACK_DB, SQUASHED_DB, STRONG_WITHIN } from '../../src/core/mixCheck';
import { MOST_VOLUME_DB } from '../../src/core/volume';
import { WIDTH_MOST, WIDTH_START } from '../../src/core/width';
import { SATURATION_START } from '../../src/core/saturation';

export interface GuideControl {
  id: string;
  /** What the control is called on screen. */
  name: string;
  /** How to get to it from a song's screen. */
  where: string;
  /** What it does to the sound, in plain words. */
  does: string;
  /** What it can be set to, and where it starts when turned on. Absent where a control has no numbers. */
  values?: string;
  /** Labels this entry quotes, each with the file under src/ that writes it, for the test. */
  shown: { text: string; file: string }[];
}

export interface GuideGoal {
  id: string;
  /** The sound as someone might ask for it. */
  goal: string;
  /** Other ways of saying it, for finding it. */
  words: string[];
  /** What is usually going on, in plain mixing terms. */
  why: string;
  /** Controls to try, roughly in the order worth trying them, each with what to do with it. */
  try: { control: string; how: string }[];
  /** What to listen for while trying. */
  listen: string;
  /** Check the mix's checks that measure it, by the names the panel gives them. */
  checks?: string[];
}

const TRACK = "On the Tracks tab, tap the track's name to open its panel";
const EVERYTHING = `${TRACK}, then pick Everything at the top of the panel`;
/** An effect's row: listed under Effects while it's on, and under Add an effect while it's off. */
const EFFECT = `${EVERYTHING}, under Effects: tap its row, or pick it under Add an effect if it's off`;
const ROUTING = `${EVERYTHING}, under Sends and routing`;
const MIX_ROW = (name: string) => `On the Tracks tab, tap ${name} in the rows under the tracks`;

const S = (text: string, file: string) => ({ text, file });

const RAW_CONTROLS: readonly GuideControl[] = [
  {
    id: 'volume',
    name: 'Volume',
    where: `${TRACK} (in Simple and Everything), or drag the fader at the right of the track's row (shown while the track controls are Wide). Double-tap the fader for 0 dB.`,
    does: 'How loud the track is in the mix, from Silent up to +12 dB; 0 dB is as recorded. Getting the volumes right does more than any effect.',
    shown: [S('Volume', 'ui/song/OverTheSong.tsx')],
  },
  {
    id: 'pan',
    name: 'Left and right',
    where: `${TRACK} (in Simple and Everything), or the short slider under the track's M and S buttons. Double-tap it to center.`,
    does: 'Where the track sits between the left and right speakers. Moving parts away from the center makes room for what stays there.',
    shown: [S('Left and right', 'ui/song/OverTheSong.tsx')],
  },
  {
    id: 'muteSolo',
    name: 'M and S',
    where: "The M (mute) and S (play only this track) buttons on the track's row on the Tracks tab.",
    does: "Mute silences a track; S plays it alone. Soloing is for hearing a part closely, but judge changes with everything playing, since that's how it will be heard.",
    shown: [S('M', 'ui/song/LayersPane.tsx'), S('S', 'ui/song/LayersPane.tsx')],
  },
  {
    id: 'eq',
    name: 'EQ',
    where: `${EFFECT}. Pick a band (Bass, Treble or a pitch), or Add a band, then set its Pitch and Boost or cut.`,
    does: 'Turns a range of pitches up or down. Bass and Treble are shelves that move everything below or above a pitch; a bell moves one spot, and its Width says how wide. Cutting what is in the way usually works better than boosting.',
    shown: [S('EQ', 'ui/song/Effects.tsx'), S('Add a band', 'ui/song/EqPanel.tsx'), S('Boost or cut', 'ui/song/EqPanel.tsx'), S('Pitch', 'ui/song/EqPanel.tsx')],
  },
  {
    id: 'lowCut',
    name: 'Cut low rumble',
    where: `${EVERYTHING}: the switch in the EQ.`,
    does: 'Takes out rumble and handling noise below about 80 Hz. Worth having on for nearly every track except bass and kick drum.',
    shown: [S('Cut low rumble', 'ui/song/EqPanel.tsx')],
  },
  {
    id: 'compression',
    name: 'Compression',
    where: `${EFFECT}. Starts turning down at, Turn it back up, Attack and Release are under More controls.`,
    does: "Turns the loudest moments down so the track's level is more even and quiet parts stay heard. Turning down shows how many dB it takes off while the song plays. Amount sets where it starts and how far it turns the track back up; either can be set by hand under More controls, until Amount is moved again. Attack is how quickly it reacts: Slow lets the start of each note or hit through, which keeps punch. Release is how quickly it lets go.",
    shown: [
      S('Compression', 'ui/song/Effects.tsx'),
      S('Turning down', 'ui/song/Compression.tsx'),
      S('More controls', 'ui/song/Compression.tsx'),
      S('Starts turning down at', 'ui/song/Compression.tsx'),
      S('Turn it back up', 'ui/song/Compression.tsx'),
      S('Attack', 'ui/song/Compression.tsx'),
      S('Release', 'ui/song/Compression.tsx'),
    ],
  },
  {
    id: 'deEsser',
    name: 'De-esser',
    where: `${EFFECT}.`,
    does: 'Turns down sharp "s" and "t" sounds only when they happen. Sounds at says where it listens; around 6 kHz suits most voices.',
    shown: [S('De-esser', 'ui/song/Effects.tsx'), S('Sounds at', 'ui/song/Effects.tsx')],
  },
  {
    id: 'gate',
    name: 'Gate',
    where: `${EFFECT}.`,
    does: 'Silences the track while it is quieter than a level you set ("Quieter than this goes silent"), so noise and bleed between phrases or hits go away.',
    shown: [S('Gate', 'ui/song/Effects.tsx'), S('Quieter than this goes silent', 'ui/song/Effects.tsx')],
  },
  {
    id: 'saturation',
    name: 'Saturation',
    where: `${EFFECT}. The whole mix has one too, in Whole mix.`,
    does: 'Rounds off the loudest moments and adds warmth and thickness, like tape or a warm amp. A little goes a long way.',
    shown: [S('Saturation', 'ui/song/Effects.tsx')],
  },
  {
    id: 'distortion',
    name: 'Distortion',
    where: `${EFFECT}. Kinds: Fuzz, Lo-fi, Radio, Robot.`,
    does: 'Changes the character of a sound on purpose: gritty, small and old, or like a telephone or radio.',
    shown: [S('Distortion', 'ui/song/Effects.tsx')],
  },
  {
    id: 'chorus',
    name: 'Chorus',
    where: `${EFFECT}.`,
    does: 'Mixes in slightly detuned copies that drift around the sound, once every Speed (a beat to two bars, in time with the song). Thickens clean guitar, keys and backing vocals.',
    shown: [S('Chorus', 'ui/song/Modulation.tsx'), S('Speed', 'ui/song/Modulation.tsx')],
  },
  {
    id: 'doubler',
    name: 'Doubler',
    where: `${EFFECT}.`,
    does: 'Makes a part sound sung or played twice. The second take sits In the middle or Spread left and right, which also makes it wider.',
    shown: [S('Doubler', 'ui/song/Modulation.tsx'), S('The second take', 'ui/song/Modulation.tsx')],
  },
  {
    id: 'tremolo',
    name: 'Tremolo',
    where: `${EFFECT}.`,
    does: 'Turns the track down and up again in time with the song, at a Speed from a sixteenth to a half note. Shape is Smooth, like an old amp, or Choppy, cutting in and out.',
    shown: [S('Tremolo', 'ui/song/Modulation.tsx'), S('Shape', 'ui/song/Modulation.tsx')],
  },
  {
    id: 'phaser',
    name: 'Phaser',
    where: `${EFFECT}.`,
    does: 'Sweeps a hollow, swirling notch up and down through the sound over one to eight bars.',
    shown: [S('Phaser', 'ui/song/Modulation.tsx')],
  },
  {
    id: 'filter',
    name: 'Filter',
    where: `${EFFECT}.`,
    does: 'Darkens the track by taking off the high end above Brightness. Resonance makes it ring at that point, and Sweep moves it down and back over a few bars.',
    shown: [S('Filter', 'ui/song/Effects.tsx'), S('Brightness', 'ui/song/Effects.tsx'), S('Resonance', 'ui/song/Effects.tsx'), S('Sweep', 'ui/song/Effects.tsx')],
  },
  {
    id: 'width',
    name: 'Stereo width',
    where: `${EFFECT}. The whole mix has one too, in Whole mix.`,
    does: 'Makes a stereo recording wider or narrower, down to mono. It does nothing to a mono recording; for that, use Left and right.',
    shown: [S('Stereo width', 'ui/song/Effects.tsx'), S('Width', 'ui/song/Effects.tsx')],
  },
  {
    id: 'reverb',
    name: 'Reverb',
    where: `${EFFECT}.`,
    does: "The track's own space: Room, Hall, Plate or Cathedral, with Amount, Length, Wait before it starts and Tone. For several tracks in one space, the Song reverb is usually better.",
    shown: [S('Reverb', 'ui/song/Effects.tsx'), S('Wait before it starts', 'ui/song/Effects.tsx'), S('Length', 'ui/song/Effects.tsx'), S('Tone', 'ui/song/Effects.tsx')],
  },
  {
    id: 'echo',
    name: 'Echo',
    where: `${EFFECT}.`,
    does: 'Repeats of the track in time with the song: Time between echoes, Repeats and Amount.',
    shown: [S('Echo', 'ui/song/Effects.tsx'), S('Time between echoes', 'ui/song/Effects.tsx'), S('Repeats', 'ui/song/Effects.tsx')],
  },
  {
    id: 'songReverb',
    name: 'Song reverb',
    where: `${MIX_ROW('Song reverb')}. How much of each track goes to it is set there under How much of each track, or with Song reverb send in each track's panel.`,
    does: 'One reverb that every track can send some of itself to, so they sound like they were played in the same room.',
    shown: [S('Song reverb', 'ui/song/SongReverbPanel.tsx'), S('How much of each track', 'ui/song/SongReverbPanel.tsx'), S('Song reverb send', 'core/lines.ts')],
  },
  {
    id: 'songEcho',
    name: 'Song echo',
    where: `${MIX_ROW('Song echo')}. Each track's share is set there, or with Song echo send in the track's panel under Everything.`,
    does: 'One echo every track can send to, in time with the song.',
    shown: [S('Song echo', 'ui/song/SongEchoPanel.tsx'), S('Song echo send', 'core/lines.ts')],
  },
  {
    id: 'lines',
    name: 'Change over the song',
    where: `${EVERYTHING}, near the bottom. Pick what changes (Volume, Left and right, a send or an effect's amount), turn on its switch, then tap the track's lane on the timeline to add points.`,
    does: 'Lets a setting change through the song: the vocal up a little in the chorus, more reverb on the last line, a filter opening into a section.',
    shown: [S('Change over the song', 'ui/song/TrackPanel.tsx')],
  },
  {
    id: 'wholeMix',
    name: 'Whole mix',
    where: `${MIX_ROW('Whole mix')}.`,
    does: 'Effects on everything together, after every track: EQ, Saturation, Glue and Stereo width, plus Hear in mono to check the mix on one speaker.',
    shown: [S('Whole mix', 'ui/song/WholeMixPanel.tsx')],
  },
  {
    id: 'glue',
    name: 'Glue',
    where: `${MIX_ROW('Whole mix')}.`,
    does: 'Gentle compression on the whole mix, so the parts move together and sound like one recording.',
    shown: [S('Glue', 'ui/song/WholeMixPanel.tsx')],
  },
  {
    id: 'mono',
    name: 'Hear in mono',
    where: `${MIX_ROW('Whole mix')}. It's only for listening and isn't saved.`,
    does: 'Plays the mix as one speaker would. Parts that vanish or thin out in mono were made wide in a way that will not hold up on a phone speaker.',
    shown: [S('Hear in mono', 'ui/song/WholeMixPanel.tsx')],
  },
  {
    id: 'groups',
    name: 'Group',
    where: `${ROUTING}: pick New group, or a group's name to put the track in it. Tap the group's own name on the Tracks tab for its panel.`,
    does: "Several tracks played through one volume and one set of effects, so backing vocals or a drum kit can be turned up, compressed or sent to reverb together.",
    shown: [S('New group', 'ui/song/Groups.tsx')],
  },
  {
    id: 'duck',
    name: 'Turn down under another track',
    where: `${ROUTING}. Pick the track it goes Under, and By how much.`,
    does: 'Turns this track down only while another one sounds: a guitar that steps back each time the vocal comes in.',
    shown: [S('Turn down under another track', 'ui/song/Duck.tsx')],
  },
  {
    id: 'order',
    name: 'Order of effects',
    where: `${EVERYTHING}, under Effects, which lists them in the order they play. Drag one by its handle to move it earlier or later.`,
    does: "The order the effects play in: each hears what the one above it made, so moving one changes what the next one reacts to. A Compression after the EQ reacts to the EQ'd sound, so a boost makes it work harder at that pitch; before the EQ, it evens the level first and the EQ shapes the result. A Gate belongs before Compression, since Compression would lift the noise it is meant to remove. Saturation before Reverb sends a warm sound into the room; after it, the reverb tail is warmed too. Reverb before Echo repeats the reverb tail; Echo before Reverb puts the repeats in the room. Only the track's own effects are in this list. The track's Volume, Left and right, and its sends to the Song reverb and Song echo come after all of them: a send carries the finished sound, and Volume does not change how hard Compression works.",
    values: `Plugins first, then ${EFFECT_STEPS.map((e) => STEP_LABEL[e]).join(', ')}. The effects that are on are numbered in the list, and moving one passes it by the one next to it.`,
    shown: [S('In the order they play. Each one hears what the one above it made.', 'ui/song/EffectStrip.tsx')],
  },
  {
    id: 'plugins',
    name: 'Plugins',
    where: `${EVERYTHING}: Add an effect, under Effects, lists the installed plugins after the effects. An added plugin has its own row in the list.`,
    does: 'Effects from other apps installed on the device, such as an amp or a different reverb.',
    shown: [S('Add an effect', 'ui/song/EffectStrip.tsx'), S('Plugins', 'ui/song/EffectStrip.tsx')],
  },
  {
    id: 'mixVersions',
    name: 'Mix versions',
    where: `${MIX_ROW('Mix versions')}: Save this mix as a version, then Switch between them.`,
    does: 'Keeps the mix under a name so a change can be tried and compared with how it was, or undone by switching back.',
    shown: [S('Mix versions', 'ui/song/MixVersions.tsx'), S('Save this mix as a version', 'ui/song/MixVersions.tsx')],
  },
  {
    id: 'mixCheck',
    name: 'Check the mix',
    where: `${MIX_ROW('Check the mix')}, then Check the mix (stop playback first).`,
    does: 'Listens to the mix and each track and points out six things: Tracks crowding each other, Ringing, Mono, Clipping, Left and right, and Loudness, most with a button that opens the fix.',
    shown: [S('Check the mix', 'ui/song/MixCheck.tsx')],
  },
  {
    id: 'compare',
    name: 'Compare',
    where: `${MIX_ROW('Compare')}, then add a reference. The A/B button that switches between your mix and the reference is in the bar at the bottom (a roomy window has it in the top toolbar).`,
    does: "Plays a finished song you like beside your mix, at the same loudness (Same loudness), and shows how the two differ pitch by pitch.",
    shown: [S('Compare', 'ui/song/ComparePanel.tsx'), S('Same loudness', 'ui/song/ComparePanel.tsx'), S('A/B', 'ui/song/ComparePanel.tsx')],
  },
  {
    id: 'clipVolume',
    name: 'Clip volume',
    where: "On the Tracks tab, tap a clip: Clip volume under This clip. The track's own Volume is under Whole track. To change one line, split at the playhead first.",
    does: 'Turns one clip up or down before the track\'s effects: a phrase sung too loud, or a quiet word.',
    shown: [S('Clip volume', 'ui/song/ClipVolume.tsx')],
  },
  {
    id: 'fades',
    name: 'Fade in and Fade out',
    where: "On the Tracks tab, tap a clip and drag the dots at its top corners, or open Exact times in its panel.",
    does: 'Brings a clip in or out gradually instead of starting or stopping it at once.',
    shown: [S('Fade in', 'ui/song/LayersPane.tsx'), S('Fade out', 'ui/song/LayersPane.tsx')],
  },
  {
    id: 'tighten',
    name: 'Tighten to the beat',
    where: "On the Tracks tab, tap a clip: Tighten to the beat in its panel. Needs the song's tempo.",
    does: 'Moves the notes of a clip or a whole track toward the beat, by a Strength you set.',
    shown: [S('Tighten to the beat', 'ui/song/Tighten.tsx')],
  },
  {
    id: 'cleanUp',
    name: 'Clean up',
    where: `${TRACK} (in Simple, or under Before the effects in Everything).`,
    does: 'Takes hiss and hum out of a recording. Hear it plays Before and After.',
    shown: [S('Clean up', 'ui/song/CleanUp.tsx')],
  },
  {
    id: 'pitchCorrection',
    name: 'Pitch correction',
    where: `${EVERYTHING}, under Before the effects.`,
    does: 'Pulls sung notes toward the notes of a key. Natural or Light keeps it unnoticed; Robot is the obvious effect.',
    shown: [S('Pitch correction', 'ui/song/PitchCorrection.tsx')],
  },
  {
    id: 'share',
    name: 'Share mix',
    where: 'On the Tracks tab, tap Share, pick The mix, then a Loudness (As mixed, Streaming or Loud).',
    does: 'Puts every track into one file. Streaming and Loud bring it to a set loudness, with a limiter so it does not go over.',
    shown: [S('Share mix', 'ui/song/SharePanel.tsx'), S('Streaming', 'ui/song/ShareChoices.tsx')],
  },
];

// ==== Numbers ====

const dB = (x: number) => `${x < 0 ? '−' : x > 0 ? '+' : ''}${Math.abs(Math.round(x * 10) / 10)} dB`;
const ms = (seconds: number) => `${Math.round(seconds * 1000)} ms`;
const pct = (x: number) => `${Math.round(x * 100)}%`;
const kHz = (hz: number) => (hz >= 1000 ? `${hz / 1000} kHz` : `${hz} Hz`);

const FAST = nativeEffects({ ...DEFAULT_EFFECTS, compression: { ...DEFAULT_EFFECTS.compression, on: true, attack: 'fast', release: 'short' } }, null, 4);
const SLOW = nativeEffects({ ...DEFAULT_EFFECTS, compression: { ...DEFAULT_EFFECTS.compression, on: true, attack: 'slow', release: 'long' } }, null, 4);
const MEDIUM = nativeEffects({ ...DEFAULT_EFFECTS, compression: { ...DEFAULT_EFFECTS.compression, on: true } }, null, 4);
const GLUE_MIDDLE = nativeWholeMix({ wholeMix: { ...DEFAULT_WHOLE_MIX, glue: { on: true, amount: DEFAULT_WHOLE_MIX.glue.amount } } }, 'mix');

/**
 * Compression lifts the track back up after it turns the loud moments down (make-up gain), by an amount
 * that grows with Amount (`nativeEffects` `compGain`). Said here so nobody has to guess at it.
 */
export const MAKE_UP = `After it turns the loud moments down, Compression turns the whole track back up (make-up gain), by default about as much as it took off: ${dB(compressionMakeup({ amount: 0 }))} at Amount 0%, ${dB(compressionMakeup({ amount: 0.5 }))} at 50% and ${dB(compressionMakeup({ amount: 1 }))} at 100%. "Turn it back up", under More controls, shows it and can be set by hand from 0 to +${MAKEUP_MOST} dB until Amount is moved again. The lift is fixed, so it does not follow how much was actually turned down: a recording that was already near full volume, or a track with little to turn down, can come out louder than it went in and clip. If a track gets louder or clips when Compression is switched on, turn "Turn it back up" down, or the track's Volume. Turning down, in the same panel, shows how many dB it takes off while the song plays. The track's Volume comes after the effects, so it does not change how hard the compressor works; a clip's own volume does.`;

const VALUES: Record<string, string> = {
  volume: `Silent up to ${dB(MOST_VOLUME_DB)}. Starts at 0 dB, as recorded. A Volume line goes from −36 dB to ${dB(MOST_VOLUME_DB)}.`,
  pan: 'From 100% left to 100% right. Starts at Center.',
  eq: `Boost or cut up to ${EQ_RANGE} dB either way, starting flat. Pitch from ${EQ_LOWEST} Hz to ${kHz(EQ_HIGHEST)}. A bell's Width is ${EQ_NARROWEST} to ${EQ_WIDEST} octaves. Up to ${EQ_MOST_BANDS} bands, each with a dot on its chip that turns it off and on without losing its settings. The EQ starts with a Bass shelf at 200 Hz, a bell at 1 kHz and a Treble shelf at 5 kHz.`,
  lowCut: `Cuts below ${LOW_CUT_AT} Hz. Starts on.`,
  compression: `Amount from 0% to 100%, starting at ${pct(DEFAULT_EFFECTS.compression.amount)}. Starts turning down at ${dB(compressionThreshold({ amount: 0 }))} at 0%, ${dB(compressionThreshold({ amount: 0.5 }))} at 50% and ${dB(compressionThreshold({ amount: 1 }))} at 100%, or by hand from ${dB(COMPRESSION_LOWEST)} to ${dB(COMPRESSION_HIGHEST)}. Attack: Fast ${ms(FAST.compAttack)}, Medium ${ms(MEDIUM.compAttack)}, Slow ${ms(SLOW.compAttack)}. Release: Short ${ms(FAST.compRelease)}, Medium ${ms(MEDIUM.compRelease)}, Long ${ms(SLOW.compRelease)}. Attack and Release start at Medium. ${MAKE_UP}`,
  deEsser: `Amount from 0% to 100%, starting at ${pct(DEFAULT_EFFECTS.deEsser.amount)}. Sounds at ${DE_ESS_AT.map(kHz).join(', ')}, starting at ${kHz(DEFAULT_EFFECTS.deEsser.at)}.`,
  gate: `Quieter than this goes silent: from ${dB(GATE_LOWEST)} to ${dB(GATE_HIGHEST)}, starting at ${dB(DEFAULT_EFFECTS.gate.below)}. Set it just above the noise you want gone, and below the quietest part you want kept.`,
  saturation: `Amount from 0% to 100%, starting at ${pct(SATURATION_START)}.`,
  distortion: `Amount from 0% to 100%, starting at ${pct(DEFAULT_EFFECTS.distortion.amount)}, as Fuzz.`,
  filter: `Brightness from ${frequencyLabel(FILTER_LOWEST)} to ${frequencyLabel(FILTER_HIGHEST)}, starting at ${frequencyLabel(filterFrequency(DEFAULT_EFFECTS.filter.brightness))}. Resonance from 0% to 100%, starting at ${pct(DEFAULT_EFFECTS.filter.resonance)}. Sweep: ${SWEEP_BARS.map((b) => (b === 0 ? 'Off' : b === 1 ? '1 bar' : `${b} bars`)).join(', ')}, starting Off.`,
  width: `From Mono (0%) to ${pct(WIDTH_MOST)}, with 100% as recorded. Starts at ${pct(WIDTH_START)}.`,
  reverb: `Amount from 0% to 100%, starting at ${pct(DEFAULT_EFFECTS.reverb.amount)}. Length from ${REVERB_SHORTEST} s to ${REVERB_LONGEST} s; each kind starts at ${REVERB_KINDS.map((k) => `${REVERB_LABEL[k]} ${REVERB_START[k].length} s`).join(', ')}. Wait before it starts from 0 to ${ms(REVERB_MOST_WAIT)}, starting at ${ms(reverbSpaceOf('room').wait)}. Tone is Darker, Natural or Brighter. A track's own reverb starts as a Room.`,
  echo: `Amount from 0% to 100%, starting at ${pct(DEFAULT_EFFECTS.echo.amount)}. Repeats from 0% to 100%, starting at ${pct(DEFAULT_EFFECTS.echo.repeats)}. Time between echoes is a note length at the song's tempo: an eighth, a dotted eighth, a quarter or a half, starting at a dotted eighth.`,
  songReverb: `Starts as a Hall. Each track's share goes from 0% to 100% and starts Off. Length ${REVERB_SHORTEST} s to ${REVERB_LONGEST} s, a Hall starting at ${REVERB_START.hall.length} s.`,
  songEcho: `Each track's share goes from 0% to 100% and starts Off. Repeats start at ${pct(DEFAULT_SONG_ECHO.repeats)}, at a dotted eighth.`,
  glue: `Amount from 0% to 100%, starting at ${pct(DEFAULT_WHOLE_MIX.glue.amount)}. At 50% it turns down from ${dB(GLUE_MIDDLE.glueThreshold)}, slowly (${ms(GLUE_MIDDLE.glueAttack)} attack, ${ms(GLUE_MIDDLE.glueRelease)} release), and lifts the mix back up by ${dB(GLUE_MIDDLE.glueGain)} so turning it on does not make the song quieter.`,
  duck: `By from ${DUCK_LEAST} dB to ${DUCK_MOST} dB.`,
  clipVolume: `From −36 dB to ${dB(MOST_VOLUME_DB)}, in tenths of a dB, starting at 0 dB, as recorded. It comes before the track's effects.`,
  share: `Streaming brings the mix to ${LOUDNESS_TARGET.streaming} LUFS and Loud to ${LOUDNESS_TARGET.loud} LUFS (LUFS is the loudness measure over the whole song; a higher number is louder). Both are held at ${CEILING_DB} dB or lower at the loudest moment. As mixed keeps the level and only turns it down if it would clip.`,
};

export const CONTROLS: readonly GuideControl[] = RAW_CONTROLS.map((c) => (VALUES[c.id] ? { ...c, values: VALUES[c.id] } : c));

// ==== What Check the mix reports ====

export interface GuideCheck {
  /** What the panel calls it. */
  name: string;
  /** What it looks at. */
  measures: string;
  /** Whether it is one figure for the whole song, one per track, or one per recording. */
  figure: string;
  /** When it is flagged. */
  flaggedWhen: string;
}

const LUFS = `${LOUDNESS_TARGET.streaming} or ${LOUDNESS_TARGET.loud}`;

/**
 * The six checks, as `mixCheck.ts` makes them. The check plays each track through its effects and its
 * group, and then the whole mix, without sound, and reads pieces spread through each. Nothing in it is
 * per section: every result covers the whole song.
 */
export const CHECKS: readonly GuideCheck[] = [
  {
    name: 'Tracks crowding each other',
    measures: `Each track's level at each pitch from ${kHz(CROWD_LOWEST)} to ${kHz(CROWD_HIGHEST)}, in steps of a third of an octave, after its effects. Where two tracks are both within ${STRONG_WITHIN} dB of their own strongest pitch and within ${CROWD_WITHIN} dB of each other, they are crowding.`,
    figure: "One finding for the whole song: the worst pair, with the pitches they share. It averages the whole song's sound for each track.",
    flaggedWhen: 'Two tracks are strongest at the same pitches. The fix it offers is a 3 dB cut on one of them there.',
  },
  {
    name: 'Ringing',
    measures: "Whether one pitch stands well above the pitches around it in a track's sound, as a resonance or a held note would.",
    figure: 'One result per track, over the whole song.',
    flaggedWhen: "A track has a pitch standing out, and its EQ has no cut there already. The fix it offers is a narrow cut at that pitch.",
  },
  {
    name: 'Mono',
    measures: 'How much quieter a track, and then the whole mix, is when left and right play as one speaker would.',
    figure: 'One figure per track and one for the whole mix, over the whole song.',
    flaggedWhen: `A track is more than ${MONO_TRACK_DB} dB quieter in mono, or else the whole mix is more than ${MONO_MIX_DB} dB quieter. A part panned all the way to one side loses 3 dB.`,
  },
  {
    name: 'Clipping',
    measures: "How many places in each track's recordings went over full scale, in the parts its clips play.",
    figure: 'A count per track, over the whole song. It reads the recordings as they were made, so it does not see a track pushed over full scale later by its effects (Compression make-up gain, for one) or by the mix; the meters show that.',
    flaggedWhen: 'Any recording clipped in a part that plays. Turning it down does not fix a recording that clipped: it has to be recorded again.',
  },
  {
    name: 'Left and right',
    measures: 'How much louder the left side is than the right.',
    figure: 'One figure for the whole mix over the whole song, and the track that puts the most on the louder side.',
    flaggedWhen: `The mix leans more than ${LEAN_DB} dB to one side.`,
  },
  {
    name: 'Loudness',
    measures: `How hard Share mix's limiter has to turn down the loudest moments to reach the loudness chosen under Share (${LUFS} LUFS for Streaming and Loud).`,
    figure: 'One figure for the whole song. It is not measured per section, so it cannot say that the chorus is louder than the verse.',
    flaggedWhen: `Share mix has to turn the loudest moments down by more than ${SQUASHED_DB} dB. With Share set to As mixed, nothing is held down and it passes.`,
  },
];

export const GOALS: readonly GuideGoal[] = [
  {
    id: 'vocalBuried',
    goal: 'The vocal is buried',
    words: ['vocal', 'voice', 'singing', 'words', 'lyrics', 'buried', 'quiet', 'lost', 'hear', 'upfront', 'forward', 'on top', 'clear', 'clarity'],
    why: "Usually the other parts are loud next to it, or they fill the same middle pitches a voice lives in (roughly 1 to 4 kHz), or the vocal's level jumps around so its quiet words drop under.",
    try: [
      { control: 'volume', how: 'Balance first: bring the other tracks down before reaching for effects, then set the vocal.' },
      { control: 'compression', how: 'On the vocal, a medium Amount evens it out so quiet words stay heard.' },
      { control: 'eq', how: 'On the guitar or keys rather than the vocal, a small cut around 2 to 3 kHz makes room for the words.' },
      { control: 'pan', how: 'Move the other parts a little left and right; keep the vocal in the center.' },
      { control: 'duck', how: 'Turn a busy part down a few dB under the vocal, so it steps back only while someone sings.' },
    ],
    listen: 'Can you follow every word at a low volume, without straining?',
    checks: ['Tracks crowding each other'],
  },
  {
    id: 'muddy',
    goal: 'It sounds muddy or boomy',
    words: ['muddy', 'mud', 'boomy', 'boom', 'murky', 'cloudy', 'thick', 'heavy', 'bass', 'low end', 'woolly', 'unclear'],
    why: 'Too many parts piling up in the low middle (about 200 to 500 Hz), plus rumble under everything from microphones and handling. A long, dark reverb adds to it.',
    try: [
      { control: 'lowCut', how: 'Turn it on for every track except bass and kick drum.' },
      { control: 'eq', how: 'On the worst offender, a bell cut of a few dB somewhere around 250 to 400 Hz; sweep the Pitch to find where it is boomiest.' },
      { control: 'songReverb', how: 'Shorter Length or a brighter Tone, or send less of the bass-heavy parts to it.' },
      { control: 'volume', how: "Sometimes it's just the bass or a guitar too loud." },
    ],
    listen: 'The low end should sound full but stay defined, with each part easy to pick out.',
    checks: ['Tracks crowding each other', 'Ringing'],
  },
  {
    id: 'harsh',
    goal: "It's harsh or piercing",
    words: ['harsh', 'piercing', 'shrill', 'sharp', 'tinny', 'brittle', 'painful', 'ear', 'fatiguing', 'sibilant', 'sibilance', 'esses', 's sounds', 'hissy'],
    why: 'Too much in the upper middle (about 2 to 5 kHz) where ears are most sensitive, or sharp "s" sounds on a vocal, or one pitch that rings.',
    try: [
      { control: 'deEsser', how: 'If it\'s the "s" and "t" sounds on a voice.' },
      { control: 'eq', how: 'A narrow bell cut at the harshest pitch: boost a narrow band, sweep it until it hurts, then turn that into a cut.' },
      { control: 'saturation', how: 'A little can soften sharp peaks; too much adds harshness back.' },
      { control: 'volume', how: 'A track too loud reads as harsh; try it lower before EQ.' },
    ],
    listen: 'Can you play it loud for a whole song without it tiring your ears?',
    checks: ['Ringing'],
  },
  {
    id: 'thin',
    goal: 'It sounds thin and needs warmth',
    words: ['thin', 'weak', 'small', 'warm', 'warmth', 'body', 'fuller', 'full', 'fat', 'thicker', 'richer', 'cold', 'sterile'],
    why: 'Missing low middle or bass, sometimes from cutting too much, or a clean recording with nothing to round it out.',
    try: [
      { control: 'eq', how: 'A gentle Bass boost (a low shelf) of a few dB, or check that a cut is not taking out the body.' },
      { control: 'saturation', how: 'Adds warmth and thickness; start low.' },
      { control: 'compression', how: 'With a Slow attack it can make a part feel denser.' },
      { control: 'chorus', how: 'A little thickens a clean guitar or keys; keep it low on a lead voice.' },
      { control: 'songReverb', how: 'A little shared room can make a dry part sound bigger.' },
    ],
    listen: 'Fuller without getting muddy: if it starts to cloud the other parts, back off.',
  },
  {
    id: 'dull',
    goal: 'It sounds dull and needs brightness',
    words: ['dull', 'dark', 'muffled', 'flat', 'lifeless', 'bright', 'brighter', 'air', 'airy', 'sparkle', 'crisp', 'shine', 'presence'],
    why: 'Not enough high end, often from the microphone or a part masking it, or a filter or dark reverb taking it away.',
    try: [
      { control: 'eq', how: 'A gentle Treble boost (a high shelf) on the vocal or acoustic guitar.' },
      { control: 'filter', how: 'If a Filter is on the track, raise its Brightness.' },
      { control: 'reverb', how: 'Set Tone to Brighter, or the Song reverb\'s Tone.' },
      { control: 'wholeMix', how: 'A small Treble boost in the whole mix\'s EQ brightens everything together.' },
    ],
    listen: 'Brighter but not harsh; listen to the "s" sounds as you boost.',
    checks: ['Tracks crowding each other'],
  },
  {
    id: 'wider',
    goal: 'I want it wider',
    words: ['wide', 'wider', 'width', 'stereo', 'spread', 'narrow', 'mono', 'big', 'bigger', 'spacious', 'panning', 'pan', 'left', 'right'],
    why: 'Everything in the center makes a mix sound narrow. Width comes mostly from placing parts left and right, especially two takes of the same part.',
    try: [
      { control: 'pan', how: 'Put two takes of the same guitar or backing vocal opposite each other, say 60% left and 60% right. Keep the vocal, bass and kick in the center.' },
      { control: 'width', how: 'On a stereo recording, a little more than As recorded.' },
      { control: 'doubler', how: 'With only one take, Spread left and right gives a part a copy on each side.' },
      { control: 'songReverb', how: 'A shared reverb spreads around both sides.' },
      { control: 'mono', how: 'Check with Hear in mono that nothing disappears.' },
    ],
    listen: 'Wide on headphones, and still whole in mono.',
    checks: ['Mono', 'Left and right'],
  },
  {
    id: 'space',
    goal: 'I want more space or depth',
    words: ['space', 'room', 'depth', 'reverb', 'ambient', 'ambience', 'atmosphere', 'dreamy', 'distant', 'far', 'behind', 'deep', 'echo', 'wet', 'lush', 'big room'],
    why: 'Reverb and echo place parts in a space; more reverb, less treble and a lower volume push a part further back.',
    try: [
      { control: 'songReverb', how: 'Send several tracks to it so they share one room; the parts you want further back get more.' },
      { control: 'reverb', how: 'Set Wait before it starts to 20 to 50 ms: the vocal stays clear and still has a tail.' },
      { control: 'songEcho', how: 'An echo in time with the song adds space without washing things out.' },
      { control: 'eq', how: 'Cutting a little treble on a part makes it sound further away.' },
    ],
    listen: 'Some parts in front, some behind; the vocal still clear.',
  },
  {
    id: 'dry',
    goal: 'It sounds washy and I want it closer',
    words: ['washy', 'wash', 'too much reverb', 'drier', 'dry', 'close', 'closer', 'intimate', 'upfront', 'tight', 'swimming', 'smeared', 'echoey'],
    why: 'Too much reverb or a long one, so the tails blur the words and the parts run together.',
    try: [
      { control: 'songReverb', how: 'Send less of each track, or a shorter Length.' },
      { control: 'reverb', how: 'Lower the Amount, or a longer Wait before it starts so the start of each word is dry.' },
      { control: 'echo', how: 'A short echo can give a dry vocal a sense of space without a wash.' },
    ],
    listen: 'Close and clear, with the space still there between phrases.',
  },
  {
    id: 'uneven',
    goal: 'It jumps from quiet to loud',
    words: ['uneven', 'jumps', 'jumpy', 'inconsistent', 'level', 'dynamics', 'too loud', 'too quiet', 'some words', 'louder', 'quieter', 'spikes', 'peaks', 'consistent'],
    why: 'A performance naturally rises and falls. Compression evens it as it plays; a line or a clip\'s own volume fixes particular moments.',
    try: [
      { control: 'compression', how: 'A medium Amount; Fast attack catches sudden peaks.' },
      { control: 'clipVolume', how: 'For one phrase that is much louder or quieter, split it and change that clip.' },
      { control: 'lines', how: 'Draw Volume up or down for a section, so the compressor isn\'t doing all the work.' },
    ],
    listen: 'Steady enough to follow, but still with its rises and falls.',
    checks: ['Clipping'],
  },
  {
    id: 'punch',
    goal: 'I want more punch',
    words: ['punch', 'punchy', 'impact', 'hit', 'hits', 'drums', 'kick', 'snare', 'attack', 'weak drums', 'snappy', 'tight', 'energy'],
    why: "Punch is the start of each hit standing out. Too much compression flattens it; letting the hit through and cutting the ring after it brings it back.",
    try: [
      { control: 'compression', how: 'Slow attack and Short release, so each hit gets through before it acts.' },
      { control: 'gate', how: 'Cut the ring and bleed between hits.' },
      { control: 'eq', how: 'Cut a little of the low middle on the drums, rather than boosting the highs.' },
      { control: 'saturation', how: 'A little adds weight to each hit.' },
    ],
    listen: 'Each hit is clear and the song feels like it moves.',
    checks: ['Clipping'],
  },
  {
    id: 'glue',
    goal: 'The parts don\'t sound like one band',
    words: ['glue', 'glued', 'together', 'cohesive', 'one band', 'separate', 'disconnected', 'pasted', 'sit together', 'blend', 'gel', 'same room'],
    why: 'Parts recorded at different times in different places each carry their own space and level. Sharing a room and a little compression across the whole mix pulls them together.',
    try: [
      { control: 'songReverb', how: 'Send every track to it, more or less; it is the one room they all play in.' },
      { control: 'glue', how: 'A gentle Amount on the whole mix.' },
      { control: 'groups', how: 'Group parts that belong together (backing vocals, a drum kit) and compress the group.' },
      { control: 'wholeMix', how: 'A touch of Saturation on the whole mix also helps.' },
    ],
    listen: 'It sounds like one performance rather than parts laid on top of each other.',
  },
  {
    id: 'build',
    goal: 'I want the chorus to lift',
    words: ['chorus', 'lift', 'build', 'bigger chorus', 'section', 'flat', 'boring', 'same all the way', 'movement', 'change', 'automation', 'swell', 'drop', 'bridge'],
    why: 'A mix that is the same all the way through sounds flat. Small changes from section to section (a little louder, wider, more reverb) make a section arrive.',
    try: [
      { control: 'lines', how: 'Draw Volume up a couple of dB for the chorus on a few tracks, or more Song reverb send on the last line.' },
      { control: 'pan', how: 'With a Left and right line, parts can spread out for the chorus.' },
      { control: 'filter', how: 'A Filter brightness line opening into the chorus is a common build.' },
      { control: 'phaser', how: 'A Phaser amount line brought up for one section makes it sound different from the rest.' },
    ],
    listen: 'Does the chorus arrive, without the verse sounding small?',
  },
  {
    id: 'noise',
    goal: 'There is hiss, hum or noise',
    words: ['hiss', 'hum', 'noise', 'noisy', 'buzz', 'background', 'room noise', 'rumble', 'breathing', 'bleed', 'between phrases'],
    why: 'Hiss and hum are recorded in; noise between phrases is the room or other instruments heard by the microphone.',
    try: [
      { control: 'cleanUp', how: 'Hiss for hiss, Hum for hum; Hear it to compare Before and After.' },
      { control: 'gate', how: 'For noise only between phrases.' },
      { control: 'lowCut', how: 'For rumble.' },
    ],
    listen: 'Quieter without the voice or instrument sounding watery.',
  },
  {
    id: 'pitch',
    goal: 'The vocal is a little out of tune',
    words: ['out of tune', 'pitchy', 'pitch', 'tuning', 'flat notes', 'sharp notes', 'autotune', 'tune', 'off key'],
    why: "Some notes land a little off. Correcting gently keeps it unnoticed; strongly is the obvious effect.",
    try: [{ control: 'pitchCorrection', how: "Pick the song's key and start with Natural or Light." }],
    listen: 'In tune, but still like the person sang it.',
  },
  {
    id: 'timing',
    goal: 'The timing is loose',
    words: ['timing', 'loose', 'sloppy', 'off beat', 'late', 'early', 'rushed', 'dragging', 'in time', 'groove', 'quantize'],
    why: 'Notes landing ahead of or behind the beat.',
    try: [{ control: 'tighten', how: 'Start with a low Strength so it stays human.' }],
    listen: 'Tighter, but still with feel.',
  },
  {
    id: 'loud',
    goal: 'It should be as loud as other songs',
    words: ['loud', 'louder', 'loudness', 'quiet', 'quieter than', 'other songs', 'streaming', 'mastering', 'master', 'lufs', 'level'],
    why: 'Finished songs are brought to a set loudness. Raising every track until it clips is not the way: Share mix does it with a limiter.',
    try: [
      { control: 'share', how: 'Pick Streaming (or Loud) as the Loudness.' },
      { control: 'glue', how: 'A little helps the mix hold together when it is made louder.' },
      { control: 'compare', how: 'Compare with a song you like, with Same loudness on, so you judge the mix, not the level.' },
    ],
    listen: 'Compare at the same loudness; louder always sounds better at first.',
    checks: ['Loudness', 'Clipping'],
  },
  {
    id: 'reference',
    goal: 'I want it to sound like a song I like',
    words: ['sound like', 'reference', 'like this song', 'compare', 'match', 'similar', 'professional', 'radio'],
    why: 'Hearing a finished song next to your mix shows what is different much faster than memory does.',
    try: [{ control: 'compare', how: 'Add the song as a reference, keep Same loudness on, and switch with A/B.' }],
    listen: 'Where does yours have more or less: low end, voice, space, brightness?',
  },
  {
    id: 'distorting',
    goal: 'It crackles or distorts when it gets loud',
    words: ['crackle', 'crackles', 'distorts', 'distorted', 'clipping', 'clips', 'clip', 'crunchy', 'breaking up', 'too hot', 'overload', 'red', 'went over'],
    why: 'The mix or a recording went over full volume. The mix meter says when it happened.',
    try: [
      { control: 'volume', how: 'Turn tracks down rather than the loudest one up.' },
      { control: 'clipVolume', how: 'For a recording that is too loud in one place.' },
    ],
    listen: 'No crackle at the loudest moment. If the recording itself distorted, turning it down won\'t fix it: record it again quieter.',
    checks: ['Clipping'],
  },
];

const STOP = new Set(['the', 'a', 'an', 'and', 'or', 'it', 'its', "it's", 'is', 'my', 'i', 'to', 'of', 'too', 'more', 'less', 'want', 'sound', 'sounds', 'like', 'make', 'how', 'do', 'get', 'in', 'on', 'with', 'this', 'that', 'be', 'so', 'mix', 'song', 'track', 'feel', 'feels', 'bit', 'little', 'very', 'really', 'kind', 'of']);

const tokens = (text: string) => text.toLowerCase().replace(/[^a-z0-9' ]+/g, ' ').split(/\s+/).filter((w) => w.length > 1 && !STOP.has(w));

/** How well a goal fits what was asked: each of its words or phrases found in the ask, a phrase counting double. */
function score(goal: GuideGoal, ask: string): number {
  const said = ` ${tokens(ask).join(' ')} `;
  return goal.words.reduce((n, w) => (said.includes(` ${w} `) ? n + (w.includes(' ') ? 2 : 1) : n), 0) + tokens(goal.goal).filter((w) => said.includes(` ${w} `)).length;
}

const controlOf = (id: string) => CONTROLS.find((c) => c.id === id)!;

const brief = (c: GuideControl) => ({ name: c.name, where: c.where, does: c.does, ...(c.values ? { values: c.values } : {}) });

/**
 * What `mixing_guide` returns: for an ask, the goals that fit it with each control to try spelled out,
 * and any control named outright; with nothing asked, or nothing found, the list to pick from.
 */
export function lookUp(ask: string | undefined) {
  const index = { goals: GOALS.map((g) => g.goal), controls: CONTROLS.map((c) => c.name), checkTheMix: CHECKS.map((c) => c.name) };
  if (!ask?.trim()) return index;
  const said = ` ${ask.toLowerCase()} `;
  const goals = GOALS.map((g) => ({ g, n: score(g, ask) }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n)
    .slice(0, 3)
    .map(({ g }) => ({
      goal: g.goal,
      why: g.why,
      try: g.try.map((t) => ({ ...brief(controlOf(t.control)), how: t.how })),
      listen: g.listen,
      ...(g.checks ? { checkTheMix: g.checks } : {}),
    }));
  const named = CONTROLS.filter((c) => said.includes(` ${c.name.toLowerCase()} `) || said.includes(` ${c.id.toLowerCase()} `)).map(brief);
  // What each of Check the mix's checks measures, when the ask is about the checks, or one of them by name.
  const checks = CHECKS.filter((c) => named.some((n) => n.name === 'Check the mix') || said.includes(` ${c.name.toLowerCase()} `));
  if (goals.length === 0 && named.length === 0 && checks.length === 0) return { found: 'Nothing matched. Ask again in other words, or pick one of these.', ...index };
  return { goals, ...(named.length > 0 ? { controls: named } : {}), ...(checks.length > 0 ? { checks: named.some((n) => n.name === 'Check the mix') ? CHECKS : checks } : {}) };
}
