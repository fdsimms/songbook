# CLAUDE.md

Tinpan (the repo is still `songbook`): the owner's own songwriting app (record ideas, layer takes, keep lyrics with chords), on
iPhone and on the Mac. README.md says what it does and how it's built. Expo specifics are in AGENTS.md:

@AGENTS.md

## Commands

```bash
npm install          # node_modules isn't checked in; a fresh clone needs this first
npm run ios:device   # development build on a plugged-in iPhone
npm run web          # the screens in a browser, with a sample song (no recording)
npm test             # vitest, a second or so
npm run test:tz      # the suite in UTC+14, UTC-11 and Newfoundland
npm run verify       # tsc (app and mcp/), the suite in your zone and in UTC+14, git status: before every commit
npm install --prefix mcp   # the MCP's own dependencies, which `verify` needs for its tsc
```

Read the closing `git status` of `npm run verify`: an uncommitted file looks exactly like a passing
run. Run it for a one-line or copy-only change too. It is green on `main`, so red is yours, even
before you've touched anything: fix a small, obvious break in the same PR and say so, and ask about
anything bigger. CI (`.github/workflows/test.yml`) runs tsc and the suite in UTC+14, shuffled.
`.github/workflows/ios.yml` builds the app for the simulator on a Mac runner when a change touches
the Swift or the native config, so it's the one place the Swift is compiled before a device build.

## PR workflow

Once a change is complete and `npm run verify` is green, open a PR against `main` without waiting
to be asked, then **turn on auto-merge** (`gh api -X PUT repos/fdsimms/songbook/pulls/{n}/ccr/auto_merge
-f merge_method=merge`), unless the owner has an open question or asked to see it first. A change
to the Swift modules is one to show first: only the iOS build job compiles them and nothing runs
them, so say plainly whether that job passed and that it's untested on a device. Never merge by hand.

- **Before every push to a branch whose PR you opened, check that it hasn't merged.** Commits pushed
  after it merged never reach `main`. `.githooks/pre-push` (set up by `npm install`) refuses that push.
- **Never base a PR on another PR's branch.** Branch from it if you must, but open against `main`.
- **Merge `origin/main` into your branch before you push**, then verify again. Run the merge on its
  own, never chained into `git add -A && git commit`, which commits conflict markers when the merge
  stops. After resolving a conflict, read the merged code, not just the markers: both sides often
  change the same element, and the result must keep both.
- **One session's work is one PR when the pieces would conflict.** Split only when they touch
  disjoint files and either can merge first.
- **Don't widen a big file; give the feature its own.** Several sessions change the same few screens
  at once, and every PR that lands first turns yours into a conflict. New UI is a component beside
  the screen (the panes under `src/ui/song/` are the shape), not more lines in its render, and a
  shared value changes once in `kit.tsx` or `theme.ts` rather than in every screen.
- **Batch pushes**: fix several review comments or failures locally, verify, push once.

## Bugs, siblings, orphans and follow-ups

- **A real bug found in passing with a small, obvious fix: fix it in the same PR** and say so in the
  description. Anything that needs a design call: stop and ask (`AskUserQuestion` if the harness has
  it), with the options.
- **When a fix applies to one component, look for its siblings yourself** (grep the literal, the
  shape) and fix the same mechanical issue in them too.
- **Remove what your own change orphaned** after grepping for callers. Code already dead before you
  arrived: ask first.
- **Offer to write down a rule when a fix's cause isn't obvious from the code** and a future reader
  would plausibly repeat the mistake. Say in one line what it would say and where, and let the owner
  decide. Use the narrowest home a reader will still find: a comment at the site, then this file only
  for rules that cut across the app. Better still is making the mistake impossible with a shared
  helper or a test that fails the build (`tests/noRawErrors.test.ts` is the shape). Write the rule
  and its reason, not the story of the PR that found it.
- **Never file an issue without asking.** For each piece of adjacent work you decided not to do, ask:
  fix it now, file an issue, or leave it. A "What's left" list in a PR body is a question not asked.
- **Issue labels** (exactly four): type `bug`/`enhancement`/`chore`/`explore`; area `area:recording`
  (the engine, takes, layers, the timeline) / `area:lyrics` / `area:library` (songs, files, iCloud) /
  `area:app-wide`; `model:haiku`/`model:sonnet`/`model:opus`; `effort:low`/`medium`/`high`/`xhigh`.

