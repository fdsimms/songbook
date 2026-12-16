# Where things are

What each file in the app is for, one entry per line, so a new file is a line of its own and two
branches adding files don't edit the same line. Add your file's line beside its neighbors in the
same PR that adds the file. CLAUDE.md has the rules; this is only the map.

## src/core

- the model (types.ts)
- the share inbox (inbox.ts)
- the rummage bin of loose lines and recordings (scraps.ts)
- a new song's random name (songNames.ts)
- a recording left by a crash and where it goes back to (recovery.ts)
- changes to a song (song.ts)
- the timeline (timeline.ts: clips, fades, a clip's volume, the metronome, tap tempo)
- several clips picked to duplicate, move or delete together (clipGroup.ts) and copied to paste elsewhere (clipboard.ts)
- the bars of count-in a song plays, its own or Settings' (countIn.ts)
- the time signature, its beat note and grouping and which click each beat gets (timeSignature.ts)
- punching in (punch.ts)
- comping from a track's recordings (comp.ts) and suggesting a comp from them (compSuggest.ts)
- drum beats and their sounds (drums.ts)
- a beat beatboxed into one (beatbox.ts)
- taking out hiss and hum (clean.ts) and hearing it first (cleanPreview.ts)
- pitch correction (tune.ts)
- a harmony made from a sung take (harmony.ts)
- notes changed by hand on top of it (notes.ts)
- effect plugins on a track (plugins.ts) and the apps Find plugins lists (findPlugins.ts)
- the synth a Keys track is played on live (liveSynth.ts, mirrored by Synth.swift)
- the keyboard it's played on (playKeys.ts)
- played from a computer's letters and a MIDI keyboard (keysInput.ts)
- what's played on it recorded as notes, sustain pedal included (keysRecording.ts), or kept afterward with Record off (keysCapture.ts)
- its notes brought in from a MIDI file and shared as one (midiFile.ts)
- a track's guitar tab written by hand, on the song's tuning and grid (tab.ts)
- notes put on strings and frets (tabFinger.ts)
- the tab as text and read back from pasted text (tabText.ts)
- a track's effects saved as a sound of your own (savedSounds.ts)
- effects copied from another track (copyEffects.ts)
- a track's effects (effects.ts) and the order they play in (effectOrder.ts)
- the EQ's bands and the curve they draw (eq.ts)
- how loud each pitch is and where a track rings (spectrum.ts)
- comparing the mix with a reference (reference.ts) and matching its EQ toward it (matchEq.ts)
- the de-esser (deess.ts)
- stereo width (width.ts)
- the reverb every track can send to (songReverb.ts)
- the echo every track can send to (songEcho.ts)
- saturation (saturation.ts)
- the bitcrusher (bitcrusher.ts)
- the transient shaper (transientShaper.ts)
- the auto-wah (autoWah.ts)
- chorus, the doubler, tremolo and the phaser (modulation.ts)
- the filter's frequencies (frequency.ts)
- the EQ, saturation, Glue and width on the whole mix (wholeMix.ts)
- the mix kept under names to switch between (mixVersions.ts)
- the song heard with its processing off for a quick comparison (hearRaw.ts)
- the mixer's strips and which view opens what (mixer.ts)
- what dragging a track's name onto the song reverb or song echo does, and the strips scrolling under the finger (sendDrop.ts)
- six checks on the mix and the fix for each, making it and putting it back (mixCheck.ts)
- tracks playing through a group, where a track dragged onto a group lands and where a group has sound (groups.ts)
- mixing down, stems and merging tracks (mixdown.ts)
- sending a song to Logic with its tempo and sections as a MIDI file and bringing tracks back, each on a new track from the start (roundTrip.ts)
- how loud a mix is in LUFS (loudness.ts)
- the meters on the Layers tab and the compression meter (meters.ts)
- the song list's picture of a mix (mixPeaks.ts)
- which microphone records and how, and which inputs of an audio interface record at once, each onto its own track (recordingInput.ts)
- a track's volume in dB and its volume line (volume.ts)
- its pan, send and effect amount lines and the one way all of them are edited (lines.ts)
- turning a track down under another (duck.ts)
- tightening a clip or a track to the beat, swung or not (tighten.ts)
- cutting an open clip by a line drawn down through it (drawCut.ts)
- a clip played backward (reverse.ts) or fitted to the song's tempo and key (fit.ts)
- searching and sorting the song list (search.ts)
- Spotlight's search of everything else and its recent searches (spotlight.ts)
- its commands and "tempo 92" in a song (commands.ts)
- what Spotlight finds inside the open song (songSearch.ts)
- a track's effects found by name or by what they do ("compress", "warmth") and the ones opened lately (effectSearch.ts)
- a sound described ("muddy") and the controls to try for it, which the MCP's mixing guide serves too (soundGoals.ts)
- every Settings row and the words it's found by (settingsIndex.ts)
- what plays on after its song screen is closed and what the lock screen shows (nowPlaying.ts)
- whether playing goes on when the output changes to an AirPlay speaker or headphones (output.ts)
- lyrics following playback (follow.ts)
- a section heading on its own repeating the section of that name (repeats.ts)
- each line's letter in the rhyme scheme (rhymeScheme.ts)
- how sure the writer is of each line, and the lines still being worked on (sureness.ts)
- speed and key (speed.ts)
- the tuner (tuner.ts)
- the tempo and key worked out from a take (detect.ts)
- marks on a take (marks.ts)
- synth versions and pads (synth.ts, its audio carried as base64 PCM by pcm.ts)
- deleted takes (trash.ts)
- picking several rows at once and painting a run (selection.ts)
- a two- or three-finger tap read from the touches (tapGesture.ts)
- a tick under the finger when a drag passes a mark or a snapped value moves on (detents.ts)
- hearing the song under a finger dragged along the ruler while it plays (scrub.ts)
- dismissing a floating card by swiping it away (swipeDismiss.ts)
- undo (history.ts)
- comparing takes (compare.ts)
- clipping (levels.ts)
- a take written down as lyrics (transcript.ts) and where a lyric line was sung (sungLine.ts)
- dates as the screens show them (dates.ts)
- chords, capo shapes and numbers (chords.ts)
- a guitar's tuning (tuning.ts) and a chord's fingering in it (chordShapes.ts)
- other versions of a line (alternates.ts)
- learning by heart (memorize.ts)
- sections and looping (loop.ts)
- inserting and deleting bars and moving a section with everything in it (arrange.ts)
- syllables, stresses and rhymes (words.ts; wordsData.ts is generated by scripts/build-words.mjs, never edited)
- slash commands in Focus writing: which line is one, the word it works on, the margin's counts and letters, /used, /note's text added to Notes (slash.ts)
- which shortcut a key goes to (keys.ts)
- Atom's text shortcuts: several selections at once (⌘D), typing at all of them, moving, copying and joining lines (textEdit.ts), and undo inside a text box while it has the cursor (textHistory.ts)
- "Record an idea" requests (requests.ts)
- measuring the recording delay (delay.ts)
- where the playhead is drawn while playing, behind the engine by the output latency (heard.ts)
- merging two devices' saves (merge.ts)
- merging one song into another, and pointing setlists, albums and scraps at the song it went into (mergeSongs.ts)
- the song folders (library.ts)
- setlists (setlist.ts)
- albums and EPs (album.ts)
- mastering an album: one loudness, a trim for each song, what goes between songs, and how its files are laid out (albumMaster.ts)
- the order both keep their songs in (order.ts)
- the performance view (perform.ts)
- a section shared as an alarm clip (sectionClip.ts)
- the printed chord sheet (printSheet.ts)
- the Recent songs widget (widget.ts)
- ear training (ear.ts)
- what a failure says (failure.ts)
- a song's color (songColor.ts)
- a cover's original on Apple Music (original.ts)
- the light or dark, font and text size settings (appearance.ts)
- which layout the song screen takes for a window (layout.ts)
- the sections a roomy window's sidebar lists (sidebar.ts)
- the Takes tab grouped by track, its open and closed groups and its search, and choosing which of a track's takes plays (takeGroups.ts)
- where a floating panel sits and how it moves and resizes (floatingPanel.ts)

Pure TypeScript, tested.

## src/state

- storage and settings (storage.ts, AppState.tsx)
- a song bound to its file (useSong.ts)
- the clips copied on the Tracks tab (clipboard.ts)
- the transport bound to the engine (useTransport.ts)
- starting a song or a take on it (playback.ts)
- who started what the engine plays (engineOwner.ts, with a Play tried again on a new engine in src/core/engineRetry.ts)
- the song playing on after its screen is closed (carried.ts)
- playing going on after the output changed (output.ts)
- the lock screen and the bar (nowPlaying.ts)
- a two-finger tap undoing and a three-finger tap redoing (useTapToUndo.ts)
- the grains played under a dragged playhead (useScrubSound.ts)
- the grains played under a dragged playhead (useScrubSound.ts)
- the recordings' levels ducking reads (levels.ts)
- the Layers tab's meters (meters.ts)
- the spectrum behind the EQ, live or read from a track's recordings (spectrum.ts)
- Same loudness while comparing with a reference (loudnessMatch.ts)
- the microphone settings handed to the engine (useInputOptions.ts)
- the microphones plugged in now (useInputs.ts)
- making a Drums track's sound (useDrums.ts)
- playing a Keys track live (keysSound.ts, usePlayKeys.ts; keysSound.web.ts is the web preview's)
- from a computer's letters and a MIDI keyboard too (useKeysInput.ts, with typedKeys.ts and midiKeys.ts)
- a MIDI file picked and shared (midiFiles.ts; midiFiles.web.ts is the web preview's)
- recording what's played, or keeping it afterward (useRecordKeys.ts)
- listening to a beatbox take (beatbox.ts)
- cleaning a track or a take and finding its hum (useClean.ts, clean.ts)
- tuning a track or a take (useTune.ts, tune.ts; statusStore.ts holds what they report)
- making a harmony (harmony.ts)
- suggesting a comp (compSuggest.ts)
- a recording's pitch followed once a session for tuning and the Notes editor (notePitch.ts, useNotePitch.ts; notePitch.web.ts is the web preview's made-up melody)
- plugins' list, settings files and delay (plugins.ts)
- the saved sounds (useSavedSounds.ts)
- writing down a take (transcribe.ts)
- making a synth version or a pad (synth.ts)
- waveforms (peaks.ts)
- keyboard shortcuts (keyCommands.ts)
- Atom's text shortcuts on a text box while it has the cursor, and the other selections for the lyrics to draw (textEditing.ts)
- the scraps, setlists and albums Spotlight searches, read only (spotlight.ts)
- the commands screens offer it (commands.ts; appCommands.ts on every screen, songCommands.ts in a song)
- "Record an idea" from outside the app (useRecordRequests.ts)
- the rummage bin and recording into it (useScraps.ts)
- the tuner (useTuner.ts)
- Share mix and stems (share.ts)
- checking the mix by rendering each track and the mix (mixCheck.ts)
- merging tracks (mergeTracks.ts)
- setlists and albums (useSetlists.ts, useAlbums.ts, both saved by useDocument.ts)
- measuring an album's songs, rendering each once and joining them into its files, for Mastering and Share album (albumMaster.ts)
- printing (print.ts)
- ear training's progress and sounds (useEarProgress.ts, earAudio.ts; earAudio.web.ts is the web preview's)
- playing one recording or a song's mix outside a song screen: the song list's play buttons, or a scrap (useFilePlayer.ts)
- the notes a track plays as pitches for writing tab (tabFromTrack.ts)

## src/ui

- screens/ (Songs, Song, Scraps, Settings with MicrophoneSettings, DelaySettings and FontSettings (the screens its rows open), Deleted, AlbumsAndSetlists with Albums and Setlists as its tabs, Album, AlbumMastering, Setlist, Perform, EarTraining, MergePicker (the song another is merged into))
- album/ (cover art, release date, the album's Mastering row, a song's row on the Mastering screen, Share album, the mastering labels)
- ear/ (its drills)
- song/:
  - the Lyrics, Takes (with TakeGroups, a track's header on it) and Layers panes (TrackTakes, a track's takes to choose from in its panel)
  - DeskTransport (a roomy window's toolbar and status bar)
  - DeskDivider (the draggable edge of the lyrics sidebar and the inspector in a roomy window)
  - SongDetails (the Song details sheet from More, and the Lyrics tab's row of key, capo, tempo and time) with SongFields
  - SectionTokens (a section heading such as [Verse] drawn as a pill without its brackets while writing, in the Edit tab and Focus writing)
  - Sections
  - RhymePanel
  - FocusWriting (full-screen lyrics) with SlashBar, its slash command list and their results
  - ScrapsPanel
  - ChordSheet
  - LineVersions
  - Sureness (a line's dot for how sure its writer is of it, the card that picks it, and the progress bar over the lyrics)
  - Learn
  - Practice for speed and key
  - LayerMeters
  - MarkPad (the wide Mark this moment pad above the transport while recording)
  - TakeLanes (comping)
  - SuggestComp (Suggest a comp under a track's takes)
  - DrumBeats (with DrumBars and BeatboxPanel)
  - CleanUp (Clean up on a track and a cleaned version of a take)
  - PitchCorrection
  - HarmonyForm (Make a harmony on a take)
  - NotesEditor
  - NoteLoop and NotesLane (a track's notes one at a time, looping and hearing one, and their row under it)
  - TabLane, TabEditor, TabSection and TabPaste (a track's tab as a row under it, the bar-by-bar editor it opens, the Tab section of its panel, and Paste tab)
  - PlayKeys (the keyboard a Keys track is played on and recorded from, in the note editor's Play view and under the Tracks tab)
  - MidiFileButtons (Bring in a MIDI file and Share as a MIDI file in a Keys track's Notes card)
  - Plugins
  - Tuner
  - MergePanel
  - SharePanel (with TempoFileRow, the MIDI file sent with the stems)
  - AddTracksFromFiles (Add tracks from files on the Tracks tab)
  - WholeMixPanel (EQ, saturation, Glue and width on the whole mix, Hear in mono)
  - EqPanel and EqGraph (the EQ's bands on a graph over the spectrum)
  - EffectParts (the rows every effect is built from)
  - EffectStrip (a track's effects in the order they play, each one line until opened, and Add an effect)
  - EffectPanel (one effect of a track docked under the timeline, as Spotlight opens it)
  - Compression (the compression card, its meter and More controls)
  - Modulation (the Chorus, Doubler, Tremolo and Phaser cards)
  - ComparePanel
  - CompareGraph and CompareMatch (comparing with a reference, the A/B button, and matching the EQ)
  - MakingRow (a track's clean up or pitch correction being made: spinner, percent and bar)
  - MixVersions (the mix kept under names)
  - MixCheck and MixFixes (Check the mix's six checks, and the fix each makes in its own row: a cut, Glue, width or pan)
  - Groups (a track's group, a group's tracks and its lane), GroupTracksSheet (Group tracks: checking several tracks into a new group)
  - WidthPicture (left and right over a Width slider)
  - Duck (turning a track down under another)
  - Tighten (a clip or its track to the beat)
  - DrawCut (a line drawn down through an open clip to cut it)
  - ReverseClip and FitClip (a clip played backward, or fitted to the song's tempo and key)
  - ClipPicking (the bar above the timeline while several clips are picked, Paste, and the note that says what was copied)
  - ClipVolume (a clip's own volume, and its badge on the timeline)
  - ClipWords (a take's heard words along its clips)
  - BarsPanel (inserting and deleting bars)
  - SectionArrange (playing a section twice or moving it)
  - SoundRow (the Sound row, saved sounds included)
  - CopyEffects (Copy effects from another track)
  - LineSung (which take sang a lyric line)
  - OverTheSong (Volume, Left and right, the sends and the effects' amounts, and the lines that change them over the song)
  - SongEchoPanel (the song echo's panel)
  - ReturnVolume (the song reverb's and song echo's volume)
  - Mixer (the Tracks tab's mixer: a strip per track, then the song reverb, song echo and whole mix)
  - SendBar (a track's send to the song reverb or song echo as a short bar, on its strip and in the song reverb's and echo's list)
  - SentFrom (the tracks sending to a song reverb or song echo strip: tap one to change or remove its send)
  - SendDrag (holding a track's name in the mixer to drag it onto the song reverb or song echo, and the hint above the strips)
  - LaneToggle (mute, solo and record as M, S and R)
  - TakeMarks
  - WriteDown
  - SynthVersion
  - SongAlbums
  - TrackCommands (a picked track's commands in Spotlight)
- MoreMenu.tsx
- Spotlight.tsx (search results above the song list, and the search sheet every other screen opens)
- RowSelection.tsx (swiping a take, a scrap or a song to pick several, tapping or painting a run, and deleting them together)
- FloatingPanel.tsx (PanelSheet: a sheet that floats over the song screen in a roomy window, dragged by its header and resized by its corner, and a page sheet elsewhere; the Notes editor uses it)
- SheetModal.tsx (every page sheet: iOS's page sheet on a phone, a centered card over a dimmed backdrop in a roomy window, where a click outside closes it)
- kit.tsx (shared pieces)
- theme.ts (every color and size)
- ScreenHeader.tsx (the back button, big title and a song's colored band)
- Sidebar.tsx (the sections in a roomy window)
- SongTile.tsx and LatestSongCard.tsx
- NowPlayingBar.tsx (a song playing on from a closed screen, under every screen)
- SwipeDismiss.tsx (swiping a floating card, the undo toast, sideways or down to dismiss it; the thresholds are src/core/swipeDismiss.ts)
- ActivityBar.tsx (ActivityToast: background work still running, as a toast floating over the bottom of every screen)
- RecordingGroup.tsx and SharingGroup.tsx (Settings' Recording and Sharing groups; Sharing's choices are song/ShareChoices.tsx, which the Share panel uses too)
- AppFont.tsx (the font, light or dark and text size, applied to every Text)

## src/app

- routes, each a thin wrapper around a screen

## mcp/

- Tinpan's MCP for Claude, run on the Mac against the iCloud songs folder (CLAUDE.md, "The MCP")

## modules/

- song-audio (AVAudioEngine: playback, recording, monitoring, mixdown, cutting a file, speed and key, the live synth (Synth.swift) and the MIDI keyboards playing it (MidiInput.swift), the de-esser (DeEsser.swift), stereo width and Hear in mono (Width.swift), saturation (Saturation.swift), the bitcrusher (Bitcrusher.swift), the transient shaper (TransientShaper.swift), the auto-wah (AutoWah.swift), chorus, doubler, tremolo and phaser (Modulation.swift), a take's samples handed to TypeScript and written back, a fitted version rendered through the time-pitch (Stretch.swift), an album's files joined from its songs' renders (Join.swift), effect plugins (Audio Units, Plugins.swift), the lock screen's Now Playing and its buttons; speech recognition held to the device, Transcriber.swift)
- song-files (iCloud Drive, the share inbox, the "Record an idea" intent and App Shortcut)
- key-commands (keyboard shortcuts, and the letters played as notes)
- hover (a trackpad or mouse pointer over a control, for `useHover` in src/ui)

All Swift.

## targets/

- share: the share extension
- widget: the Recent songs widget and the "Record an idea" control

Added at prebuild by plugins/withShareExtension.js and plugins/withWidgetExtension.js.

## tests/

- vitest, mirroring src/core (src/core/timeline.ts -> tests/core/timeline.test.ts)
- checks that scan the source and fail the build on a known mistake (noRawErrors.test.ts)
