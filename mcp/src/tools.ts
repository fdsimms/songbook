import { checkSong } from './check';
import { describeMix } from './mix';
import { asciiBars } from '../../src/core/tabText';
import { capoOf } from '../../src/core/chords';
import { stringLetters, tuningOf } from '../../src/core/tab';
import { describeLevels, takesPlayed, type Decode } from './levels';
import { lookUp } from './mixGuide';
import { SKILL_NAMES, SKILLS_BY_NAME, skillCatalog, skillDocument } from './skills';
import { keyTonic } from '../../src/core/chords';
import { TUNING_PRESETS, tuningLabel, tuningName, tuningNotes } from '../../src/core/tuning';
import { change, loadOrThrow, scrapId, str, unread } from './access';
import { FILING_TOOLS } from './filing';
import { HOUSEKEEPING_TOOLS } from './housekeeping';
import type { Library } from '../../src/core/library';
import { mixCheckKey } from '../../src/core/mixCheck';
import { editScrap } from '../../src/core/scraps';
import { fretsText, playLines } from '../../src/core/scrapPlay';
import { searchSongs } from '../../src/core/search';
import { asksAboutRecordings, gridRefusal } from '../../src/core/gridChange';
import { editSong, editTake, newSong } from '../../src/core/song';
import { barOneOf } from '../../src/core/grid';
import { fastestBpm, tempoLabel } from '../../src/core/timeline';
import { FASTEST_BPM, FASTEST_COMPOUND_BPM, SLOWEST_BPM, STATUSES, type Song } from '../../src/core/types';
import { MAX_BEATS, MIN_BEATS, UNITS, groupingLabel, groupingOptions, groupsOf, signatureLabel } from '../../src/core/timeSignature';
import { isCover } from '../../src/core/cover';
import { addWorkItem, setWorkItemFixed } from '../../src/core/workOn';

/**
 * What the MCP lets an agent do. The rule behind the list: the agent finds, files and points at what
 * the songwriter already made, and never writes a lyric, a chord or a line of any kind.
 *
 * - The one tool that takes lyrics is `import_song`, which files words the songwriter pasted or handed
 *   over, character for character. It can't tell their words from an agent's, so its description says
 *   so and the server's instructions forbid using it for anything an agent wrote. No other tool takes
 *   lyrics, and none returns words that aren't the songwriter's (`check_song` reports lines and kinds,
 *   not replacement text).
 * - Every input is declared here with a `kind`. `text` is the only way for free words to reach a
 *   file, and `tests/mcp/tools.test.ts` pins the exact set of them, so adding one is a decision.
 *
 * Kept free of the MCP SDK so the tests can import it: `server.ts` turns these into SDK tools.
 */

/** `choice` is one of a fixed list of names the tool checks, so it carries no free words. */
export type InputKind = 'id' | 'query' | 'text' | 'number' | 'boolean' | 'status' | 'choice';

export interface Input {
  kind: InputKind;
  description: string;
  optional?: boolean;
  /** A list of that kind instead of one value. */
  many?: boolean;
}

export interface Context {
  library: Library;
  now: Date;
  /** Reads a recording's samples, for the tools that measure audio. Absent where nothing can read audio (the tests). */
  decode?: Decode;
}

export interface Tool {
  name: string;
  description: string;
  /** Whether it changes a file. */
  write: boolean;
  /**
   * Whether it can take away or replace something already there (a marker, a list's songs), so a client that
   * asks before such a change asks. `tests/mcp/tools.test.ts` pins which do.
   */
  destructive?: true;
  input: Record<string, Input>;
  run(ctx: Context, args: Record<string, unknown>): Promise<unknown>;
}

/** The most a single import takes, far beyond any song, so a wrong file pasted whole is refused rather than saved. */
const MAX_IMPORT = 100_000;

const SCALAR_SONG = (s: Song) => ({
  id: s.id,
  title: s.title,
  status: s.status,
  key: s.key,
  bpm: s.bpm,
  // The tempo as the phone shows it, counted in dotted quarters in 6/8, where `bpm` is stored in eighths.
  tempo: s.bpm ? tempoLabel(s) : null,
  capo: s.capo ?? 0,
  tuning: tuningName(s.tuning),
  tags: s.tags,
  kind: s.kind ?? 'original',
});

