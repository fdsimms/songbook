---
paths:
  - "modules/song-audio/**"
  - "src/state/**"
  - "src/ui/song/**"
  - "src/ui/guitar/**"
  - "src/core/albumMaster.ts"
  - "src/core/autoWah.ts"
  - "src/core/barLoop.ts"
  - "src/core/beatbox.ts"
  - "src/core/bitcrusher.ts"
  - "src/core/blend.ts"
  - "src/core/boost.ts"
  - "src/core/clean*.ts"
  - "src/core/comp*.ts"
  - "src/core/copyEffects.ts"
  - "src/core/countIn.ts"
  - "src/core/deess.ts"
  - "src/core/delay.ts"
  - "src/core/detect.ts"
  - "src/core/drum*.ts"
  - "src/core/duck.ts"
  - "src/core/effect*.ts"
  - "src/core/engineRetry.ts"
  - "src/core/eq.ts"
  - "src/core/fade*.ts"
  - "src/core/fit.ts"
  - "src/core/groups.ts"
  - "src/core/guitar*.ts"
  - "src/core/harmony.ts"
  - "src/core/hearRaw.ts"
  - "src/core/heard.ts"
  - "src/core/installedPlugins.ts"
  - "src/core/instruments.ts"
  - "src/core/keysCapture.ts"
  - "src/core/keysInput.ts"
  - "src/core/keysRecording.ts"
  - "src/core/levels.ts"
  - "src/core/lines.ts"
  - "src/core/listening.ts"
  - "src/core/liveSynth.ts"
  - "src/core/loop*.ts"
  - "src/core/loudness.ts"
  - "src/core/madeClips.ts"
  - "src/core/matchEq.ts"
  - "src/core/meters.ts"
  - "src/core/mix*.ts"
  - "src/core/modulation.ts"
  - "src/core/muteSolo.ts"
  - "src/core/newTrackSound.ts"
  - "src/core/noteSound.ts"
  - "src/core/noteTrack.ts"
  - "src/core/nowPlaying.ts"
  - "src/core/output.ts"
  - "src/core/overMix.ts"
  - "src/core/pcm.ts"
  - "src/core/perform.ts"
  - "src/core/pickedAudio.ts"
  - "src/core/playKeys.ts"
  - "src/core/plugin*.ts"
  - "src/core/punch.ts"
  - "src/core/realRoom.ts"
  - "src/core/recordOver.ts"
  - "src/core/recordingInput.ts"
  - "src/core/recovery.ts"
  - "src/core/reference.ts"
  - "src/core/reverse.ts"
  - "src/core/run.ts"
  - "src/core/saturation.ts"
  - "src/core/savedSounds.ts"
  - "src/core/scrapPlay.ts"
  - "src/core/scrub.ts"
  - "src/core/sectionClip.ts"
  - "src/core/segmentFrames.ts"
  - "src/core/songBeat.ts"
  - "src/core/songEcho.ts"
  - "src/core/songRemoval.ts"
  - "src/core/songReverb.ts"
  - "src/core/sound*.ts"
  - "src/core/speakerTakes.ts"
  - "src/core/spectrum.ts"
  - "src/core/speed.ts"
  - "src/core/starting.ts"
  - "src/core/streamReference.ts"
  - "src/core/stretch*.ts"
  - "src/core/struck.ts"
  - "src/core/sweep.ts"
  - "src/core/synth.ts"
  - "src/core/takeParts.ts"
  - "src/core/tighten*.ts"
  - "src/core/timeline.ts"
  - "src/core/trackLevel.ts"
  - "src/core/transcript.ts"
  - "src/core/transientShaper.ts"
  - "src/core/tune.ts"
  - "src/core/tuner.ts"
  - "src/core/types.ts"
  - "src/core/volume.ts"
  - "src/core/wholeMix.ts"
  - "src/core/width.ts"
---

# The audio engine

