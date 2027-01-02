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
Nothing in CI compiles the Swift: the first time it's compiled is a device build on the owner's Mac.

## PR workflow

**End a PR body with `Model:` and `Effort:` lines** for the session that did most of the work
(`get_session`). Leave out one you can't read or are told not to write.

Once a change is complete and `npm run verify` is green, open a PR against `main` without waiting
to be asked. **The owner merges by hand, often within a minute of a PR opening**: auto-merge is off
for this repo and `main` takes a merge only once `test` passes, so don't try to turn auto-merge on, and never
merge yourself. Open a PR only once the work is finished, and while a question is open, ask it before the
PR rather than in its body.

- **A change to Swift, `targets/`, `plugins/`, `app.json` or a native dependency opens as a normal PR**
  (the owner's choice, 16 December 2026: no drafts). Nothing in CI compiles the Swift, so the PR says it's
  uncompiled and untested on a device.
- **A native audio bug is reproduced in `modules/song-audio/check` before it's fixed**, which runs only on a Mac
  (`modules/song-audio/check/run.sh`), and the PR says it failed before and passes after, or that it couldn't be run. An Apple symbol is checked in the SDK's headers. A cause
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

**A new capability gets an instance in the sample song** (`demoSong`, `src/state/demo.ts`): it's the
song the web preview opens, so a feature it doesn't contain can't be seen or checked there.

**Mock up a proposed UI change before building it, so the owner can see it.** A
description in prose isn't something to react to. For a new screen, a layout change or a change to
how a pane, row or control is presented, send a small HTML mock as a file in the chat (dark and light, at phone width,
using the values in `src/ui/theme.ts` and the real strings from the code) and ask which direction to
take; for a choice between layouts, show the options side by side. Build only after they've picked.
Don't publish it as an
Artifact unless they ask (the owner's choice, 30 December 2026, over publishing an Artifact: the account ran out of room for them).
Skip it for a change too small to need one (a label, a spacing value, a color token); a convention
across many screens (how keys are spelled) isn't small, however small each instance. It covers how
a screen moves and responds too: where a mock can't show the change, describe it in a line and ask
first. The PR body says `Mock: <shown and picked>` or `Mock: skipped, <why>`.

## Model and effort

**Before starting a task, judge whether this session's model and effort fit it** (the owner's choice, 2 January
2027). If they're clearly wrong, say which to switch to and why in a line, then wait for the switch or a go-ahead.
If they fit, start without mentioning it. Never suggest a change of only one effort level on the same model
(e.g. Sonnet low to Sonnet medium). Speak up again if the task turns out much bigger than it looked. In a
scheduled or unattended session, don't wait. Look the current setting up with `get_session` where there is one,
and if you can't tell what it is, don't guess.

## Rules that load by path

The rules about one area live in `.claude/rules/`, one file each. Each loads when a file its `paths:` match is read
or edited. A comment citing "CLAUDE.md" for one of these sections means the file named here.

| Rules file | Loads with | Holds |
|---|---|---|
| `engine.md` | `modules/song-audio`, `src/state`, `src/ui/song`, the parts of `src/core` that decide what plays or records | What the engine does and what TypeScript decides, recording delay, monitoring, one engine for everyone |
| `songs-folder.md` | `src/core/library.ts`, merging and what's saved, `src/state`, `modules/song-files`, `targets`, `plugins`, `mcp/src` | Songs as folders of files, saving and merging, the App Group |
| `mcp.md` | `mcp`, `tests/mcp` | What the MCP may read, write and say |
| `screens.md` | `src/ui`, `src/app` | Picking rows, touch and layout, loading shapes, what the web preview gets wrong |

`tests/claudeRules.test.ts` keeps this working: it fails when this file passes 14,000 characters or a rules file passes
38,000 (past about 40,000 a session sees only the start of one), when a `paths:` glob matches nothing, or when this
table leaves a file out. A new rule about one area goes in its rules file; this file is for rules that cut across the app.

## Architecture and its rules

**Everything stays on the device.** iCloud Drive is the only sync, speech recognition is held to the
device (`Transcriber.swift`), and the one network request is finding and playing a cover's original on
Apple Music (`src/state/appleMusic.ts`, `Settings.appleMusic`, off until the person turns it on, and
asked before the first search). A future feature that needs the network ships behind its own setting,
off unless the owner says otherwise.

**A screen that shows what another code path decides calls that path's function** (a monitoring
indicator calls `shouldMonitor`), never a second copy of the rule. When a rule gains an input, make
the parameter required, not defaulted, so every caller has to decide.

**Never offer an input a code path can drop without saying so.** A field that's shown is honored,
refused inline with the reason, or not shown.

**After an `await`, check the result still belongs where it's about to be written.** A song screen
can close while a recording is being moved into place; `useTransport` reads the song through a ref
(`latest`) and applies the change with `change(fn)`, a function of the song as it is then, never a
copy captured before the await.

**A new mixing control reaches the MCP in the same PR**: `tests/mcp/mixGuide.test.ts` catches a renamed
control, not a missing one. It gets a `mixing_guide` entry, a place in any goal it serves (`src/core/soundGoals.ts`),
and, when it's saved with the song, a field in `get_mix`.

## Working style

**Recommend the best option**, even when another would be simpler. The exception is a real
tradeoff (privacy, data going to a third party, a cost, something the owner has to keep running):
name it next to the recommendation. The work it takes is not a tradeoff: Swift or engine code, a
change only a device build can check, or more files to touch never decide a recommendation or
shrink a feature. Recommend what the owner gets, then say what it takes to build.

**"The owner's choice" in a comment or doc marks a decision: ask before changing what it describes.**
When the owner picks between options and a later session could undo it without noticing, leave a mark
at the site: what was picked, what was turned down, and the date. `npm run verify` prints any such
line your branch removes.

**Stay in scope.** Fix what was asked, in the pattern the surrounding file already uses. Adjacent
code that merely looks improvable isn't the task (see "Bugs, siblings, orphans and follow-ups" for a
real bug).

**These rules are strong defaults, not settled law.** Most carry their reason. If a case doesn't fit
it, or there's a genuinely better approach, say so and ask rather than follow it blindly or quietly
ignore it. When the owner agrees to break one, rewrite or delete the rule in the same PR, so the
guidance says what the code does.
