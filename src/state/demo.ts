import { soundFromTrack, type SavedSound } from '../core/savedSounds';
import { withSound } from '../core/sounds';
import { ROOM_RING, roomFile } from '../core/realRoom';
import { MIX_CHECKS, type MixCheckKind, type MixCheckResult } from '../core/mixCheck';
import type { MixMeasure } from '../core/mixdown';
import { newAlbum } from '../core/album';
import { dayKeyOf } from '../core/dates';
import { DEFAULT_EFFECTS, reverbSpaceOf } from '../core/effects';
import { DEFAULT_EQ, STARTING_BANDS } from '../core/eq';
import { fromDb } from '../core/loudness';
import { endWith, lineKey } from '../core/alternates';
import { lyricsVersionFile, serializeVersion, type LyricsVersion } from '../core/lyricsHistory';
import type { SavedLyrics } from '../core/savedLyrics';
import { newGuitar } from '../core/guitar';
import { markUsed, newScrap, type Scrap } from '../core/scraps';
import { editScrapPlay } from '../core/scrapPlay';
import { newSetlist } from '../core/setlist';
import { PUNCH_FADE } from '../core/punch';
import { saveMixVersion } from '../core/mixVersions';
import { SAMPLE_CHORUS, SAMPLE_SONG_ID, SAMPLE_TITLE, SAMPLE_VERSE } from '../core/sampleSong';
import { newSong } from '../core/song';
import { writeFret } from '../core/tab';
import { tuneStart, withStrength } from '../core/tune';
import type { InputInfo } from '../core/recordingInput';
import { nativeBeat } from '../core/songBeat';
import { newNoteTrack, sortNotes } from '../core/noteTrack';
import { notePlan, placeNotes } from '../core/noteSound';
import { OTHER_BARS, STARTER_BEATS, STARTER_FILL, drumFile, drumPlan, newDrumTrack, placeDrums, setBass, setRoll, withVelocity } from '../core/drums';
import type { Job } from '../core/jobs';
import type { Album, DrumSteps, EqBand, Note, RecordedRoom, Setlist, Song, Track } from '../core/types';

/**
 * What the web preview starts with, so its screens have something in them: a song with takes and
 * tracks (no audio behind them: the web preview can't play or record), an old idea, a setlist and an EP.
 */
/** One bar at the demo's 92 BPM in 4/4. */
const BAR = (4 * 60) / 92;
const CHORUS = { id: 's2', name: 'Chorus', start: 8 * BAR, end: 16 * BAR };
/** Words heard one every half second from `from`, as Write down the words keeps them on a take. */
const heardWords = (line: string, from: number) => line.split(' ').map((text, i) => ({ text, at: from + i * 0.5, length: 0.4 }));
const daysAgo = (now: Date, days: number) => new Date(now.getTime() - days * 24 * 60 * 60 * 1000).toISOString();

/**
 * The verse's chords as the guitar picks them, one low-to-high pass a bar, written as tab (src/core/tab.ts):
 * G, Em, C and D in the demo's 92 BPM, as shapes with the capo on 2, in the song's Drop D tuning. The frets run from the lowest string up, with null for one not played.
 */
const PICKED = [
  [5, 2, 0, 0, 0, 3],
  [2, 2, 2, 0, 0, 0],
  [null, 3, 2, 0, 1, 0],
  [0, null, 0, 2, 3, 2],
];
function demoTab(now: Date) {
  const grid = { bpm: 92, beatsPerBar: 4 };
  let tab: NonNullable<Track['tab']> = { on: true, notes: [] };
  PICKED.forEach((chord, bar) => {
    let slot = 0;
    chord.forEach((fret, string) => {
      if (fret === null) return;
      tab = writeFret(tab, grid, bar, slot++, string, fret, now);
    });
  });
  return tab;
}

/** A room the guitar's whole take was played in, `times` through. */
const demoRoom = (id: string, name: string, times: number, now: Date): RecordedRoom => ({
  id,
  name,
  recordedAt: daysAgo(now, 2),
  parts: [{ takeId: 'guitar', from: 0, to: 48, at: 0, file: 'audio/guitar.m4a', db: 3 }],
  ring: ROOM_RING,
  passes: Array.from({ length: times }, (_, i) => ({ file: roomFile(id, i + 1, 'm4a'), start: 0.62, db: 9 })),
});

