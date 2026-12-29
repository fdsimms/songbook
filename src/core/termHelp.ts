import type { MixCheckKind } from './mixCheck';

/**
 * What each audio term on screen means, in one place so the wording can be tested for the copy rules
 * (tests/core/termHelp.test.ts). Each is two or three plain sentences: what it does, what it sounds
 * like, and when to reach for it. A screen marks a term with an explanation by passing its id to
 * `TermHelp` (src/ui/TermHelp.tsx); the text itself is never written out in a screen.
 */

export type TermId =
  | 'reverb'
  | 'echo'
  | 'eq'
  | 'compression'
  | 'deEsser'
  | 'gate'
  | 'saturation'
  | 'amp'
  | 'distortion'
  | 'bitcrusher'
  | 'transientShaper'
  | 'autoWah'
  | 'filter'
  | 'width'
  | 'chorus'
  | 'doubler'
  | 'tremolo'
  | 'phaser'
  | 'reverbSend'
  | 'echoSend'
  | 'songReverb'
  | 'songEcho'
  | 'wholeMix'
  | 'drums'
  | 'bass808'
  | 'glue'
  | 'hearInMono'
  | 'matchLoudness'
  | 'cleanUp'
  | 'realRoom'
  | 'pitchCorrection'
  | 'showNotes'
  | 'showTab'
  | 'loudness'
  | 'loudestPeak'
  | 'limiter'
  | 'checkCrowding'
  | 'checkRinging'
  | 'checkMono'
  | 'checkClipping'
  | 'checkBalance'
  | 'checkLoudness';

export interface TermExplanation {
  /** The term as the screen shows it, for the explanation's accessibility label. */
  name: string;
  text: string;
}

