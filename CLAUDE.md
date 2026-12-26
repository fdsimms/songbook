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
to be asked. **The owner merges by hand, often within a minute of a PR opening**: auto-merge is off
for this repo and `main` takes a merge only once `test` passes, so don't try to turn auto-merge on, and never
merge yourself. Open a PR only once the work is finished, and while a question is open, ask it before the
PR rather than in its body.

- **A change to Swift, `targets/`, `plugins/`, `app.json` or a native dependency opens as a normal PR**
  (the owner's choice, 16 December 2026: no drafts). `ios.yml`'s `build` is the only
  place the Swift compiles and its sound is checked, and it finishes long after `test`, so the PR says that it hadn't
  finished when it opened and that it's untested on a device.
- **A native audio bug is reproduced in `modules/song-audio/check` before it's fixed**, and the PR
  says it failed before and passes after. An Apple symbol is checked in the SDK's headers. A cause
  reasoned from the code alone is written as a guess: two such fixes missed why effects were silent.
- **Before every push to a branch whose PR you opened, check that it hasn't merged.** Commits pushed
  after it merged never reach `main`. `.githooks/pre-push` (set up by `npm install`) refuses that push.
- **Never base a PR on another PR's branch.** Branch from it if you must, but open against `main`.
- **Merge `origin/main` into your branch before you push**, then verify again. Run the merge on its
  own, never chained into `git add -A && git commit`, which commits conflict markers when the merge
  stops. After resolving a conflict, read the merged code, not just the markers: both sides often
  change the same element, and the result must keep both. Then check what landed
  (`git log --stat ORIG_HEAD..origin/main`) for a concept your branch also models (a tuning, a loop)
  and use `main`'s, never a second type or preset list beside it.
- **Before starting an issue, look for an open PR naming it** (`#N`), and ask if there is one.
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
  shape) and fix the same mechanical issue in them too. A sibling includes the same value written in
  another file (share it), and a limit the Swift mirrors, which gets a test reading the Swift source
  (`tests/core/effectOrder.test.ts` is the shape): a mismatch drops sound with no error.
- **Code marked `TEMPORARY` is a follow-up**: ask the owner (fix now, issue, or leave) before the PR
  opens, or it stays on `main` after its question is forgotten.
- **Remove what your own change orphaned** after grepping for callers. Code already dead before you
  arrived: ask first.
- **Offer to write down a rule when a fix's cause isn't obvious from the code** and a future reader
  would plausibly repeat the mistake. Say in one line what it would say and where, and let the owner
  decide. Use the narrowest home a reader will still find: a comment at the site, then this file only
  for rules that cut across the app. Better still is making the mistake impossible with a shared
  helper or a test that fails the build (`tests/noRawErrors.test.ts` is the shape). Write the rule
  and its reason, not the story of the PR that found it.
- **Never file an issue without asking.** For each piece of adjacent work you decided not to do, ask:
  fix it now, file an issue, or leave it. A "What's left" list in a PR body is a question not asked,
  and so is a "Not built" line. Grep for a capability before drafting an issue about it.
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

`docs/map.md` says what each file is for, one entry per line: start there instead of searching, and
add a line for a new file in the same PR. In short: `src/core` is the model and every decision
(pure TypeScript, tested), `src/state` binds it to storage and the engine, `src/ui` is the screens
(`kit.tsx` shared pieces, `theme.ts` every color and size), `src/app` the routes, `mcp/` the MCP,
`modules/` the Swift, `targets/` the extensions, `tests/` vitest mirroring `src/core`.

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
Skip it for a change too small to need one (a label, a spacing value, a color token); a convention
across many screens (how keys are spelled) isn't small, however small each instance. It covers how
a screen moves and responds too: where a mock can't show the change, describe it in a line and ask
first. The PR body says `Mock: <shown and picked>` or `Mock: skipped, <why>`.

**Touch and layout rules no test catches**, each fixed in follow-up PRs several times over:

- **A drag, slide or hold inside a scroll view takes the touch from it when the finger lands.** iOS
  gives the touch to the ScrollView as soon as the finger moves its way. Use kit's `Slider` and
  `Switch`; a new gesture calls `useScrollHold` (`src/ui/song/ScrollHold.tsx`) as the drag starts.
- **Nothing moves when a control's state changes.** Selection is an outline over the contents, not a
  thicker border; an element that comes and goes keeps its space (`MARK_SIZE`); loading draws the
  final frame. The owner's exception: an instrument picked in the Sound list opens its settings under it.
- **A layout change is checked in every shape**: the narrowest phone, the two-column song list, a
  roomy window's desk layout and larger text, and a Mac (a pointer, no on-screen keyboard, so no
  `InputAccessoryView`). The PR says which were checked in the web preview; reading the code isn't one.
- **A color token is used for its job.** `ink` and `surface` swap in dark mode, so a piano key that
  stays black or white isn't one of them.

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
- **Every save over a file that's already there keeps the fields it doesn't recognize**, by writing what
  `keepUnknown` (src/core/keepUnknown.ts) returns, never a bare `serialize...`. The iPhone and the Mac are
  rarely on the same version, and an older Tinpan that writes only the fields it knows deletes what a
  newer one saved, on both. A new kind of file in the songs folder does the same, unless it's written
  whole each time from what the phone measured (a mix check, the list of its plugins).
