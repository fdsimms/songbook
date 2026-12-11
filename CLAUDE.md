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
npm run verify       # tsc, the suite in your zone and in UTC+14, git status: before every commit
```

Read the closing `git status` of `npm run verify`: an uncommitted file looks exactly like a passing
run. CI (`.github/workflows/test.yml`) runs tsc and the suite in UTC+14, shuffled.

## PR workflow

Once a change is complete and `npm run verify` is green, open a PR against `main` without waiting
to be asked, then **turn on auto-merge** (`gh api -X PUT repos/fdsimms/songbook/pulls/{n}/ccr/auto_merge
-f merge_method=merge`), unless the owner has an open question or asked to see it first. A change
to the Swift modules is one to show first: nothing here can build them, so say plainly that it
hasn't been compiled. Never merge by hand.

- **Before every push to a branch whose PR you opened, check that it hasn't merged.** Commits pushed
  after it merged never reach `main`. `.githooks/pre-push` (set up by `npm install`) refuses that push.
- **Never base a PR on another PR's branch.** Branch from it if you must, but open against `main`.
- **Merge `origin/main` into your branch before you push**, then verify again.
- **Batch pushes**: fix several review comments or failures locally, verify, push once.

## Bugs, siblings, orphans and follow-ups

- **A real bug found in passing with a small, obvious fix: fix it in the same PR** and say so in the
  description. Anything that needs a design call: stop and ask (`AskUserQuestion` if the harness has
  it), with the options.
- **When a fix applies to one component, look for its siblings yourself** (grep the literal, the
  shape) and fix the same mechanical issue in them too.
- **Remove what your own change orphaned** after grepping for callers. Code already dead before you
  arrived: ask first.
- **Never file an issue without asking.** For each piece of adjacent work you decided not to do, ask:
  fix it now, file an issue, or leave it. A "What's left" list in a PR body is a question not asked.
- **Issue labels** (exactly four): type `bug`/`enhancement`/`chore`/`explore`; area `area:recording`
  (the engine, takes, layers, the timeline) / `area:lyrics` / `area:library` (songs, files, iCloud) /
  `area:app-wide`; `model:haiku`/`model:sonnet`/`model:opus`; `effort:low`/`medium`/`high`/`xhigh`.

## Copy

Plain and literal: say what a control does, the way the rest of the app does. An error says what
happened, then what to do ("Couldn't save the recording." then the reason). Buttons name the action.
An optional field passes `optional` to `Field`, which adds "(optional)"; its placeholder holds only an
example ("e.g. 92"). American English. No em dashes in anything a person reads, commit messages and
PR descriptions included (code comments are exempt). One fact per line: no " · " joining facts.

## Finding your way around

```
src/core     the model (types.ts), the share inbox (inbox.ts), changes to a song (song.ts), the timeline (timeline.ts), chords,
             measuring the recording delay (delay.ts), merging two devices' saves (merge.ts), the song
             folders (library.ts). Pure TypeScript, tested.
src/state    storage and settings (storage.ts, AppState.tsx), a song bound to its file (useSong.ts),
             the transport bound to the engine (useTransport.ts), waveforms (peaks.ts)
src/ui       screens/ (Songs, Song, Settings, Deleted), song/ (the Lyrics, Takes and Layers panes),
             kit.tsx (shared pieces), theme.ts (every color and size)
src/app      routes, each a thin wrapper around a screen
modules/     song-audio (AVAudioEngine: playback, recording, monitoring, mixdown) and song-files
             (iCloud Drive, the share inbox), Swift
targets/     share: the share extension, added at prebuild by plugins/withShareExtension.js
tests/       vitest, mirroring src/core (src/core/timeline.ts -> tests/core/timeline.test.ts)
```

Only `src/core` is tested: vitest runs in `node` with no React renderer and no Swift. Keep decisions
out of screens and the Swift modules so they can be tested; verify a UI change in the web preview
(`npm run web`, or Playwright against `npx expo export --platform web`) and say what you checked.

## Architecture and its rules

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
  written in three places that must agree: plugins/withAppGroup.js, SongFilesModule.swift and
  targets/share/ShareViewController.swift. `npx expo prebuild --platform ios --no-install` runs the
  plugins on any machine, a quick check that the target is still generated (delete `ios/` after).
- **Settings are per device** (`settings.json` in the app's own Documents, never iCloud): the recording
  delay belongs to this iPhone's speaker, not the Mac's.

**The engine plays and records; `src/core/timeline.ts` decides everything else.** Where a clip
plays (`scheduleOf`), how loud a track is (`mixOf`, mute and solo), what the metronome and count-in
click (`clicksFor`) and where a recording lands (`placeRecording`) are TypeScript, so they're tested.
`SongAudioModule.swift` only schedules what it's given at sample times and reports when the first
recorded sample arrived. Keep it that way: a decision in Swift is one nobody here can test or build.

- **Timeline time is seconds from the song's start.** Playback starts at `startAt`, which is before
  `from` by the count-in, so it can be negative.
- **A layer is moved back by the recording delay** (`recordingDelay`): what iOS reports for output and
  input, plus the extra measured or set for this kind of output (`Settings.extraDelay`, measured by
  `measureDelay` in src/core/delay.ts). Bluetooth is the big one. The count-in the microphone heard is
  trimmed off the clip but kept in the take.
- **The microphone is only sent to the output with wired headphones** (`shouldMonitor`): on the
  speaker it howls, and Bluetooth is too late to sing along to.

**After an `await`, check the result still belongs where it's about to be written.** A song screen
can close while a recording is being moved into place; `useTransport` reads the song through a ref
(`latest`) and applies the change with `change(fn)`, a function of the song as it is then, never a
copy captured before the await.