## Copy

Plain and literal: say what a control does, the way the rest of the app does. Before writing a new
message, grep `src` for how the app already says it and reuse that wording. An error says what
happened, then what to do ("Couldn't save the recording." then the reason), and is built with
`failureText` or `errorDetail` (`src/core/failure.ts`), which cut an error from a Swift module down
to its reason instead of Expo's "Calling the 'mix' function has failed" wrapper.
`tests/noRawErrors.test.ts` fails the build on a screen reading an error's `.message` itself.
Buttons name the action.
An optional field passes `optional` to `Field`, which adds "(optional)"; its placeholder holds only an
example ("e.g. 92"). American English. No em dashes in anything a person reads, commit messages and
PR descriptions included (code comments are exempt). One fact per line: no " · " joining facts.

## Finding your way around

```
src/core     the model (types.ts), the share inbox (inbox.ts), the rummage bin of loose lines and recordings (scraps.ts), a new song's random name (songNames.ts), a recording left by a crash and where it goes back to (recovery.ts), changes to a
             song (song.ts), the timeline (timeline.ts: clips, fades, a clip's volume, the metronome, tap tempo), several clips picked to duplicate, move or delete together (clipGroup.ts) and copied to paste elsewhere (clipboard.ts), the time signature, its beat note and grouping and which click each beat gets (timeSignature.ts), punching in (punch.ts), comping from a track's recordings (comp.ts) and suggesting a comp from them (compSuggest.ts), drum beats and their sounds (drums.ts), a beat beatboxed into one (beatbox.ts), taking out hiss and hum (clean.ts) and hearing it first (cleanPreview.ts), pitch correction (tune.ts), a harmony made from a sung take (harmony.ts), notes changed by hand on top of it (notes.ts), effect plugins on a track (plugins.ts) and the apps Find plugins lists (findPlugins.ts), the synth a Keys track is played on live (liveSynth.ts, mirrored by Synth.swift), the keyboard it's played on (playKeys.ts), played from a computer's letters and a MIDI keyboard (keysInput.ts), and what's played on it recorded as notes, sustain pedal included (keysRecording.ts), or kept afterward with Record off (keysCapture.ts), its notes brought in from a MIDI file and shared as one (midiFile.ts), a track's guitar tab written by hand, on the song's tuning and grid (tab.ts), notes put on strings and frets (tabFinger.ts) and the tab as text and read back from pasted text (tabText.ts), a track's effects saved as a sound of your own (savedSounds.ts), effects copied from another track (copyEffects.ts), a track's
             effects (effects.ts) and the order they play in (effectOrder.ts), the EQ's bands and the curve they draw (eq.ts), how loud each pitch is and where a track rings (spectrum.ts), comparing the mix with a reference (reference.ts) and matching its EQ toward it (matchEq.ts), the de-esser (deess.ts), stereo width (width.ts), the reverb every track can send to (songReverb.ts), the echo every track can send to (songEcho.ts), saturation (saturation.ts), the bitcrusher (bitcrusher.ts), the transient shaper (transientShaper.ts), the auto-wah (autoWah.ts), chorus, the doubler, tremolo and the phaser (modulation.ts), the filter's frequencies (frequency.ts), the EQ, saturation, Glue and width on the whole mix (wholeMix.ts), the mix kept under names to switch between (mixVersions.ts), the song heard with its processing off for a quick comparison (hearRaw.ts), the mixer's strips and which view opens what (mixer.ts), six checks on the mix and the fix for each (mixCheck.ts), tracks playing through a group (groups.ts), mixing down, stems and merging tracks (mixdown.ts), sending a song to Logic with its tempo and sections as a MIDI file and bringing tracks back, each on a new track from the start (roundTrip.ts), how loud a mix is in LUFS (loudness.ts), the meters on the Layers tab and the compression meter (meters.ts), the song list's picture of a mix (mixPeaks.ts), which microphone records and how, and which inputs of an audio interface record at once, each onto its own track (recordingInput.ts), a track's volume in dB and its volume line (volume.ts), its pan, send and effect amount lines and the one way all of them are edited (lines.ts), turning a track down under another (duck.ts), tightening a clip or a track to the beat, swung or not (tighten.ts), cutting an open clip by a line drawn down through it (drawCut.ts), a clip played backward (reverse.ts) or fitted to the song's tempo and key (fit.ts), searching and sorting the song list (search.ts), Spotlight's search of everything else and its recent searches (spotlight.ts), its commands and "tempo 92" in a song (commands.ts), what Spotlight finds inside the open song (songSearch.ts), a track's effects found by name or by what they do ("compress", "warmth") and the ones opened lately (effectSearch.ts), a sound described ("muddy") and the controls to try for it, which the MCP's mixing guide serves too (soundGoals.ts), every Settings row and the words it's found by (settingsIndex.ts), what plays on after its song screen is closed and what the lock screen shows (nowPlaying.ts), whether playing goes on when the output changes to an AirPlay speaker or headphones (output.ts),
             lyrics following playback (follow.ts), each line's letter in the rhyme scheme (rhymeScheme.ts), speed and key (speed.ts), the tuner (tuner.ts), the tempo and key worked out from a take (detect.ts), marks on a take (marks.ts),
             synth versions and pads (synth.ts, its audio carried as base64 PCM by pcm.ts), deleted takes (trash.ts), picking several rows at once and painting a run (selection.ts), undo
             (history.ts), comparing takes (compare.ts), clipping (levels.ts), a take written down as lyrics (transcript.ts) and where a lyric line was sung (sungLine.ts),
             dates as the screens show them (dates.ts), chords, capo shapes and numbers (chords.ts), a guitar's tuning (tuning.ts) and a chord's fingering in it (chordShapes.ts), other versions of a line
             (alternates.ts), learning by heart (memorize.ts), sections and looping (loop.ts), inserting and deleting bars and moving a section with everything in it (arrange.ts), syllables, stresses and rhymes
             (words.ts; wordsData.ts is generated by scripts/build-words.mjs, never edited), which shortcut a key goes to
             (keys.ts), "Record an idea" requests (requests.ts), measuring the recording delay (delay.ts), merging two devices'
             saves (merge.ts), the song folders (library.ts), setlists (setlist.ts), albums and EPs (album.ts), the order
             both keep their songs in (order.ts), the performance view (perform.ts), a section shared as an alarm clip (sectionClip.ts), the
             printed chord sheet (printSheet.ts), the Recent songs widget (widget.ts), ear training (ear.ts), what a failure says (failure.ts), a song's color (songColor.ts), a cover's original on Apple Music (original.ts), the
             light or dark, font and text size settings (appearance.ts), which layout the song screen takes for a window (layout.ts), the sections a roomy window's sidebar lists (sidebar.ts), the Takes tab grouped by track, its open and closed groups and its search, and choosing which of a track's takes plays (takeGroups.ts), and where a floating panel sits and how it moves and resizes (floatingPanel.ts). Pure
             TypeScript, tested.
src/state    storage and settings (storage.ts, AppState.tsx), a song bound to its file (useSong.ts), the clips copied on the Tracks tab (clipboard.ts),
             the transport bound to the engine (useTransport.ts), starting a song or a take on it (playback.ts), who started what the engine plays (engineOwner.ts, with a Play tried again on a new engine in src/core/engineRetry.ts), the song playing on after its screen is closed (carried.ts), playing going on after the output changed (output.ts), the lock screen and the bar (nowPlaying.ts), the recordings' levels ducking reads (levels.ts), the Layers tab's meters (meters.ts), the spectrum behind the EQ, live or read from a track's recordings (spectrum.ts), Same loudness while comparing with a reference (loudnessMatch.ts), the microphone settings handed to the engine (useInputOptions.ts), the microphones plugged in now (useInputs.ts), making a Drums track's sound (useDrums.ts), playing a Keys track live (keysSound.ts, usePlayKeys.ts; keysSound.web.ts is the web preview's), from a computer's letters and a MIDI keyboard too (useKeysInput.ts, with typedKeys.ts and midiKeys.ts), a MIDI file picked and shared (midiFiles.ts; midiFiles.web.ts is the web preview's), and recording what's played, or keeping it afterward (useRecordKeys.ts), listening to a beatbox take (beatbox.ts), cleaning a track or a take and finding its hum (useClean.ts, clean.ts), tuning a track or a take (useTune.ts, tune.ts; statusStore.ts holds what they report), making a harmony (harmony.ts), suggesting a comp (compSuggest.ts), a recording's pitch followed once a session for tuning and the Notes editor (notePitch.ts, useNotePitch.ts; notePitch.web.ts is the web preview's made-up melody), plugins' list, settings files and delay (plugins.ts), the saved sounds (useSavedSounds.ts), writing down a take (transcribe.ts), making a synth
             version or a pad (synth.ts), waveforms (peaks.ts), keyboard shortcuts (keyCommands.ts), the scraps, setlists and albums Spotlight searches, read only (spotlight.ts), the commands screens offer it (commands.ts; appCommands.ts on every screen, songCommands.ts in a song), "Record an idea" from
             outside the app (useRecordRequests.ts), the rummage bin and recording into it (useScraps.ts), the tuner
             (useTuner.ts), Share mix and stems (share.ts), checking the mix by rendering each track and the mix (mixCheck.ts), merging tracks (mergeTracks.ts), setlists and albums (useSetlists.ts, useAlbums.ts,
             both saved by useDocument.ts), printing (print.ts),
             ear training's progress and sounds (useEarProgress.ts, earAudio.ts; earAudio.web.ts is the web preview's), playing one
             recording or a song's mix outside a song screen: the song list's play buttons, or a scrap (useFilePlayer.ts), the notes a track plays as pitches for writing tab (tabFromTrack.ts)
src/ui       screens/ (Songs, Song, Scraps, Settings with MicrophoneSettings, DelaySettings and FontSettings (the screens its rows open), Deleted, AlbumsAndSetlists with Albums and Setlists as its
             tabs, Album, Setlist, Perform, EarTraining), album/ (cover art, release date), ear/ (its drills), song/ (the Lyrics,
             Takes (with TakeGroups, a track's header on it) and Layers panes (TrackTakes, a track's takes to choose from in its panel), DeskTransport (a roomy window's toolbar and status bar), SongDetails (the Song details sheet from More, and the Lyrics tab's row of key, capo, tempo and time) with SongFields, Sections, RhymePanel, ScrapsPanel, ChordSheet, LineVersions, Learn, Practice
             for speed and key, LayerMeters, TakeLanes (comping), SuggestComp (Suggest a comp under a track's takes), DrumBeats (with DrumBars and BeatboxPanel), CleanUp (Clean up on a track and a cleaned version of a take), PitchCorrection, HarmonyForm (Make a harmony on a take), NotesEditor, NoteLoop and NotesLane (a track's notes one at a time, looping and hearing one, and their row under it), TabLane, TabEditor, TabSection and TabPaste (a track's tab as a row under it, the bar-by-bar editor it opens, the Tab section of its panel, and Paste tab), PlayKeys (the keyboard a Keys track is played on and recorded from, in the note editor's Play view and under the Tracks tab), MidiFileButtons (Bring in a MIDI file and Share as a MIDI file in a Keys track's Notes card), Plugins, Tuner, MergePanel, SharePanel (with TempoFileRow, the MIDI file sent with the stems), AddTracksFromFiles (Add tracks from files on the Tracks tab), WholeMixPanel (EQ, saturation, Glue and width on the whole mix, Hear in mono), EqPanel and EqGraph (the EQ's bands on a graph over the spectrum), EffectParts (the rows every effect is built from), EffectStrip (a track's effects in the order they play, each one line until opened, and Add an effect), EffectPanel (one effect of a track docked under the timeline, as Spotlight opens it), Compression (the compression card, its meter and More controls), Modulation (the Chorus, Doubler, Tremolo and Phaser cards), ComparePanel, CompareGraph and CompareMatch (comparing with a reference, the A/B button, and matching the EQ), MixVersions (the mix kept under names), MixCheck (Check the mix's six checks), Groups (a track's group, a group's tracks and its lane), WidthPicture (left and right over a Width slider), Duck (turning a track down under another), Tighten (a clip or its track to the beat), DrawCut (a line drawn down through an open clip to cut it), ReverseClip and FitClip (a clip played backward, or fitted to the song's tempo and key), ClipPicking (the bar above the timeline while several clips are picked, Paste, and the note that says what was copied), ClipVolume (a clip's own volume, and its badge on the timeline), ClipWords (a take's heard words along its clips), BarsPanel (inserting and deleting bars), SectionArrange (playing a section twice or moving it), SoundRow (the Sound row, saved sounds included), CopyEffects (Copy effects from another track), LineSung (which take sang a lyric line), OverTheSong (Volume, Left and right, the sends and the effects' amounts, and the lines that change them over the song), SongEchoPanel (the song echo's panel), ReturnVolume (the song reverb's and song echo's volume), Mixer (the Tracks tab's mixer: a strip per track, then the song reverb, song echo and whole mix), LaneToggle (mute, solo and record as M, S and R), TakeMarks, WriteDown, SynthVersion, SongAlbums, TrackCommands (a picked track's commands in Spotlight)), MoreMenu.tsx, Spotlight.tsx (search results above the song list, and the search sheet every other screen opens), RowSelection.tsx (swiping a take, a scrap or a song to pick several, tapping or painting a run, and deleting them together), FloatingPanel.tsx (PanelSheet: a sheet that floats over the song screen in a roomy window, dragged by its header and resized by its corner, and a page sheet elsewhere; the Notes editor uses it), kit.tsx (shared
             pieces), theme.ts (every color and size), ScreenHeader.tsx (the back button, big title and a song's colored band),
             Sidebar.tsx (the sections in a roomy window), SongTile.tsx and LatestSongCard.tsx, NowPlayingBar.tsx (a song playing on from a closed screen, under every screen), RecordingGroup.tsx and SharingGroup.tsx (Settings' Recording and Sharing groups; Sharing's choices are song/ShareChoices.tsx, which the Share panel uses too), AppFont.tsx (the font, light or dark and text size, applied to every Text)
src/app      routes, each a thin wrapper around a screen
mcp/         Tinpan's MCP for Claude, run on the Mac against the iCloud songs folder (see "The MCP" below)
modules/     song-audio (AVAudioEngine: playback, recording, monitoring, mixdown, cutting a file, speed and key, the live synth (Synth.swift) and the MIDI keyboards playing it (MidiInput.swift), the de-esser (DeEsser.swift), stereo width and Hear in mono (Width.swift), saturation (Saturation.swift), chorus, doubler, tremolo and phaser (Modulation.swift),
             a take's samples handed to TypeScript and written back, a fitted version rendered through the time-pitch (Stretch.swift), effect plugins (Audio Units, Plugins.swift), the lock screen's
             Now Playing and its buttons;
             speech recognition held to the device, Transcriber.swift),
             song-files (iCloud Drive, the share inbox, the "Record an idea" intent and App Shortcut) and
             key-commands (keyboard shortcuts, and the letters played as notes) and hover (a trackpad or mouse pointer over a control, for `useHover` in src/ui), Swift
targets/     share: the share extension; widget: the Recent songs widget and the "Record an idea" control. Added at prebuild by
             plugins/withShareExtension.js and plugins/withWidgetExtension.js
tests/       vitest, mirroring src/core (src/core/timeline.ts -> tests/core/timeline.test.ts), plus
             checks that scan the source and fail the build on a known mistake (noRawErrors.test.ts)
```

