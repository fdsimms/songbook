# Tinpan

A personal songwriting app for iPhone and Mac: record ideas, stack takes on tracks, and keep
the lyrics (with chords) beside the recordings. No instruments and only a few effects: the
microphone, the songs, and a timeline to line tracks up on, plus a way to turn a recording into a
synth.

## What it does

- **Songs** hold lyrics, chords, key, tempo, notes and a status (idea, writing, demo, done). Search
  finds a song by its title, tags or any line of its lyrics. New song opens on an empty page with the
  cursor in it; tap Name this song when it has a name, and Add key, tempo and more when it has those.
- **A sample song** is there the first time Tinpan opens, with a note on each tab about what to try. It
  can be changed or deleted like any other, and isn't added again.
- **Covers**: mark a song as a cover in Song details and give it an artist and the key the original is in. The song list can show just originals or just covers, and a cover's artist is searchable and printed on its chord sheet. A recording of the original can be added as a **reference** (any song can have one, see Compare with a reference), from the music library (songs you own, not ones Apple Music protects) or by sharing it to Tinpan and choosing As a reference. It plays with speed and key like a take. On the Tracks tab it sits on a reference track that you can loop a section of and record along with, and it's left out of Share mix and Merge tracks. A cover can also **link to the original on Apple Music** (Song details, Original recording): Tinpan searches Apple Music for the title and artist, you pick the song, and Play streams it with your subscription, with a bar under every screen to pause or move to a part. That is only a link: the audio stays with Apple, so it can't be looped, sped up or recorded along with, which is what a reference take is for. It's off until Settings, Apple Music is turned on, since searching sends the title and artist to Apple.
- **Takes** are every recording made for a song, like a voice memo list, grouped under the track each one
  is on, with the recordings on no track at the top. Record a take counts in and clicks along like a new track
  does when the song has a tempo, and the take starts on the first beat. Tap a track's header to close or open it (Collapse all
  does every one), and a long song shows each track's playing take and its newest few, with Show more for
  the rest and a search box. Star the good ones, add a
  note, and show only the starred ones. Mark a moment ("great line") while a take records or plays:
  marks show on the take and on its clips on the Tracks tab, and tapping one plays from there. Compare two
  takes by switching between them a few seconds before the same moment. Swipe a take left to pick several (tap more, or drag down the dots to paint a run) and delete them together.
  A deleted take waits in Recently Deleted, under the takes, for 30 days.
- **Keeps playing**: the song or a take goes on playing when you go back from the song (and so does
  a song's mix played from the song list (its latest take while it has no tracks), or a scrap played in Scraps), with a bar
  at the bottom of every screen to stop it or open the song again, and with the phone locked or
  another app open. With another song open it's one line over that song's player instead, only while it plays (paused, it
  waits on the song list), and once it plays to its end the bar goes. The lock screen, Control Center and headphones show the song and can pause it,
  jump 15 seconds back or forward, or move to a place in it. A recording still stops when you leave
  the song, and is saved. Record an idea from Control Center stops what is playing on like this.
- **Undo and redo** every edit to a song (⌘Z and ⇧⌘Z on the Mac) while it's open. Undoing a recording
  takes it off the timeline and puts back what it was recorded over; the take stays in Takes.
- **Too loud**: the meter says so while recording, and a take that clipped says where.
- **Recording settings**: pick the microphone (the iPhone's own, a headset's or a USB interface;
  Bluetooth ones aren't offered, since they turn what you hear down to phone-call quality), record in
  stereo on the iPhone's own microphone, leave out the phone's processing for speech, and set the input
  level where the microphone allows it. Recordings are 24-bit lossless, and each file stays exactly as
  the microphone heard it: a quiet recording from the iPhone's own microphone plays turned up, without
  the file being changed. A punch-in plays as loud as the take it punches into, and every loop of a loop
  recording plays at one level.
- **Write down the words** of a sung idea: speech recognition turns a take into lines to check and
  add to the lyrics. It runs on the device only; where the device can't do that, Tinpan says so
  rather than send the recording to Apple.
- **Tracks** put takes on a timeline. A track's panel lists its takes under "Plays on this track": tap one to play it
  instead (the one it replaces stays in the list to go back to). Record a new track while the others play, with a
  count-in and a metronome; it lands lined up with what you heard. Press Record while the song is already playing and
  recording joins in there, with no count-in. Tracks and clips can be moved, trimmed, added and deleted while the song plays, and
  you hear the change as it goes on; only a recording locks them. Drag a track by its name (hold it first) between two others to put
  it there, or onto a group to put it in it; Move up, Move down and Duplicate are in the ⋯ of its panel. Mute, play one track alone, set
  volume (drag the fader along the bottom of the track's header, double tap for 0 dB) and left/right (the yellow knob beside its buttons, double tap for the center), each showing its value beside your finger while you drag, and move (hold a clip until it lifts, then drag it along its track, to another one, or onto New track for one of its own; a dashed outline shows where it lands, and it takes that track's volume and effects), trim (drag an edge), fade in and out (drag a dot in its top corners), cut an open clip by drawing a line down through it (on the nearest grid line while Snap is on). A volume or effect line moves and copies with the clip it's over (Lines move with clips in the Snap menu turns that off). Snap snaps trims, drawn cuts, the loop range, the playhead and comp picks to bars, beats, eighths, sixteenths or eighth-note triplets, picked beside the Snap button and kept on this device; a clip moved with it on goes by whole steps, so one that starts just before the beat still does. Split or duplicate a clip, or open its settings (the buttons above the timeline). Select there picks several clips, on any track, to duplicate, move or delete together. A clip moved, duplicated, pasted or trimmed over others on its track plays in place of them: they're trimmed or split around it, with a short crossfade at each edge, and one Undo puts them back. Copy puts a clip, or the picked clips, on the clipboard, and Paste puts them at the playhead, on the track whose name you tapped (clips copied from several tracks keep their tracks), in the same song or another one, which gets a copy of their recordings; on the Mac, Command-C, Command-X, Command-V and Command-D copy, cut, paste and duplicate. Zoom the timeline with the − and + buttons, or pinch it with two fingers. While the
  song plays, each track's volume fader, in its header, fills with how loud the track is, and a meter under the clock shows
  the whole mix and says when it went over full volume. On a phone held upright each track is only its picture: tap one for
  its volume, mute, solo and record above the transport, and Sound for the rest. Drag the column of tracks sideways, from anywhere
  on it but a fader or knob, to show more or less of it: each track's name with mute, solo and record, or all its controls (on a
  phone held upright the pictures alone too). The size is kept on this device.
- **Words over the tracks**: a row along the top of the timeline shows each lyric line, with its chords, where the take on
  the timeline sings it (from the words Tinpan heard in it), and a ball that bounces along them while the song plays. A line
  Tinpan hasn't heard is in gray, since where it goes is a guess, and has no ball. The quotation marks beside Section
  hide the row.
- **Mixer**: in a wide window it's in a drawer along the bottom, beside the picked track's effects and its beat or notes.
  On a phone, the sliders button at the top of the Tracks tab opens it. It shows every track as a
  strip side by side, scrolling sideways: its fader and meter, left and right, mute and solo, how much
  goes to the song reverb and song echo (turn its knob, or tap the number to type one), and the effects that are on, in the order they play. Tap an
  effect to open it, or a strip's name for the track's panel. The song reverb, the song echo and the
  whole mix have strips at the end, and Compare, Mix versions and Check the mix are above the strips.
  On a phone, Timeline switches back.
- **Slide the sound**: in a clip's panel, turn it on and drag the clip to play a different part of its recording.
  The clip's edges stay where they are, and the rest of the recording shows faintly past them.
- **Stretch**: in a clip's panel, turn it on and drag either edge of the clip to play it slower or faster at the
  same pitch, from half speed to twice as fast, so a phrase reaches the bar line it should. The edge lands on the beat while Snap is on, and
  the clip says where it is and the speed. **Make it exactly** picks a length in bars (or beats, for a short clip), and the
  Speed can be typed. The recording is kept: stretching again starts from it, and **Back to the recorded speed** plays
  it as it was. Drums and Keys clips follow the song's tempo already, so they have no Stretch.
- **Fades**: in a clip's panel, give the fade in and the fade out a shape each: Round, Straight, Steep or S-curve.
  The clip draws the curve. Picking a shape where there's no fade makes a short one.
- **Exact times**: in a clip's panel, where it starts, its edges, the sound inside it and its fades, in steps of a
  millisecond, 10 milliseconds, a tenth of a second or a beat. Hold − or + to keep going.
- **Clip volume**: in a clip's panel, turn one clip up or down in 1 and 3 dB steps, before the
  track's effects, so a quiet line or a take recorded hotter than the rest can be matched by ear.
  Split at the playhead first to change one line. The clip's waveform follows, with its dB on it.
- **Tighten to the beat**: in a clip's panel, cut the clip (or every clip on its track) where each
  note starts and move each note toward the nearest beat, eighth note, eighth-note triplet or
  sixteenth note, from Light (takes the edge off) to Full (exactly on the grid). Eighth and sixteenth
  notes can swing, on the same scale as a drum beat's swing, so a shuffle stays a shuffle. Each cut gets a short crossfade, and nothing is stretched, so the notes sound as they
  did. It needs the song's tempo, and it works best on clear notes played to the click: drums, bass,
  strumming. Undo puts the clip back. **Several tracks** finds the notes in the open clip, cuts the other tracks you check at the
  same moments and moves them by the same amount, so two microphones on one guitar stay together. The tracks in the
  same group start out checked.
- **Volume** in dB, from silent and -60 dB up to +12 dB, so a quiet take can be brought up past how it was
  recorded. Tap the number beside a volume, send, input level, click volume, duck or swing slider to type it (e.g. -4.5), and double tap the slider to put it back to 0 dB or none. Under **Over the song**, pick Volume, Left and right, Song reverb send, Song echo send or the amount
  of an effect that's on (reverb, echo, distortion, saturation, or the filter's brightness) and turn on
  its line to draw it on the track's lane: tap to add a point, tap one to move it or change it. A
  volume line goes up and down from the track's volume, and its bottom is silent, so a fade drawn to it
  ends in silence; every other line sets its value, and the
  slider waits ("Follows the line") until the line is off. They play as drawn, in playback, Share mix,
  stems and Merge tracks.
