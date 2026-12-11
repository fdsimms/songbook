# Songbook

A personal songwriting app for iPhone and Mac: record ideas, layer takes over each other, and keep
the lyrics (with chords) beside the recordings. No instruments, no effects. Just the microphone,
the songs, and a timeline to line layers up on.

## What it does

- **Songs** hold lyrics, chords, key, tempo, notes and a status (idea, writing, demo, done).
- **Takes** are every recording made for a song, like a voice memo list. Star the good ones.
- **Layers** put takes on tracks along a timeline. Record a new layer while the others play, with a
  count-in and a metronome; it lands lined up with what you heard. Mute, play one track alone, set
  volume and left/right, and move, trim or split a clip.
- **Share** a whole song mixed down to one .m4a (mute and solo included), or a single take as recorded.
- **Hear yourself** in wired headphones while recording, when that's on in Settings.
- **From Voice Memos or Files**: share a recording to Songbook, and the song list offers it, to start
  a song with or add to one as a take.
- **Lyrics** are plain text with chords in brackets (`[G]Hello [C]there`), read with the chords over
  the words, and transposed a half step at a time.
- **iCloud Drive** keeps songs on the iPhone and the Mac in step. Each song is a folder of plain files
  (`song.json` and an `audio/` folder of lossless .m4a recordings) in the Songbook folder in Files and
  Finder, so a recording can be dragged straight into another app.

## Building

Builds are local, never on Expo's servers.

```bash
npm install
npm run ios:device   # build the development build in Xcode and install it on a plugged-in iPhone
npx expo start       # the dev server that build loads from
npm run verify       # tsc, the tests (also in UTC+14), git status
```

**The first build** needs the iCloud container registered to your Apple developer account. If Xcode
reports a problem with `iCloud.com.fdsimms.songbook`, open `ios/Songbook.xcworkspace`, go to the
Songbook target's Signing & Capabilities, and under iCloud tick that container (or add it with +).
Once it's registered, later builds don't need this.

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
- `modules/song-files`: coordinated file access to the songs folder in iCloud Drive (Swift).
- `targets/share`: the share extension (Swift), added to the Xcode project at prebuild by
  `plugins/withShareExtension.js`. It and the app share the App Group `group.com.fdsimms.songbook`.

CLAUDE.md has the rules that come with each part.