Only `src/core` is tested: vitest runs in `node` with no React renderer and no Swift. Keep decisions
out of screens and the Swift modules so they can be tested; verify a UI change in the web preview
(`npm run web`, or Playwright against `npx expo export --platform web`) and say what you checked.

**Copy calls the Layers pane "the Tracks tab"**, the label the person sees; `LayersPane` and the code's
"Layers" are internal names.

**A list whose rows can be deleted picks several the way Takes, Scraps and Songs do** (`src/ui/RowSelection.tsx`:
swipe left, dots, paint a run, the bar). Don't build a second copy: the swipe, the dot column and the
paint hit-testing (`src/core/selection.ts`) have to behave the same on every list.

**A new capability gets an instance in the sample song** (`demoSong`, `src/state/demo.ts`): it's the
song the web preview opens, so a feature it doesn't contain can't be seen or checked there.

**Mock up a proposed UI change as an Artifact before building it, so the owner can see it.** A
description in prose isn't something to react to. For a new screen, a layout change or a change to
how a pane, row or control is presented, publish a small HTML mock (dark and light, at phone width,
using the values in `src/ui/theme.ts` and the real strings from the code) and ask which direction to
take; for a choice between layouts, show the options side by side. Build only after they've picked.
Skip it for a change too small to need one (a label, a spacing value, a color token). It covers how
a screen moves and responds too: where a mock can't show the change, describe it in a line and ask
first. The PR body says `Mock: <shown and picked>` or `Mock: skipped, <why>`.