- **Effects** on a track: reverb (room, hall, plate or cathedral as a starting point, then its length,
  a wait before it starts and its tone), echo timed to the song's tempo, an EQ of up to six bands
  (each a bell, a low shelf or a high shelf, dragged on a graph or set with sliders) and a low cut for
  rumble (off until you turn it on), compression with a fast, medium or slow
  attack and release, a de-esser that turns down sharp "s" sounds, a gate that silences the gaps between phrases, saturation (rounds off the loudest
  moments and adds warmth, like tape or a tube amp), distortion (all 22 of Apple's distortion sounds, in six kinds: drums, broken speakers, lo-fi, fuzz, echo and voice), a guitar amp with its speaker (Clean, Crunch or Lead, for a guitar recorded straight from an interface), an auto-wah (a wah pedal that moves with how hard each note is played), a transient shaper (turns the start of each note and its tail up or down), a bitcrusher (fewer bits and a lower sample rate, for a grainy, old-sampler sound), a synth's resonant low-pass filter, which can sweep down and back up every few bars in time with the song, and stereo width, which
  spreads left and right further apart or draws them together (a stereo recording, or the reverb and echo on one from a single microphone). They never change the recordings, and
  they're heard in playback, Share mix and wired headphones while recording onto the track. The Sound button on the
  New track row gives a recording onto a new track one of the same sounds, or one of yours, before you record it: you hear yourself
  through it in wired headphones, and the track starts with it.
  Behind the EQ's curve is how loud each pitch is: what you hear from the track while the song plays,
  and its recordings over the whole song when it's stopped. A pitch that stands out all through the
  recordings shows as "Rings out at 420 Hz", with Cut it to add a narrow cut there.
  Effects shows a card for each of a track's effects, plugins included, numbered in the order they play, with its main
  knob. Tap a card's name for the rest of its settings and a picture of what it does to a sound, which changes as the
  knobs turn (in a wide window, the picture is always there), or touch and hold it to drag it earlier or later (compression
  before an amp plugin, say, or EQ after distortion). Each one hears what the one before it made. The
  ones that aren't used wait under Add an effect. On a phone they open under the track, and in a wide window they
  sit side by side in the drawer along the bottom. Drag the handle up to make either taller.
- **Real room** on a track: put the phone in a stairwell, a bathroom, a glass jar or a piano, and Tinpan plays the
  track out loud there, records what comes back and lines it up with it. Amount blends the two. Times through, up to
  five, plays each recording back into the room, so the room takes over a little more every time; all of them are kept, to
  move between while the song plays. Every room recorded for a track is kept too, under its own name. Moving, trimming or
  splitting a clip doesn't mean recording it again. It comes before the track's other effects and never changes the recordings. It
  takes as long as the track does, once for each time through, and the microphone hears whatever else is going on. The phone's voice
  processing is always off for it, so the room is recorded as it sounds.
- **Turn down under another track**: a track can go down a few dB while another one sounds and come
  back up in the gaps, so a guitar makes room for the vocal without being turned down all song. It
  follows how loud the other track's recordings are, and the dips show on the track's lane. It's heard
  in playback, Share mix, stems "As in the mix" and Merge tracks. Or it can go down **on each hit** and
  come back up before the next: a pad or bass that pumps with the kick, as in house music. Pick which
  drum it follows and how quickly it comes back up. A Drums or Keys track's hits are known exactly; in
  a recording they're found from its loudness.
- **Song reverb**: one reverb every track can send some of itself to, so the parts sound like they
  were played in one room. Its strip is in the mixer on the Tracks tab, with its volume (up to 0 dB) and how much of each track goes to it.
- **Song echo**: one echo every track can send some of itself to, timed to the song's tempo, so the
  parts repeat in time together. Set the time between echoes, how many repeats and how bright they
  are. Its strip is in the mixer, after Song reverb, with its volume; a Song echo send line pushes it up on one phrase.
- **Compare with a reference**: add a finished song you'd like yours to sound like (from the music
  library, or shared to Tinpan As a reference), and switch between it and your mix while the song plays,
  with the A/B button by Play or in Compare above the mixer's strips. The reference plays as it is, without
  your effects or the whole mix, and with Same loudness on it's turned to match how loud your mix is,
  measured the way Share mix measures. Compare shows how loud each pitch is in both and says where they
  differ most ("More around 300 Hz"). The bar says when you're hearing the reference.