Moved out of `CLAUDE.md`, so it loads only with the code it governs (see "Rules that load by path" there). A
comment that cites "CLAUDE.md" for one of these sections means this file.

**The engine plays and records; TypeScript decides everything else.** `SongAudioModule.swift` only schedules what
it's given at sample times and reports when the first recorded sample arrived. Keep it that way: a decision in Swift
is one nothing here can test.

## What's decided where

The timeline:

- **Where a clip plays**: `scheduleOf`. **How loud a track is** (mute and solo): `mixOf`. **What the metronome and
  count-in click**: `clicksFor`. **Where a recording lands**: `placeRecording`. All in src/core/timeline.ts.
- **Looping a section** (src/core/loop.ts): every pass is unrolled into segments and clicks up front
  (`loopSegments`, `loopClicks`). A loop recording is cut into one take per pass by `splitPasses`; the engine's
  `extract` only copies the ranges it's given.
- **Fades**: `withFades` (src/core/loop.ts) cuts each segment into pieces that each carry the level at both ends, on
  the fade's shape (`fadeCurve`, src/core/fadeShape.ts). The engine only ramps between the two, in playback and Share
  mix alike.
- **The fade a compressed track starts or ends with** is the exception: it's played after the track's effects, as part
  of its volume line (`placedFades`, src/core/fades.ts), because a compressor turns up a fade made before it.
- **A clip's own volume**: `clipGain` (src/core/timeline.ts). The engine only plays the clip through a gain stage (the
  same unit as a track's volume and pan) set to it.
- **Volume lines**: the engine only follows `lineDbAt` (src/core/volume.ts) as the timeline moves, in song time, with a
  track's dips under another already added to it (`trackLines`, src/core/duck.ts). So a mix of a section, or a merge,
  tells it the song time it starts at.
- **Pan, send and effect amount lines**: followed the same way by `lineValueAt` (src/core/lines.ts), in place of the
  track's own setting, and sent already in the effect's own units (`nativeEffectLines`, src/core/effects.ts).
- **Groups**: who plays through which group is `groupOf` (src/core/groups.ts), and how mute and solo pass through one is
  `trackGain` (src/core/volume.ts). The engine only wires a track's chain into its group's (`MixEntry.into`).
- **Speed and key**: `playbackSpeed` (src/core/speed.ts) says what plays slower or shifted (never a recording). The
  engine's time-pitch only applies it, with its position moving at that rate.
- **Tightening to the beat**: the engine only reads the recording's loudness (`peaks`). Where the notes start, the cuts,
  the moves and the crossfades are `tightenClip` and `tightenInSong` (src/core/tighten.ts), and `tightenTogether`
  (src/core/tightenTogether.ts) for the tracks that follow one clip. The result is ordinary clips.

Effects and the mix:

- **What an effect's settings mean** (reverb, echo, EQ, compression, gate, distortion, filter and the rest):
  `nativeEffects` (src/core/effects.ts). The engine's `TrackChain` only sets those numbers, on Apple's built-in effects
  and on the app's own units.
- **The app's own units run TypeScript step for step**, so change one, change the other:

  | What | TypeScript | Swift |
  |---|---|---|
  | De-esser | `deEss`, src/core/deess.ts | DeEsser.swift |
  | Stereo width | `widen`, src/core/width.ts | Width.swift |
  | Volume and pan | `TrackLevel`, src/core/trackLevel.ts | TrackLevel.swift |
  | Mixing in Apple's echo, reverb and distortion | `Blend`, src/core/blend.ts | BlendedEffect.swift |
  | Saturation | `saturate`, src/core/saturation.ts | Saturation.swift |
  | Amp | `amplify`, src/core/amp.ts | Amp.swift, its numbers in the order of `AMP_VALUES` |
  | Chorus, doubler, tremolo, phaser | `modulate`, src/core/modulation.ts | Modulation.swift, told the song time by `follow(at:)` |
  | Bitcrusher | `crush`, src/core/bitcrusher.ts | Bitcrusher.swift |
  | Transient shaper | `shapeTransients`, src/core/transientShaper.ts | TransientShaper.swift |
  | Auto-wah | `autoWah`, src/core/autoWah.ts | AutoWah.swift |