## Architecture and its rules

**Everything stays on the device.** iCloud Drive is the only sync, speech recognition is held to the
device (`Transcriber.swift`), and the one network request is finding and playing a cover's original on
Apple Music (`src/state/appleMusic.ts`, `Settings.appleMusic`, off until the person turns it on, and
asked before the first search). A future feature that needs the network ships behind its own setting,
off unless the owner says otherwise.

**Songs are folders of plain files, never a database.** `src/core/library.ts` has the layout. iCloud
Drive syncs files, and corrupts a SQLite file written from two devices. Plain files also make every
recording something the owner can find in Finder and drag into another app.

- **Every file read or write in the songs folder goes through `Files`** (`src/state/storage.ts` on the
  phone, which calls `modules/song-files`). The Swift side uses `NSFileCoordinator`; a bare
  `FileManager` write can land while iCloud is replacing the file with the Mac's copy.
- **A save passes the version it loaded** (`Library.saveSong(song, base)`), and when the file moved on
  since, `mergeSong` (src/core/merge.ts) merges by id. The Mac edits lyrics while the iPhone records,
  and whichever saved last used to drop the other's change. Never write a song without its base.
- **A recording is a file before it is a take.** The engine records to a temporary file, which
  `importRecording` moves into the song; `strayRecordings` offers back any audio file the song doesn't
  list. Nothing that went through the microphone may be lost by a failed save.
