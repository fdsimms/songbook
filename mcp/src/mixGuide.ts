/**
 * The mixing guide `mixing_guide` serves: Tinpan's mixing controls by the names its screens give them
 * and where each is, and the sounds someone might ask for ("the vocal is buried") mapped to the controls
 * that get there. It's for teaching: an agent explains, the person makes the change on the phone.
 *
 * Every name and `where` is read off the screens, and `tests/mcp/mixGuide.test.ts` checks that each
 * label in `shown` is still written in the file named beside it, so renaming a control on a screen fails
 * the build until this guide follows. The advice in GOALS (src/core/soundGoals.ts) is general mixing practice, worded as starting
 * points: it describes how to get to a sound the person asked for, never what the song should be.
 */

import { BASS_SLIDE_SECONDS, DRUM_SOUND_LABEL } from '../../src/core/drums';
import { HARDEST, HIT_VELOCITY, LEAST_ROW_DB, MAX_SAMPLE_SECONDS, LEAST_CUTOFF, MOST_ATTACK, MOST_FADE, MOST_ROW_DB, MOST_TUNE, SOFTEST } from '../../src/core/drumRows';
import { DEFAULT_DUCK_BACK, DEFAULT_DUCK_SOUND, DUCK_BACK_BEATS, DUCK_LEAST, DUCK_MOST } from '../../src/core/duck';
import { EFFECT_STEPS, STEP_LABEL } from '../../src/core/effectOrder';
import { DE_ESS_AT } from '../../src/core/deess';
import { COMPRESSION_HIGHEST, COMPRESSION_LOWEST, DEFAULT_EFFECTS, DISTORTION_GROUPS, DISTORTION_LABEL, FILTER_HIGHEST, MAKEUP_MOST, FILTER_LOWEST, GATE_ATTACK, GATE_HIGHEST, GATE_LOWEST, GATE_RELEASE, REVERB_LABEL, REVERB_LONGEST, REVERB_MOST_WAIT, REVERB_SHORTEST, REVERB_START, SWEEP_BARS, compressionMakeup, compressionThreshold, filterFrequency, frequencyLabel, nativeEffects, reverbSpaceOf, REVERB_KINDS } from '../../src/core/effects';
import { EQ_HIGHEST, EQ_LOWEST, EQ_MOST_BANDS, EQ_NARROWEST, EQ_RANGE, EQ_WIDEST, LOW_CUT_AT } from '../../src/core/eq';
import { DEFAULT_SONG_ECHO } from '../../src/core/songEcho';
import { DEFAULT_WHOLE_MIX, nativeWholeMix } from '../../src/core/wholeMix';
import { CEILING_DB, LOUDNESS_TARGET } from '../../src/core/mixdown';
import { CROSSFADE_SECONDS, GAP_SECONDS, TRIM_MAX, TRIM_MIN } from '../../src/core/albumMaster';
import { CROWD_HIGHEST, CROWD_LOWEST, CROWD_WITHIN, LEAN_DB, MONO_MIX_DB, MONO_TRACK_DB, SQUASHED_DB, STRONG_WITHIN } from '../../src/core/mixCheck';
import { LEAST_VOLUME_DB, MOST_VOLUME_DB } from '../../src/core/volume';
import { WIDTH_MOST, WIDTH_START } from '../../src/core/width';
import { bitDepth, holdSamples } from '../../src/core/bitcrusher';
import { MAX_GAIN_DB, shapeLabel } from '../../src/core/transientShaper';
import { HIGHEST, LOWEST, WAH_DIRECTION_LABEL } from '../../src/core/autoWah';
import { FADE_SHAPES } from '../../src/core/fadeShape';
import { FIT_SPEED_MAX, FIT_SPEED_MIN } from '../../src/core/fit';
import { AMP_KIND_LABEL, AMP_KINDS, AMP_START, TONE_MOST, VOLUME_MOST } from '../../src/core/amp';
import { SATURATION_START } from '../../src/core/saturation';
import { GOALS, goalScore, type GuideGoal } from '../../src/core/soundGoals';
import { speedLabel } from '../../src/core/stretch';
import { STARTING_SOUNDS, SOUND_NAME } from '../../src/core/sounds';
import { MOST_TIMES, ROOM_RING, START_AMOUNT } from '../../src/core/realRoom';
import { FIND_EFFECT_KINDS, FIND_PLUGINS, findPluginsOf } from '../../src/core/findPlugins';
import { SYNTH_VOICES, SYNTH_VOICE_LABEL } from '../../src/core/synth';
import { MATCH_AMOUNTS, MATCH_AMOUNT_LABEL, MATCH_MOST_BANDS, MATCH_MOST_DB } from '../../src/core/matchEq';

export { GOALS, type GuideGoal };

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

const TRACK = "On the Tracks tab, tap the track's name to open its panel (on a phone held upright, tap its picture, then Sound)";
/** A section of the panel that folds shut, under the controls that are always shown. */
const SECTION = (name: string) => `${TRACK}, then open ${name}`;
/** An effect's card: under Effects while it's on, and under Add an effect while it's off. A phone's card opens for the rest of its controls; in a wide window all of them are on it. */
const EFFECTS = `${TRACK}, then tap Effects (in a wide window, the Effects tab of the drawer along the bottom)`;
const EFFECT = `${EFFECTS}: its card has its main knob, and tapping its name opens the rest. Pick it under Add an effect if it isn't there`;
const ROUTING = SECTION('Routing');
const MIX_ROW = (name: string) => `On the Tracks tab, open the mixer (on a phone, the sliders button in the toolbar; in a wide window, the Mixer tab of the drawer along the bottom) and tap ${name}`;

const S = (text: string, file: string) => ({ text, file });
const ALBUM_MASTERING = 'On an album (Albums, then the album), tap Mastering';