export const TERM_HELP: Record<TermId, TermExplanation> = {
  reverb: {
    name: 'Reverb',
    text: 'Puts the track in a room or a hall. It sounds farther away, with a tail that rings out after each sound. Picking a kind sets Length and Tone to suit it, and a short wait before it starts keeps words clear. Use a short, quiet one to blend a voice into the band.',
  },
  echo: {
    name: 'Echo',
    text: 'Repeats the sound after a short wait, each repeat quieter than the last. It sounds like calling across a canyon. Use it on the last word of a line or on a lead part, and set the wait to the tempo so the repeats land on the beat.',
  },
  eq: {
    name: 'EQ',
    text: 'Turns the low, middle and high parts of a sound up or down. Turning down the lows makes a track thinner and clearer, and turning up the highs makes it brighter. Use it to make room for another track or to take out a sound you dislike.',
  },
  compression: {
    name: 'Compression',
    text: 'Turns the loud parts down so the track is more even. It sounds steadier and closer, and too much of it sounds squashed. Use it on a voice or a strummed guitar that jumps between loud and quiet.',
  },
  deEsser: {
    name: 'De-esser',
    text: 'Turns down sharp "s" and "t" sounds in a voice, and only while they happen. It sounds like a smoother, less hissy voice. Use it when the "s" sounds hurt to hear, and raise Amount until they stop jumping out.',
  },
  gate: {
    name: 'Gate',
    text: 'Silences the track whenever it is quieter than the level you set. It sounds like the room noise and hum stop between phrases. Use it to hide background noise on a recording, and set it low so the ends of notes are not cut off.',
  },
  saturation: {
    name: 'Saturation',
    text: 'Adds a gentle warm edge, the way a tape recorder or a tube amp does. It sounds fuller without getting harsh, and the level stays the same, so more Amount changes the tone, not the volume. A little is usually enough, on a track or the whole mix.',
  },
  amp: {
    name: 'Amp',
    text: 'A guitar amp and its speaker, for a guitar plugged straight into an interface. Clean stays clear, Crunch distorts when you play hard, and Lead is heavily distorted. Drive adds distortion without making the guitar louder. Bass, Mid and Treble change nothing at 50%.',
  },
  autoWah: {
    name: 'Auto-wah',
    text: 'A wah pedal that moves by itself: the harder a note is played, the further it moves. Sensitivity sets how far your playing moves it, and Resonance how sharp it rings. Opens up brightens the louder notes and Closes down darkens them. It suits funky guitar, bass and keys.',
  },
  transientShaper: {
    name: 'Transient shaper',
    text: 'Shapes the start and the tail of each note. Attack turns up or down the first hit of a note, such as a pick or a drumstick. Sustain turns up or down what rings after it. It works the same however loud the part is played, so it suits strummed guitar and drums.',
  },
  bitcrusher: {
    name: 'Bitcrusher',
    text: 'Makes the sound grainy and digital, like an old sampler or video game. Crush rounds the sound to fewer steps, which adds fizz. Sample rate reads the sound less often, which adds a thin, metallic edge. Amount blends it with the original.',
  },
  distortion: {
    name: 'Distortion',
    text: 'Breaks the sound up on purpose. Pick a kind, then a sound in it: Drums, Broken (a speaker that is blown or tiny), Lo-fi (crunchy and grainy), Fuzz (thick and buzzing), Echo (distortion with repeats) or Voice (Radio is thin and crackly, Robot is metallic). Use it as a special effect on one part, not on everything.',
  },
  filter: {
    name: 'Filter',
    text: 'Cuts the high end, like the knob on a synth. It sounds muffled, as if the track were behind a door, and Resonance adds a whistling edge at the cutoff. Sweep moves the cutoff down and back in time with the song. Use it to push a part into the background.',
  },
  width: {
    name: 'Stereo width',
    text: 'Spreads the left and right sides of a sound apart, or draws them together. Wider feels bigger and narrower feels closer to the middle. Go gently: much past 130% gets thin in mono, so check it with Hear in mono. A recording from one microphone has no left and right, so on a track only its reverb and echo change.',
  },
  chorus: {
    name: 'Chorus',
    text: 'Mixes in copies of the sound that are slightly out of tune and drift around it. It sounds thicker and shimmery, like a twelve-string guitar. Use it on clean guitar, keys or backing vocals, and keep it low on a lead voice.',
  },
  doubler: {
    name: 'Doubler',
    text: 'Mixes in copies a few milliseconds late that wander a little, the way a second take never lines up exactly. It sounds like the part was sung or played twice. Recording the part twice sounds more real, and this is the quick way.',
  },
  tremolo: {
    name: 'Tremolo',
    text: 'Turns the track down and up again over and over, in time with the song. Smooth sounds like the pulse on an old guitar amp, and Choppy cuts the sound in and out. Use it on a held chord or a pad to give it movement.',
  },
  phaser: {
    name: 'Phaser',
    text: 'Sweeps a set of notches up and down through the sound, slowly, in time with the song. It sounds swirling and a little hollow, like a jet passing. Use it on keys, a guitar part or a drum loop for a section that should feel different.',
  },
  reverbSend: {
    name: 'Song reverb send',
    text: 'Sets how much of this track goes to Song reverb, the one room all the tracks share. A higher setting sounds farther away, and 0 leaves the track dry. Use it to put several tracks in the same room instead of giving each its own reverb.',
  },
  echoSend: {
    name: 'Song echo send',
    text: 'Sets how much of this track goes to Song echo, the one echo all the tracks share. A higher setting gives more repeats of this track. Use it to add echo to one part while the rest stays clean, and draw a line over the song to push it up on a single phrase.',
  },
  songReverb: {
    name: 'Song reverb',
    text: 'One room that every track can send some of its sound to. It sounds like the whole band playing in the same space. Set the room here, then use each track\'s Song reverb send to choose how much goes in. A track\'s own Reverb still works too.',
  },
  drums: {
    name: 'Drums',
    text: 'Tap squares to build a beat: once for a loud hit, twice for a soft one, three times to clear, or touch and hold a hit to set its loudness or roll it. Tap a sound\'s name to hear it and open its settings. Each part of the song has its own beat. In the strip, tap a bar to open it; an outlined bar plays the fill.',
  },
  bass808: {
    name: '808',
    text: 'A deep bass that plays one note at a time. Tap a square for a note, tap it again to slide it into the next one, and once more to clear it. Drive adds higher tones, so it can be heard on a small speaker. Slide is how long a slide takes.',
  },
  songEcho: {
    name: 'Song echo',
    text: 'One echo that every track can send some of its sound to. It sounds like the same repeats following several parts. Set the echo here, then use each track\'s Song echo send to choose how much goes in. A track\'s own Echo still works too.',
  },
  wholeMix: {
    name: 'Whole mix',
    text: 'Effects that work on all the tracks together, after the song reverb and song echo. They change how the finished song sounds, and Share mix sets its loudness after them. Use it for the last small touches: a gentle EQ, some warmth, and a little glue.',
  },
  glue: {
    name: 'Glue',
    text: 'A gentle compressor on the whole mix. It sounds like the tracks belong together and move as one. It acts slowly, so drums keep their punch. Use it a little at the end, and turn it down if the song starts to sound flat.',
  },
  cleanUp: {
    name: 'Clean up',
    text: 'Takes out hiss and hum from a recording. It sounds quieter between phrases, and too much can make quiet parts sound watery. Everything on the track is cleaned, new recordings too, and made again in the background when you change settings.',
  },
  realRoom: {
    name: 'Real room',
    text: 'Plays this track out loud in a real place and records what comes back. It sounds like the track was played there: a stairwell, a bathroom, a glass jar. It always comes before the other effects, and the recordings on the track stay as they are. Recording a room takes as long as the track does, once for each time through.',
  },
  pitchCorrection: {
    name: 'Pitch correction',
    text: 'Moves notes that are a little off onto the right pitch, so it sounds more in tune. Edit notes changes one note at a time: its pitch, drift or vibrato. Everything on the track is tuned, new recordings too, and made again in the background when you change settings.',
  },
  showNotes: {
    name: 'Show notes on the Tracks tab',
    text: 'Puts a row of notes under the track on the Tracks tab. Tap a note there to edit it, the same as in Edit notes.',
  },
  showTab: {
    name: 'Show tab on the Tracks tab',
    text: 'Puts a row of guitar tab under the track on the Tracks tab, in time with the other tracks. Tap the row to write or change it in the Tab editor. The tab is for reading and practicing, and it makes no sound in the mix.',
  },
  hearInMono: {
    name: 'Hear in mono',
    text: 'Plays left and right as one, the way a phone speaker or a small radio does. It only changes what you hear, and Share mix stays stereo. Use it to check that nothing goes quiet, disappears or gets thin when the song is not in stereo.',
  },
  matchLoudness: {
    name: 'Match loudness',
    text: 'Plays the song at about the volume streaming services play at, so it is not much quieter than other music on your phone. It only changes what you hear on this device, and Share mix has its own Loudness setting. Turn it off to hear the levels you mixed. The song list always plays this way.',
  },
  loudness: {
    name: 'Loudness',
    text: 'How loud the whole song is on average, in LUFS. A lower number, like -20, is quieter, and -14 is about what streaming services play at. Use it to compare your mix with other songs, not to make it as loud as possible.',
  },
  loudestPeak: {
    name: 'Loudest peak',
    text: 'The loudest single moment in the mix, in dBTP. Streaming services ask for peaks no higher than -1, because a higher peak can distort when the song is turned into a smaller file. If it is above that, turn the mix down or use a lower Loudness setting.',
  },
  limiter: {
    name: 'Limiter',
    text: 'Stops the mix from going past the loudest level allowed, so it does not clip. It only acts on the loudest moments, and it sounds like a little squeezing when it works hard. If it needs a lot, turn the loudest tracks down instead.',
  },
  checkCrowding: {
    name: 'Tracks crowding each other',
    text: 'Looks for tracks that are loud at the same pitches, so they cover each other up. It sounds muddy, and you can hear one part but not the other. The fix cuts that pitch range from one of them.',
  },
  checkRinging: {
    name: 'Ringing',
    text: 'Looks for a track that rings at one pitch, like a room that hums when you sing a certain note. It sounds boomy or whistly on that note. The fix cuts that pitch a little in the track\'s EQ.',
  },
  checkMono: {
    name: 'Mono',
    text: 'Plays the mix as one channel and looks for a track that gets much quieter. This happens when the left and right sides of a sound cancel each other out. It matters because phones and small speakers play in mono.',
  },
  checkClipping: {
    name: 'Clipping',
    text: 'Looks for recordings that were too loud when they were made, so the sound was cut flat at the top. It sounds crackly or harsh at those spots. Turning it down does not undo that, so record the part again a little quieter.',
  },
  checkBalance: {
    name: 'Left and right',
    text: 'Checks that the mix is not louder on one side. A mix that leans to one side sounds lopsided in headphones. The fix is to move one of the loudest tracks toward the middle.',
  },
  checkLoudness: {
    name: 'Loudness',
    text: 'Checks how hard Share mix\'s limiter has to work to reach the loudness you chose. If it works hard, the loudest moments get squeezed and can sound flat. Turning on Glue in Whole mix evens the mix out first.',
  },
};

const CHECK_TERM: Record<MixCheckKind, TermId> = {
  crowding: 'checkCrowding',
  ringing: 'checkRinging',
  mono: 'checkMono',
  clipping: 'checkClipping',
  balance: 'checkBalance',
  loudness: 'checkLoudness',
};

/** The explanation for one of Check the mix's six checks. */
export function checkTerm(kind: MixCheckKind): TermId {
  return CHECK_TERM[kind];
}