- **Recordings shared from other apps wait in the App Group's `Inbox`** (src/core/inbox.ts) until
  they're put in a song. The share extension only copies; the app does the rest. The group id is
  written in five places that must agree: plugins/withAppGroup.js, SongFilesModule.swift,
  RecordIdeaIntent.swift, targets/share/ShareViewController.swift and app.json's `appExtensions`.
  `npx expo prebuild --platform ios --no-install` runs the plugins on any machine, a quick check that
  the targets are still generated (delete `ios/` after).
- **"Record an idea" from outside the app leaves a request in the App Group** (RecordIdeaIntent.swift)
  and opens the app, which acts on it (useRecordRequests.ts) by opening Scraps recording, like the song
  list's Record an idea. The intent file compiles into both the
  app and the widget extension: an intent that opens the app has to be in the app target, or it
  silently never opens it. The request is turned down with a message while the engine runs, since a
  new idea would stop a recording on another screen without saving it.
- **Settings are per device** (`settings.json` in the app's own Documents, never iCloud): the recording
  delay belongs to this iPhone's speaker, not the Mac's.

**The engine plays and records; `src/core/timeline.ts` decides everything else.** Where a clip
plays (`scheduleOf`), how loud a track is (`mixOf`, mute and solo), what the metronome and count-in
click (`clicksFor`) and where a recording lands (`placeRecording`) are TypeScript, so they're tested.
`SongAudioModule.swift` only schedules what it's given at sample times and reports when the first
recorded sample arrived. Looping a section (src/core/loop.ts) is the same: every pass is unrolled into
segments and clicks up front (`loopSegments`, `loopClicks`), and a loop recording is cut into one take
per pass by `splitPasses`, with the engine's `extract` only copying the ranges it's given. Fades too:
`withFades` cuts each segment into pieces that each carry the level at both ends, and the engine only
ramps between the two (playback and Share mix alike), except the fade a compressed track starts or ends with, which is played after its effects as part of its volume line (`placedFades`, src/core/fades.ts): a compressor turns up a fade made before it. A clip's own volume is `clipGain`, and the engine only plays the clip through a gain stage set to it. Effects as well: what a track's reverb, echo, EQ,
compression, de-esser, gate, saturation, distortion and filter settings mean is `nativeEffects` (src/core/effects.ts), and the engine's `TrackChain`
only sets those numbers on Apple's built-in effects and on its own de-esser, whose every step is `deEss` (src/core/deess.ts, mirrored by DeEsser.swift), its own width unit, which runs `widen` (src/core/width.ts, mirrored by Width.swift), its own saturation unit, which runs `saturate` (src/core/saturation.ts, mirrored by Saturation.swift), and its own chorus, doubler, tremolo and phaser, which run `modulate` (src/core/modulation.ts, mirrored by Modulation.swift, told the song time by `follow(at:)`); the EQ's bands are `nativeEq` (src/core/eq.ts), and the curve drawn over the spectrum is `eqResponse`; the engine only sends a track's or the mix's samples for the spectrum (`setSpectrum`), and `blockSpectrum` and `ringingPitch` (src/core/spectrum.ts) do the rest; comparing with a reference is `comparedSound` (src/core/reference.ts), which the engine only plays through `setMix`, and its loudness is measured as Share mix's is; the song reverb's and song echo's are `nativeSongReverb` (src/core/songReverb.ts, with `nativeSongEcho` from src/core/songEcho.ts) and the whole mix's `nativeWholeMix` (src/core/wholeMix.ts). Groups as well: who plays through which group and how mute and solo pass through one are `groupOf` and `trackGain` (src/core/groups.ts, src/core/volume.ts), and the engine only wires a track's chain into its group's (`MixEntry.into`). A synth version, a pad, a Drums track's sound, a tuned take or a cleaned one is all TypeScript (src/core/synth.ts, src/core/drums.ts, src/core/tune.ts, src/core/clean.ts):
the engine's `readSamples` and `writeSamples` (and `readChannels` and `writeChannels`, which keep a stereo take's two channels) only hand a take's samples over and write the new file. Effect plugins (Audio Units from other apps) too: which are offered, what's loaded (`nativePlugins`) and how far each track starts early for the delay they add (`withLatency`) are src/core/plugins.ts, and the order they and the effects play in is `effectOrderOf` (src/core/effectOrder.ts); the engine only opens them, wires everything in that order, and saves and restores the settings each one writes. A fitted version of a clip too: its rate, pitch and length are `fitPlan` (src/core/fit.ts), and the engine only renders that through Apple's time-pitch offline and writes the file (Stretch.swift, checked on a Mac by `modules/song-audio/check`). The live synth a Keys track is played on too: what a note sounds like is `LiveSynth` (src/core/liveSynth.ts), which plays a held note sample for sample as `renderNotes` plays it from the track, and Synth.swift only runs it step for step on the MIDI notes it's sent, its sustain pedal too; what a MIDI keyboard's message means is `midiMessage` (src/core/keysInput.ts), which MidiInput.swift's `forwards` mirrors to send a note straight to the synth. Speed and key too: `playbackSpeed` (src/core/speed.ts)
says what plays slower or shifted (never a recording) and the engine's time-pitch only applies it, with
its position moving at that rate. Speech recognition only reports words and their times; the lines are
`transcriptLines`. The tuner only sends microphone samples; the pitch is `detectPitch` (src/core/tuner.ts).
Share mix, stems and merging tracks only render with the gain and limiter they're given (`masterPlan`, `mergeGain`), and only measure what they render: the loudness is `integratedLoudness`. Tightening a clip to the beat too: the engine only reads the recording's loudness (`peaks`), and where the notes start, the cuts, the moves and the crossfades are `tightenClip` and `tightenInSong` (src/core/tighten.ts); the result is ordinary clips. A track's volume line too: the engine only follows `lineDbAt` (src/core/volume.ts) as the timeline moves, in song time, with a track's dips under another already added to it (`trackLines`, src/core/duck.ts), so a mix of a section or a merge tells it the song time it starts at; a pan, send or effect amount line the same way, by `lineValueAt` (src/core/lines.ts), in place of the track's own setting, sent already in the effect's own units (`nativeEffectLines`, src/core/effects.ts). The meters only report each track's and the mix's loudest sample; the bar, its peak mark and "went over" are `meters.ts`. The microphone, stereo, measurement mode and level are chosen in `recordingInput.ts`, and the engine applies them where the phone allows. Keep it that way: a decision in Swift is one nothing here can test.