export function demoSong(now: Date): Song {
  // The sample song's id (src/core/sampleSong.ts), so the preview shows its badge and its Try it notes.
  const song = { ...newSong(SAMPLE_TITLE, now), id: SAMPLE_SONG_ID };
  const at = now.toISOString();
  // `daysAgo` spreads the first takes over the past days, so the takes show different days. Keep them
  // oldest first, as recording adds them: the list reads the order as newest first.
  const take = (id: string, name: string, duration: number, starred = false, daysAgo = 0) => ({
    id,
    file: `audio/${id}.m4a`,
    name,
    duration,
    recordedAt: daysAgo ? new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo, 20, 15).toISOString() : at,
    starred,
    note: id === 'guitar' ? 'The keeper. Capo on 2.' : id === 'synth' ? 'Made from Guitar, verse and chorus with the Warm sound.' : '',
  });
  return withDemoMixVersions(withDemoGroup(withDemoBass(withDemoSweep(withDemoNotes(withDemoDrums({
    ...song,
    status: 'writing',
    // A color picked in Song details; Late Train keeps the one its id gives.
    color: 'ember',
    // A note's loop in the Notes editor plays half a second of the song on each side of it.
    noteLoop: 0.5,
    key: 'G',
    bpm: 92,
    // Two bars of count-in for this song, so the badge on the Lyrics tab shows (src/core/countIn.ts).
    countInBars: 2,
    capo: 2,
    // Drop D, so the tuning badge shows and the chord diagrams are the ones searched for it (src/core/chordShapes.ts).
    tuning: [2, 9, 2, 7, 11, 4],
    // A little treble, some saturation, Glue, a little more width and a made-up plugin on the whole mix (src/core/wholeMix.ts).
    // A dotted-eighth song echo the Vocal sends to (src/core/songEcho.ts).
    // Turned down a little on its way back into the mix (`songEchoLevelOf`), so the mixer's Song echo fader shows below 0 dB.
    songEcho: { on: true, beats: 0.75, repeats: 0.3, tone: 0.4, level: 0.7 },
    wholeMix: { eq: { ...DEFAULT_EQ, on: true, bands: withDb(STARTING_BANDS, [0, 0, 2]) }, saturation: { on: true, amount: 0.25 }, glue: { on: true, amount: 0.2 }, width: { on: true, amount: 1.1 }, plugins: [{ id: 'wp1', type: 'aufx', subtype: 'bhrv', manufacturer: 'Hllw', name: 'Big Room', maker: 'Hollow Audio', on: true }] },
    lyrics: [
      ...SAMPLE_VERSE,
      '',
      ...SAMPLE_CHORUS,
      '',
      // A second verse with one line so far, for the writing tools: Deal has scraps that rhyme with it.
      '[Verse 2]',
      'Radio on, turned down low',
      '',
      // The last chorus is a step higher: a key change (src/core/keyChanges.ts), then a heading on its own, which repeats the chorus above it (src/core/repeats.ts) in that key.
      '{key: A}',
      '[Chorus]',
    ].join('\n'),
    notes: 'Try the chorus a step higher.',
    tags: ['folk'],
    takes: [
      take('guitar', 'Guitar, verse and chorus', 48, true, 6),
      // Moments marked while it recorded (src/core/marks.ts).
      {
        ...take('vox', 'Melody idea', 31, false, 6),
        // Recorded quietly on the phone, so it plays turned up (src/core/boost.ts `recordingBoostDb`); its file stays as recorded.
        db: 6,
        // Written down (Write down the words), so they show along its clip when zoomed in (src/core/transcript.ts).
        words: [
          ...heardWords('Leave the porch light on for me', 1.2),
          ...heardWords("I'll be late but I'll be home", 6.4),
          ...heardWords('All the roads I know so far', 21.6),
          ...heardWords('Lead me back to where you are', 26.4),
        ],
        marks: [
          { id: 'm1', at: 9.5, text: 'Great line, keep this' },
          { id: 'm2', at: 22, text: '' },
        ],
      },
      // Three passes of a harmony recorded over the looping chorus (src/core/loop.ts).
      { ...take('harm1', 'Chorus, pass 1', 23.5, false, 1), loop: { id: 'demo-loop', pass: 1, at: BAR } },
      { ...take('harm2', 'Chorus, pass 2', CHORUS.end - CHORUS.start, false, 1), loop: { id: 'demo-loop', pass: 2, at: 0 } },
      { ...take('harm3', 'Chorus, pass 3', CHORUS.end - CHORUS.start, false, 1), loop: { id: 'demo-loop', pass: 3, at: 0 } },
      // A synth version of the guitar (src/core/synth.ts), in Layers alongside it.
      take('synth', 'Synth of Guitar, verse and chorus', 48),
      // A reversed version of the melody idea's clip (src/core/reverse.ts), as "Make a reversed version" in Layers adds it.
      { ...take('vox-reversed', 'Melody idea (reversed)', 30), note: 'Made from Melody idea, played backward.' },
      // A fitted version of the same clip (src/core/fit.ts), as "Make a fitted version" in Layers adds it.
      { ...take('vox-fitted', 'Melody idea (fitted)', 31.3), note: 'Made from Melody idea, 96 BPM to 92 BPM and up 2 half steps.' },
      // The sound of the stretched clip on the Vocal, which isn't listed in Takes (src/core/stretchedTakes.ts).
      { ...take('vox-slow', 'Melody idea', 2 * BAR), db: 6, made: true, stretched: { takeId: 'vox', offset: 26.2, length: 4.7, speed: 4.7 / (2 * BAR) } },
      // A harmony of the melody idea (src/core/harmony.ts), as Harmony on the take adds it.
      { ...take('vox-harmony', 'Melody idea (third above)', 31), note: 'Made from Melody idea, a third above in G major.' },
      // Recordings on no track: the Takes tab lists them first, under "Not on a track" (src/core/takeGroups.ts).
      take('hook-slower', 'Hook, slower', 19),
      take('walking-home', 'Walking home melody', 27),
      // A finished song to compare the mix with (src/core/reference.ts), on a reference track below.
      { ...take('harbor', 'Harbor Lights', 214), reference: true as const },
    ],
    tracks: [
      // Both send some of themselves to the song reverb, so they sound like one room (src/core/songReverb.ts).
      {
        id: 't1',
        name: 'Guitar',
        volume: 0.9,
        pan: -0.2,
        muted: false,
        solo: false,
        songReverbSend: 0.2,
        // The verse's first four bars written as tab, shown as a row under the track.
        tab: demoTab(now),
        clips: [{ id: 'c1', takeId: 'guitar', start: 0, offset: 0, length: 48, fadeIn: 1.5, fadeOut: 4 }],
        // Made-up plugins: the preview can't open any, so these show as the cards look.
        plugins: [
          { id: 'p1', type: 'aufx', subtype: 'crbx', manufacturer: 'Hllw', name: 'Crunchbox', maker: 'Hollow Audio', on: true, preset: 'Edge of breakup' },
          { id: 'p2', type: 'aufx', subtype: 'sprt', manufacturer: 'Moss', name: 'Spring Tank', maker: 'Moss Pedals', on: true },
        ],
        // Some saturation for warmth (src/core/saturation.ts).
        // Started from the Acoustic guitar sound in its effects' Sound menu (src/core/sounds.ts), with a little saturation added.
        // And a tremolo in eighth notes, in time with the song (src/core/modulation.ts), and a little more snap on each strum (src/core/transientShaper.ts).
        effects: { ...withSound(DEFAULT_EFFECTS, 'acoustic'), transientShaper: { on: true, attack: 0.3, sustain: -0.2 }, saturation: { on: true, amount: 0.3 }, tremolo: { on: true, amount: 0.35, beats: 0.5, choppy: false } },
        // Compressed before the amp rather than after it (src/core/effectOrder.ts); the rest follow in their usual places.
        effectOrder: ['compression', 'plugin:p1', 'plugin:p2'],
        // Played in two places and recorded there (src/core/realRoom.ts): a stairwell five times through, and the third of them heard.
        rooms: [
          demoRoom('stairwell', 'Stairwell', 5, now),
          demoRoom('jar', 'Glass jar', 1, now),
        ],
        room: { on: true, amount: 0.4, times: 3, roomId: 'stairwell' },
        // Turned down under the Vocal while it sings (src/core/duck.ts); the web preview has no levels to read, so it draws no dips.
        duck: { on: true, under: 't2', db: 4 },
        // Moves further left for the chorus, out of the Vocal's way (src/core/lines.ts).
        panLine: { on: true, points: [{ at: CHORUS.start - 1, value: -0.2 }, { at: CHORUS.start, value: -0.6 }] },
      },
      {
        id: 't2',
        name: 'Vocal',
        pan: 0,
        muted: false,
        solo: false,
        effects: {
          ...DEFAULT_EFFECTS,
          reverb: { on: true, amount: 0.3, ...reverbSpaceOf('plate') },
          // A lift at 3 kHz, a narrow cut where it rings, and a second cut switched off to hear it by turning it on (src/core/eq.ts).
          eq: { ...DEFAULT_EQ, on: true, lowCut: true, bands: [...withDb(STARTING_BANDS, [0, 3, 0]).map((b) => (b.kind === 'bell' ? { ...b, at: 3000 } : b)), { kind: 'bell', on: true, at: 420, db: -5, width: 0.25 }, { kind: 'bell', on: false, at: 1600, db: -6, width: 0.25 }] },
          // Where it starts turning down set by hand, under More controls (src/core/effects.ts `compressionThreshold`).
          compression: { on: true, amount: 0.5, attack: 'medium', release: 'medium', threshold: -22 },
          deEsser: { on: true, amount: 0.5, at: 6000 },
          gate: { on: true, below: -50 },
        },
        songReverbSend: 0.35,
        // More of the song reverb at the end of the chorus (src/core/lines.ts).
        sendLine: { on: true, points: [{ at: 31, value: 0.35 }, { at: 35, value: 0.55 }] },
        // Sent to the song echo too, pushed up on the chorus's last line (src/core/songEcho.ts).
        songEchoSend: 0.15,
        echoSendLine: { on: true, points: [{ at: 31, value: 0.15 }, { at: 32, value: 0.4 }, { at: 35, value: 0.4 }, { at: 36, value: 0.15 }] },
        // Clean up taking out its hiss and a 60 Hz hum (src/core/clean.ts); the web preview has no engine to clean with, so it plays as recorded.
        clean: { on: true, hiss: 2, hum: 60 },
        // Pitch correction to G major (src/core/tune.ts); the web preview has no engine to tune with, so it plays as sung.
        // Three notes changed by hand in the Notes editor (src/core/notes.ts), shown in a row under the track: one moved
        // up to A4, one started a little later and made longer, and a long one with half its drift taken out and more
        // vibrato. Their times are notes of the web
        // preview's made-up melody for this take (src/state/notePitch.web.ts).
        tune: {
          ...tuneStart('G'),
          on: true,
          showNotes: true,
          notes: {
            vox: {
              edits: [
                { start: 1.28, end: 1.62, to: 69, drift: 0, vibrato: 2 },
                { start: 3.53, end: 4.27, to: null, drift: 0, vibrato: 2, move: 0.05, lengthen: 0.1 },
                { start: 5.47, end: 6.94, to: null, drift: 2, vibrato: 3 },
              ],
              splits: [],
            },
          },
        },
        // Brought up past 0 dB, and up again for the chorus on its volume line (src/core/volume.ts).
        volume: fromDb(2),
        volumeLine: { on: true, points: [{ at: CHORUS.start - 1, db: 0 }, { at: CHORUS.start, db: 3 }, { at: 31, db: 3 }, { at: 35, db: -6 }] },
        clips: [
          { id: 'c2', takeId: 'vox', start: 5.2, offset: 0.4, length: 30 },
          // The last line again at the end, stretched a little slower so it fills two bars (src/core/stretch.ts).
          { id: 'c6', takeId: 'vox-slow', start: 16 * BAR, offset: 0, length: 2 * BAR, fadeOut: 0.6 },
        ] },
      {
        id: 't4',
        name: 'Synth of Guitar, verse and chorus',
        volume: 0.5,
        pan: 0.2,
        muted: true,
        solo: false,
        // Spread wider than it was made (src/core/width.ts).
        // A chorus and a phaser moving with the bars (src/core/modulation.ts), and a little bitcrusher for grit (src/core/bitcrusher.ts).
        // It goes through a guitar amp, as a synth is on plenty of records (src/core/amp.ts).
        effects: {
          ...DEFAULT_EFFECTS,
          amp: { on: true, kind: 'crunch', drive: 0.3, bass: 0.55, mid: 0.6, treble: 0.45, volume: 0.5 },
          bitcrusher: { on: true, crush: 0.45, rate: 0.2, amount: 0.35 },
          filter: { on: true, brightness: 0.35, resonance: 0.6, sweep: 2 },
          width: { on: true, amount: 1.5 },
          chorus: { on: true, amount: 0.4, speed: 'bar' },
          phaser: { on: true, amount: 0.3, bars: 4 },
        },
        // Its filter opens up into the chorus (src/core/lines.ts, an effect's line).
        effectLines: { filter: { on: true, points: [{ at: CHORUS.start - 4, value: 0.35 }, { at: CHORUS.start, value: 0.85 }] } },
        clips: [{ id: 'c4', takeId: 'synth', start: 0, offset: 0, length: 48, fadeIn: 1.5, fadeInShape: 'steep', fadeOut: 4, fadeOutShape: 's' }],
      },
      // Doubled, a second take spread left and right (src/core/modulation.ts).
      { id: 't3', name: 'Harmony', volume: 0.7, pan: 0.3, muted: true, solo: false, effects: { ...DEFAULT_EFFECTS, autoWah: { on: true, sensitivity: 0.6, resonance: 0.5, direction: 'up', amount: 0.7 }, distortion: { on: true, kind: 'radio', amount: 0.4 }, doubler: { on: true, amount: 0.5, spread: true } }, clips: [
          // Comped (src/core/comp.ts): pass 2 for the first half of the chorus, pass 3 for the second.
          { id: 'c3', takeId: 'harm2', start: CHORUS.start, offset: 0, length: 4 * BAR, fadeOut: PUNCH_FADE },
          // Loop 3 came out quieter than loop 2, so its clip is turned up to match (Volume in the clip's panel).
          { id: 'c5', takeId: 'harm3', start: CHORUS.start + 4 * BAR, offset: 4 * BAR, length: 4 * BAR, fadeIn: PUNCH_FADE, db: 2 },
        ] },
      // Its chorus lined up with this song's, for comparing the two (Compare, under the whole mix).
      { id: 'tref', name: 'Harbor Lights', volume: 1, pan: 0, muted: false, solo: false, reference: true, clips: [{ id: 'cref', takeId: 'harbor', start: 0, offset: 62, length: 48 }] },
    ],
    // Nobody has sung the second verse yet, so its words over the tracks are only a guess, in gray with no ball (src/core/wordsRow.ts).
    sections: [{ id: 's1', name: 'Verse', start: 0, end: 8 * BAR }, CHORUS, { id: 's3', name: 'Verse 2', start: 16 * BAR, end: 18 * BAR }],
    // Another way the first line could go, and the second ending in a rhyme for "me" (src/core/alternates.ts).
    alternates: [
      { id: 'alt1', line: lineKey('[G]Leave the porch light [Em]on for me'), options: ['Keep the porch light burning low'] },
      { id: 'alt2', line: lineKey("[C]I'll be late but [D]I'll be home"), options: [endWith("[C]I'll be late but [D]I'll be home", 'free')] },
    ],
    // A slant rhyme the dictionary misses, set by hand under the rhyme letters (src/core/rhymeOverrides.ts).
    rhymeOverrides: [{ id: "I'll be late but I'll be home", line: "I'll be late but I'll be home", with: 'Leave the porch light on for me' }],
    // How sure the writer is of each line (src/core/sureness.ts): one at every level, for the dot in the bar the lyrics are written with.
    sureness: [
      { id: 'Leave the porch light on for me', line: 'Leave the porch light on for me', level: 'done' },
      { id: "I'll be late but I'll be home", line: "I'll be late but I'll be home", level: 'mostly' },
      { id: 'All the roads I know so far', line: 'All the roads I know so far', level: 'unsure' },
      { id: 'Lead me back to where you are', line: 'Lead me back to where you are', level: 'placeholder' },
    ],
    // What to work on next time (src/core/workOn.ts): two still open, one fixed.
    workOn: [
      { id: 'w1', text: 'Forgot the words in verse 2.', addedAt: daysAgo(now, 17) },
      { id: 'w2', text: 'Capo on 2 sounds better live than on 4.', addedAt: daysAgo(now, 17), fixedAt: daysAgo(now, 9) },
      { id: 'w3', text: 'Rushed the second chorus. Count it in at 88.', addedAt: daysAgo(now, 2) },
    ],
    // A draft of the lyrics with the verse rewritten (src/core/drafts.ts), so the drafts menu, a draft's card and Compare have something to show.
    drafts: [
      {
        id: 'draft1',
        name: 'Darker verse',
        lyrics: ['[Verse 1]', '[G]Leave the porch light [Em]burning low', "[C]Every mile is a [D]mile from home", '', '[Chorus]', '[C]All the roads I [G]know so far', '[Am]Lead me back to [D]where you are', '', '[Chorus]'].join('\n'),
        createdAt: daysAgo(now, 1),
        updatedAt: daysAgo(now, 1),
      },
    ],
  }, now), now), now), now)), now);
}