export const TOOLS: Tool[] = [
  {
    name: 'list_songs',
    description: 'Every song, newest edit first: id, title, status, tags, how many takes and tracks, and its first line. Start here for ids.',
    write: false,
    input: {},
    async run({ library }) {
      const { songs, unreadable } = await library.listSongs({ repair: false });
      return {
        songs: songs.map((s) => ({ id: s.id, title: s.title, status: s.status, kind: s.kind, artist: s.artist || undefined, instrumental: s.instrumental || undefined, tags: s.tags, takes: s.takeCount, tracks: s.trackCount, updatedAt: s.updatedAt, firstLine: s.firstLine })),
        ...unread(unreadable, 'song'),
      };
    },
  },
  {
    name: 'get_song',
    description: 'One song in full: details (the tuning\'s strings, the time signature and how an odd meter\'s beats are grouped, where bar 1 starts when it isn\'t the song\'s start, a cover\'s original), the lyrics with chords as written (a section heading with no lines under it repeats the section of that name written out above it, or else below it, as the phone shows it), section marks, notes, every take with its note and marked moments, and the to-work-on list. Audio is not included.',
    write: false,
    input: { id: { kind: 'id', description: 'The song id from list_songs.' } },
    async run({ library }, { id }) {
      const s = await loadOrThrow(library, id);
      return {
        ...SCALAR_SONG(s),
        artist: s.artist,
        instrumental: s.instrumental,
        originalKey: s.originalKey,
        beatsPerBar: s.beatsPerBar,
        timeSignature: signatureLabel(s),
        // How the beats of an odd meter are counted ("2+2+3"), only where the app offers a choice.
        ...(groupingOptions(s).length > 0 ? { beatGrouping: groupingLabel(groupsOf(s)) } : {}),
        // Where bar 1 starts, in seconds, only when it isn't the song's start: bars in section tools count from here.
        ...(barOneOf(s) > 0 ? { barOne: barOneOf(s) } : {}),
        tuningStrings: tuningNotes(s.tuning),
        // A cover's linked original on Apple Music.
        ...(s.original ? { original: { title: s.original.title, artist: s.original.artist } } : {}),
        notes: s.notes,
        lyrics: s.lyrics,
        sections: s.sections.map((x) => ({ id: x.id, name: x.name, start: x.start, end: x.end })),
        takes: s.takes
          .filter((t) => !t.made)
          .map((t) => ({ id: t.id, name: t.name, seconds: Math.round(t.duration), recordedAt: t.recordedAt, starred: t.starred, note: t.note, reference: t.reference, marks: (t.marks ?? []).map((m) => ({ id: m.id, at: Math.round(m.at), text: m.text })) })),
        workOn: (s.workOn ?? []).map((w) => ({ id: w.id, text: w.text, fixed: !!w.fixedAt })),
        otherVersionsOfLines: s.alternates?.length ?? 0,
        updatedAt: s.updatedAt,
      };
    },
  },
  {
    name: 'get_mix',
    description:
      "How a song is mixed, in the words its screens use: each track in the order the Tracks tab lists them, with its clips (start and end in seconds, the take each plays, the clip's own volume, and its fades with their shapes), what its Sound menu is set from (a starting sound, one of the owner's saved sounds, As recorded, or their own settings; a Keys track's synth sound, or the instrument from another app it plays on), volume, left and right, sends to the song reverb and song echo, the effects that are on (in the order they play, with every setting), the effects that are off by name, every line drawn over the song with its points (on or off), ducking, clean up, Real room (the actual place the track was played in and recorded, how much of it and how many times through) and pitch correction; then each marked section with the tracks playing in it, the song reverb and song echo (marked off while switched off, which silences it but keeps its settings and every track's send), the whole mix (with its effects switched off by name), what Compare plays beside the mix, and the mix versions. Hear raw, Hear in mono and Match loudness are how this device is listening, not part of the song, so they aren't here. For teaching: explain what is set and how the person could change it on the phone. It can't hear the audio, and nothing here changes the mix.",
    write: false,
    input: { id: { kind: 'id', description: 'The song id from list_songs.' } },
    async run({ library }, { id }) {
      const song = await loadOrThrow(library, id);
      return describeMix(song, (await library.listSounds()).sounds);
    },
  },
  {
    name: 'get_tab',
    description:
      "A song's guitar tab, as written by hand on the phone: for each track that has one, whether it's shown on the Tracks tab, and every bar as six lines of text with the highest string on top, one column group to each half beat (two to a beat, one in a bar of more than 8 beats). Frets are as played with the song's capo on, in the song's tuning. A track with no notes is left out. Read only: no tool writes tab, the same as lyrics.",
    write: false,
    input: { id: { kind: 'id', description: 'The song id from list_songs.' } },
    async run({ library }, { id }) {
      const s = await loadOrThrow(library, id);
      const tuning = tuningOf(s);
      return {
        tuning: tuning.name,
        strings: stringLetters(tuning).join(' '),
        capo: capoOf(s.capo),
        tracks: s.tracks
          .filter((t) => (t.tab?.notes.length ?? 0) > 0)
          .map((t) => ({ id: t.id, name: t.name, shownOnTracksTab: t.tab?.on === true, bars: asciiBars(s, t).map((b) => ({ bar: b.bar, tab: b.lines.join('\n') })) })),
      };
    },
  },
  {
    name: 'get_levels',
    description:
      "How loud each track and the whole mix are in each marked section and over the whole song: peak and loudness (LUFS), worked out from the recordings as the clips place them, with clip volume, track volume and its line, mute, solo and groups applied. It does not include effects, ducking, left and right or the whole mix's effects, so it compares tracks and sections with each other (\"is the chorus louder than the verse\") and is not the loudness Share mix comes out at. Also lists tracks whose recordings clipped. Takes a few seconds a song; a recording still downloading from iCloud is an error.",
    write: false,
    input: { id: { kind: 'id', description: 'The song id from list_songs.' } },
    async run({ library, decode }, { id }) {
      if (!decode) throw new Error("This server can't read audio here.");
      const song = await loadOrThrow(library, id);
      const audio = new Map<string, Float32Array>();
      for (const takeId of takesPlayed(song)) {
        const take = song.takes.find((t) => t.id === takeId);
        if (take) audio.set(takeId, await decode(library.path(song.id, take.file)));
      }
      return describeLevels(song, audio);
    },
  },
  {
    name: 'get_mix_check',
    description:
      "What Check the mix found the last time it was run on the phone for this song: each of its six checks, flagged or passed, with what it found (see mixing_guide for what each measures). It reads a saved result and cannot run the check: the person runs it on the phone (Tracks tab, Check the mix). Says when it was run, and whether the mix has changed since, in which case the result is out of date.",
    write: false,
    input: { id: { kind: 'id', description: 'The song id from list_songs.' } },
    async run({ library }, { id }) {
      const song = await loadOrThrow(library, id);
      const saved = await library.loadMixCheck(song.id);
      if (!saved) return { title: song.title, checked: false, note: "Check the mix hasn't been run on this song on a phone with this version of Tinpan yet. Ask them to run it (Tracks tab, Check the mix), then read this again." };
      return {
        title: song.title,
        checked: true,
        checkedAt: saved.at,
        upToDate: saved.key === mixCheckKey(song),
        ...(saved.key === mixCheckKey(song) ? {} : { note: 'The mix has changed since this check, so these results may no longer be true. Ask them to run it again.' }),
        shareLoudness: saved.shareLoudness,
        results: saved.results,
      };
    },
  },
  {
    name: 'get_installed_plugins',
    description:
      "The effect plugins and instruments (Audio Units from other apps) installed on each of the owner's devices, as each device last reported them: name, maker and, for the ones Tinpan's Find plugins list knows, what kind it is and what it does. One with the kind instrument plays a Keys track's notes, picked from its Sound (mixing_guide, Sound on a Keys track), and isn't an effect. Use it to say which of the plugins they already have suits a sound, then point to where it goes (mixing_guide, Plugins). It reads a file each device keeps and cannot see a plugin's own controls or presets, so it can say which plugin to try but never what to set in it. A plugin on a track is in get_mix. A device that hasn't been opened with this version of Tinpan isn't listed.",
    write: false,
    input: {},
    async run({ library }) {
      const devices = await library.loadInstalledPlugins();
      if (devices.length === 0) return { devices: [], note: "No device has listed its plugins yet. They're listed when Tinpan opens on an iPhone or Mac with this version, so ask them to open it once." };
      return {
        devices: devices.map((d) => ({ device: d.device, listedAt: d.at, plugins: d.plugins })),
        note: "A plugin's name and maker are all most entries say. Where there's no kind, go by the name and say you're guessing what it does.",
      };
    },
  },
  {
    name: 'mixing_guide',
    description:
      "Tinpan's mixing controls by the names its screens give them, where each one is, and what it does, plus sounds someone might want (\"the vocal is buried\", \"muddy\", \"wider\", \"more space\") with the controls that get there and what to listen for. Takes one parameter, about: what they said they want, or a control's name (or the name of one of Check the mix's checks, for what it measures). Any other parameter is refused. With nothing passed it lists every goal, control and check. Controls come with their ranges and starting points under values. Use only these names and places when telling someone where to find something.",
    write: false,
    input: { about: { kind: 'query', description: 'What they want the mix to sound like, in their words, or the name of a control.', optional: true } },
    async run(_ctx, { about }) {
      return lookUp(str(about));
    },
  },
  {
    name: 'get_tinpan_skill',
    description: `Step-by-step guides for two routines: mixing-coach (explaining how to get a sound, which changes nothing) and song-check (pointing at what is off in a lyrics sheet, never writing words). Without a name, lists them. Read the one that fits before you start. A guide is instructions and holds no lyrics.`,
    write: false,
    input: { name: { kind: 'choice', description: `One of ${SKILL_NAMES.join(', ')}. Leave out to list them.`, optional: true } },
    async run(_ctx, { name }) {
      if (name === undefined) return skillCatalog();
      const skill = SKILLS_BY_NAME.get(String(name));
      if (!skill) throw new Error(`There is no guide called "${name}". The guides are:\n${skillCatalog()}`);
      return skillDocument(skill);
    },
  },
  {
    name: 'search_songs',
    description: 'Songs whose title, artist, tags or any lyric line contain every word of the query, the same search the app does. For a fuzzy ask ("the one about the harbor") try several words and synonyms one query at a time.',
    write: false,
    input: { query: { kind: 'query', description: 'Words to look for. All of them must be in the song.' } },
    async run({ library }, { query }) {
      const { songs, unreadable } = await library.listSongs({ repair: false });
      return {
        songs: searchSongs(songs, String(query)).map((m) => ({ id: m.song.id, title: m.song.title, status: m.song.status, matchedLine: m.line ?? undefined })),
        ...unread(unreadable, 'song'),
      };
    },
  },
  {
    name: 'list_scraps',
    description: "The rummage bin: loose lines, titles and recordings that are not a song yet, newest first, with their tags, the songs they went into, the guitar sound a recording from the Guitar tab plays with, and (when set) how to play it: tuning, capo, key, tempo, the owner's note and chords as frets (lowest string first, x not played). Optionally only those with a tag.",
    write: false,
    input: { tag: { kind: 'query', description: 'Only scraps with this tag.', optional: true } },
    async run({ library }, { tag }) {
      const { scraps, unreadable } = await library.listScraps();
      const want = str(tag)?.trim().toLowerCase().replace(/^#/, '');
      return {
        scraps: scraps
          .filter((s) => !want || s.tags.includes(want))
          .map((s) => ({ id: s.id, text: s.text, tags: s.tags, recording: s.audio ? { seconds: Math.round(s.duration), ...(s.sound ? { guitarSound: s.sound.name } : {}) } : undefined, createdAt: s.createdAt, usedIn: s.usedIn.map((u) => u.title), ...(playLines(s).length || s.howTo ? { play: { tuning: s.tuning ? tuningLabel(s.tuning) : undefined, capo: s.capo, key: s.key, bpm: s.bpm, howItGoes: s.howTo, chords: s.chords?.map((c) => ({ name: c.name, frets: fretsText(c.frets) })) } } : {}) })),
        ...unread(unreadable, 'scrap'),
      };
    },
  },
  {
    name: 'check_song',
    description: "Points at what looks inconsistent in a song's lyrics sheet: a note spelled as both a sharp and a flat, a section heading written two ways, two lines a letter or two apart, a line with no chords between lines that have them, chords outside the key's scale, other versions of a line that no longer match. It also lists the lines the songwriter marked placeholder or unsure in the app. Reports line numbers and what is off, never new words. Some findings are on purpose.",
    write: false,
    input: { id: { kind: 'id', description: 'The song id from list_songs.' } },
    async run({ library }, { id }) {
      const song = await loadOrThrow(library, id);
      return { title: song.title, findings: checkSong(song) };
    },
  },
  {
    name: 'update_song_details',
    description: "Changes what Song details shows: the title, status, key, tempo, where bar 1 starts, capo, guitar tuning, time signature and how its beats are grouped, whether it's a cover and, for a cover, its artist and original key, and whether it's instrumental. Only what is passed changes. The lyrics cannot be changed here.",
    write: true,
    input: {
      id: { kind: 'id', description: 'The song id from list_songs.' },
      title: { kind: 'text', description: 'The new title.', optional: true },
      status: { kind: 'status', description: `One of ${STATUSES.join(', ')}.`, optional: true },
      key: { kind: 'text', description: 'The key, e.g. "G" or "F#m". Empty clears it.', optional: true },
      bpm: { kind: 'number', description: `Beats per minute of the note that counts one, ${SLOWEST_BPM} to ${FASTEST_BPM} (to ${FASTEST_COMPOUND_BPM} eighths in 6/8, 9/8 and 12/8, where the phone shows it in dotted quarters, a third of that). 0 clears it. Going from one tempo to another moves sections, Keys notes, tab and their volume and effect lines with the bars, as on the phone; recordings says what the recordings do.`, optional: true },
      recordings: { kind: 'choice', description: 'Only with bpm, on a song that has a tempo and recordings: "move" starts them on the same bars as before, "stay" leaves them at the times they start now. They keep their own speed either way. Ask the owner which: a tempo set to match a recording means "stay".', optional: true },
      barOne: { kind: 'number', description: "Where bar 1 starts, in seconds from the song's start (0 is the start), for a song whose first downbeat comes after it or that has a pickup. Only with a tempo. Bars, the click, sections, drums, Keys notes and tab move with it; recordings stay where they are. Refused when a Keys or tab note written before bar 1 would end up before the song's start, as on the phone.", optional: true },
      capo: { kind: 'number', description: 'The fret the capo is on, 0 to 11. 0 is no capo.', optional: true },
      tuning: { kind: 'choice', description: `The guitar tuning, one of ${TUNING_PRESETS.map((p) => p.name).join(', ')}. A tuning set by hand is changed on the phone, in Song details.`, optional: true },
      timeSignature: { kind: 'choice', description: `Beats in a bar over the note that counts one, e.g. "4/4", "6/8" or "7/8": ${MIN_BEATS} to ${MAX_BEATS} beats over ${UNITS.join(', ')}. The tempo counts that note, and a Drums track's beat is made again for the new bars.`, optional: true },
      beatGrouping: { kind: 'choice', description: 'How the beats of an odd meter are counted, e.g. "2+2+3" for 7/8. Only for a signature with a choice (5 or more beats, except 6/8, 9/8 and 12/8); get_song gives the one in use.', optional: true },
      cover: { kind: 'boolean', description: "true for someone else's song (Whose song: Cover), false for one of the owner's.", optional: true },
      artist: { kind: 'text', description: "A cover's artist. Empty clears it. Only for a cover.", optional: true },
      originalKey: { kind: 'text', description: 'The key the original recording is in, e.g. "A" or "C#m", where key is the one played. Empty clears it. Only for a cover.', optional: true },
      instrumental: { kind: 'boolean', description: 'true for a song with no singing.', optional: true },
    },
    async run({ library, now }, args) {
      const changes: Parameters<typeof editSong>[1] = {};
      const title = str(args.title)?.trim();
      if (args.title !== undefined) {
        if (!title) throw new Error("A song needs a title. Pass the title you want, or leave title out.");
        changes.title = title;
      }
      if (args.status !== undefined) {
        if (!(STATUSES as readonly string[]).includes(String(args.status))) throw new Error(`Status has to be one of ${STATUSES.join(', ')}.`);
        changes.status = args.status as Song['status'];
      }
      if (args.key !== undefined) {
        const key = String(args.key).trim();
        if (key && keyTonic(key) === null) throw new Error(`"${key}" isn't a key. Write it like "G", "F#m" or "Bb".`);
        changes.key = key;
      }
      if (args.bpm !== undefined) {
        const bpm = Math.round(Number(args.bpm));
        if (bpm !== 0 && !(bpm >= SLOWEST_BPM && bpm <= FASTEST_COMPOUND_BPM)) throw new Error(`The tempo has to be from ${SLOWEST_BPM} to ${FASTEST_BPM} beats per minute, or 0 to clear it.`);
        changes.bpm = bpm === 0 ? null : bpm;
      }
      if (args.recordings !== undefined) {
        if (args.recordings !== 'move' && args.recordings !== 'stay') throw new Error('recordings has to be "move" or "stay".');
        if (!changes.bpm) throw new Error('recordings only goes with a new tempo. Pass bpm as well.');
      }
      if (args.barOne !== undefined) {
        const barOne = Number(args.barOne);
        if (!Number.isFinite(barOne) || barOne < 0) throw new Error("Bar 1's start is in seconds from the song's start, 0 or more.");
        changes.barOne = barOne;
      }
      if (args.capo !== undefined) {
        const capo = Number(args.capo);
        if (!Number.isInteger(capo) || capo < 0 || capo > 11) throw new Error('The capo fret has to be a whole number from 0 to 11.');
        changes.capo = capo;
      }
      if (args.tuning !== undefined) {
        const preset = TUNING_PRESETS.find((p) => p.name.toLowerCase() === String(args.tuning).trim().toLowerCase());
        if (!preset) throw new Error(`The tuning has to be one of ${TUNING_PRESETS.map((p) => p.name).join(', ')}.`);
        changes.tuning = preset.tuning;
      }
      if (args.timeSignature !== undefined) {
        const m = /^\s*(\d+)\s*\/\s*(\d+)\s*$/.exec(String(args.timeSignature));
        const beats = m ? Number(m[1]) : NaN;
        const unit = m ? Number(m[2]) : NaN;
        if (!(beats >= MIN_BEATS && beats <= MAX_BEATS) || !(UNITS as readonly number[]).includes(unit)) throw new Error(`A time signature is written like "4/4" or "7/8": ${MIN_BEATS} to ${MAX_BEATS} beats over ${UNITS.join(', ')}.`);
        changes.beatsPerBar = beats;
        changes.beatUnit = unit;
      }
      if (args.cover !== undefined) changes.kind = args.cover ? 'cover' : undefined;
      if (args.instrumental !== undefined) changes.instrumental = args.instrumental ? true : undefined;
      if (args.artist !== undefined) changes.artist = String(args.artist).trim();
      if (args.originalKey !== undefined) {
        const key = String(args.originalKey).trim();
        if (key && keyTonic(key) === null) throw new Error(`"${key}" isn't a key. Write it like "A", "C#m" or "Bb".`);
        changes.originalKey = key;
      }
      if (Object.keys(changes).length === 0 && args.beatGrouping === undefined) throw new Error('Nothing to change. Pass at least one of the details this tool lists.');
      const saved = await change(library, args.id, (s) => {
        const next = { ...s, ...changes };
        // Above FASTEST_BPM only in a compound meter, where the tempo counts eighths (`fastestBpm`).
        if (args.bpm !== undefined && next.bpm && next.bpm > fastestBpm(next)) throw new Error(`The tempo has to be from ${SLOWEST_BPM} to ${fastestBpm(next)} beats per minute in ${signatureLabel(next)}, or 0 to clear it.`);
        // Song details only shows where bar 1 starts for a song with a tempo.
        if (args.barOne !== undefined && !next.bpm) throw new Error(`"${s.title}" has no tempo, so it has no bars. Pass bpm as well.`);
        // Song details only shows these for a cover, so on any other song they'd be kept where nobody sees them.
        if ((args.artist !== undefined || args.originalKey !== undefined) && !isCover(next)) throw new Error(`"${s.title}" isn't a cover, and Song details only shows an artist and original key for one. Pass cover: true as well if it is.`);
        if (args.beatGrouping !== undefined) {
          const options = groupingOptions({ beatsPerBar: next.beatsPerBar, beatUnit: next.beatUnit, grouping: undefined });
          const want = String(args.beatGrouping).replace(/\s+/g, '');
          const picked = options.find((o) => groupingLabel(o) === want);
          if (options.length === 0) throw new Error(`${signatureLabel(next)} has no grouping to choose: its beats are always counted ${groupingLabel(groupsOf({ ...next, grouping: undefined }))}.`);
          if (!picked) throw new Error(`For ${signatureLabel(next)}, the grouping has to be one of ${options.map(groupingLabel).join(', ')}.`);
          changes.grouping = picked;
        }
        // The phone refuses a tempo or bar 1 that would put a pickup note before the song's start, and so does this.
        const refused = 'bpm' in changes || 'barOne' in changes ? gridRefusal(s, changes) : null;
        if (refused) throw new Error(refused);
        // The phone asks what a new tempo does with the recordings, so this has to be told.
        const asks = 'bpm' in changes && asksAboutRecordings(s, { ...changes, bpm: changes.bpm ?? null });
        if (asks && args.recordings === undefined) throw new Error(`"${s.title}" has recordings. Ask whether they should start on the same bars as before or stay at the times they start now, then pass recordings: "move" or "stay". They keep their own speed either way.`);
        return editSong(s, changes, now, args.recordings === 'move' ? 'move' : 'stay');
      });
      return { ...SCALAR_SONG(saved), ...(barOneOf(saved) > 0 ? { barOne: barOneOf(saved) } : {}), timeSignature: signatureLabel(saved), ...(groupingOptions(saved).length > 0 ? { beatGrouping: groupingLabel(groupsOf(saved)) } : {}), ...(isCover(saved) ? { artist: saved.artist ?? '', originalKey: saved.originalKey ?? '' } : {}), instrumental: !!saved.instrumental };
    },
  },
  {
    name: 'update_take',
    description: "Renames a take, stars or unstars it, or sets its note. Only what is passed changes.",
    write: true,
    input: {
      songId: { kind: 'id', description: 'The song id.' },
      takeId: { kind: 'id', description: 'The take id from get_song.' },
      name: { kind: 'text', description: 'The new name.', optional: true },
      starred: { kind: 'boolean', description: 'Whether the take is starred.', optional: true },
      note: { kind: 'text', description: "The take's note. Empty clears it.", optional: true },
    },
    async run({ library, now }, args) {
      const base = await loadOrThrow(library, args.songId);
      const take = base.takes.find((t) => t.id === args.takeId && !t.made);
      if (!take) throw new Error(`That song has no take with the id ${String(args.takeId)}. get_song lists its takes.`);
      const changes: Parameters<typeof editTake>[2] = {};
      if (args.name !== undefined) {
        if (!String(args.name).trim()) throw new Error('A take needs a name. Pass the name you want, or leave name out.');
        changes.name = String(args.name).trim();
      }
      if (args.starred !== undefined) changes.starred = !!args.starred;
      if (args.note !== undefined) changes.note = String(args.note);
      if (Object.keys(changes).length === 0) throw new Error('Nothing to change. Pass at least one of name, starred or note.');
      const saved = await library.saveSong(editTake(base, take.id, changes, now), base);
      const t = saved.takes.find((x) => x.id === take.id)!;
      return { id: t.id, name: t.name, starred: t.starred, note: t.note };
    },
  },
  {
    name: 'add_work_item',
    description: 'Adds something to a song\'s to-work-on list ("rushed the second chorus"), in the songwriter\'s words as they gave them.',
    write: true,
    input: { songId: { kind: 'id', description: 'The song id.' }, text: { kind: 'text', description: 'What to work on.' } },
    async run({ library, now }, args) {
      if (!String(args.text ?? '').trim()) throw new Error('There is nothing to add. Pass what to work on as text.');
      const saved = await change(library, args.songId, (s) => addWorkItem(s, String(args.text), now));
      return { workOn: (saved.workOn ?? []).map((w) => ({ id: w.id, text: w.text, fixed: !!w.fixedAt })) };
    },
  },
  {
    name: 'set_work_item_fixed',
    description: 'Checks a to-work-on item off as fixed, or puts it back on the list.',
    write: true,
    input: {
      songId: { kind: 'id', description: 'The song id.' },
      itemId: { kind: 'id', description: 'The item id from get_song.' },
      fixed: { kind: 'boolean', description: 'true to check it off, false to put it back.' },
    },
    async run({ library, now }, args) {
      const base = await loadOrThrow(library, args.songId);
      if (!(base.workOn ?? []).some((w) => w.id === args.itemId)) throw new Error(`That song has no to-work-on item with the id ${String(args.itemId)}. get_song lists them.`);
      const saved = await library.saveSong(setWorkItemFixed(base, String(args.itemId), !!args.fixed, now), base);
      return { workOn: (saved.workOn ?? []).map((w) => ({ id: w.id, text: w.text, fixed: !!w.fixedAt })) };
    },
  },
  {
    name: 'tag_scrap',
    description: 'Sets the tags on a scrap in the rummage bin (replaces its list). The scrap itself is not changed.',
    write: true,
    destructive: true,
    input: {
      id: { kind: 'id', description: 'The scrap id from list_scraps.' },
      tags: { kind: 'text', description: 'All the tags the scrap should have.', many: true },
    },
    async run({ library, now }, args) {
      const scrap = await library.loadScrap(scrapId(args.id));
      if (!scrap) throw new Error(`There is no scrap with the id ${String(args.id)}. list_scraps shows the ids.`);
      const next = editScrap(scrap, { tags: Array.isArray(args.tags) ? args.tags.map(String) : [] }, now);
      await library.saveScrap(next, scrap);
      return { id: next.id, tags: next.tags };
    },
  },
  {
    name: 'import_song',
    description: "Starts a new song holding the lyrics exactly as given, for words the owner wrote and handed over (pasted into the chat or in a file they supplied), and nothing else. Nothing is fixed, reworded, reformatted or added: the text goes in as it is (only Windows line endings become plain ones). Never pass words you wrote or changed. One song per call; call it again for each song. The song starts as an idea with no takes, key or tempo, and its title is the one passed or else its first line. Returns its id.",
    write: true,
    input: {
      pasted: { kind: 'text', description: "The owner's lyrics (with their chords, if they wrote them in), copied exactly." },
      title: { kind: 'text', description: "The song's title. Left out, it is the first line of the lyrics, as in the app.", optional: true },
    },
    async run({ library, now }, args) {
      const pasted = str(args.pasted)?.replace(/\r\n?/g, '\n');
      if (!pasted || !pasted.trim()) throw new Error('There is nothing to import. Pass the lyrics exactly as the owner gave them, or start an empty song on the phone.');
      if (pasted.length > MAX_IMPORT) throw new Error(`That is longer than a song can be (over ${MAX_IMPORT.toLocaleString('en-US')} characters). Pass one song at a time.`);
      const title = str(args.title)?.trim();
      if (args.title !== undefined && !title) throw new Error('A song needs a title. Pass the title you want, or leave title out.');
      const made = newSong(title ?? '', now);
      // A title that was passed stays; one left out follows the first line, as it does in the app (editSong).
      const song = await library.saveSong(editSong(made, title ? { lyrics: pasted, title } : { lyrics: pasted }, now), null);
      return { id: song.id, title: song.title };
    },
  },
  ...FILING_TOOLS,
  ...HOUSEKEEPING_TOOLS,
];