- **Whole mix**: an EQ (the same as a track's, its spectrum the whole mix while the song plays), saturation, Glue (a gentle compressor) and stereo width on every track at once, after the
  song reverb and song echo, and before Share mix sets the loudness. Its strip is the mixer's last. Hear in mono
  there plays the song in mono while it's on, to check nothing disappears on one speaker; it isn't saved
  and Share mix stays stereo. Match loudness, under it, plays the song at about streaming loudness: the mix is
  measured once the way Share mix measures it, then played through that gain and a limiter, so a quiet phone
  recording isn't much quieter than other music. It is a setting of this device, off by default, and it only
  changes what you hear. A song played from the song list always plays this way.
- **Comping**: make one part from the best bits of several recordings of it. Tap the number by a
  track's name to see its recordings as lanes under it (every loop of a loop recording, and anything
  recorded over since), then drag across one to use it for that stretch, or tap for the whole bar.
  Recording again over part of a track plays the new recording there and keeps the old one as a lane,
  so nothing is lost. The joins fade over a moment so they don't click.
- **Note tracks**: notes you can edit, played on one of the synth sounds (Bright, Hollow, Soft, Warm, Organ, Electric piano, Piano, and
  a noise sweep up or down for building into a chorus, as long as the note it's on),
  picked from a list that plays each one as it's tapped. The list also has the instruments from other apps on this
  device (Audio Units, the synths and pianos that work in GarageBand), and Find instruments, a short list of ones to
  get from the App Store. The one picked has its presets and its own controls under it, there and on the track, where Play plays the
  track's notes over and over as you change them. Tinpan plays the notes through it into the track's sound, so the song
  still plays on a device that doesn't have the instrument; only a change to the notes waits for one that does. Open a
  take and tap Notes, under Make a new version: it listens for the notes (one at a time, or chords) and makes a
  Keys track from them, lined up with where the take plays. The track is made into sound on the phone
  whenever its notes or its sound change, so it mixes, shares and merges like any recording, up to 10 minutes.
  Nothing is recorded onto it. Add synth track (under + on a phone, or a tap on New track, with Add audio track and Add drums) makes an empty Keys track and opens where notes
  are entered by hand, and Edit notes on the track opens it again. The notes open under the tracks, in the track's color,
  with the song's chords over the bars. A phone opens a step grid: a row for each
  note of the song's key and a square for each sixteenth note, tapped on and off, with arrows for the
  octave and Longer notes to tap where a note starts, then where it ends. A wide window opens a piano roll: tap to add a note, drag
  to move it, drag its right end to change its length, with a snap to the beat, and octave and remove for the note picked.
  A bar under each note is its loudness: drag one up or down, or drag across them to draw a line (a small phone has a knob for the
  picked note instead). Select picks several notes, tapped
  one by one, with a box drawn around them (hold an empty spot, then drag; a mouse just drags) or a whole bar at a time by dragging
  along the bar numbers, to move, turn up or down, shift an
  octave, duplicate or delete together, or to copy and paste at another bar, on another Keys track or in another song.
  Pinch the piano roll sideways for more or fewer bars, and up and down for taller or shorter rows; a wide window has buttons for both,
  and a keyboard Command with + or - (and Shift for the rows). Show notes from, in its menu, draws another Keys track's notes pale behind
  yours, in that track's color. Move notes onto the grid moves the picked notes, or every note, toward the beat by the Strength you turn,
  with Swing and their ends too if you like, while the song plays, and Done is one Undo. A switch at the top changes between the step grid and the piano roll. A tapped note is heard at once.
  Play, the switch's third choice, is a keyboard to play the track live, in its sound and through its
  effects, while the song plays or not; Play the keys on the track opens it too. It fits as many keys as the window is wide (three octaves or more on a phone turned
  sideways), takes chords and a finger slid along the keys, and the track is heard while it's open,
  even muted or with another track soloed. Effects, beside the sound, puts the track's effect cards over a shorter keyboard, so they're
  changed and added while you play. Record (on a phone the big red button, which goes back to the microphone when the
  keyboard is closed; in a wide window the one over the keys) plays the song from the playhead after
  the count-in (or records at once while it plays), and Stop adds what you played to the track's notes,
  exactly where you played them; one Undo takes them back off. With Record off, what you play is remembered
  all the same, and Keep adds the last run of it as if Record had been on: everything since the
  song last started or stopped, where you played it along with the song, or from the playhead, spaced as
  you played it, with the song stopped (a pause of more than five seconds starts a new run). While a keyboard is open, a MIDI keyboard
  plugged in (or paired over Bluetooth) plays it too, its sustain pedal included, and the screen names it.
  On the Mac, or with a keyboard attached, the letters play it the way a piano is laid out: A to ' are the
  white keys and W E T Y U O P the black ones, printed on the keys they play under a line in the track's
  color, with Z and X moving them an octave and C and V playing softer or louder. Notes played either way
  light up and are recorded like a touch. Bring in a MIDI file, in a Keys track's Notes card, brings in a MIDI
  file's notes, on the song's beats when it has a tempo, keeping their rhythm (so a file in the song's time
  signature has its bar 3 on the song's bar 3, and the card says when the file's bars are another length and
  don't line up), and at the file's own times when it hasn't. A file with several parts opens a sheet to pick
  them from, and each goes on a Keys track of its own, named after the part (the track it was opened from takes
  the first when it has no notes), or all of them on the one track. In a file with a single track, each MIDI
  channel is a part. When the track already has notes, putting them on it asks whether to replace them or add to
  them. The sheet offers the file's tempo and time signature too: on when the song has no tempo, off when it has
  its own. One Undo takes it all back. Add tracks from a MIDI file, in the Tracks tab's Add menu, does the same
  without a Keys track to start from. Drum notes on MIDI channel 10 are left out, and it says how many. Share as a MIDI file writes the track's notes at the song's tempo and time signature, so
  they land on the same bars in another app, and brought back they land where they were, a pickup included.
  Notes that would start before the song does are left out, and the card says how many.
- **Drums**: a drum machine track. Add drums on the Tracks tab and give each section its own beat (and one
  for the bars outside them) on a grid of steps: kick, snare, clap, hat, open hat and tom, a tap for
  a loud hit, which fills its square, another for a soft one, which is smaller, and a third to clear it. Add a sound adds a crash, a tambourine, a shaker or sleigh bells, or files of your own, a row each (up to
  10 seconds; they're copied into the song, so they sync with it). On a Mac or iPad you can also drag
  files from Finder or Files onto the grid, or onto a row's name to use one on that row. Touch and hold a hit
  to set its loudness (1 to 127) or roll it. Tap a sound's name to hear it and open its settings: mute, solo, its
  loudness in every beat, left or right, moving it to a track of its own, or taking it out. There too you can
  play your own file on a row: Edit sound trims where it starts and ends, tunes it, sets its attack, fade out
  and brightness, plays it in reverse or duller when hit softly, and picks what stops it (a closed hat an open
  one). Add an effect puts an effect on one row alone, inside the drum track. From a folder, under Add a sound,
  plays each file in a folder before you pick the ones to add. Under the track's sound, your own sounds can be saved as a kit and
  used in any song. The button at the top that says Tinpan kit picks what the beats
  play on: Tinpan's kit, or a drum app on this device that works as a plugin, with its presets and controls. In an
  app each sound plays its usual note, and you can change it a note at a time, on pads, or by hitting a MIDI pad.
  Picking an app moves 808 notes to a track of their own, and the song still plays on a device without the app. The
  tap pads and a MIDI pad or keyboard play whichever sound is picked, and add hits to the beat while the song plays. Replace a beat with a ready-made one (Rock, Pop, Four on the
  floor, Hip-hop, Shuffle), add swing, and add a fill for a section's last bar. In a wide window the beat is in the drawer along the bottom. An 808 bass has a grid of its own, two octaves
  shown one at a time: tap a note, and tap it again to slide into the next. Drive adds higher tones so it's heard on
  a small speaker, and Slide sets how long a slide takes. The sounds are made on the
  phone, and the track is made again in the background whenever a beat, the tempo or the song's
  length changes, so it mixes, shares and merges like any recording. While you record a track, the
  beat goes on for a minute past the end of the song, so you can play on. It needs a tempo.
- **Clean up**: take out a recording's steady background hiss and a 50 or 60 Hz mains hum (from a
  cable, an amp or lights). Hiss goes from Light to Strong; the noise is learned from the quietest parts
  of the recording, and the hum found there is shown. Turn it on first in a track's effects, before
  pitch correction, and everything on it is cleaned in the background and played cleaned, in Share mix
  and Merge tracks as well (stems "As recorded" leave it out). Or make a cleaned version of one take, as
  a new take, from the Takes tab, and put it on its track in place of the original. A stereo recording
  stays stereo.
- **Louder version**: a recording that came in quiet can be turned up for good. Open the take on the Takes tab and
  tap Louder, under Make a new version: it makes a new take with its loudest moment just under full volume, and
  you can put it on its track in place of the original. A silent take, or one already that loud, is
  refused with the reason.
- **Mix versions**: keep the mix under a name ("Louder vocal"), try another, and switch between them
  while the song plays to hear which is better. A version keeps every track's volume, pan, mute,
  lines, effects, plugins, group, pitch correction (on or off, its key and Strength, or Speed and
  Amount) and which room Real room plays through, with the song reverb, the song echo and the whole mix, but not the clips, Clean up or the
  notes changed with Edit notes, which stay with the track whichever version plays. A track whose pitch
  correction a switch changed is tuned again in the background, and the panel says "Tuning" until it's
  done. A version saved before versions kept pitch correction leaves it as it is, and says so. After a
  change, Save changes keeps it in the version and Revert to saved puts the saved mix back; undo goes
  back after either. Above the mixer's strips, beside Compare.
- **Check the mix**: plays each track and the whole mix through once without sound, then goes through
  six checks, each passed or flagged: tracks crowding each other (strongest at the same pitches), a
  track ringing at one pitch, a track or the mix thinning out in mono, recordings that clipped, the
  mix leaning to one side, and how hard Share mix's limiter will work. A flagged check's button goes
  to the fix: an EQ cut added to the track (undo takes it back), the track, or Whole mix. Above the mixer's
  strips, beside Mix versions.
- **Group tracks**: put several tracks in a group (the backing vocals, the drums and a shaker) and
  they play through it together, so its volume, effects, plugins and song reverb send act on all of
  them as one sound. A group is a row among the tracks, with its own mute, solo and meter, and its
  tracks under it. Pick a track's group in its panel, or drag the track onto the group. Share's Each track can make one file of a group.
- **Pitch correction**: pull each sung note toward the nearest note of a key: major, minor, major or
  minor pentatonic, blues, the modes (Dorian, Phrygian, Lydian, Mixolydian, Locrian), or all twelve
  notes. Simple has one Strength slider from Natural (slides and vibrato left alone, long notes
  steadied) to Robot (every note snapped at once); Detailed has Speed and Amount. Turn it on as the
  first effect on a track, and everything on it, new recordings too, is tuned in the background and
  played tuned, in Share mix and Merge tracks as well (stems "As recorded" leave it out). Or make a
  tuned version of one take, as a new take, from the Takes tab. A stereo recording stays stereo.
- **Editing notes**: Edit notes, under a track's pitch correction, shows each take on it as notes on
  rows of pitches, with the line each note will be heard at. Tap one to move it up or down the key,
  take out its drift, change its vibrato, start it earlier or later, make it longer or shorter, split
  it in two or join it back, or reset it; Undo in the editor takes back the last change. Show notes
  on the Tracks tab puts a row of the track's notes under it, in time with the others; tap it to
  edit the note there. Loop plays the picked note round and round, on its own or with the other
  tracks, with up to 2 seconds of the song on each side (kept for each song); a change made while it
  loops is heard from its next time around. Hear plays a plain tone at the note's pitch, and a line
  across the notes shows where the song is while it plays.
- **Tab**: write a guitar track's tab by hand. A track's Tab section has Show tab on the Tracks tab, which
  puts a row of six strings under the track with a fret number where each note falls, in time with the
  other tracks, and Open Tab editor. Tapping the row opens the editor at the bar there. The editor shows one
  bar at a time: tap a string and a beat, then a fret on the pad (0 to 12, or 12 to 24 with the button
  beside it), or x for a deadened note. Hammer-on, Pull-off, Slide and Bend mark the picked note. A note
  sounds as you write it, and Play this bar plays the bar. The tuning and capo come from Song details, and
  frets are written as played with the capo on. To fill a tab without typing every fret, Write from the notes
  (on a Keys track) or Write from the recording (it hears one note at a time, so a melody or single-note
  riff works best) chooses the strings and frets that keep your hand moving least, and Paste tab reads text
  copied from a tab site: six lines, the highest string on top, from the bar you pick, with the spacing
  becoming timing. Each says what it left out. The tab is for reading and practicing, so it makes no sound in
  a mix, and it needs a tempo to place notes on the bars. Drums tracks have no tab, since they have no
  strings. Claude can read a song's tab with `get_tab`; no tool writes it.
- **Plugins**: put a track through effect plugins from other apps (Audio Units, the kind GarageBand
  lists), such as an amp sim for a guitar recorded clean from an interface. A new one plays after the
  plugins already there and before the track's own EQ and the rest, and the Order list moves it.
  They're told the song's tempo, time signature and where bar 1 is, so an arpeggiator or a synced echo inside one
  keeps to the song. Each has its own switch, its presets and its own controls (saved with the song). They're heard on playback,
  in Share mix and Merge tracks, and in wired headphones while recording onto the track; stems "As
  recorded" leave them out. A plugin that isn't installed on a device is skipped there, with a note
  saying so, and its settings are kept. Add an effect also has Find plugins: a short list of effect apps
  (amp sims, reverbs) that each open their App Store page, since Tinpan can't install a plugin itself.
  It's off until the first View is allowed, or Settings, Find plugins.
- **Punch in**: record over just one section of a track (Record over this, in the section's panel), or
  the loop range (Record over the range, holding the Loop button). The run-up before it is the count-in's
  bars (at least one), and it plays on a bar past the end (3 seconds without a tempo) so you can finish the phrase; only the stretch
  replaces what was there. The new part crossfades with the old one at each end, so the joins don't dip.
- **Merge tracks** into one take on a new track (effects, volume and left/right included), and the
  merged ones are muted, not deleted. A merge that would clip is mixed quieter and the new track's
  volume turned up to match, so it plays as loud as the tracks did.
- **Synth versions and pads**: Tinpan listens for the notes in a take and plays them on a synth
  (bright, hollow, soft, warm, organ, electric piano or piano), as a new take that lines up with the first and can go on a track
  beside it. Or it holds the sound at one moment of a take (a chord ringing) as a pad, for a few bars
  or seconds. Both are worked out on the device, and the take they came from is never changed.
- **Work out the tempo and key**: in Song details, Work out key (under Key) and Work out tempo (under Tempo) listen to a take (the newest, or any take you pick from a list showing each one's date, length and note) and offer a key or a tempo with a Use button. Asking for the second one for the same take reuses what the first heard. It says how sure it is and, for the key, the relative major or minor it could also be. For the tempo it also offers half and double time, each with its own Use, since listening can't tell those apart. It is a guess, best on steady strumming or a clear melody, and nothing changes until you tap Use.
- **Metronome**: set the tempo by typing it or with Tap tempo, play the click on its own to practice
  to, and set how loud it is. The count-in plays even with the metronome off. A typed tempo is set
  when you leave the field, and a tapped one once you stop tapping. Changing the tempo keeps Keys notes,
  tab, Drums beats, sections and the loop range on their bars and beats (one Undo puts them back). With recordings on the
  timeline it asks first: move them to the new bars, or leave them where they are. The metronome can be turned on and off
  while the song plays or records.
  In 6/8, 9/8 and 12/8 the tempo is typed, tapped and shown in dotted quarters ("46 BPM (dotted quarter)"),
  up to 300 a minute, and the click can play every eighth or only the dotted quarters (Click on, under the
  time signature); the bars and groups are accented the same either way. Going between 6/8 and 4/4 keeps the
  beat you feel: 6/8 at 46 dotted quarters becomes 4/4 at 46.
- **Bar 1**: when a song's first downbeat isn't at its very start (a pickup, a take sung before the click,
  a reference with an intro), Bar 1 starts at in Song details moves bar 1 there: Set to playhead, or Song
  start to put it back. The bar lines and numbers, Snap, the metronome and count-in, Drums, tab, the Keys
  grid, Tighten, inserting and deleting bars, the filter's sweep, Chorus, Tremolo and Phaser, and the tempo
  file sent with stems all count from it, and the time before it is bar 0 (then -1), which the tab and the
  Keys grid show as bars of their own. Recordings stay where they are; Keys notes, tab, sections and the loop range move with their
  bars, and a change that would move one before the song's start is turned down with the reason. Work out
  tempo also finds the take's first strong beat and offers Start bar 1 there.
- **Sections** mark a verse or chorus on the timeline. Loop one to practice over it, or record loop
  after loop: each loop is kept as its own take, the last full one goes on the track, and the clip
  can switch to any other loop. Moving the playhead inside the loop goes on round it, and outside it turns Loop off and plays
  straight on. With a clip open on the Tracks tab, Loop above the timeline makes a
  section as long as the clip and loops it; tap Stop loop to end it. The section stays on the timeline.
- **Lyrics follow playback**: a heading in the lyrics like `[Chorus]` goes with the section of the
  same name on the timeline, so the block of the part playing turns bright and is kept in view, and the Play button on a
  block plays from there.
- **Repeat a section**: a heading with no lines under it, like a second `[Chorus]` (or `[Chorus x2]`), repeats the chorus
  written out above it, so it's written once and a change to it shows everywhere. The Sections bar's
  Repeat Chorus puts one in. While you write, a heading says what it repeats; the Lyrics tab, Learn, Perform and the
  printed sheet write its lines out.
- **Speed and key**: play the song and its takes slower (down to half speed) without changing the
  pitch, or up to six half steps higher or lower, to learn a part or find a key. Recording, the click
  on its own and Share mix stay at the real speed and key.
- **Record an idea from anywhere**: Record an idea on the song list (⌘R), a Control Center and Lock
  Screen control, the Action button, Shortcuts and Siri ("Record an idea in Tinpan") open Scraps
  recording, so a quick idea doesn't need a song yet.
- **Share** (first in a song's More menu) sends the lyrics and chords as text with the chords above the words,
  as a ChordPro file for other chord sheet apps, or printed or saved as a PDF, and the recordings as one
  mix or a single take. A recorded scrap has a Share button of its own.
- **Sharing the mix**: a whole song mixed down to one .m4a (mute and solo included, and Share says which tracks
  they leave out), or a single take as recorded. The mix can be left as mixed (turned down only as far
  as keeps its true peak at -1 dBTP) or brought to a streaming loudness (about -14 LUFS) or louder (about -9),
  with a limiter holding the true peak (between samples too) at -1 dBTP, and says how loud it came out.
- **Stems**: each track as its own 32-bit float WAV, all starting at the song's start, as they sound in
  the mix, as recorded, or both (two files a track), sent together in one share sheet for finishing in
  another app. With them goes a MIDI file of the song's tempo, time signature and sections (as markers),
  so Logic's bars line up with the song's when it's imported first with its tempo. When bar 1 starts after the
  song's start, the file starts with a short bar as long as the time before it, and Share says which bar of
  Logic's is the song's bar 1.
- **Tracks back from Logic**: the Tracks tab's Add tracks from files puts each picked audio file on a
  new track of its own from the song's start, the way Logic exports a project's tracks. Files named like
  the song's own stems start unpicked, since Logic exports those back too. A file shared to Tinpan can
  go on a new track the same way (Add to a song, On a new track).
- **Alarm sound**: one section as a clip of up to 29 seconds that fades out at its end, at the mix's
  loudness, to share to dundundun as an alarm sound.
- **Tuner**: a chromatic tuner for a guitar or a voice, in the song screen's More menu. It shows the
  song's guitar tuning as six strings to tune to, the one being played marked, and its reference pitch
  can be set from A4 = 430 to 450 Hz.
- **Hear yourself** in wired headphones while recording, when that's on in Settings, even onto a track that's muted or silenced by a solo.
- **Record without headphones**: over the iPhone's speaker the microphone hears the song as well as you. When you stop, the song
  is taken out of the recording, on the phone, and the version without it plays on the track ("Take 7, song taken out").
  The recording stays in Takes as the microphone heard it, and Undo puts it back on the track. Settings, Recording
  turns it off. It takes out what the speaker played, clicks included; a voice stays as it was sung.
- **Keep what you just played** without having pressed Record: with Listen while the song plays on (Settings, Recording; off
  until you turn it on), the microphone listens while the song plays. When you stop, what you played is a dashed
  clip on the track a recording would go on, with Keep beside it, and a message with Keep anywhere the clip can't be seen.
  Keep makes it a take lined up with the song, one for each time round a loop, with the song taken out of it over the
  speaker. It holds the last thing you played, up to 10 minutes, until you play along again or close the song, and deletes
  what you don't keep. If you were quiet, nothing is offered. It doesn't listen while the song plays over AirPlay, or at
  another speed or key.
- **From Voice Memos or Files**: share a recording to Tinpan, and the song list offers it, to start
  a song with or add to one as a take, as a take on a new track of its own, or as a reference. The share card also lets you rename it, start a song or add it
  to a recent song right there (done when you next open Tinpan), and open Tinpan.
- **Import lyrics and chords** (the + on the song list, or Import in a wide window) starts a song from words
  written somewhere else: a ChordPro file, or text with the chords typed on the line above the words,
  pasted or opened from Files. The title, key, capo and tempo are read when they're there, the song is
  shown as it will look before it's made, and anything that can't be brought in is listed.
- **Import audio**: Import audio, beside it, picks one or more audio files from Files (a
  GarageBand song exported with Share, then Song to Files, or its tracks one by one) and lists them
  under "From other apps". A song's Takes tab has Add audio files, which adds each file to that song as
  a take. GarageBand projects themselves can't be opened.
- **Play and record from the words**: the Lyrics tab has the same transport bar as the Tracks tab (back to the start, the clock, the metronome, Play and Record). Record goes onto the track the Tracks tab has armed, or a new track, and the bar says which.
- **Lyrics** are plain text with chords in brackets (`[G]Hello [C]there`), read as a block for each section with the chords over
  the words. Tap a line to type on it, right there on the page: the chords stay over their words, and move with them.
  The Lyrics tab's View holds the rest: Learn, History, the song's lyrics font, syllables, the rhyme scheme,
  stresses, the chord tray, Rhymes, Scraps, and Edit as text, which has all the lyrics in one box with the chords in brackets. The chords are transposed a half step at a time (the drafts with them), spelled for the key, or for
  the key the chords are in when the song has none. A chord can be written the usual other ways too
  (`[Cmi7]`, `[CΔ7]`, `[C7alt]`, `[am]`), and `[N.C.]` marks a bar with no chord. A key can be a
  mode (`D dorian`, `G mixolydian`). With a capo, or tuned down, chords can show as the shapes played;
  Song details also holds the guitar's tuning (Standard, Drop D, DADGAD, Open G, a half step down, or
  each string set by hand), and a tapped chord's diagram is fingered for it;
  they can also show as numbers in the key. The line being written shows its syllable count and
  stresses (every line can, while reading), and Rhymes finds rhymes and near rhymes, offline. A word
  the dictionary doesn't have is rhymed from a known word that ends the same way. A line can have
  other versions, to switch between: tap "1 more" beside it, or Versions while typing on it.
- **While you type**, the header folds away and a bar over the keyboard (under the lyrics in a roomy window) shows the line's
  syllables and stresses, with Sections, Chords, Versions and Tools. Done, or closing the keyboard, goes back to reading.
  Sections adds a heading after the one you're in, or repeats one. Chords puts a chord over the word the cursor is on, or takes it off.
  Tools, or a `/` on an empty line, has the writing tools. None of them writes a word for you:
  - **Loop** plays the music of the section you're writing, round and round (a second verse goes round the
    first one's until it has its own).
  - **Spotlight** fades the lines you aren't typing on.
  - **Shape** shows the line to match (line 2 of the first verse, for line 2 of the second) as a block for
    each syllable, taller where it's stressed, and fills them in as you type. Once a take's words are
    written down, the blocks are as long as they were sung, and Play goes round that line with a ball
    on the syllable being sung. Or tap a rhythm of your own to write to.
  - **Sounds** colors the words of each section that share a vowel, and which of those rhyme.
  - **Deal** picks three lines from Scraps that rhyme with the line you just wrote, or are as long. Hold
    on to one and deal again.
  - **Cut up** takes the line you're on and the one above it apart into words, with a scrap's words too if
    you like, to put together another way. What you make is kept as another version of the line.
  - **Timer** is an empty page for 3, 5 or 10 minutes, where delete doesn't work until the time is up. Then
    you pick the lines to put in Scraps. It's on the Scraps screen too, as Write without stopping.
- **Versions of the lyrics**: History, in the Lyrics tab's View, keeps a copy of them each day they change,
  and saves them under a name when asked ("Before rewriting verse 2"); a saved version stays until
  it's deleted. Any two versions can be compared line by line, and an earlier one restored (Undo
  takes it back). A draft is another copy of the lyrics to try an idea in, picked from the menu at
  the top of the Lyrics tab: the main lyrics stay as they were, and Perform, printing, Learn and
  lyrics following playback keep using them, until the draft is used.
- **Scraps**: a rummage bin for lines, titles and hummed melodies that aren't a song yet, with
  optional tags and search (Scraps, on the song list). Each has its own color, which a song started
  from it keeps. While writing, Scraps beside Rhymes puts a
  scrap's words into the lyrics at the cursor, or a recorded one into Takes, and saves the line being
  written to the bin. Start a song on a scrap makes a new song from it: its words as the lyrics, or
  its recording as the first take. A used scrap stays in the bin and says which songs it went into.
  A deleted scrap waits in Recently Deleted in Settings, with the deleted songs, until you delete it for good.
- **Guitar**: plug an electric guitar into an interface, such as an iRig, open the Guitar tab and play. There's
  no song to make first. An amp (Clean, Crunch or Lead, with Drive, Bass, Mid, Treble and Volume) and all of a track's effects
  shape it, and it comes with six sounds: Clean, Crunch, Lead, Slapback, Ambient and Surf. Change one and save it under a
  name of your own, which is then in every track's Sound menu too. An amp plugin installed on the device, such as ToneX, can take
  the place of Tinpan's amp. The tuner and the guitar's level are always at the top, and a click or a drum beat plays along at any tempo.
  Record puts what you play in Scraps, with the sound you played it with: the recording itself has no effects on it, so the
  sound can be changed later. The guitar stays on when you open a song, to play over it, loop a section or slow it down, with
  a line over the player to change its sound or turn it off. Recorded onto a new track there, the track gets its sound.
  Listen through the interface's headphone output. If you hear the guitar twice, turn off direct monitoring on the interface.
- **Learn** a song by heart: read it through with some words, all but their first letters, or all of
  them hidden (and the chords too), or go line by line, each hidden until asked for, with the line
  before as a cue. Tinpan keeps which lines you got, so the next run can go over the rest.
- **Perform**: the chord sheet large, with the screen kept on, scrolling by itself at a set speed or
  over the song's length (tap Scrolling), and each song keeps its own speed. The key, capo, tuning and tempo are over the
  words, and what's left to work on is behind the pencil. Turned sideways, everything over the words
  is on one line. Arrow keys and page-turner pedals move it, and in a setlist a press at the end of a
  song goes to the next one.
- **Setlists** put songs and breaks in playing order, dragged by their handles, say how long the set takes, and step through
  them in the performance view. Each song can have its own key, capo, length and note for that set.
- **Albums and EPs** put songs in track order, with a release date, notes and cover art picked from
  Photos, and say how many of their songs are done. A song on one shows its track number at the top
  of its Lyrics tab. Albums and setlists share a screen (the list button on the song list).
- **Merge into another song** (a song's More menu), for lyrics started in a new song when the music
  was already in another one. Its lyrics go after the other song's lyrics, its takes and tracks are
  added there, along with its sections, notes, tags and things to work on, and the other song keeps
  its own details, taking from it only those it hasn't set (no key, no tempo). Setlists, albums and
  scraps that had it point to the other song, and it moves to Recently Deleted, where it can be
  brought back. The other song's lyrics from before the merge can be restored from History, in its Lyrics tab's View.
- **Ear training** (the ear on the song list): name the step of the scale a note is, or which chord
  plays, after a short chord pattern sets the key, in steps from 1, 3 and 5 up to notes outside the
  key and finding 1 yourself. Each step adds one new note or chord, which comes up more often than the others.
  After the chords from outside the key come inversions (1/3, 5/7, 4/6 and 1/5), 7ths (5⁷, 4maj7, 2m7) and sus chords,
  each asked against the chord with the same bass note, so the bass alone doesn't give it away. You answer on a staircase of the key, where each step has its own
  color, and a ball hops back to 1 as the note walks home. A right answer ripples along the stairs and
  counts how many you've had in a row. You move on after 18 of the last 20 right, when the stairs turn into the
  steps around the one you finished and the ball hops up to the next. You can hear the right answer against yours, or after the
  key again when you got it wrong, and once you've answered, tap any chord or note to hear it. It also
  says which chord or note the number is in that key (in A, b3 is C major), and the ⓘ beside the key explains the
  numbers and plays each of them in that key. Your songs plays a line from one of your own
  songs (any with a key and chords) for you to name its chords, with
  the inversions you wrote (D/F#) once you've reached those steps. Progress is kept with the songs, so
  the iPhone and the Mac share it.
- **The song list** sorts by last edited, title or status, and offers again the ideas left alone for
  a month. A Home Screen widget shows the songs changed last, each a block in its color, and records an
  idea.
- **Search everything**: the song list's search field also finds settings, screens, scraps, setlists
  and albums, a few of them above the songs that match. Words you might use instead work too
  ("latency" finds the recording delay). Light or dark and the switches can be changed right in the
  result. Every other screen has a search button (⌘K on the Mac) that opens the same search as a
  sheet, with your recent searches and songs while it's empty. It also finds commands: New song and
  Record an idea anywhere, and in a song Play, Record a take, Speed and key, the tuner, Perform and
  Share. In a song you can type a change with its value, "tempo 92", "key Am" or "capo 3": it only
  happens when you tap it, and the row then says what it was, with Undo. In a song it also finds the
  song's own sections, takes, tracks, things to work on and panels (Song details, the lyrics font,
  Song reverb, Whole mix), and opens each where it is, with Loop and Play from for every section. With a track picked
  on the Tracks tab, the sheet opens on that track's commands: mute, solo, record on it, Clean up,
  duplicate, move up or down, merge and delete, and "volume -6" sets its volume.
- **Keyboard shortcuts** on the Mac (or with a keyboard): Space plays or stops, R or ⌘R records, Escape
  stops, K turns the metronome on and off and F marks a moment. On the Tracks tab C turns Loop on and off, M mutes the picked track, ⇧S
  plays it alone and S splits the open clip (plain letters play notes instead while a Keys track's keyboard is open). ⌘K searches, and on the song list ⌘N starts a song and ⌘R records an idea (⌘R again on Scraps stops it). Hold ⌘ on an iPad to see them.
- **iCloud Drive** keeps songs on the iPhone and the Mac in step. Each song is a folder of plain files
  (`song.json` and an `audio/` folder of lossless .m4a recordings) in the Tinpan folder in Files and
  Finder, so a recording can be dragged straight into another app. Scraps are files too, one each,
  in a `Scraps` folder beside the songs, and so are setlists and albums (with their cover art), in
  `Setlists` and `Albums`.
  A song changed on both keeps both changes, lyrics a line at a time. If the same line was changed on
  both, the one saved last stays in the song and the other device's lyrics are kept in History. What a newer
  version of Tinpan added to a song stays in it when an older one changes it.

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
iPad)" destination and run. In a wide window, or on an iPhone turned sideways, the song screen puts the lyrics beside the recordings.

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
- `modules/key-commands`: keyboard shortcuts, and the letters going down and up while they play a Keys
  track's keyboard (Swift, adapted from dundundun's).
- `modules/file-drop`: audio files dragged onto a view from Finder or Files (Swift).
- `targets/share`: the share extension (Swift), added to the Xcode project at prebuild by
  `plugins/withShareExtension.js`. It and the app share the App Group `group.com.fdsimms.tinpan`.
- `targets/widget`: the widget extension holding the Recent songs widget and the "Record an idea"
  control, added by `plugins/withWidgetExtension.js`.
- `.github/workflows/ios.yml` plays test sounds through the app's own effects and engine parts
  (`modules/song-audio/check`) and builds the app for the simulator, on one Mac runner, so the Swift is
  compiled on every change to it. `ios-retry.yml` starts it again, twice at most, when GitHub had no Mac for it.
- `src/core/wordsData.ts`: the pronouncing dictionary behind syllables and rhymes, generated by
  `scripts/build-words.mjs` from the CMU Pronouncing Dictionary (BSD-style license) and, for word
  order only, FrequencyWords (CC BY-SA 4.0). The script's header says where to download both.
- `src/core/licensesData.ts`: the licenses shown in Settings, Licenses, generated by `scripts/build-licenses.mjs` from what
  the app installs and `assets/licenses/`. Run it after adding, removing or updating a dependency.
- `assets/`: the app icon (light, dark and tinted), the launch screen's picture and the favicon, all drawn
  by `scripts/build-icons.mjs`. Change the drawing there and run `node scripts/build-icons.mjs`;
  don't edit the PNGs.

CLAUDE.md, and `.claude/rules/` for one area at a time, have the rules that come with each part.

## MCP for Claude

`mcp/` is a small MCP server that runs on the Mac, against the songs folder in iCloud Drive. It lets
Claude find songs and scraps, point out inconsistencies in a lyrics sheet (a chord spelled two ways, a
chorus that differs from its repeat by a letter, a line missing its chords), and tidy details (status,
key, tempo, capo, section markers, track names, take names, notes and marks, the to-work-on list,
scrap tags, and what's on a setlist or album). It never writes or suggests
lyrics, chords or musical ideas, and no tool can. It can start a song from lyrics you paste or hand it
(`import_song`), filing your words exactly as given and nothing else; give it one song per call. It can also
count and check the library (stats, lines repeated across songs, stray audio files), export a song as
text, duplicate or trash and restore a song, file scraps you hand it, and set the status on several songs
at once.

It can also help you learn to mix. Tell Claude how you want a song to sound ("the vocal is buried",
"I want it wider") and it reads how the song is mixed now (`get_mix`) and looks the goal up in a
guide to Tinpan's own controls (`mixing_guide`). Then it explains what's going on and which controls
get you there, by the names they have in the app and where to find them. You make the changes on the
phone: no tool can change the mix. `get_mix` includes each clip (where it plays and which take),
every line drawn over the song, the effects that are off, and which tracks play in each section.
It can't hear the audio, but `get_levels` measures how loud each track and the mix are in each
section from the recordings (before effects, so it compares sections rather than giving Share mix's
loudness; it uses the Mac's `afconvert` to read them), and `get_mix_check` reads the last Check the
mix you ran on the phone (the phone keeps it in `mixcheck.json` in the song's folder). `get_installed_plugins` lists
the effect plugins and instruments installed on each device, which the phone and the Mac each keep in a file of their own in
the `Installed plugins` folder, so it can say which plugin you already have suits a sound (it can't see a
plugin's own controls).

```bash
npm install --prefix mcp
claude mcp add tinpan -- /path/to/songbook/mcp/node_modules/.bin/tsx /path/to/songbook/mcp/src/server.ts
```

For Claude Desktop, add it in Settings, Developer, Edit Config (use your own path, and restart the app):

```json
{
  "mcpServers": {
    "tinpan": {
      "command": "/path/to/songbook/mcp/node_modules/.bin/tsx",
      "args": ["/path/to/songbook/mcp/src/server.ts"]
    }
  }
}
```

It has to run on the Mac itself: a cloud Claude session can't open a folder under `~/Library`, so it
can't reach the songs.

It reads `~/Library/Mobile Documents/iCloud~com~fdsimms~tinpan/Documents` ("Tinpan" in iCloud Drive), and
stops with a message when that folder isn't there; set `TINPAN_SONGS` to
use another folder. Changes reach the phone at its next iCloud sync.

## Keys and Drums as WAV files, without a phone

```bash
npm install --prefix mcp
npm run wav -- "Song title" ~/Desktop/tracks
```

This writes a 24-bit WAV file for each of a song's Keys and Drums tracks, all starting at the song's start and
playing where the track's clips do. It runs on any computer and only reads the song. With no folder given it makes
one named after the song, and it won't write over a file that's there unless you add `--replace`. It finds songs
where the MCP does, or in `TINPAN_SONGS`.

The files are the plain sounds. Recordings, effects, volume and pan are left out, and so are tracks on another app's
instrument and drum rows with your own sounds. The command lists what it left out of the song. For the tracks as they
sound in the mix, use Share, Each track, in the app.