/** A group (src/core/groups.ts): the Vocal and the Harmony play through "Vocals", which compresses them together. */
function withDemoGroup(song: Song): Song {
  const group: Track = {
    id: 'tg',
    name: 'Vocals',
    volume: 1,
    pan: 0,
    muted: false,
    solo: false,
    clips: [],
    isGroup: true,
    effects: { ...DEFAULT_EFFECTS, compression: { on: true, amount: 0.4, attack: 'medium', release: 'medium' } },
  };
  return { ...song, tracks: [...song.tracks.map((t) => (t.id === 't2' || t.id === 't3' ? { ...t, group: group.id } : t)), group] };
}

/**
 * Two mix versions (src/core/mixVersions.ts): yesterday's "First mix" with the Vocal at 0 dB and its
 * pitch correction at Natural, and "Louder vocal", the mix playing now, at Medium.
 */
function withDemoMixVersions(song: Song, now: Date): Song {
  const first = saveMixVersion(
    { ...song, tracks: song.tracks.map((t) => (t.id === 't2' ? { ...t, volume: 1, ...(t.tune ? { tune: withStrength(t.tune, 0) } : {}) } : t)) },
    'First mix',
    new Date(daysAgo(now, 1)),
  );
  return { ...saveMixVersion({ ...first, tracks: song.tracks }, 'Louder vocal', now), updatedAt: song.updatedAt };
}