const RAW_CONTROLS: readonly GuideControl[] = [
  {
    id: 'volume',
    name: 'Volume',
    where: `${TRACK} (at the top of the panel), or drag the fader along the bottom of the track's row (on a phone held upright, tap its picture and drag the fader above the transport). Double-tap the fader for 0 dB.`,
    does: 'How loud the track is in the mix, from Silent up to +12 dB; 0 dB is as recorded. Getting the volumes right does more than any effect.',
    shown: [S('Volume', 'ui/song/OverTheSong.tsx')],
  },
  {
    id: 'pan',
    name: 'Left and right',
    where: `${TRACK} (at the top of the panel), or the yellow knob at the right of the track's row and on its strip in the mixer. Double-tap it to center.`,
    does: 'Where the track sits between the left and right speakers. Moving parts away from the center makes room for what stays there. A stereo track moves as a whole: all the way over, both its sides are heard from that side.',
    shown: [S('Left and right', 'ui/song/OverTheSong.tsx'), S('Pan', 'ui/song/Mixer.tsx')],
  },
  {
    id: 'muteSolo',
    name: 'M and S',
    where: "The M (mute) and S (play only this track) buttons on the track's row on the Tracks tab (on a phone held upright, tap its picture and they're above the transport).",
    does: "Mute silences a track; S plays it alone. Soloing is for hearing a part closely, but judge changes with everything playing, since that's how it will be heard.",
    shown: [S('M', 'ui/song/TrackHeader.tsx'), S('S', 'ui/song/TrackHeader.tsx'), S('M', 'ui/song/TrackDock.tsx'), S('S', 'ui/song/TrackDock.tsx')],
  },
  {
    id: 'eq',
    name: 'EQ',
    where: `${EFFECT}. Pick a band by its number, or Add a band (in a wide window, in the card's ⋯ menu), then set its Pitch and Boost or cut, or drag its dot on the graph.`,
    does: 'Turns a range of pitches up or down. Bass and Treble are shelves that move everything below or above a pitch; a bell moves one spot, and its Width says how wide. Cutting what is in the way usually works better than boosting.',
    shown: [S('EQ', 'core/trackPanel.ts'), S('Add a band', 'ui/song/EqCard.tsx'), S('Boost or cut', 'core/effectControls.ts'), S('Pitch', 'core/effectControls.ts')],
  },
  {
    id: 'lowCut',
    name: 'Cut low rumble',
    where: `${EFFECTS}: on the EQ's card, once it's open (in a wide window, in the card's ⋯ menu).`,
    does: 'Takes out rumble and handling noise below about 80 Hz. Worth having on for nearly every track except bass and kick drum.',
    shown: [S('Cut low rumble', 'ui/song/EqCard.tsx')],
  },
  {
    id: 'compression',
    name: 'Compression',
    where: `${EFFECT}.`,
    does: "Turns the loudest moments down so the track's level is more even and quiet parts stay heard. Turning down shows how many dB it takes off while the song plays. Amount sets where it starts and how far it turns the track back up; either can be set by hand with its own knob, Starts at and Turned up, until Amount is moved again. Attack is how quickly it reacts: Slow lets the start of each note or hit through, which keeps punch. Release is how quickly it lets go.",
    shown: [
      S('Compression', 'core/trackPanel.ts'),
      S('Turning down', 'ui/song/EffectCard.tsx'),
      S('Starts at', 'core/effectControls.ts'),
      S('Turned up', 'core/effectControls.ts'),
      S('Turn it back up', 'core/effectControls.ts'),
      S('Attack', 'core/effectControls.ts'),
      S('Release', 'core/effectControls.ts'),
    ],
  },
  {
    id: 'deEsser',
    name: 'De-esser',
    where: `${EFFECT}.`,
    does: 'Turns down sharp "s" and "t" sounds only when they happen. Sounds at says where it listens; around 6 kHz suits most voices.',
    shown: [S('De-esser', 'core/trackPanel.ts'), S('Sounds at', 'core/effectControls.ts')],
  },
  {
    id: 'gate',
    name: 'Gate',
    where: `${EFFECT}.`,
    does: 'Silences the track while it is quieter than a level you set (Silent below), so noise and bleed between phrases or hits go away.',
    shown: [S('Gate', 'core/trackPanel.ts'), S('Silent below', 'core/effectControls.ts')],
  },
  {
    id: 'saturation',
    name: 'Saturation',
    where: `${EFFECT}. The whole mix has one too, in Whole mix.`,
    does: 'Rounds off the loudest moments and adds warmth and thickness, like tape or a warm amp. A little goes a long way.',
    shown: [S('Saturation', 'core/trackPanel.ts')],
  },
  {
    id: 'bass808',
    name: '808 drive and slide',
    where: "On the Tracks tab, tap a Drums track (in a wide window, then the Beat tab of the drawer along the bottom). Drive and Slide are under the 808 grid, and set the 808 for the whole track. The 808 is part of Tinpan's kit, so its grid isn't there on a track playing another app's drums.",
    does: 'The 808 is a very low, pure bass note that phone and laptop speakers barely play. Drive bends it so it gains higher tones those speakers can play, without making it louder overall. Slide is how long it takes to move to the next note where one slides into another.',
    values: `Drive goes from None to 100%, starting at None. Slide is Quick (${BASS_SLIDE_SECONDS.quick} seconds), Medium (${BASS_SLIDE_SECONDS.medium}) or Long (${BASS_SLIDE_SECONDS.long}), starting at Medium.`,
    shown: [S('Drive', 'ui/song/BassSoundRow.tsx'), S('Slide', 'ui/song/BassSoundRow.tsx')],
  },
  {
    id: 'autoWah',
    name: 'Auto-wah',
    where: `${EFFECT}.`,
    does: 'A wah pedal that moves by itself with how hard each note is played, for a funky, vocal sound on guitar, bass or keys. Sensitivity sets how far the playing moves it, Resonance how sharp it rings, and As you play harder whether louder notes get brighter (Opens up) or darker (Closes down).',
    shown: [S('Auto-wah', 'core/trackPanel.ts'), S('Sensitivity', 'core/effectControls.ts'), S('As you play harder', 'core/effectControls.ts')],
  },
  {
    id: 'transientShaper',
    name: 'Transient shaper',
    where: `${EFFECT}.`,
    does: 'Turns the start of each note up or down, and what rings after it, without a threshold. Attack is the first hit (a pick, a drumstick) and Sustain is the tail, so a boomy snare can lose its ring or a soft strum can get more snap.',
    shown: [S('Transient shaper', 'core/trackPanel.ts'), S('Attack', 'core/effectControls.ts'), S('Sustain', 'core/effectControls.ts')],
  },
  {
    id: 'bitcrusher',
    name: 'Bitcrusher',
    where: `${EFFECT}.`,
    does: 'Makes a track grainy and digital, like an old sampler. Crush rounds the sound to fewer steps, Sample rate reads it less often, and Amount blends it with the original.',
    shown: [S('Bitcrusher', 'core/trackPanel.ts'), S('Crush', 'core/effectControls.ts'), S('Sample rate', 'core/effectControls.ts')],
  },
  {
    id: 'amp',
    name: 'Amp',
    where: `${EFFECT}. Pick ${AMP_KINDS.map((k) => AMP_KIND_LABEL[k]).join(', ')}. The Guitar tab has the same amp, to play an electric guitar plugged into an interface through with no song open.`,
    does: 'A guitar amp and its speaker, for a guitar recorded straight from an interface. Without one, a plugged-in electric guitar sounds thin and scratchy. Clean stays clear, Crunch distorts when it is played hard, and Lead is heavily distorted. Drive adds distortion without making the track louder, Bass, Mid and Treble shape it, and Volume sets how loud it comes out.',
    shown: [S('Amp', 'core/trackPanel.ts'), S('Drive', 'core/amp.ts'), S('Treble', 'core/amp.ts'), S('Crunch', 'core/amp.ts')],
  },
  {
    id: 'distortion',
    name: 'Distortion',
    where: `${EFFECT}. Pick a kind, then a sound: ${DISTORTION_GROUPS.map((g) => `${g.title} (${g.kinds.map((k) => DISTORTION_LABEL[k]).join(', ')})`).join('; ')}.`,
    does: 'Changes the character of a sound on purpose: gritty, small and old, or like a telephone or radio.',
    shown: [S('Distortion', 'core/trackPanel.ts')],
  },
  {
    id: 'chorus',
    name: 'Chorus',
    where: `${EFFECT}.`,
    does: 'Mixes in slightly detuned copies that drift around the sound, once every Speed (a beat to two bars, in time with the song). Thickens clean guitar, keys and backing vocals.',
    shown: [S('Chorus', 'core/trackPanel.ts'), S('Speed', 'core/effectControls.ts')],
  },
  {
    id: 'doubler',
    name: 'Doubler',
    where: `${EFFECT}.`,
    does: 'Makes a part sound sung or played twice. The second take sits In the middle or Spread left and right, which also makes it wider.',
    shown: [S('Doubler', 'core/trackPanel.ts'), S('The second take', 'core/effectControls.ts')],
  },
  {
    id: 'tremolo',
    name: 'Tremolo',
    where: `${EFFECT}.`,
    does: 'Turns the track down and up again in time with the song, at a Speed from a sixteenth to a half note. Shape is Smooth, like an old amp, or Choppy, cutting in and out.',
    shown: [S('Tremolo', 'core/trackPanel.ts'), S('Shape', 'core/effectControls.ts')],
  },
  {
    id: 'phaser',
    name: 'Phaser',
    where: `${EFFECT}.`,
    does: 'Sweeps a hollow, swirling notch up and down through the sound over one to eight bars.',
    shown: [S('Phaser', 'core/trackPanel.ts')],
  },
  {
    id: 'filter',
    name: 'Filter',
    where: `${EFFECT}.`,
    does: 'Darkens the track by taking off the high end above Brightness. Resonance makes it ring at that point, and Sweep moves it down and back over a few bars.',
    shown: [S('Filter', 'core/trackPanel.ts'), S('Brightness', 'core/effectControls.ts'), S('Resonance', 'core/effectControls.ts'), S('Sweep', 'core/effectControls.ts')],
  },
  {
    id: 'width',
    name: 'Stereo width',
    where: `${EFFECT}. The whole mix has one too, in Whole mix.`,
    does: 'Makes a stereo recording wider or narrower, down to mono. It does nothing to a mono recording; for that, use Left and right.',
    shown: [S('Stereo width', 'core/trackPanel.ts'), S('Width', 'core/effectControls.ts')],
  },
  {
    id: 'reverb',
    name: 'Reverb',
    where: `${EFFECT}.`,
    does: "The track's own space: Room, Hall, Plate or Cathedral, with Amount, Length, Wait (before it starts) and Tone. For several tracks in one space, the Song reverb is usually better.",
    shown: [S('Reverb', 'core/trackPanel.ts'), S('Wait', 'core/effectControls.ts'), S('Length', 'core/effectControls.ts'), S('Tone', 'core/effectControls.ts')],
  },
  {
    id: 'echo',
    name: 'Echo',
    where: `${EFFECT}.`,
    does: 'Repeats of the track in time with the song: Time between echoes, Repeats and Amount.',
    shown: [S('Echo', 'core/trackPanel.ts'), S('Time between echoes', 'core/effectControls.ts'), S('Repeats', 'core/effectControls.ts')],
  },
  {
    id: 'songReverb',
    name: 'Song reverb',
    where: `${MIX_ROW('Song reverb')}. How much of each track goes to it is set there under How much of each track, or with Song reverb send in each track's panel. In the mixer, turn the blue Reverb knob on a track's strip, or hold a track's name and drag it onto the Song reverb strip to send 25% of it there. The Song reverb switch at the top of its panel turns it off and back on without losing its space or any track's share, to hear the mix without it.`,
    does: 'One reverb that every track can send some of itself to, so they sound like they were played in the same room. Its Volume turns all of it down at once, up to 0 dB.',
    shown: [S('Song reverb', 'ui/song/Mixer.tsx'), S('How much of each track', 'ui/song/SongReverbPanel.tsx'), S('Volume', 'ui/song/ReturnVolume.tsx'), S('Song reverb send', 'core/lines.ts'), S('Reverb', 'ui/song/Mixer.tsx')],
  },
  {
    id: 'songEcho',
    name: 'Song echo',
    where: `${MIX_ROW('Song echo')}. Each track's share is set there, or with Song echo send in the track's panel. In the mixer, turn the green Echo knob on a track's strip, or hold a track's name and drag it onto the Song echo strip to send 25% of it there. The Song echo switch at the top of its panel turns it off and back on without losing its settings or any track's share.`,
    does: 'One echo every track can send to, in time with the song. Its Volume turns all of it down at once, up to 0 dB.',
    shown: [S('Song echo', 'ui/song/Mixer.tsx'), S('Volume', 'ui/song/ReturnVolume.tsx'), S('Song echo send', 'core/lines.ts'), S('Echo', 'ui/song/Mixer.tsx')],
  },
  {
    id: 'lines',
    name: 'Change over the song',
    where: `${SECTION('Change over the song')}. Pick what changes (Volume, Left and right, a send or an effect's amount), turn on its switch, then tap the track's lane on the timeline to add points. The points under a clip move and copy with it, unless Lines move with clips is turned off in the Snap menu above the tracks.`,
    does: 'Lets a setting change through the song: the vocal up a little in the chorus, more reverb on the last line, a filter opening into a section.',
    shown: [S('Change over the song', 'ui/song/TrackPanel.tsx'), S('Lines move with clips', 'ui/song/SnapButton.tsx')],
  },
  {
    id: 'wholeMix',
    name: 'Whole mix',
    where: `${MIX_ROW('Whole mix')}.`,
    does: 'Effects on everything together, after every track: EQ, Saturation, Glue and Stereo width, then any plugins added at the bottom, plus Hear in mono to check the mix on one speaker.',
    shown: [S('Whole mix', 'ui/song/Mixer.tsx')],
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
    id: 'matchLoudness',
    name: 'Match loudness',
    where: `${MIX_ROW('Whole mix')}, at the bottom. It's this device's setting, not the song's, so get_mix can't say whether it's on.`,
    does: `Plays the song at about the loudness streaming services play at (${LOUDNESS_TARGET.streaming} LUFS), so it isn't much quieter than other music on the phone. It only changes what is heard; Share mix has its own Loudness. Turn it off to hear the levels as mixed. The song list always plays this way.`,
    shown: [S('Match loudness', 'ui/song/WholeMixPanel.tsx')],
  },
  {
    id: 'albumLoudness',
    name: 'Album loudness',
    where: `${ALBUM_MASTERING}, Loudness. Saved with the album, so list_setlists_and_albums gives it as mastering.loudness.`,
    does: `Shares every song on the album at one loudness, so the album plays at one volume: Streaming is about what streaming services play at (${LOUDNESS_TARGET.streaming} LUFS), Loud is ${LOUDNESS_TARGET.loud} LUFS, and As mixed leaves each song as it was. Each song's bar shows how loud it was mixed and how loud it will be shared. A song turned up a long way has its loudest moments held down, and the screen says so under it.`,
    shown: [S('Loudness', 'ui/screens/AlbumMastering.tsx'), S('Mastering', 'ui/album/MasteringRow.tsx')],
  },
  {
    id: 'albumTrim',
    name: 'Trim (album)',
    where: `${ALBUM_MASTERING}, each song's Trim (not with As mixed).`,
    does: `Moves one song up or down from the album's loudness, ${TRIM_MIN} to +${TRIM_MAX} dB, a dB at a time. Matching every song's number exactly can make a quiet ballad sound too loud next to a loud song; a trim of -1 or -2 dB on it usually sounds more natural. Listen with Play the changes between songs.`,
    shown: [S('Trim', 'ui/album/MasteringSongRow.tsx'), S('Play the changes between songs', 'ui/screens/AlbumMastering.tsx')],
  },
  {
    id: 'albumBetween',
    name: 'Between songs',
    where: `${ALBUM_MASTERING}, Between songs.`,
    does: `What plays between one song and the next, written into the shared files themselves, since streaming services and music apps play an album's files back to back: no gap, ${GAP_SECONDS} seconds of silence after each song, or a crossfade of up to ${CROSSFADE_SECONDS} seconds, where each song's file ends with the start of the next.`,
    shown: [S('Between songs', 'ui/screens/AlbumMastering.tsx')],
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
    where: `${ROUTING}. Pick the track it goes Under, When, and By how much. On each hit also has Back up in, and under a Drums track, which of its Hits to follow.`,
    does: "Turns this track down only for another one. While it sounds: a guitar that steps back each time the vocal comes in. On each hit: a pad or bass that dips on every kick and is back up before the next, the pumping sound of house and other dance music (sidechain compression elsewhere). It follows the drums, so it stops when the kick drops out. A Drums or Keys track's hits are known exactly; in a recording they are found from its loudness, so a smooth part may have none.",
    shown: [S('Turn down under another track', 'ui/song/Duck.tsx'), S('While it sounds', 'ui/song/Duck.tsx'), S('On each hit', 'ui/song/Duck.tsx'), S('Back up in', 'ui/song/Duck.tsx')],
  },
  {
    id: 'order',
    name: 'Order of effects',
    where: `${EFFECTS}, whose cards are in the order they play. Touch and hold one's name, then drag it to move it earlier or later.`,
    does: "The order the effects play in: each hears what the one before it made, so moving one changes what the next one reacts to. A Compression after the EQ reacts to the EQ'd sound, so a boost makes it work harder at that pitch; before the EQ, it evens the level first and the EQ shapes the result. A Gate belongs before Compression, since Compression would lift the noise it is meant to remove. Saturation before Reverb sends a warm sound into the room; after it, the reverb tail is warmed too. Reverb before Echo repeats the reverb tail; Echo before Reverb puts the repeats in the room. Only the track's own effects are in this list. The track's Volume, Left and right, and its sends to the Song reverb and Song echo come after all of them: a send carries the finished sound, and Volume does not change how hard Compression works.",
    values: `Plugins first, then ${EFFECT_STEPS.map((e) => STEP_LABEL[e]).join(', ')}. The effects that are on have their number on their card.`,
    shown: [S('In the order they play. Each one hears what the one before it made. Touch and hold a name to move it.', 'ui/song/EffectChain.tsx')],
  },
  {
    id: 'plugins',
    name: 'Plugins',
    where: `${EFFECTS}: Add an effect lists the installed plugins after the effects. An added plugin has its own card. On the whole mix: ${MIX_ROW('Whole mix')}, then Plugins and Add a plugin at the bottom of its panel.`,
    does: 'Effects from other apps installed on the device, such as an amp or a different reverb. On a track they play before its own effects, or where its card is moved to. On the whole mix they play last, in the order added, and a stem leaves them out.',
    shown: [S('Add an effect', 'ui/song/EffectChain.tsx'), S('Plugins', 'ui/song/EffectChain.tsx'), S('Add a plugin', 'ui/song/WholeMixPlugins.tsx')],
  },
  {
    id: 'findPlugins',
    name: 'Find plugins',
    where: `${EFFECTS}: Add an effect, then Find plugins. Opening an app's page needs Find plugins on in Settings.`,
    does: "A short list of effect apps that work as plugins in Tinpan, each opening its page in the App Store. Tinpan can't install one: once the app is installed, its plugin shows under Add an effect.",
    shown: [S('Find plugins', 'ui/song/Plugins.tsx')],
  },
  {
    id: 'soundRow',
    name: 'Sound menu',
    where: `${EFFECTS}: the button at the top that says Sound, or the name of the sound picked. Under Yours are sounds saved from other tracks; Save this track's sound keeps this one's. Not on a Drums, Keys or group track. The New track row under the tracks on the Tracks tab has the same button, for the next recording that goes on a new track.`,
    does: "A starting point for a kind of track: picking one sets the track's EQ, Compression, Saturation, Distortion and Reverb in one go, gently. As recorded turns those off. A saved sound sets every effect, their order and the plugins, in any song. Every setting can be changed afterward, and Undo takes it back. Picked on the New track row, it's heard in wired headphones while recording (with Hear yourself while recording on in Settings) and the new track starts with it; the recording itself is kept as it was sung.",
    shown: [S('Sound', 'ui/song/SoundMenu.tsx'), S('As recorded', 'ui/song/SoundMenu.tsx'), S("Save this track's sound", 'ui/song/SoundMenu.tsx')],
  },
  {
    id: 'keysSound',
    name: 'Sound on a Keys track',
    where: "Tracks tab: tap a Keys track, then Sound in its Notes card. The button with the sound's name at the top of Edit notes (in a wide window, the Notes tab of the drawer along the bottom) opens the same list.",
    does: "What a Keys track's notes play on. Under Tinpan are its own synth sounds, and Noise sweep up and Noise sweep down: hiss that opens or closes over the whole length of a note, for a build into a chorus or the start of one. Under Instruments from other apps are the synths and pianos installed on this device that work as plugins; the one picked has its presets and Show its controls right under it in the list, and under the Sound row in the Notes card too. Tapping a sound, or a preset, plays a note on it and picks it, and the track is made again in that sound. On a device without the instrument the track plays as it last sounded.",
    shown: [S('Instruments from other apps', 'ui/song/VoicePicker.tsx'), S('Find instruments', 'ui/song/VoicePicker.tsx'), S('Show its controls', 'ui/song/PluginControls.tsx')],
  },
  {
    id: 'drumSound',
    name: 'Sound on a Drums track',
    where: "Tracks tab: tap a Drums track (in a wide window, then the Beat tab of the drawer along the bottom), then the button that names what it plays on: Tinpan kit, or another app.",
    does: "What the beats play on: Tinpan kit, or under Instruments from other apps, a drum app installed on this device that works as a plugin. The app picked has its presets and Show its controls right under it in the list, and under the track's sound too. The beats stay as they are, and 808 notes move to a track of their own. Each row plays its usual note in the app; tap the row's name to pick another with Lower, Higher, Choose on pads or Learn from a MIDI pad. On a device without the app the track plays as it last sounded.",
    shown: [S('Tinpan kit', 'core/instruments.ts'), S('Choose on pads', 'ui/song/DrumRowPanel.tsx'), S('Learn from a MIDI pad', 'ui/song/DrumRowPanel.tsx'), S('Instruments from other apps', 'ui/song/VoicePicker.tsx')],
  },
  {
    id: 'drumRow',
    name: 'One drum: loudness, mute, solo, its own track',
    where: "Tracks tab: tap a Drums track (in a wide window, then the Beat tab of the drawer along the bottom), then tap a row's name (Kick, Snare...) for its settings. Touch and hold a hit in the grid for that hit's Loudness and Roll.",
    does: "Balances the drums against each other, which the track's Volume can't do: Loudness turns one drum up or down in every beat, and M and S mute it or play it alone. Move to its own track gives it its own volume, effects and sends, so a snare can have reverb while the kick stays dry. Left or right sits one drum to a side. Use your own file plays a file of the owner's on the row, and Edit sound sets where it starts and ends, its Tune, Attack, Fade out, Brightness and what it's Stopped by, whether it plays in Reverse, and Duller when soft. Add an effect, in the row's settings, puts an effect on that one drum inside its track (no plugins). Add a sound brings in Tambourine, Shaker, Sleigh bells or files of their own, a row each; From a folder plays each file in a folder before it's added. On a Mac or iPad, audio files can also be dragged onto the grid, or onto a row's name to use one on that row. Under the Drums track's Sound, Your kits saves and reuses their sounds. None of this is heard while another app's drums play the track.",
    shown: [S('Loudness', 'ui/song/DrumRowPanel.tsx'), S('Move to its own track', 'ui/song/DrumRowPanel.tsx'), S('Loudness', 'ui/song/HitStrip.tsx'), S('Roll', 'ui/song/HitStrip.tsx'), S('Add a sound', 'ui/song/AddSound.tsx'), S('From Files', 'ui/song/AddSound.tsx'), S('Left or right', 'ui/song/DrumRowSound.tsx'), S('Use your own file', 'ui/song/DrumRowSound.tsx'), S('Edit sound', 'ui/song/DrumRowSound.tsx'), S('Tune', 'ui/song/DrumSampleSheet.tsx'), S('Fade out', 'ui/song/DrumSampleSheet.tsx'), S('Attack', 'ui/song/DrumSampleSheet.tsx'), S('Brightness', 'ui/song/DrumSampleSheet.tsx'), S('Reverse', 'ui/song/DrumSampleSheet.tsx'), S('Duller when soft', 'ui/song/DrumSampleSheet.tsx'), S('Add an effect', 'ui/song/DrumRowEffects.tsx'), S('From a folder', 'ui/song/AddSound.tsx'), S('Stopped by', 'ui/song/DrumSampleSheet.tsx'), S('Your kits', 'ui/song/DrumKitList.tsx')],
  },
  {
    id: 'copyEffects',
    name: 'Copy effects from',
    where: `${EFFECTS}: Copy effects from..., then pick the track and which of its effects to copy.`,
    does: "Copies effects with their settings from another track in the song, such as the same reverb on two guitars. Undo takes it back.",
    shown: [S('Copy effects from', 'ui/song/CopyEffects.tsx')],
  },
  {
    id: 'mixVersions',
    name: 'Mix versions',
    where: `${MIX_ROW('Mix versions')}: Save this mix as a version, then Switch between them.`,
    does: 'Keeps the mix under a name so a change can be tried and compared with how it was, or undone by switching back.',
    shown: [S('Mix versions', 'ui/song/MixerButtons.tsx'), S('Save this mix as a version', 'ui/song/MixVersions.tsx')],
  },
  {
    id: 'mixCheck',
    name: 'Check the mix',
    where: `${MIX_ROW('Check the mix')}, then Check the mix (stop playback first).`,
    does: 'Listens to the mix and each track and points out six things: Tracks crowding each other, Ringing, Mono, Clipping, Left and right, and Loudness, most with a button that makes the fix right there in the panel (a cut, Glue, narrower width or a pan slider), with Undo and a button to open the track or Whole mix.',
    shown: [S('Check the mix', 'ui/song/MixerButtons.tsx')],
  },
  {
    id: 'compare',
    name: 'Compare',
    where: `${MIX_ROW('Compare')}, then add a reference: Add a reference from your music library, or Add a reference from Apple Music (with Apple Music on in Settings). The A/B button that switches between your mix and the reference is in the bar at the bottom (a roomy window has it in the top toolbar).`,
    does: "Plays a finished song you like beside your mix, at the same loudness (Same loudness), and shows how the two differ pitch by pitch.",
    shown: [S('Compare', 'ui/song/MixerButtons.tsx'), S('Same loudness', 'ui/song/ComparePanel.tsx'), S('A/B', 'ui/song/ComparePanel.tsx'), S('Add a reference from your music library', 'ui/song/ComparePanel.tsx'), S('Add a reference from Apple Music', 'ui/song/ComparePanel.tsx')],
  },
  {
    id: 'matchEq',
    name: 'Match the EQ',
    where: `${MIX_ROW('Compare')} and add a reference. Under Match at the bottom, pick how close to go, then tap Match the EQ.`,
    does: "Adds a gentle EQ to the whole mix that moves its balance toward the reference's, from the same differences the Compare panel lists. It nudges rather than copies, and Undo takes it back.",
    shown: [S('Match the EQ', 'ui/song/CompareMatch.tsx'), S('Match', 'ui/song/CompareMatch.tsx')],
  },
  {
    id: 'hearRaw',
    name: 'Hear raw',
    where: `${MIX_ROW('Hear raw')} to switch it on, and again to switch it off. It's only for listening and isn't saved or shared.`,
    does: "Plays the song with all its processing off: every track's effects, plugins, sends, ducking, Clean up and pitch correction, and the song reverb, song echo and whole mix. Volume, left and right, mute, solo, groups and the clips stay, so what is left is the balance. Switching it on and off is the quickest way to hear what the effects are doing.",
    shown: [S('Hear raw', 'ui/song/MixerButtons.tsx')],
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
    where: "On the Tracks tab, tap a clip and drag the dots at its top corners. Fades in its panel has the shapes, a picture for each, and Exact times there has each fade's length.",
    does: 'Brings a clip in or out gradually instead of starting or stopping it at once. Each fade has a shape: Round comes up early, and keeps the level even where one clip fades into another; Straight comes up evenly; Steep stays quiet and comes up at the end; S-curve eases at both ends. A fade out goes down the same way in reverse.',
    shown: [S('Fades', 'ui/song/ClipFades.tsx'), S('Fade in', 'ui/song/ClipFades.tsx'), S('Fade out', 'ui/song/ClipFades.tsx'), S('Exact times', 'ui/song/ExactTimes.tsx'), ...FADE_SHAPES.map((s) => S(s.name, 'core/fadeShape.ts'))],
  },
  {
    id: 'tighten',
    name: 'Tighten to the beat',
    where: "On the Tracks tab, tap a clip: Tighten to the beat in its panel. Needs the song's tempo.",
    does: "Moves the notes of a clip, a whole track or several tracks toward the beat, by a Strength you set. Several tracks finds the notes in the clip that's open, then cuts the other tracks you check at the same moments and moves them by the same amount, so two microphones on one instrument, or parts recorded together, stay lined up. A group's other tracks start out checked.",
    shown: [S('Tighten to the beat', 'ui/song/Tighten.tsx'), S('Several tracks', 'ui/song/Tighten.tsx')],
  },
  {
    id: 'stretch',
    name: 'Stretch',
    where: "On the Tracks tab, tap a clip: turn on Stretch in its panel, then drag one of the clip's edges, or pick a length under Make it exactly.",
    does: `Plays a clip slower or faster at the same pitch, from ${speedLabel(FIT_SPEED_MIN)} to ${speedLabel(FIT_SPEED_MAX)} of the speed it was recorded at, so a phrase or a loop fits the bars. The recording is kept, and stretching again starts from it. Back to the recorded speed undoes it. For a clip whose own tempo or key is off, Make a fitted version works from its tempo instead.`,
    shown: [S('Stretch', 'ui/song/ClipPanel.tsx'), S('Make it exactly', 'ui/song/ClipStretch.tsx'), S('Back to the recorded speed', 'ui/song/ClipStretch.tsx'), S('Make a fitted version', 'ui/song/FitClip.tsx')],
  },
  {
    id: 'cleanUp',
    name: 'Clean up',
    where: `${SECTION('Fix the recording')}.`,
    does: 'Takes hiss and hum out of a recording. Hear it plays Before and After.',
    shown: [S('Clean up', 'ui/song/CleanUp.tsx')],
  },
  {
    id: 'realRoom',
    name: 'Real room',
    where: `${EFFECTS}: Real room's card comes first, and is last under Add an effect if it isn't there. Tap its name, put the phone where the track should be heard, pick Times through and tap Record the room.`,
    does: `Plays the track out loud in an actual place (a stairwell, a bathroom, a glass jar) and records what comes back, lined up with it. Amount blends the track and the room. Each time through plays the last recording back into the room, up to ${MOST_TIMES} times, so the room takes over more; Times through on the card moves between them while the song plays. Every room is kept under Rooms recorded for this track. It always comes before the other effects, and doesn't change the recordings.`,
    shown: [S('Real room', 'core/realRoom.ts'), S('Amount', 'core/realRoom.ts'), S('Times through', 'core/realRoom.ts'), S('Record the room', 'ui/song/RealRoomCard.tsx'), S('Rooms recorded for this track', 'ui/song/RealRoomCard.tsx')],
  },
  {
    id: 'pitchCorrection',
    name: 'Pitch correction',
    where: `${SECTION('Fix the recording')}.`,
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

const FAST = nativeEffects({ ...DEFAULT_EFFECTS, compression: { ...DEFAULT_EFFECTS.compression, on: true, attack: 'fast', release: 'short' } }, null, 4, 0);
const SLOW = nativeEffects({ ...DEFAULT_EFFECTS, compression: { ...DEFAULT_EFFECTS.compression, on: true, attack: 'slow', release: 'long' } }, null, 4, 0);
const MEDIUM = nativeEffects({ ...DEFAULT_EFFECTS, compression: { ...DEFAULT_EFFECTS.compression, on: true } }, null, 4, 0);
const GLUE_MIDDLE = nativeWholeMix({ wholeMix: { ...DEFAULT_WHOLE_MIX, glue: { on: true, amount: DEFAULT_WHOLE_MIX.glue.amount } } }, 'mix');

/**
 * Compression lifts the track back up after it turns the loud moments down (make-up gain), by an amount
 * that grows with Amount (`nativeEffects` `compGain`). Said here so nobody has to guess at it.
 */
export const MAKE_UP = `After it turns the loud moments down, Compression turns the whole track back up (make-up gain), by default about as much as it took off: ${dB(compressionMakeup({ amount: 0 }))} at Amount 0%, ${dB(compressionMakeup({ amount: 0.5 }))} at 50% and ${dB(compressionMakeup({ amount: 1 }))} at 100%. "Turn it back up", under More controls, shows it and can be set by hand from 0 to +${MAKEUP_MOST} dB until Amount is moved again. The lift is fixed, so it does not follow how much was actually turned down: a recording that was already near full volume, or a track with little to turn down, can come out louder than it went in and clip. If a track gets louder or clips when Compression is switched on, turn "Turn it back up" down, or the track's Volume. Turning down, in the same panel, shows how many dB it takes off while the song plays. The track's Volume comes after the effects, so it does not change how hard the compressor works; a clip's own volume does.`;

const VALUES: Record<string, string> = {
  volume: `Silent at the bottom, then from ${dB(LEAST_VOLUME_DB)} up to ${dB(MOST_VOLUME_DB)}. Starts at 0 dB, as recorded. A Volume line goes from silent at its bottom to ${dB(MOST_VOLUME_DB)}, so a fade drawn to the bottom ends in silence.`,
  pan: 'From 100% left to 100% right. Starts at Center.',
  eq: `Boost or cut up to ${EQ_RANGE} dB either way, starting flat. Pitch from ${EQ_LOWEST} Hz to ${kHz(EQ_HIGHEST)}. A bell's Width is ${EQ_NARROWEST} to ${EQ_WIDEST} octaves. Up to ${EQ_MOST_BANDS} bands, each with a dot on its chip that turns it off and on without losing its settings. The EQ starts with a Bass shelf at 200 Hz, a bell at 1 kHz and a Treble shelf at 5 kHz.`,
  lowCut: `Cuts below ${LOW_CUT_AT} Hz. Starts off.`,
  compression: `Amount from 0% to 100%, starting at ${pct(DEFAULT_EFFECTS.compression.amount)}. Starts turning down at ${dB(compressionThreshold({ amount: 0 }))} at 0%, ${dB(compressionThreshold({ amount: 0.5 }))} at 50% and ${dB(compressionThreshold({ amount: 1 }))} at 100%, or by hand from ${dB(COMPRESSION_LOWEST)} to ${dB(COMPRESSION_HIGHEST)}. Attack: Fast ${ms(FAST.compAttack)}, Medium ${ms(MEDIUM.compAttack)}, Slow ${ms(SLOW.compAttack)}. Release: Short ${ms(FAST.compRelease)}, Medium ${ms(MEDIUM.compRelease)}, Long ${ms(SLOW.compRelease)}. Attack and Release start at Medium. ${MAKE_UP}`,
  deEsser: `Amount from 0% to 100%, starting at ${pct(DEFAULT_EFFECTS.deEsser.amount)}. Sounds at ${DE_ESS_AT.map(kHz).join(', ')}, starting at ${kHz(DEFAULT_EFFECTS.deEsser.at)}.`,
  drumRow: `A row's Loudness goes from ${dB(LEAST_ROW_DB)} to +${MOST_ROW_DB} dB, starting at 0 dB. Left or right goes from 100% left to 100% right, starting at Center. On your own file, Tune goes ${MOST_TUNE} half steps either way Attack up to ${MOST_ATTACK} second, Fade out up to ${MOST_FADE} seconds and Brightness from ${LEAST_CUTOFF} Hz to as recorded, and the file can be ${MAX_SAMPLE_SECONDS} seconds at most. A hit's goes from ${SOFTEST} to ${HARDEST}: a plain hit is ${HIT_VELOCITY[1]} and a louder one ${HIT_VELOCITY[2]}. On another app's drums both are how hard the note is played.`,
  gate: `Silent below: from ${dB(GATE_LOWEST)} to ${dB(GATE_HIGHEST)}, starting at ${dB(DEFAULT_EFFECTS.gate.below)}. Set it just above the noise you want gone, and below the quietest part you want kept. It opens in ${ms(GATE_ATTACK)} and closes over ${ms(GATE_RELEASE)}, whatever Compression's Attack and Release are.`,
  saturation: `Amount from 0% to 100%, starting at ${pct(SATURATION_START)}.`,
  autoWah: `Moves between ${LOWEST} Hz and ${HIGHEST} Hz. Sensitivity, Resonance and Amount from 0% to 100%, starting at ${pct(DEFAULT_EFFECTS.autoWah.sensitivity)}, ${pct(DEFAULT_EFFECTS.autoWah.resonance)} and ${pct(DEFAULT_EFFECTS.autoWah.amount)}, as ${WAH_DIRECTION_LABEL[DEFAULT_EFFECTS.autoWah.direction]}.`,
  transientShaper: `Attack and Sustain each from ${shapeLabel(-1)} to ${shapeLabel(1)}, starting at ${shapeLabel(DEFAULT_EFFECTS.transientShaper.attack)} and ${shapeLabel(DEFAULT_EFFECTS.transientShaper.sustain)}. Up to ${MAX_GAIN_DB} dB either way.`,
  bitcrusher: `Crush from ${bitDepth(0)} bits down to ${bitDepth(1)}, starting at ${bitDepth(DEFAULT_EFFECTS.bitcrusher.crush)}. Sample rate from as recorded down to 1/${holdSamples(1)}, starting at 1/${holdSamples(DEFAULT_EFFECTS.bitcrusher.rate)}. Amount from 0% to 100%, starting at ${pct(DEFAULT_EFFECTS.bitcrusher.amount)}.`,
  amp: `Drive, Bass, Mid, Treble and Volume from 0% to 100%, each starting at ${pct(AMP_START.drive)}, as ${AMP_KIND_LABEL[AMP_START.kind]}. Bass, Mid and Treble change nothing at 50% and go ${TONE_MOST} dB either way. Volume is as set at 50%, up to ${dB(VOLUME_MOST)} louder at 100% and silent at 0%.`,
  distortion: `Amount from 0% to 100%, starting at ${pct(DEFAULT_EFFECTS.distortion.amount)}, as ${DISTORTION_LABEL[DEFAULT_EFFECTS.distortion.kind]}.`,
  filter: `Brightness from ${frequencyLabel(FILTER_LOWEST)} to ${frequencyLabel(FILTER_HIGHEST)}, starting at ${frequencyLabel(filterFrequency(DEFAULT_EFFECTS.filter.brightness))}. Resonance from 0% to 100%, starting at ${pct(DEFAULT_EFFECTS.filter.resonance)}. Sweep: ${SWEEP_BARS.map((b) => (b === 0 ? 'Off' : b === 1 ? '1 bar' : `${b} bars`)).join(', ')}, starting Off.`,
  width: `From Mono (0%) to ${pct(WIDTH_MOST)}, with 100% as recorded. Starts at ${pct(WIDTH_START)}.`,
  reverb: `Amount from 0% to 100%, starting at ${pct(DEFAULT_EFFECTS.reverb.amount)}. Length from ${REVERB_SHORTEST} s to ${REVERB_LONGEST} s; each kind starts at ${REVERB_KINDS.map((k) => `${REVERB_LABEL[k]} ${REVERB_START[k].length} s`).join(', ')}. Wait before it starts from 0 to ${ms(REVERB_MOST_WAIT)}, starting at ${ms(reverbSpaceOf('room').wait)}. Tone is Darker, Natural or Brighter. A track's own reverb starts as a Room.`,
  echo: `Amount from 0% to 100%, starting at ${pct(DEFAULT_EFFECTS.echo.amount)}. Repeats from 0% to 100%, starting at ${pct(DEFAULT_EFFECTS.echo.repeats)}. Time between echoes is a note length at the song's tempo: an eighth, a dotted eighth, a quarter or a half, starting at a dotted eighth.`,
  songReverb: `Starts as a Hall. Each track's share goes from 0% to 100% and starts Off. Length ${REVERB_SHORTEST} s to ${REVERB_LONGEST} s, a Hall starting at ${REVERB_START.hall.length} s.`,
  songEcho: `Each track's share goes from 0% to 100% and starts Off. Repeats start at ${pct(DEFAULT_SONG_ECHO.repeats)}, at a dotted eighth.`,
  glue: `Amount from 0% to 100%, starting at ${pct(DEFAULT_WHOLE_MIX.glue.amount)}. At 50% it turns down from ${dB(GLUE_MIDDLE.glueThreshold)}, slowly (${ms(GLUE_MIDDLE.glueAttack)} attack, ${ms(GLUE_MIDDLE.glueRelease)} release), and lifts the mix back up by ${dB(GLUE_MIDDLE.glueGain)} so turning it on does not make the song quieter.`,
  duck: `By from ${DUCK_LEAST} dB to ${DUCK_MOST} dB. On each hit, Back up in is ${DUCK_BACK_BEATS.join(', ')} beats, starting at ${DEFAULT_DUCK_BACK}, and Hits starts at ${DRUM_SOUND_LABEL[DEFAULT_DUCK_SOUND]}.`,
  clipVolume: `From ${dB(LEAST_VOLUME_DB)} to ${dB(MOST_VOLUME_DB)}, in tenths of a dB, starting at 0 dB, as recorded. It comes before the track's effects.`,
  realRoom: `Amount from 0% to 100%, starting at ${pct(START_AMOUNT)}. Recording takes as long as everything the track plays, with ${ROOM_RING} seconds after each part for the room to ring, once for each time through. The microphone hears everything else in the room too, and a phone's speaker has little bass.`,
  soundRow: `Starting sounds: ${STARTING_SOUNDS.map((x) => SOUND_NAME[x]).join(', ')}.`,
  keysSound: `Tinpan's sounds: ${SYNTH_VOICES.map((v) => SYNTH_VOICE_LABEL[v]).join(', ')}. Find instruments lists ${findPluginsOf('instrument').map((p) => `${p.name} by ${p.maker} (${p.does})`).join('; ')}.`,
  findPlugins: `${FIND_EFFECT_KINDS.map((k) => `${k.title}: ${FIND_PLUGINS.filter((p) => p.kind === k.kind).map((p) => `${p.name} by ${p.maker} (${p.does})`).join('; ')}`).join('. ')}.`,
  matchEq: `${MATCH_AMOUNTS.map((a) => MATCH_AMOUNT_LABEL[a]).join(', ')}. Adds up to ${MATCH_MOST_BANDS} bands to the whole mix's EQ, each held to ${MATCH_MOST_DB} dB.`,
  share: `Streaming brings the mix to ${LOUDNESS_TARGET.streaming} LUFS and Loud to ${LOUDNESS_TARGET.loud} LUFS (LUFS is the loudness measure over the whole song; a higher number is louder). Both are held at ${CEILING_DB} dB or lower at the loudest moment. As mixed keeps the level and only turns it down as far as keeps its loudest moment at ${CEILING_DB} dB.`,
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
  const goals = GOALS.map((g) => ({ g, n: goalScore(g, ask) }))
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