- **EQ**: the bands are `nativeEq` and the curve drawn over the spectrum is `eqResponse` (src/core/eq.ts).
- **The spectrum**: the engine only sends a track's or the mix's samples for it (`setSpectrum`). `blockSpectrum` and
  `ringingPitch` (src/core/spectrum.ts) do the rest.
- **Comparing with a reference**: `comparedSound` (src/core/reference.ts), which the engine only plays through `setMix`.
  Its loudness is measured as Share mix's is.
- **The song's reverb and echo**: `nativeSongReverb` (src/core/songReverb.ts) with `nativeSongEcho`
  (src/core/songEcho.ts). **The whole mix's effects**: `nativeWholeMix` (src/core/wholeMix.ts).
- **Effect plugins** (Audio Units from other apps): which are offered, what's loaded (`nativePlugins`) and how far each
  track starts early for the delay they add (`withLatency`) are src/core/plugins.ts. The order they and the effects play
  in is `effectOrderOf` (src/core/effectOrder.ts). The engine only opens them, wires everything in that order, and saves
  and restores the settings each one writes.
- **What a plugin is told of the song's tempo and beat**: `nativeBeat` and `beatPosition` (src/core/songBeat.ts), which
  PluginClock.swift only answers with.
- **Share mix, stems and merging tracks**: the engine only renders with the gain and limiter it's given (`masterPlan`,
  `mergeGain`, src/core/mixdown.ts), and only measures what it renders. The loudness is `integratedLoudness`
  (src/core/loudness.ts).
- **The meters**: the engine only reports each track's and the mix's loudest sample. The bar, its peak mark and "went
  over" are src/core/meters.ts.

Sound the app makes:

- **A synth version, a pad, a Drums track's sound, a tuned take or a cleaned one** is all TypeScript (src/core/synth.ts,
  src/core/drums.ts, src/core/tune.ts, src/core/clean.ts). The engine's `openRead`/`readMore` and
  `openWrite`/`writeMore` (driven by src/state/samples.ts, a piece at a time) only hand a take's samples over, mono or
  its own two channels, and write the new file.
- **A fitted version of a clip**: its rate, pitch and length are `fitPlan` (src/core/fit.ts). The engine only renders
  that through Apple's time-pitch offline and writes the file (Stretch.swift, checked on a Mac by
  `modules/song-audio/check`).
- **A clip stretched by its edge** (src/core/stretch.ts) goes through the same render, always from the recording, into a
  take of its own that isn't listed (`Take.stretched`). Code that lists or counts a take's clips goes through
  src/core/stretchedTakes.ts, or a stretched clip goes missing from it.
- **An instrument from another app** on a Keys or Drums track: which are offered, the MIDI that plays the notes and how
  long it rings are src/core/instruments.ts. The engine only opens it, wires it in where the live synth goes, and plays
  that MIDI through it into a file (Instrument.swift).
- **The live synth** a Keys track is played on: what a note sounds like is `LiveSynth` (src/core/liveSynth.ts), which
  plays a held note sample for sample as `renderNotes` (src/core/noteSound.ts) plays it from the track. Synth.swift only
  runs it step for step on the MIDI notes it's sent, its sustain pedal too.
- **What a MIDI keyboard's message means**: `midiMessage` (src/core/keysInput.ts), which MidiInput.swift's `forwards`
  mirrors to send a note straight to the synth.

Recording and hearing:

- **The microphone, stereo, measurement mode and level** are chosen in src/core/recordingInput.ts. The engine applies
  them where the phone allows.