/**
 * A Drums track (src/core/drums.ts): a rock beat with a fill into the chorus, and a two-bar pop beat
 * for the chorus, its second bar ending on a snare pickup and a triplet hat roll, with an 808, driven a little, that slides up an octave in its first, a crash on its downbeat a tambourine whose hits each have their own loudness, and a toy bell from a file of the person's own, tuned down and shaped. Its snare has reverb and compression of its own. Its hat is turned down a little and sits to the left. Placed as if made, with no audio behind it.
 */
function withDemoDrums(song: Song, now: Date): Song {
  // The chorus's first bar has an 808 under it that slides from its third note to its fourth; its second bar's last hat is a triplet roll.
  const chorusBass = (steps: DrumSteps) => [[0, 0, false], [6, -2, false], [8, 0, true], [12, 12, false]].reduce((acc, [at, note, slide]) => setBass(acc, at as number, { note: note as number, slide: slide as boolean }, 16), steps);
  const rock = STARTER_BEATS.find((b) => b.name === 'Rock')!;
  const pop = STARTER_BEATS.find((b) => b.name === 'Pop')!;
  // On every eighth note, the ones between the beats softer.
  // A file of the person's own on a row of its own (src/core/drumSamples.ts). The preview has no audio for it.
  const bell = { file: 'samples/toy-bell.wav', name: 'Toy bell', duration: 0.6, tune: -2, fade: 0.12, attack: 0.02, cutoff: 6000, soft: true };
  const snare = { effects: { ...DEFAULT_EFFECTS, reverb: { ...DEFAULT_EFFECTS.reverb, on: true, amount: 0.25 }, compression: { ...DEFAULT_EFFECTS.compression, on: true, amount: 0.4 } } };
  const bellHits = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 0, 0, 0, 1, 0];
  const tambourine = Array.from({ length: 16 }, (_, s) => (s % 4 === 0 ? withVelocity(1, 80) : s % 2 === 0 ? withVelocity(1, 50) : 0));
  const track: Track = {
    ...newDrumTrack(song, now),
    id: 't5', // taken: a track added to the sample song above needs another id, or it collides with this one
    drums: { bassDrive: 0.5, rows: { hat: { db: -3, pan: -0.3 }, snare, 'own-bell': { sample: bell, shown: true } }, beats: { s1: { steps: rock.steps, swing: 0, fill: STARTER_FILL }, s2: { steps: { ...chorusBass(pop.steps), tambourine, crash: [1], 'own-bell': bellHits }, moreBars: [setRoll({ ...pop.steps, snare: [0, 0, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 2, 0, 1, 1] }, 'hat', 14, 3, 16)], swing: 0 }, [OTHER_BARS]: { steps: rock.steps, swing: 0 } } },
  };
  const withTrack = { ...song, tracks: [...song.tracks, track] };
  const plan = drumPlan(withTrack, track)!;
  return placeDrums(withTrack, track.id, plan, drumFile(plan.key, 'm4a'), new Date(song.updatedAt));
}

