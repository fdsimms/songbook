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

export interface GuideControl {
  id: string;
  /** What the control is called on screen. */
  name: string;
  /** How to get to it from a song's screen. */
  where: string;
  /** What it does to the sound, in plain words. */
  does: string;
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
const MORE = `${EVERYTHING}, and open More effects under Shape the sound`;
const ADVANCED = `${EVERYTHING}, under Advanced`;
const MIX_ROW = (name: string) => `On the Tracks tab, tap ${name} in the rows under the tracks`;

const S = (text: string, file: string) => ({ text, file });

export const CONTROLS: readonly GuideControl[] = [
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
    where: `${EVERYTHING}, under Shape the sound. Pick a band (Bass, Treble or a pitch), or Add a band, then set its Pitch and Boost or cut.`,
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
    where: `${EVERYTHING}, under Shape the sound. Starts turning down at, Turn it back up, Attack and Release are under More controls.`,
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
    where: `${MORE}.`,
    does: 'Turns down sharp "s" and "t" sounds only when they happen. Sounds at says where it listens; around 6 kHz suits most voices.',
    shown: [S('De-esser', 'ui/song/Effects.tsx'), S('Sounds at', 'ui/song/Effects.tsx')],
  },
  {
    id: 'gate',
    name: 'Gate',
    where: `${MORE}.`,
    does: 'Silences the track while it is quieter than a level you set ("Quieter than this goes silent"), so noise and bleed between phrases or hits go away.',
    shown: [S('Gate', 'ui/song/Effects.tsx'), S('Quieter than this goes silent', 'ui/song/Effects.tsx')],
  },
  {
    id: 'saturation',
    name: 'Saturation',
    where: `${MORE}. The whole mix has one too, in Whole mix.`,
    does: 'Rounds off the loudest moments and adds warmth and thickness, like tape or a warm amp. A little goes a long way.',
    shown: [S('Saturation', 'ui/song/Effects.tsx')],
  },
  {
    id: 'distortion',
    name: 'Distortion',
    where: `${MORE}. Kinds: Fuzz, Lo-fi, Radio, Robot.`,
    does: 'Changes the character of a sound on purpose: gritty, small and old, or like a telephone or radio.',
    shown: [S('Distortion', 'ui/song/Effects.tsx')],
  },
  {
    id: 'chorus',
    name: 'Chorus',
    where: `${MORE}.`,
    does: 'Mixes in slightly detuned copies that drift around the sound, once every Speed (a beat to two bars, in time with the song). Thickens clean guitar, keys and backing vocals.',
    shown: [S('Chorus', 'ui/song/Modulation.tsx'), S('Speed', 'ui/song/Modulation.tsx')],
  },
  {
    id: 'doubler',
    name: 'Doubler',
    where: `${MORE}.`,
    does: 'Makes a part sound sung or played twice. The second take sits In the middle or Spread left and right, which also makes it wider.',
    shown: [S('Doubler', 'ui/song/Modulation.tsx'), S('The second take', 'ui/song/Modulation.tsx')],
  },
  {
    id: 'tremolo',
    name: 'Tremolo',
    where: `${MORE}.`,
    does: 'Turns the track down and up again in time with the song, at a Speed from a sixteenth to a half note. Shape is Smooth, like an old amp, or Choppy, cutting in and out.',
    shown: [S('Tremolo', 'ui/song/Modulation.tsx'), S('Shape', 'ui/song/Modulation.tsx')],
  },
  {
    id: 'phaser',
    name: 'Phaser',
    where: `${MORE}.`,
    does: 'Sweeps a hollow, swirling notch up and down through the sound over one to eight bars.',
    shown: [S('Phaser', 'ui/song/Modulation.tsx')],
  },
  {
    id: 'filter',
    name: 'Filter',
    where: `${MORE}.`,
    does: 'Darkens the track by taking off the high end above Brightness. Resonance makes it ring at that point, and Sweep moves it down and back over a few bars.',
    shown: [S('Filter', 'ui/song/Effects.tsx'), S('Brightness', 'ui/song/Effects.tsx'), S('Resonance', 'ui/song/Effects.tsx'), S('Sweep', 'ui/song/Effects.tsx')],
  },
  {
    id: 'width',
    name: 'Stereo width',
    where: `${MORE}. The whole mix has one too, in Whole mix.`,
    does: 'Makes a stereo recording wider or narrower, down to mono. It does nothing to a mono recording; for that, use Left and right.',
    shown: [S('Stereo width', 'ui/song/Effects.tsx'), S('Width', 'ui/song/Effects.tsx')],
  },
  {
    id: 'reverb',
    name: 'Reverb',
    where: `${EVERYTHING}, under Shape the sound.`,
    does: "The track's own space: Room, Hall, Plate or Cathedral, with Amount, Length, Wait before it starts and Tone. For several tracks in one space, the Song reverb is usually better.",
    shown: [S('Reverb', 'ui/song/Effects.tsx'), S('Wait before it starts', 'ui/song/Effects.tsx'), S('Length', 'ui/song/Effects.tsx'), S('Tone', 'ui/song/Effects.tsx')],
  },
  {
    id: 'echo',
    name: 'Echo',
    where: `${EVERYTHING}, under Shape the sound.`,
    does: 'Repeats of the track in time with the song: Time between echoes, Repeats and Amount.',
    shown: [S('Echo', 'ui/song/Effects.tsx'), S('Time between echoes', 'ui/song/Effects.tsx'), S('Repeats', 'ui/song/Effects.tsx')],
  },
  {
    id: 'songReverb',
    name: 'Song reverb',
    where: `${MIX_ROW('Song reverb')}. How much of each track goes to it is set there under How much of each track, or in each track's panel (Room in Simple, Reverb send in Everything).`,
    does: 'One reverb that every track can send some of itself to, so they sound like they were played in the same room.',
    shown: [S('Song reverb', 'ui/song/SongReverbPanel.tsx'), S('How much of each track', 'ui/song/SongReverbPanel.tsx'), S('Room', 'ui/song/OverTheSong.tsx'), S('Reverb send', 'core/lines.ts')],
  },
  {
    id: 'songEcho',
    name: 'Song echo',
    where: `${MIX_ROW('Song echo')}. Each track's share is set there, or with Echo send in the track's panel under Everything.`,
    does: 'One echo every track can send to, in time with the song.',
    shown: [S('Song echo', 'ui/song/SongEchoPanel.tsx'), S('Echo send', 'core/lines.ts')],
  },
  {
    id: 'lines',
    name: 'Change over the song',
    where: `${ADVANCED}. Pick what changes (Volume, Left and right, a send or an effect's amount), turn on its switch, then tap the track's lane on the timeline to add points.`,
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
    where: `${ADVANCED}: pick New group, or a group's name to put the track in it. Tap the group's own name on the Tracks tab for its panel.`,
    does: "Several tracks played through one volume and one set of effects, so backing vocals or a drum kit can be turned up, compressed or sent to reverb together.",
    shown: [S('New group', 'ui/song/Groups.tsx')],
  },
  {
    id: 'duck',
    name: 'Turn down under another track',
    where: `${ADVANCED}. Pick the track it goes Under, and By how much.`,
    does: 'Turns this track down only while another one sounds: a guitar that steps back each time the vocal comes in.',
    shown: [S('Turn down under another track', 'ui/song/Duck.tsx')],
  },
  {
    id: 'order',
    name: 'Order of effects',
    where: `${ADVANCED}. Shown once two or more effects are on.`,
    does: 'The order the effects play in: each hears what the one above it made. Saturation before reverb sounds different from after it.',
    shown: [S('Order of effects', 'ui/song/TrackPanel.tsx')],
  },
  {
    id: 'plugins',
    name: 'Plugins',
    where: `${MORE}: Add a plugin.`,
    does: 'Effects from other apps installed on the device, such as an amp or a different reverb.',
    shown: [S('Add a plugin', 'ui/song/Plugins.tsx')],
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
    where: "On the Tracks tab, tap a clip: Volume in its panel. To change one line, split at the playhead first.",
    does: 'Turns one clip up or down before the track\'s effects: a phrase sung too loud, or a quiet word.',
    shown: [S('Volume', 'ui/song/ClipVolume.tsx')],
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
    where: `${TRACK} (in Simple, or under Fix the recording in Everything).`,
    does: 'Takes hiss and hum out of a recording. Hear it plays Before and After.',
    shown: [S('Clean up', 'ui/song/CleanUp.tsx')],
  },
  {
    id: 'pitchCorrection',
    name: 'Pitch correction',
    where: `${EVERYTHING}, under Fix the recording.`,
    does: 'Pulls sung notes toward the notes of a key. Natural or Light keeps it unnoticed; Robot is the obvious effect.',
    shown: [S('Pitch correction', 'ui/song/PitchCorrection.tsx')],
  },
  {
    id: 'share',
    name: 'Share mix',
    where: 'On the Tracks tab, tap Share, pick The mix, then a Loudness (As mixed, Streaming or Loud).',
    does: 'Puts every track into one file. Streaming and Loud bring it to a set loudness, with a limiter so it does not go over.',
    shown: [S('Share mix', 'ui/song/SharePanel.tsx'), S('Streaming', 'ui/song/SharePanel.tsx')],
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
      { control: 'lines', how: 'Draw Volume up a couple of dB for the chorus on a few tracks, or more Reverb send on the last line.' },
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

const brief = (c: GuideControl) => ({ name: c.name, where: c.where, does: c.does });

/**
 * What `mixing_guide` returns: for an ask, the goals that fit it with each control to try spelled out,
 * and any control named outright; with nothing asked, or nothing found, the list to pick from.
 */
export function lookUp(ask: string | undefined) {
  const index = { goals: GOALS.map((g) => g.goal), controls: CONTROLS.map((c) => c.name) };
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
  if (goals.length === 0 && named.length === 0) return { found: 'Nothing matched. Ask again in other words, or pick one of these.', ...index };
  return { goals, ...(named.length > 0 ? { controls: named } : {}) };
}