- **A recording is a file before it is a take.** The engine records to a file outside the songs
  folder (in Application Support, since iOS may empty the temporary folder), which `importRecording`
  moves into the song; `strayRecordings` offers back any audio file the song doesn't list. Nothing that
  went through the microphone may be lost by a failed save.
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
`withFades` cuts each segment into pieces that each carry the level at both ends (on the fade's shape, `fadeCurve` in src/core/fadeShape.ts), and the engine only
ramps between the two (playback and Share mix alike), except the fade a compressed track starts or ends with, which is played after its effects as part of its volume line (`placedFades`, src/core/fades.ts): a compressor turns up a fade made before it. A clip's own volume is `clipGain`, and the engine only plays the clip through a gain stage (the same unit) set to it. Effects as well: what a track's reverb, echo, EQ,
compression, de-esser, gate, saturation, distortion and filter settings mean is `nativeEffects` (src/core/effects.ts), and the engine's `TrackChain`
only sets those numbers on Apple's built-in effects and on its own de-esser, whose every step is `deEss` (src/core/deess.ts, mirrored by DeEsser.swift), its own width unit, which runs `widen` (src/core/width.ts, mirrored by Width.swift), its own volume and pan, which run `TrackLevel` (src/core/trackLevel.ts, mirrored by TrackLevel.swift), its own mix of Apple's echo, reverb and distortion, which runs `Blend` (src/core/blend.ts, mirrored by BlendedEffect.swift), its own saturation unit, which runs `saturate` (src/core/saturation.ts, mirrored by Saturation.swift), and its own chorus, doubler, tremolo and phaser, which run `modulate` (src/core/modulation.ts, mirrored by Modulation.swift, told the song time by `follow(at:)`); the EQ's bands are `nativeEq` (src/core/eq.ts), and the curve drawn over the spectrum is `eqResponse`; the engine only sends a track's or the mix's samples for the spectrum (`setSpectrum`), and `blockSpectrum` and `ringingPitch` (src/core/spectrum.ts) do the rest; comparing with a reference is `comparedSound` (src/core/reference.ts), which the engine only plays through `setMix`, and its loudness is measured as Share mix's is; the song reverb's and song echo's are `nativeSongReverb` (src/core/songReverb.ts, with `nativeSongEcho` from src/core/songEcho.ts) and the whole mix's `nativeWholeMix` (src/core/wholeMix.ts). Groups as well: who plays through which group and how mute and solo pass through one are `groupOf` and `trackGain` (src/core/groups.ts, src/core/volume.ts), and the engine only wires a track's chain into its group's (`MixEntry.into`). A synth version, a pad, a Drums track's sound, a tuned take or a cleaned one is all TypeScript (src/core/synth.ts, src/core/drums.ts, src/core/tune.ts, src/core/clean.ts):
the engine's `openRead`/`readMore` and `openWrite`/`writeMore` (driven by src/state/samples.ts, a piece at a time) only hand a take's samples over, mono or its own two channels, and write the new file. Effect plugins (Audio Units from other apps) too: which are offered, what's loaded (`nativePlugins`) and how far each track starts early for the delay they add (`withLatency`) are src/core/plugins.ts, and the order they and the effects play in is `effectOrderOf` (src/core/effectOrder.ts); the engine only opens them, wires everything in that order, and saves and restores the settings each one writes. A fitted version of a clip too: its rate, pitch and length are `fitPlan` (src/core/fit.ts), and the engine only renders that through Apple's time-pitch offline and writes the file (Stretch.swift, checked on a Mac by `modules/song-audio/check`). A clip stretched by its edge goes through the same render, always from the recording (src/core/stretch.ts), into a take of its own that isn't listed (`Take.stretched`): code that lists or counts a take's clips goes through src/core/stretchedTakes.ts, or a stretched clip goes missing from it. An instrument from another app a Keys or Drums track plays on too: which are offered, the MIDI that plays the notes and how long it rings are src/core/instruments.ts, and the engine only opens it, wires it in where the live synth goes, and plays that MIDI through it into a file (Instrument.swift). What every plugin is told of the song's tempo and beat is `nativeBeat` and `beatPosition` (src/core/songBeat.ts), which PluginClock.swift only answers with. The live synth a Keys track is played on too: what a note sounds like is `LiveSynth` (src/core/liveSynth.ts), which plays a held note sample for sample as `renderNotes` plays it from the track, and Synth.swift only runs it step for step on the MIDI notes it's sent, its sustain pedal too; what a MIDI keyboard's message means is `midiMessage` (src/core/keysInput.ts), which MidiInput.swift's `forwards` mirrors to send a note straight to the synth. Speed and key too: `playbackSpeed` (src/core/speed.ts)
says what plays slower or shifted (never a recording) and the engine's time-pitch only applies it, with
its position moving at that rate. Speech recognition only reports words and their times; the lines are
`transcriptLines`. Real room too (a track played out loud in an actual place and recorded there): what's played, how it's lined up and matched, and the clips that mix it back in under the track's own are src/core/realRoom.ts, which `scheduleOf` plays every track through, and the engine only plays, records and measures as it does for anything else. Listening while the song plays, without Record: the engine only writes what the microphone hears to a temporary file, and whether anyone played along, how much is kept and where it lands are src/core/listening.ts. The tuner only sends microphone samples; the pitch is `detectPitch` (src/core/tuner.ts).
Share mix, stems and merging tracks only render with the gain and limiter they're given (`masterPlan`, `mergeGain`), and only measure what they render: the loudness is `integratedLoudness`. Tightening a clip to the beat too: the engine only reads the recording's loudness (`peaks`), and where the notes start, the cuts, the moves and the crossfades are `tightenClip` and `tightenInSong` (src/core/tighten.ts), and `tightenTogether` for the tracks that follow one clip; the result is ordinary clips. A track's volume line too: the engine only follows `lineDbAt` (src/core/volume.ts) as the timeline moves, in song time, with a track's dips under another already added to it (`trackLines`, src/core/duck.ts), so a mix of a section or a merge tells it the song time it starts at; a pan, send or effect amount line the same way, by `lineValueAt` (src/core/lines.ts), in place of the track's own setting, sent already in the effect's own units (`nativeEffectLines`, src/core/effects.ts). The meters only report each track's and the mix's loudest sample; the bar, its peak mark and "went over" are `meters.ts`. The microphone, stereo, measurement mode and level are chosen in `recordingInput.ts`, and the engine applies them where the phone allows. Keep it that way: a decision in Swift is one nothing here can test.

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
- **What keeps a track's sound (mix versions, saved sounds, Copy effects) lists every field that
  shapes it**, not only `effects`: pitch correction lives outside it and was lost once. A stored
  field is never reused for something its name doesn't say.
- **Never offer an input a code path can drop without saying so.** A field that's shown is honored,
  refused inline with the reason, or not shown.

**One engine plays for everyone, and rewiring it mid-song can silence it.** The song screen,
`carried.ts`, `useFilePlayer.ts` (song list, Scraps), the live keys, drum hits, Perform and ear
training share it (`engineOwner.ts`): a change to how one loads or plays is checked against the
others, and state one sets is reset on `load`. A new way to play a song plays the timeline's clips,
not the raw file, with its own settings (no metronome unless asked). A control that changes what's
heard works while the song plays, without stopping it or leaving a gap; disabling it instead is the
owner's call. An edit to the song while it plays goes through `changeRun` (src/state/runs.ts):
`rearranged` and `clickChange` (src/core/run.ts) say which clips go on as they are, which start afresh
and when, and the engine only does that, so an edit to one clip is never heard on another. Only
recording locks the timeline, and what renders (Merge, Share mix, Check the mix) waits for Stop. A
player disconnected for an instant goes silent for good, so graph changes while the engine runs go
through `LiveWiring.swift` and `check/main.swift`, and recording that joins a playing song opens the
microphone on an engine of its own (`LiveMonitor.swift`) instead of rewiring the one playing.

**After an `await`, check the result still belongs where it's about to be written.** A song screen
can close while a recording is being moved into place; `useTransport` reads the song through a ref
(`latest`) and applies the change with `change(fn)`, a function of the song as it is then, never a
copy captured before the await.

## The MCP

`mcp/` lets an agent find, file and point at what the owner wrote, never write any of it. It reuses
`src/core` (`Library` over `NodeFiles`), so a write goes through `saveSong(song, base)` and merges
with what the phone saved meanwhile.

- **No tool writes a lyric, chord or line, and none returns words to write.** The owner does not want
  generated musical or lyrical ideas. `check_song` points at lines by number and kind and carries no
  replacement words. The one tool that takes lyrics is `import_song` (the owner's choice, 17 December
  2026): it starts a song from words the owner pasted or handed over and files them character for
  character, because they'd otherwise be retyped into each song on the phone. It can't tell their words
  from an agent's, so its description and the server's instructions forbid passing anything an agent
  wrote or changed. `import_scrap` is the same exception for a scrap's words. Don't add a tool that
  edits or appends to a song's lyrics: `mark_scrap_used` only records that a scrap went into a song.
- **Every input is declared with a `kind` in `mcp/src/tools.ts`**, and `tests/mcp/tools.test.ts` pins the
  exact set of `text` inputs (a title, an import's pasted lyrics or scrap, a take's name and note, a to-work-on item, scrap tags, a key, a
  cover's artist and original key, names for sections, tracks, marks, setlists and albums). Adding one
  fails that test on purpose: decide that it is not a way to put an idea into a file. A value from a
  fixed list (a tuning preset, a time signature) is a `choice`, which the tool checks, not `text`.
- **The library tools (`mcp/src/housekeeping.ts`) read across songs or move what exists**: stats, repeated
  lines and stray files (reported by song and line, like `check_song`), an exported copy, `duplicate_song`
  (copies what `mergeFiles` lists, and puts the copy in Recently Deleted if a file fails, so a half copy
  never looks like a song), `trash_song` and `restore_song` (Recently Deleted only; emptying it stays on the
  phone) and `bulk_update_songs` (status and instrumental, every id checked before any write).
- **A detail Song details only shows in some cases is refused outside them** (an artist on a song that
  isn't a cover), so the MCP never stores what the phone hides.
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
- **A new mixing control reaches the MCP in the same PR**: the test catches a renamed control, not a
  missing one. It gets a `mixing_guide` entry, a place in any goal it serves (`src/core/soundGoals.ts`),
  and, when it's saved with the song, a field in `get_mix`.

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