/**
 * A note track (src/core/noteSound.ts): the verse's G, Em, C and D as three-note chords on the Electric piano sound,
 * twice a bar with a low note under them. Played by hand, so the piano roll has notes a little off the beat to move onto
 * the grid (src/core/noteGrid.ts) and a different loudness in each chord. Placed as if made, with no audio behind it.
 */
function withDemoNotes(song: Song, now: Date): Song {
  const chords: [number, number, number][] = [
    [55, 59, 62],
    [52, 55, 59],
    [48, 52, 55],
    [50, 54, 57],
  ];
  // How late each note is, in seconds, and how much softer than the first: a hand is never even.
  const late = [0, 0.03, 0.012, 0.045, 0.02, 0.055, 0.008];
  const softer = [0, 14, 26, 8, 30, 18, 38];
  const notes: Note[] = chords.flatMap((chord, bar) =>
    [0, 0.5].flatMap((half, h) =>
      chord.map((pitch, i) => {
        const n = bar * 6 + h * 3 + i;
        return { id: `demo-n${bar}${h}${i}`, pitch, start: (bar + half) * BAR + late[n % late.length], length: BAR * (h ? 0.34 : 0.42), velocity: 100 - softer[n % softer.length] - h * 10 };
      }),
    ),
  );
  notes.push({ id: 'demo-low', pitch: 43, start: 0, length: BAR * 4 - 0.2, velocity: 80 });
  // Pumps under the Drums' kick (src/core/duck.ts `hitDips`).
  const track: Track = { ...newNoteTrack('Keys', now), id: 't6', duck: { on: true, under: 't5', db: 6, onHits: true }, notes: { notes: sortNotes(notes), voice: 'electricPiano' } };
  const withTrack = { ...song, tracks: [...song.tracks, track] };
  const plan = notePlan(track, nativeBeat(song))!;
  return placeNotes(withTrack, track.id, plan, drumFile(plan.key, 'm4a'), new Date(song.updatedAt));
}

