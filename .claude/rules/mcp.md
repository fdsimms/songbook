---
paths:
  - "mcp/**"
  - "tests/mcp/**"
---

# The MCP

Moved out of `CLAUDE.md`, verbatim, so it loads only with the code it governs (see "Rules that load by path" there). A
comment that cites "CLAUDE.md" for one of these sections means this file.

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