- **Speech recognition** only reports words and their times. The lines are `transcriptLines` (src/core/transcript.ts).
- **Real room** (a track played out loud in an actual place and recorded there): what's played, how it's lined up and
  matched, and the clips that mix it back in under the track's own are src/core/realRoom.ts, which `scheduleOf` plays
  every track through. The engine only plays, records and measures as it does for anything else.
- **Listening while the song plays, without Record**: the engine only writes what the microphone hears to a temporary
  file. Whether anyone played along, how much is kept and where it lands are src/core/listening.ts.
- **The tuner** only sends microphone samples. The pitch is `detectPitch` (src/core/tuner.ts).
- **The guitar** (the Guitar tab, and in songs while it's on): its sounds and what it plays through are src/core/guitar.ts,
  and which input it's on and when it turns on by itself are src/core/guitarInput.ts. The beat under it is a file of its own
  (src/core/guitarBeat.ts) played on the engine songs play on. Guitar.swift only opens the input it's told to and plays it.

## Time, delay and monitoring

- **Timeline time is seconds from the song's start.** Playback starts at `startAt`, which is before
  `from` by the count-in, so it can be negative.
- **A layer is moved back by the recording delay** (`recordingDelay`, src/core/timeline.ts): what iOS reports for output
  and input, plus the extra measured or set for this kind of output (`Settings.extraDelay`, measured by
  `measureDelay` in src/core/delay.ts). Bluetooth is the big one. The count-in the microphone heard is
  trimmed off the clip but kept in the take.
- **The microphone is only sent to the output with wired headphones or a USB audio interface** (`shouldMonitor`,
  src/core/timeline.ts): on the speaker it howls, and Bluetooth is too late to sing along to.
  The guitar is the exception: it comes in on a cable, so it's played whatever the output is, and `guitarNotice`
  (src/core/guitarInput.ts) warns that Bluetooth is late.

## A track's sound

- **What keeps a track's sound (mix versions, saved sounds, Copy effects) lists every field that
  shapes it**, not only `effects`: pitch correction lives outside it and was lost once. A stored
  field is never reused for something its name doesn't say.

## One engine plays for everyone

**Rewiring the engine mid-song can silence it**, and the song screen, `carried.ts`, `useFilePlayer.ts` (song list,
Scraps), the live keys, drum hits, Perform and ear training all share it (`engineOwner.ts`).

- **A change to how one loads or plays is checked against the others**, and state one sets is reset on `load`.
- **A new way to play a song plays the timeline's clips**, not the raw file, with its own settings (no metronome unless
  asked).
- **A control that changes what's heard works while the song plays**, without stopping it or leaving a gap. Disabling it
  instead is the owner's call.
- **An edit to the song while it plays goes through `followEdits`**, and Loop switched or a recording begun over it
  through `changeRun` (both src/state/runs.ts). `rearranged` and `clickChange` (src/core/run.ts) say which clips go on as
  they are, which start afresh and when, and the engine only does that, so an edit to one clip is never heard on another.
- **Only recording locks the timeline**, and what renders (Merge, Share mix, Check the mix) waits for Stop.
- **A player disconnected for an instant goes silent for good**, so graph changes while the engine runs go through
  `LiveWiring.swift` and `check/main.swift`.
- **Recording that joins a playing song opens the microphone on an engine of its own** (`LiveMonitor.swift`) instead of
  rewiring the one playing.
- **The guitar has an engine of its own too** (Guitar.swift), so playing a song, stopping it and opening another never touch
  it. While it's on, whatever else needs the microphone (a recording, listening, the tuner) takes what the guitar's engine
  hears (`hear`) and never opens the input a second time. A recording is always of the guitar with no effects; its sound is
  kept beside it (`Scrap.sound`, `trackWithGuitar`).

## The Swift checks

- **A changed Swift signature is grepped for in `modules/song-audio/check` too**: only the Mac compiles it. A check
  starts things in the order the app does, and renders in real time if it changes something while playing.