/** A bass part under the Keys, for the piano roll to show behind them (Show notes from, src/core/ghostNotes.ts). */
function withDemoBass(song: Song, now: Date): Song {
  const roots = [43, 40, 36, 38];
  const notes: Note[] = roots.flatMap((root, bar) =>
    [0, 0.375, 0.5, 0.875].map((at, i) => ({ id: `demo-b${bar}${i}`, pitch: i === 3 ? root + 2 : root, start: (bar + at) * BAR, length: BAR * (i % 2 ? 0.1 : 0.32), velocity: i % 2 ? 74 : 96 })),
  );
  const track: Track = { ...newNoteTrack('Bass', now), id: 't8', volume: 0.7, notes: { notes, voice: 'warm' } };
  const plan = notePlan(track, nativeBeat(song))!;
  return placeNotes({ ...song, tracks: [...song.tracks, track] }, track.id, plan, drumFile(plan.key, 'm4a'), new Date(song.updatedAt));
}

/** A noise sweep (src/core/sweep.ts) as one note over the verse's last two bars, building into the chorus and its crash. */
function withDemoSweep(song: Song, now: Date): Song {
  const track: Track = { ...newNoteTrack('Sweep', now), id: 't7', volume: 0.5, notes: { notes: [{ id: 'demo-sweep', pitch: 60, start: 6 * BAR, length: 2 * BAR, velocity: 100 }], voice: 'noiseUp' } };
  const plan = notePlan(track, nativeBeat(song))!;
  return placeNotes({ ...song, tracks: [...song.tracks, track] }, track.id, plan, drumFile(plan.key, 'm4a'), new Date(song.updatedAt));
}

/** An older idea, so the song list has an Idea in it. */
export function demoIdea(now: Date): Song {
  const then = new Date(now.getTime() - 42 * 24 * 60 * 60 * 1000);
  // In 7/8 grouped 2+3+2, so the web preview shows the time signature and its grouping.
  // In a mode (src/core/chords.ts `keyMode`), so the chord buttons offer A dorian's chords.
  // Its own lyrics font, picked in the Lyrics tab's View; the other songs follow the lyrics font in Settings. Not the song the
  // preview opens first, so its lyrics start in the app's own font.
  return { ...newSong('Late Train', then), status: 'idea', key: 'A dorian', bpm: 168, beatsPerBar: 7, beatUnit: 8, grouping: [2, 3, 2], lyrics: 'The [Am]late train knows my name', lyricsFont: 'caveat' };
}

/** A version of the demo song's lyrics saved under a name (src/core/savedLyrics.ts), before the chorus had its second line. */
export function demoSavedLyrics(now: Date, song: Song): SavedLyrics {
  const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 10, 19);
  return { id: 'savedfirstdraft', name: 'First full draft', savedAt: at.toISOString(), lyrics: song.lyrics.replace('[Am]Lead me back to [D]where you are', '[Am]Somewhere out [D]where you are') };
}

/**
 * An earlier copy of the demo song's lyrics (src/core/lyricsHistory.ts), as they were a week ago with the
 * first line worded another way, so History on the Lyrics tab has something to read and restore. The
 * chords in the lyrics show a diagram when tapped (src/core/chordShapes.ts), the song's capo included.
 */
export function demoLyricsVersion(now: Date, song: Song): LyricsVersion {
  const kept = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6, 20);
  return { id: dayKeyOf(kept), keptAt: kept.toISOString(), asOf: new Date(kept.getTime() - 3 * 24 * 60 * 60 * 1000).toISOString(), lyrics: song.lyrics.replace('Leave the porch light [Em]on for me', 'Keep the porch light [Em]burning low') };
}

/**
 * A cover with the original recording as its reference (src/core/cover.ts), so the web preview shows
 * the Covers filter, the artist and a Reference section. No audio behind it, like the other takes.
 */
export function demoCover(now: Date): Song {
  const then = new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000);
  const song = newSong('Wagon Wheel', then);
  return {
    ...song,
    kind: 'cover',
    artist: 'Old Crow Medicine Show',
    originalKey: 'A',
    // Linked to the song on Apple Music (src/core/original.ts); no art or page, so the web preview shows the plain tile.
    original: { id: '1', title: 'Wagon Wheel', artist: 'Old Crow Medicine Show', album: 'O.C.M.S.' },
    status: 'demo',
    key: 'G',
    bpm: 148,
    // The record's first downbeat comes after its pickup, so bar 1 starts there (src/core/grid.ts) and the bars
    // and click line up with the reference.
    barOne: 0.6,
    capo: 2,
    lyrics: ['[Chorus]', '[G]Rock me mama like a [D]wagon wheel', '[Em]Rock me mama any [C]way you feel'].join('\n'),
    notes: 'Played in G with a capo on 2, so it sounds in A like the record.',
    tags: ['cover'],
    takes: [
      { id: 'original', file: 'audio/original.m4a', name: 'Original recording', duration: 232, recordedAt: then.toISOString(), starred: false, note: '', reference: true },
    ],
    // The reference in Layers, where it can be looped with a section (and is left out of Share mix).
    tracks: [{ id: 'ref', name: 'Original recording', volume: 1, pan: 0, muted: false, solo: false, reference: true, clips: [{ id: 'refclip', takeId: 'original', start: 0, offset: 0, length: 232 }] }],
  };
}

