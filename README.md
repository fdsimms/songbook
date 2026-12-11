# Tinpan

A personal songwriting app for iPhone and Mac: record ideas, layer takes over each other, and keep
the lyrics (with chords) beside the recordings. No instruments and only a few effects: the
microphone, the songs, and a timeline to line layers up on, plus a way to turn a recording into a
synth.

## What it does

- **Songs** hold lyrics, chords, key, tempo, notes and a status (idea, writing, demo, done). Search
  finds a song by its title, tags or any line of its lyrics.
- **Takes** are every recording made for a song, like a voice memo list. Star the good ones, add a
  note, and show only the starred ones. Mark a moment ("great line") while a take records or plays:
  marks show on the take and on its clips in Layers, and tapping one plays from there.
- **Write down the words** of a sung idea: speech recognition turns a take into lines to check and
  add to the lyrics. It runs on the device only; where the device can't do that, Tinpan says so
  rather than send the recording to Apple.
- **Layers** put takes on tracks along a timeline. Record a new layer while the others play, with a
  count-in and a metronome; it lands lined up with what you heard. Mute, play one track alone, set
  volume and left/right, and move, trim (drag an edge), fade in and out, or split a clip.
- **Effects** on a track: reverb (room, hall, plate or cathedral), echo timed to the song's tempo, EQ
  (bass, treble and a low cut for rumble), compression, distortion (fuzz, lo-fi, radio or robot) and a
  synth's resonant low-pass filter, which can sweep down and back up every few bars in time with the song. They never change the recordings, and
  they're heard in playback, Share mix and wired headphones while recording onto the track.
- **Synth versions and pads**: Tinpan listens for the notes in a take and plays them on a synth
  (bright, hollow, soft or warm), as a new take that lines up with the first and can go in Layers
  beside it. Or it holds the sound at one moment of a take (a chord ringing) as a pad, for a few bars
  or seconds. Both are worked out on the device, and the take they came from is never changed.
- **Metronome**: set the tempo by typing it or with Tap tempo, play the click on its own to practice
  to, and set how loud it is. The count-in plays even with the metronome off.
- **Sections** mark a verse or chorus on the timeline. Loop one to practice over it, or record pass
  after pass: each pass is kept as its own take, the last full one goes on the track, and the clip
  can switch to any other pass.
- **Lyrics follow playback**: a heading in the lyrics like `[Chorus]` goes with the section of the
  same name on the timeline, so the part playing is marked and kept in view, and tapping a heading
  plays from there.
- **Speed and key**: play the song and its takes slower (down to half speed) without changing the
  pitch, or up to six half steps higher or lower, to learn a part or find a key. Recording, the click
  on its own and Share mix stay at the real speed and key.
- **Record an idea from anywhere**: Record an idea on the song list (⌘R), a Control Center and Lock
  Screen control, the Action button, Shortcuts and Siri ("Record an idea in Tinpan") open Scraps
  recording, so a quick idea doesn't need a song yet.
- **Share** a whole song mixed down to one .m4a (mute and solo included), or a single take as recorded.
- **Hear yourself** in wired headphones while recording, when that's on in Settings.
- **From Voice Memos or Files**: share a recording to Tinpan, and the song list offers it, to start
  a song with or add to one as a take.
- **Lyrics** are plain text with chords in brackets (`[G]Hello [C]there`), read with the chords over
  the words, and transposed a half step at a time. The line being written shows its syllable count
  (every line can, while reading), and Rhymes finds rhymes and near rhymes, offline. A word the
  dictionary doesn't have is rhymed from a known word that ends the same way.
- **Scraps**: a rummage bin for lines, titles and hummed melodies that aren't a song yet, with
  optional tags and search (Scraps, on the song list). While writing, Scraps beside Rhymes puts a
  scrap's words into the lyrics at the cursor, or a recorded one into Takes, and saves the line being
  written to the bin. A used scrap stays in the bin and says which songs it went into.
- **Keyboard shortcuts** on the Mac (or with a keyboard): Space plays or stops, ⌘R records, Escape
  stops, M marks a moment, and on the song list ⌘N starts a song and ⌘R records an idea (⌘R again on Scraps stops it). Hold ⌘ on an iPad to see them.
- **iCloud Drive** keeps songs on the iPhone and the Mac in step. Each song is a folder of plain files
  (`song.json` and an `audio/` folder of lossless .m4a recordings) in the Tinpan folder in Files and
  Finder, so a recording can be dragged straight into another app. Scraps are files too, one each,
  in a `Scraps` folder beside the songs.

## Building

Builds are local, never on Expo's servers.

```bash
npm install
npm run ios:device   # build the development build in Xcode and install it on a plugged-in iPhone
npx expo start       # the dev server that build loads from
npm run verify       # tsc, the tests (also in UTC+14), git status
```

**The first build** needs the iCloud container registered to your Apple developer account. If Xcode
reports a problem with `iCloud.com.fdsimms.tinpan`, open `ios/Tinpan.xcworkspace`, go to the
Tinpan target's Signing & Capabilities, and under iCloud tick that container (or add it with +).
The App Group `group.com.fdsimms.tinpan` (on the Tinpan, TinpanShare and TinpanWidget targets) and
Siri are registered the same way. Once they're registered, later builds don't need this.

**On the Mac** (Apple silicon), the iPhone app runs as is: in Xcode pick the "My Mac (Designed for
iPad)" destination and run. In a wide window the song screen puts the lyrics beside the recordings.

**For everyday use** rather than development, build the Release configuration, which carries its
own JavaScript and doesn't need the dev server: `npx expo run:ios --device --configuration Release`,
or in Xcode set the scheme's Run configuration to Release. `npm run build:ios` makes an .ipa with
`eas build --local`.

**The web preview** (`npm run web`) shows the screens with a sample song held in memory. It can't
record or play, and nothing it does is saved.

## How it's built

- `src/core`: the song model, the timeline arithmetic (where a recording lands, the metronome,
  trimming), chords, the merge of two devices' changes, and the song folders. Pure TypeScript, tested.
- `src/state`: storage, settings, and the hooks that tie a song screen to its file and the engine.
- `src/ui`: the screens. `src/app` holds the routes, each a thin wrapper.
- `modules/song-audio`: the recording and playback engine (Swift, `AVAudioEngine`).
- `modules/song-files`: coordinated file access to the songs folder in iCloud Drive, and the
  "Record an idea" intent and App Shortcut (Swift).
- `modules/key-commands`: keyboard shortcuts (Swift, adapted from dundundun's).
- `targets/share`: the share extension (Swift), added to the Xcode project at prebuild by
  `plugins/withShareExtension.js`. It and the app share the App Group `group.com.fdsimms.tinpan`.
- `targets/widget`: the widget extension holding the "Record an idea" control, added by
  `plugins/withWidgetExtension.js`.
- `src/core/wordsData.ts`: the pronouncing dictionary behind syllables and rhymes, generated by
  `scripts/build-words.mjs` from the CMU Pronouncing Dictionary (BSD-style license) and, for word
  order only, FrequencyWords (CC BY-SA 4.0). The script's header says where to download both.

CLAUDE.md has the rules that come with each part.