- **Timeline time is seconds from the song's start.** Playback starts at `startAt`, which is before
  `from` by the count-in, so it can be negative.
- **A layer is moved back by the recording delay** (`recordingDelay`): what iOS reports for output and
  input, plus the extra measured or set for this kind of output (`Settings.extraDelay`, measured by
  `measureDelay` in src/core/delay.ts). Bluetooth is the big one. The count-in the microphone heard is
  trimmed off the clip but kept in the take.
- **The microphone is only sent to the output with wired headphones** (`shouldMonitor`): on the
  speaker it howls, and Bluetooth is too late to sing along to.
- **A screen that shows what another code path decides calls that path's function** (a monitoring
  indicator calls `shouldMonitor`), never a second copy of the rule. When a rule gains an input, make
  the parameter required, not defaulted, so every caller has to decide.
- **Never offer an input a code path can drop without saying so.** A field that's shown is honored,
  refused inline with the reason, or not shown.

**After an `await`, check the result still belongs where it's about to be written.** A song screen
can close while a recording is being moved into place; `useTransport` reads the song through a ref
(`latest`) and applies the change with `change(fn)`, a function of the song as it is then, never a
copy captured before the await.

## The MCP

`mcp/` lets an agent find, file and point at what the owner wrote, never write any of it. It reuses
`src/core` (`Library` over `NodeFiles`), so a write goes through `saveSong(song, base)` and merges
with what the phone saved meanwhile.