/** A song with no singing, so the web preview shows the Instrumental switch, badge and chord-only lyrics (`Song.instrumental`). */
export function demoInstrumental(now: Date): Song {
  const then = new Date(now.getTime() - 9 * 24 * 60 * 60 * 1000);
  return {
    ...newSong('Porch Swing Waltz', then),
    instrumental: true,
    // A reference on Apple Music, for Compare's other kind of reference (src/core/streamReference.ts).
    streamReference: { id: '2', title: 'Tennessee Waltz', artist: 'Patti Page', mineAt: 11.4, theirsAt: 8.2 },
    status: 'writing',
    key: 'D',
    // In 6/8, so the tempo shows in dotted quarters (46 a minute, stored as 138 eighths) and the click can play
    // only the dotted quarters (`Song.dottedClick`, src/core/grid.ts `clickGridOf`).
    bpm: 138,
    beatsPerBar: 6,
    beatUnit: 8,
    dottedClick: true,
    // A bar with no chord at the verse's end, as a stop (src/core/chords.ts `isNoChord`).
    lyrics: ['[Intro]', '[D] [A/C#] [Bm] [G]', '[Verse]', '[D] [A] [G] [A] [N.C.]'].join('\n'),
  };
}

/** A setlist with both songs in it, the first played in A with no capo (src/core/setlist.ts `setGig`) where the song is in G with a capo on 2, and with a note, a break between them and a length for the second. */
export function demoSetlist(now: Date, songIds: string[]): Setlist {
  return { ...newSetlist('Friday at the cafe', now), songIds, notes: 'The set ran long. Cut a song next time.', gigs: { [songIds[0]]: { key: 'A', capo: 0, note: 'Start alone, wait for the drums.' }, [songIds[1]]: { length: 225 } }, breaks: [{ id: 'demo-break', after: 1, minutes: 15 }] };
}

/** Crunch, as a guitar recorded on the Guitar tab keeps it. */
function demoGuitarSound(now: Date): SavedSound {
  const crunch = newGuitar(now).song.tracks[1];
  return { ...soundFromTrack(crunch, 'demo-crunch', crunch.name, now).sound, guitar: true };
}

/** Scraps for the web preview's rummage bin. The two recorded ones have a waveform made up from their files' names (previewPeaks.web.ts) and no sound. */
export function demoScraps(now: Date, songId: string): Scrap[] {
  const at = (minutesAgo: number) => new Date(now.getTime() - minutesAgo * 60_000);
  const used = markUsed(newScrap('Leave the porch light on for me', ['line', 'chorus'], at(60 * 24 * 9)), { id: songId, title: 'Porch Light' }, at(60 * 24 * 2));
  return [
    used,
    newScrap('Gravel Road Hymn', ['title'], at(60 * 24 * 5)),
    newScrap("Every radio I own still plays your songs", ['line'], at(60 * 24)),
    newScrap('Anywhere the wheels will go', ['line'], at(60 * 24 * 4)),
    newScrap('Headlights on a gravel road\nSay it soft and say it slow', [], at(60 * 24 * 6)),
    newScrap('Coffee going cold', [], at(60 * 24 * 7)),
    newScrap('G  Em  C  D, but the D rings on into the next bar', ['chords'], at(90)),
    newScrap('Walking home melody', ['hum'], at(12), { file: 'walking-home-melody.m4a', duration: 27 }),
    // Recorded on the Guitar tab, so it plays with the sound it had there (src/core/guitar.ts).
    { ...newScrap('', [], at(60 * 24 * 3), { file: 'kitchen-riff.m4a', duration: 14 }), sound: demoGuitarSound(at(60 * 24 * 3)) },
    newScrap('The Last Warm Day', ['title', 'sad'], at(20)),
    // How to play it again: the tuning, capo, key, tempo, a note and two chords as frets.
    editScrapPlay(
      newScrap('Porch light, still on when you are gone', ['chorus'], at(45)),
      { tuning: [2, 9, 2, 7, 11, 4], capo: 2, key: 'Bm', bpm: 92, howTo: 'Fingerpicked, thumb on the low D.', chords: [{ name: 'Dsus2', frets: [null, 0, 0, 2, 3, 0] }, { name: 'Bm', frets: [null, 0, 2, 2, 1, 0] }] },
      at(45),
    ),
  ];
}

/** The Vocal track's effects saved as a sound of the owner's own (src/core/savedSounds.ts), so its Sound menu shows it picked under Yours. */
export function demoSavedSound(song: Song, now: Date): SavedSound | null {
  const vocal = song.tracks.find((t) => t.name === 'Vocal');
  return vocal ? soundFromTrack(vocal, 'demo-sound', 'Porch vocal', now).sound : null;
}

/** An EP with both songs on it, coming out in three months. No cover art: the web preview has nowhere to keep a picture. */
export function demoAlbum(now: Date, songIds: string[]): Album {
  return {
    ...newAlbum(now),
    name: 'Kitchen Tapes',
    kind: 'ep',
    songIds,
    notes: 'Record at home over the winter.',
    releaseDate: dayKeyOf(new Date(now.getFullYear(), now.getMonth() + 3, 1)),
    // Mastered at streaming loudness, the second song (the idea, a quiet one) a little under the first.
    mastering: { loudness: 'streaming', trims: songIds[1] ? { [songIds[1]]: -2 } : {}, between: 'gap' },
  };
}

