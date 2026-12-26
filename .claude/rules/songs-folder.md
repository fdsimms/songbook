---
paths:
  - "src/core/album.ts"
  - "src/core/drumKits.ts"
  - "src/core/ear.ts"
  - "src/core/inbox.ts"
  - "src/core/jobs.ts"
  - "src/core/keepUnknown.ts"
  - "src/core/library.ts"
  - "src/core/lyricsHistory.ts"
  - "src/core/merge*.ts"
  - "src/core/pluginPresets.ts"
  - "src/core/recovery.ts"
  - "src/core/requests.ts"
  - "src/core/savedLyrics.ts"
  - "src/core/savedSounds.ts"
  - "src/core/scraps.ts"
  - "src/core/setlist.ts"
  - "src/core/song.ts"
  - "src/core/storedNames.ts"
  - "src/core/types.ts"
  - "src/state/**"
  - "modules/song-files/**"
  - "targets/**"
  - "plugins/**"
  - "app.json"
  - "mcp/src/**"
---

# The songs folder

Moved out of `CLAUDE.md`, so it loads only with the code it governs (see "Rules that load by path" there). A
comment that cites "CLAUDE.md" for one of these sections means this file.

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
  new idea would stop a recording on another screen without saving it. A song still playing after its
  screen was left is the exception: it stops and gives way.
- **Settings are per device** (`settings.json` in the app's own Documents, never iCloud): the recording
  delay belongs to this iPhone's speaker, not the Mac's.