- **No tool takes or returns lyrics to write, and none writes a lyric, chord or line.** The owner does
  not want generated musical or lyrical ideas. `check_song` points at lines by number and kind and
  carries no replacement words.
- **Every input is declared with a `kind` in `mcp/src/tools.ts`**, and `tests/mcp/tools.test.ts` pins the
  exact set of `text` inputs (a title, a take's name and note, a to-work-on item, scrap tags, a key).
  Adding one fails that test on purpose: decide that it is not a way to put an idea into a file.
- **A file iCloud hasn't downloaded reads as an error, never as missing** (`NodeFiles`): `saveSong`
  treats a missing file as a song deleted elsewhere and refuses to write.
- **A tool offers only what the app can show and undo on the phone.** A section tool moves the marker
  only: what moves audio with it (inserting bars, moving a section with everything in it) stays on the phone, where it can be heard. Song tags are searchable but have
  no screen to edit, so the MCP doesn't set them. `get_tab` reads a song's tab as text; none writes it, the same as lyrics.
- **Mixing is taught, never done.** `get_mix` reads the mix and `mixing_guide` maps a sound the owner
  describes to the app's controls, so an agent can explain how to get there; no tool changes the mix,
  because the point is that the owner learns by making the change. The guide's labels are pinned to the
  screens by `tests/mcp/mixGuide.test.ts`, so renaming a control fails it until the guide follows.
  Numbers in the guide (ranges, starting points, thresholds of the checks) are read from the same
  constants the app uses, not typed again, so they can't drift. `get_levels` (`mcp/src/levels.ts`)
  measures the recordings through the Mac's `afconvert`, before effects, and says so in its result;
  `get_mix_check` reads `mixcheck.json`, which the phone writes when Check the mix finishes
  (`SavedMixCheck`, `Library.saveMixCheck`) and which is out of date once `mixCheckKey` differs.
  Every tool's inputs are strict: a parameter a tool doesn't have is refused by name.

## Working style

**Recommend the best option**, even when another would be simpler. The exception is a real
tradeoff (privacy, data going to a third party, a cost, something the owner has to keep running):
name it next to the recommendation. The work it takes is not a tradeoff: Swift or engine code, a
change only a device build can check, or more files to touch never decide a recommendation or
shrink a feature. Recommend what the owner gets, then say what it takes to build.

**Stay in scope.** Fix what was asked, in the pattern the surrounding file already uses. Adjacent
code that merely looks improvable isn't the task (see "Bugs, siblings, orphans and follow-ups" for a
real bug).

**These rules are strong defaults, not settled law.** Most carry their reason. If a case doesn't fit
it, or there's a genuinely better approach, say so and ask rather than follow it blindly or quietly
ignore it. When the owner agrees to break one, rewrite or delete the rule in the same PR, so the
guidance says what the code does.