/** The microphones Settings lists in the web preview, which has none of its own: one whose level can be set, and interfaces with two and four inputs. */
export function demoInputs(): InputInfo[] {
  return [
    { uid: 'Built-In Microphone', name: 'iPhone Microphone', kind: 'builtIn', stereo: true, current: true, gainSettable: false, gain: null, channels: 0 },
    { uid: 'Wired Microphone', name: 'Headset Microphone', kind: 'headset', stereo: false, current: false, gainSettable: false, gain: null, channels: 0 },
    { uid: 'USB-Scarlett', name: 'Scarlett Solo USB', kind: 'usb', stereo: false, current: false, gainSettable: true, gain: 0.6, channels: 2 },
    // An interface with four inputs, so the setup for several inputs at once shows in the web preview.
    { uid: 'USB-Interface-4', name: 'USB Audio Interface', kind: 'usb', stereo: false, current: false, gainSettable: false, gain: null, channels: 4 },
  ];
}

/** The starting bands with their boosts or cuts set. */
function withDb(bands: readonly EqBand[], db: number[]): EqBand[] {
  return bands.map((b, i) => ({ ...b, db: db[i] ?? 0 }));
}

/**
 * What Check the mix shows in the web preview, which has no engine to render with: the six checks for
 * the song's first two tracks that are heard, as a check of the sample song might come out
 * (src/core/mixCheck.ts says what each means).
 */
export function demoMixCheck(song: Song): MixCheckResult[] {
  const heard = song.tracks.filter((t) => !t.isGroup && !t.reference && t.clips.length > 0 && !t.muted);
  const [a, b] = heard;
  const results: Record<MixCheckKind, Omit<MixCheckResult, 'kind' | 'name'>> = {
    crowding:
      a && b
        ? {
            flagged: true,
            text: `${a.name} and ${b.name} crowd each other. Both are strongest from 250 Hz to 500 Hz, so each is harder to hear.`,
            fix: { kind: 'cut', trackId: a.id, band: { kind: 'bell', on: true, at: 350, db: -3, width: 1 }, label: `Cut ${a.name} at 350 Hz` },
          }
        : { flagged: false, text: 'No two tracks are strongest at the same pitches.', fix: null },
    ringing:
      a && b
        ? {
            flagged: true,
            text: '2 tracks ring at one pitch.',
            items: [
              { text: `${b.name} rings at 2.5 kHz. One pitch stands 8 dB above the ones around it.`, fix: { kind: 'cut', trackId: b.id, band: { kind: 'bell', on: true, at: 2500, db: -8, width: 0.25 }, label: `Cut ${b.name} at 2.5 kHz` } },
              { text: `${a.name} rings at 1.6 kHz. One pitch stands 6 dB above the ones around it.`, fix: { kind: 'cut', trackId: a.id, band: { kind: 'bell', on: true, at: 1600, db: -6, width: 0.25 }, label: `Cut ${a.name} at 1.6 kHz` } },
            ],
            fix: {
              kind: 'cuts',
              cuts: [
                { trackId: b.id, band: { kind: 'bell', on: true, at: 2500, db: -8, width: 0.25 } },
                { trackId: a.id, band: { kind: 'bell', on: true, at: 1600, db: -6, width: 0.25 } },
              ],
              label: 'Cut all 2 tracks',
            },
          }
        : { flagged: false, text: 'No track rings at one pitch.', fix: null },
    mono: { flagged: false, text: 'Every track holds up in mono.', fix: null },
    clipping: { flagged: false, text: 'No recording clipped.', fix: null },
    balance: a
      ? { flagged: true, text: `The mix leans left. The left side is 2.5 dB louder over the song. ${a.name} puts the most there.`, fix: { kind: 'pan', trackId: a.id, label: `Adjust ${a.name}'s pan` } }
      : { flagged: false, text: 'Left and right are in balance.', fix: null },
    loudness: {
      flagged: true,
      text: 'Share mix at -14 LUFS has to turn the loudest moments down by up to 6 dB, which can sound squashed. Turning on Glue in Whole mix evens the mix out first.',
      fix: { kind: 'glue', label: 'Turn on Glue' },
    },
  };
  return MIX_CHECKS.map(({ kind, name }) => ({ kind, name, ...results[kind] }));
}


/** What Activity starts with in the web preview, which can't run the work itself: a cleaned version that finished and a write-down that couldn't. */
export function demoActivity(now: Date, song: Song): Job[] {
  const take = song.takes[0];
  const at = now.getTime();
  const base = { songId: song.id, songTitle: song.title, takeId: take?.id ?? null, target: take?.name ?? '', tab: 'takes' as const, done: null, stoppable: false, reason: null };
  return [
    { ...base, id: 'demo-clean', kind: 'clean', state: 'done', done: 1, startedAt: at - 14 * 60000, endedAt: at - 12 * 60000, read: false },
    { ...base, id: 'demo-words', kind: 'writeDown', state: 'failed', reason: 'No words were heard in this take.', startedAt: at - 26 * 3600000, endedAt: at - 26 * 3600000 + 20000, read: true },
  ];
}

/** How loud a few songs might measure as mixed, and their loudest sample, in dB: from a quiet ballad to a loud one. */
const SAMPLE_LEVELS: [number, number][] = [
  [-16.4, -2.1],
  [-21, -6.5],
  [-11.2, -0.4],
  [-18.7, -2.4],
  [-13.5, -1.2],
];

/**
 * What measuring a song for album mastering gives in the web preview, where nothing can be rendered: one
 * of a few sample levels, picked by the song's id so it stays the same, three minutes long.
 */
export function demoAlbumMeasure(song: Pick<Song, 'id'>): { measure: MixMeasure; length: number } {
  const n = [...song.id].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % SAMPLE_LEVELS.length;
  const [lufs, peakDb] = SAMPLE_LEVELS[n];
  const block = Math.pow(10, (lufs + 0.691) / 10);
  return { measure: { peak: fromDb(peakDb), truePeak: fromDb(peakDb), blocks: Array.from({ length: 1800 }, () => block) }, length: 180 };
}
