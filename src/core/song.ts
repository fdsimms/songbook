import { markEqs } from './eq';
import { newId } from './id';
import { barOneOf, parseBarOne } from './grid';
import { beatUnitOf, defaultGrouping, feltBeats, UNITS } from './timeSignature';
import { isRandomSongName } from './songNames';
import { checked, isInnerPath, isStoredId } from './storedNames';
import { capoOf, firstLyricLine, lyricTextLines } from './chords';
import { songCountIn } from './countIn';
import { storedTuning } from './tuning';
import { isCover, ownTakes } from './cover';
import { parseOriginal } from './original';
import { parseStreamReference } from './streamReference';
import { parseDrums, withoutUnusedMade } from './drums';
import { MIN_NOTE_LENGTH, parseNoteTrack } from './noteTrack';
import { parseTab } from './tab';
import { parsePlugins } from './plugins';
import { parseEffectOrder } from './effectOrder';
import { parseDuck } from './duck';
import { withoutGroup } from './groups';
import { parseClean, parseCleaned } from './clean';
import { parseTune, parseTuned } from './tune';
import { NOTE_LOOP_SIDES } from './notes';
import { parseEffects } from './effects';
import { isSongColorKey, songColorOf } from './songColor';
import { parseSend, parseSongReverb } from './songReverb';
import { parseEchoSend, parseSongEcho } from './songEcho';
import { parseWholeMix } from './wholeMix';
import { parseMixVersions } from './mixVersions';
import { fastestBpm, MIN_CLIP, scheduleOf, setClipDb, songLength, typedTempo } from './timeline';
import { storedTakeDb } from './boost';
import { MOST_VOLUME, parseVolumeLine } from './volume';
import { parseLines } from './lines';
import { parseWords } from './transcript';
import { isFontId } from './appearance';
import { SURENESS_LEVELS } from './sureness';
import { SLOWEST_BPM, STATUSES, type Clip, type DeletedTake, type Song, type SongSummary, type SurenessLevel, type Take, type TakeMark, type Track } from './types';

/**
 * Pure changes to a song. Each returns a new song (never edits the one given) with `updatedAt` set
 * to `now`, so a screen can hold the song in state and save whatever comes back.
 */

/** A song's title when it has none: a new song's, and one whose title was cleared. */
export const UNTITLED = 'Untitled song';

/** The longest title taken from a first line; a longer line is cut at a word and ends in an ellipsis. */
const AUTO_TITLE_MAX = 50;

/**
 * The title a song gets from its lyrics: the first sung line (chords and section headings out),
 * without the comma or dash it ends on. Empty when there are no lyrics yet.
 */
export function titleFromLyrics(lyrics: string): string {
  const line = firstLyricLine(lyrics).replace(/[\s,;:\u2013\u2014-]+$/, '');
  if (line.length <= AUTO_TITLE_MAX) return line;
  const cut = line.slice(0, AUTO_TITLE_MAX + 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > AUTO_TITLE_MAX / 2 ? cut.slice(0, space) : cut.slice(0, AUTO_TITLE_MAX)).replace(/[\s,;:\u2013\u2014-]+$/, '')}\u2026`;
}

export function newSong(title: string, now: Date): Song {
  const at = now.toISOString();
  return {
    version: 1,
    id: newId(now),
    title: title.trim() || UNTITLED,
    status: 'idea',
    key: '',
    bpm: null,
    beatsPerBar: 4,
    lyrics: '',
    notes: '',
    tags: [],
    takes: [],
    tracks: [],
    sections: [],
    createdAt: at,
    updatedAt: at,
  };
}

function touched(song: Song, now: Date): Song {
  return { ...song, updatedAt: now.toISOString() };
}

export function editSong(
  song: Song,
  changes: Partial<Pick<Song, 'title' | 'status' | 'key' | 'bpm' | 'barOne' | 'dottedClick' | 'countInBars' | 'capo' | 'tuning' | 'beatsPerBar' | 'beatUnit' | 'grouping' | 'lyrics' | 'notes' | 'tags' | 'color' | 'lyricsFont' | 'noteLoop' | 'kind' | 'instrumental' | 'artist' | 'originalKey' | 'original' | 'streamReference' | 'songReverb' | 'songEcho' | 'wholeMix'>>,
  now: Date,
): Song {
  const next = { ...song, ...changes };
  // A title the person never wrote (a new song's made-up name, "Untitled song", or the first line as it was a moment ago)
  // follows the first line of the lyrics. One they typed or changed stays as it is.
  if ('lyrics' in changes && !('title' in changes)) {
    const title = song.title.trim();
    if (!title || title === UNTITLED || isRandomSongName(title) || title === titleFromLyrics(song.lyrics)) next.title = titleFromLyrics(next.lyrics) || UNTITLED;
  }
  // An original and a blank detail are an absent field, so a song that isn't a cover reads back the same.
  if ('kind' in changes && changes.kind !== 'cover') delete next.kind;
  if ('instrumental' in changes && !changes.instrumental) delete next.instrumental;
  if ('artist' in changes && !changes.artist?.trim()) delete next.artist;
  if ('originalKey' in changes && !changes.originalKey?.trim()) delete next.originalKey;
  if ('original' in changes && !changes.original) delete next.original;
  if ('streamReference' in changes && !changes.streamReference) delete next.streamReference;
  // Following Settings is an absent field, so a song that never picked one reads back the same.
  if ('lyricsFont' in changes && !changes.lyricsFont) delete next.lyricsFont;
  // Just the note is an absent field, as it is for a song that never picked one.
  if ('noteLoop' in changes && !changes.noteLoop) delete next.noteLoop;
  // Following Settings is an absent field, so a song that never picked a count-in reads back the same.
  if ('countInBars' in changes) {
    const bars = songCountIn(changes.countInBars);
    if (bars === null) delete next.countInBars;
    else next.countInBars = bars;
  }
  // No capo is no key at all, so a song without one reads back the same.
  if ('capo' in changes && !capoOf(changes.capo)) delete next.capo;
  else if ('capo' in changes) next.capo = capoOf(changes.capo);
  // Standard tuning is no key at all, for the same reason.
  if ('tuning' in changes) {
    const tuning = storedTuning(changes.tuning);
    if (tuning) next.tuning = tuning;
    else delete next.tuning;
  }
  // Clicking every beat is an absent field, as it is for a song that never picked.
  if ('dottedClick' in changes && !changes.dottedClick) delete next.dottedClick;
  // Bar 1 at the song's start is an absent field, so a song that never moved it reads back the same.
  if ('barOne' in changes) {
    const at = parseBarOne(changes.barOne);
    if (at === null) delete next.barOne;
    else next.barOne = at;
  }
  // Going from one tempo to another, or moving bar 1, moves what's written on the beats with it (`withGrid`),
  // unless that would put a note before the song's start (`gridRefusal`): then nothing changes.
  if (('bpm' in changes || 'barOne' in changes) && gridRefusal(song, changes)) return song;
  if ('bpm' in changes || 'barOne' in changes) next.tracks = withGrid(song, 'bpm' in changes ? (changes.bpm ?? null) : song.bpm, barOneOf(next)).tracks;
  // Changing the beats alone keeps the note the song was counting (a song from before the bottom number was 8 only at 6 beats).
  if ('beatsPerBar' in changes && !('beatUnit' in changes)) next.beatUnit = beatUnitOf(song);
  // A new time signature keeps the pulse the song is felt in: 6/8 at 150 dotted quarters (450 eighths stored)
  // becomes 4/4 at 150, and back. A beat that lasts as long as before moves nothing written on it.
  if (('beatsPerBar' in changes || 'beatUnit' in changes) && !('bpm' in changes)) next.bpm = meterTempo(song, next);
  // A grouping that no longer adds up, or is the signature's own, is an absent field.
  if (next.grouping && (next.grouping.reduce((a, b) => a + b, 0) !== next.beatsPerBar || next.grouping.join() === defaultGrouping(next.beatsPerBar, beatUnitOf(next)).join())) delete next.grouping;
  return touched(next, now);
}

/**
 * The stored tempo `to` (a new time signature) has for the pulse `from` is felt in (`feltBeats`): the same felt
 * beats a minute, counted in the new meter's beat note, kept within what the new meter can have (`fastestBpm`).
 */
export function meterTempo(from: Pick<Song, 'bpm' | 'beatsPerBar' | 'beatUnit'>, to: Pick<Song, 'beatsPerBar' | 'beatUnit'>): number | null {
  if (!from.bpm) return from.bpm;
  const stored = Math.round((from.bpm / feltBeats(from)) * feltBeats(to));
  return Math.min(fastestBpm(to), Math.max(SLOWEST_BPM, stored));
}

/**
 * The song at `bpm` beats a minute (null for none). A Keys track's notes and a track's tab are kept in seconds,
 * so going from one tempo to another moves them with it: every start and length is scaled by old / new around
 * bar 1, so a note on bar 3 beat 2 stays there, as a Drums track's beats (counted in steps) do. Setting a first
 * tempo, or clearing one, leaves them where they are, since they weren't written on a tempo's beats. Recordings
 * (clips) never move: they're sound, played where they were put. `editSong` calls this for every tempo change,
 * so Song details, Tap tempo, Work out tempo, "tempo 92" and the MCP all move the notes the same way.
 */
export function withTempo(song: Song, bpm: number | null): Song {
  return withGrid(song, bpm, barOneOf(song));
}

/**
 * The song at `bpm` with bar 1 at `barOne` seconds (src/core/grid.ts). Like a tempo change (`withTempo`), moving
 * bar 1 keeps a Keys track's notes and a track's tab on the beats they were written on: each keeps its place in
 * beats from bar 1, so they move by as much as bar 1 did (never to before the song's start). Only while the song
 * has a tempo before and after, since without one they weren't written on beats. Recordings never move.
 */
export function withGrid(song: Song, bpm: number | null, barOne: number): Song {
  const from = barOneOf(song);
  const at = parseBarOne(barOne) ?? 0;
  const out: Song = { ...song, bpm };
  if (at > 0) out.barOne = at;
  else delete out.barOne;
  if (!song.bpm || !bpm || (bpm === song.bpm && at === from)) return song.bpm === bpm && at === from ? song : out;
  const k = song.bpm / bpm;
  // `editSong` refuses a change that would put a note before the song's start (`gridRefusal`), so this only
  // keeps a direct caller from writing a negative time.
  const moved = (t: number) => Math.max(0, gridMove(from, at, k)(t));
  out.tracks = song.tracks.map((t) => {
    if (!t.notes?.notes.length && !t.tab?.notes.length) return t;
    const changed = { ...t };
    if (t.notes) changed.notes = { ...t.notes, notes: t.notes.notes.map((n) => ({ ...n, start: moved(n.start), length: Math.max(MIN_NOTE_LENGTH, n.length * k) })) };
    if (t.tab) changed.tab = { ...t.tab, notes: t.tab.notes.map((n) => ({ ...n, start: moved(n.start) })) };
    return changed;
  });
  return out;
}

/** Where a time written on the beats goes when bar 1 moves from `from` to `at` and each beat lasts `k` times as long. */
function gridMove(from: number, at: number, k: number): (t: number) => number {
  return (t) => at + (t - from) * k;
}

/** A time this far before the song's start is rounding, not a note moved off the start. */
const BEFORE_START = 1e-6;

/**
 * Why the song can't go to the tempo and bar 1 in `changes` (either, or both), or null when it can: moving the
 * Keys notes and tab with the beats (`withGrid`) would put some before the song's start, where they couldn't
 * be played or seen, and putting them all at the start would stack them. A pickup written before bar 1 is what
 * gets there, when bar 1 moves earlier or the tempo slows. `editSong` leaves the song as it is for such a
 * change, and every place a tempo or bar 1 is set says this instead.
 */
export function gridRefusal(song: Pick<Song, 'bpm' | 'barOne' | 'tracks'>, changes: Partial<Pick<Song, 'bpm' | 'barOne'>>): string | null {
  const bpm = 'bpm' in changes ? (changes.bpm ?? null) : song.bpm;
  const from = barOneOf(song);
  const at = 'barOne' in changes ? (parseBarOne(changes.barOne) ?? 0) : from;
  if (!song.bpm || !bpm || (bpm === song.bpm && at === from)) return null;
  const moved = gridMove(from, at, song.bpm / bpm);
  const early = (ts: readonly number[]) => ts.filter((t) => moved(t) < -BEFORE_START).length;
  const keys = early(song.tracks.flatMap((t) => (t.notes?.notes ?? []).map((n) => n.start)));
  const tab = early(song.tracks.flatMap((t) => (t.tab?.notes ?? []).map((n) => n.start)));
  if (keys === 0 && tab === 0) return null;
  const count = (n: number, what: string) => `${n} ${what}${n === 1 ? '' : 's'}`;
  const what = [keys ? count(keys, 'Keys note') : '', tab ? count(tab, 'tab note') : ''].filter(Boolean).join(' and ');
  return 'barOne' in changes && at !== from
    ? `Moving bar 1 there would put ${what} before the song starts. Move them first, or pick a later spot.`
    : `That tempo would put ${what} before the song starts. Move them first, or pick a faster tempo.`;
}

/**
 * What the tempo field saves once it's left (typing is held until then, so "92" typed over "120" isn't
 * saved as 9, then 92, each moving the notes, `withTempo`): a blank field clears the tempo, and a tempo in
 * range is saved, counted as the person counts it (dotted quarters in 6/8, src/core/timeline.ts `typedTempo`);
 * null for text that isn't one, which the field refuses inline and doesn't save.
 */
export function tempoToSave(text: string, song: Pick<Song, 'beatsPerBar' | 'beatUnit'>): { bpm: number | null } | null {
  if (!text.trim()) return { bpm: null };
  const bpm = typedTempo(text, song);
  return bpm === null ? null : { bpm };
}

/**
 * A song nobody has done anything with since New song made it, so leaving it can take it away again
 * (`Library.discardIfUntouched`). Any change at all (a title, a status, a tempo) counts.
 */
export function isUntouched(song: Song): boolean {
  return song.updatedAt === song.createdAt && !song.lyrics.trim() && !song.notes.trim() && song.takes.length === 0 && song.tracks.length === 0 && !song.deletedTakes?.length;
}

/** What the band says in place of a made-up name until a new song has one of its own; tapping it names the song. */
export const NAME_THIS_SONG = 'Name this song';

/** Whether a song is as New song made it, under the made-up name it was given (`randomSongName`). */
export function needsName(song: Song): boolean {
  return isUntouched(song) && isRandomSongName(song.title.trim());
}

/** The take's file path inside the song folder: lossless audio (ALAC) in an .m4a by default. */
export function takeFile(takeId: string, extension = 'm4a'): string {
  return `audio/${takeId}.${extension}`;
}

/** The name a new take gets: "Take 1", "Take 2"... one past the highest number already used. */
export function nextTakeName(song: Song): string {
  let highest = 0;
  for (const t of song.takes) {
    const m = /^Take (\d+)$/.exec(t.name);
    if (m) highest = Math.max(highest, Number(m[1]));
  }
  return `Take ${Math.max(highest, song.takes.filter((t) => !t.made).length) + 1}`;
}

export function addTake(song: Song, take: Take, now: Date): Song {
  return touched({ ...song, takes: [...song.takes, take] }, now);
}

export function editTake(song: Song, takeId: string, changes: Partial<Pick<Take, 'name' | 'starred' | 'note'>>, now: Date): Song {
  return touched({ ...song, takes: song.takes.map((t) => (t.id === takeId ? { ...t, ...changes } : t)) }, now);
}

/** The name to save while one is typed: what's in the field, or `before` (the name it had) while the field is blank, so nothing is left without one. */
export function nameTyped(typed: string, before: string): string {
  return typed.trim() ? typed : before;
}

/** The clips that play part of this take, across every track. */
export function clipsUsingTake(song: Song, takeId: string): number {
  return song.tracks.reduce((n, tr) => n + tr.clips.filter((c) => c.takeId === takeId).length, 0);
}

export function newTrack(name: string, now: Date): Track {
  return { id: newId(now), name, volume: 1, pan: 0, muted: false, solo: false, clips: [] };
}

/** "Track 1", "Track 2"... one past the highest number already used. */
export function nextTrackName(song: Song): string {
  let highest = 0;
  for (const t of song.tracks) {
    const m = /^Track (\d+)$/.exec(t.name);
    if (m) highest = Math.max(highest, Number(m[1]));
  }
  return `Track ${Math.max(highest, song.tracks.length) + 1}`;
}

export function addTrack(song: Song, track: Track, now: Date): Song {
  return touched({ ...song, tracks: [...song.tracks, track] }, now);
}

export function editTrack(
  song: Song,
  trackId: string,
  changes: Partial<Pick<Track, 'name' | 'volume' | 'pan' | 'muted' | 'solo' | 'effects' | 'volumeLine' | 'panLine' | 'sendLine' | 'echoSendLine' | 'effectLines' | 'songReverbSend' | 'songEchoSend' | 'clean' | 'tune' | 'plugins' | 'effectOrder' | 'duck' | 'tab'>>,
  now: Date,
): Song {
  return touched(
    {
      ...song,
      tracks: song.tracks.map((t) => {
        if (t.id !== trackId) return t;
        const next = { ...t, ...changes };
        // No send is no key at all, so a track that doesn't use the song reverb reads back the same.
        if ('songReverbSend' in changes && !(changes.songReverbSend! > 0)) delete next.songReverbSend;
        if ('songEchoSend' in changes && !(changes.songEchoSend! > 0)) delete next.songEchoSend;
        // Likewise no plugins.
        if ('plugins' in changes && !changes.plugins?.length) delete next.plugins;
        // And the usual order.
        if ('effectOrder' in changes && !changes.effectOrder?.length) delete next.effectOrder;
        return next;
      }),
    },
    now,
  );
}

export function removeTrack(song: Song, trackId: string, now: Date): Song {
  // A Drums track's take goes with it: it's made from the beats, which are gone too. A group's tracks
  // stay, and play straight into the mix.
  const tracks = song.tracks.filter((t) => t.id !== trackId).map((t) => (t.group === trackId ? withoutGroup(t) : t));
  return touched(withoutUnusedMade({ ...song, tracks }), now);
}

/** Puts a whole take on a new track of its own, starting at the beginning of the song. */
export function takeToNewTrack(song: Song, takeId: string, now: Date): Song {
  const take = song.takes.find((t) => t.id === takeId);
  if (!take) return song;
  const track = newTrack(take.name, now);
  if (take.reference) track.reference = true;
  track.clips = [{ id: newId(now), takeId, start: 0, offset: 0, length: take.duration }];
  return addTrack(song, track, now);
}

/**
 * Puts a take on a new track wherever another take plays in Layers, with the same timing: a copy of
 * every clip that plays `fromTakeId`, pointing at `toTakeId` instead. For a synth version, which lines
 * up with the take it was made from second for second. Unchanged when the first take isn't in Layers.
 */
export function layerAlongside(song: Song, fromTakeId: string, toTakeId: string, now: Date): Song {
  const to = song.takes.find((t) => t.id === toTakeId);
  if (!to) return song;
  const clips: Clip[] = [];
  for (const track of song.tracks) {
    for (const c of track.clips) {
      // A piece too short to be a clip (the new take ends just inside this one) is left out.
      if (c.takeId !== fromTakeId || c.offset >= to.duration - MIN_CLIP) continue;
      clips.push({ ...c, id: newId(now), takeId: toTakeId, length: Math.min(c.length, to.duration - c.offset) });
    }
  }
  if (clips.length === 0) return song;
  clips.sort((a, b) => a.start - b.start);
  const track = newTrack(to.name, now);
  track.clips = clips;
  return addTrack(song, track, now);
}

/**
 * Plays a take in Layers wherever another take plays, with the same timing: every clip that plays
 * `fromTakeId` plays `toTakeId` instead, on the same track. For a cleaned version, which lines up with
 * the take it was made from and replaces it. Unchanged when the first take isn't in Layers.
 */
export function layerInPlaceOf(song: Song, fromTakeId: string, toTakeId: string, now: Date): Song {
  const to = song.takes.find((t) => t.id === toTakeId);
  if (!to || !song.tracks.some((t) => t.clips.some((c) => c.takeId === fromTakeId))) return song;
  const swapped = (c: Clip): Clip =>
    // A clip that starts past the new take's end is left as it was, as `layerAlongside` leaves it out.
    c.takeId !== fromTakeId || c.offset >= to.duration - MIN_CLIP ? c : { ...c, takeId: toTakeId, length: Math.min(c.length, to.duration - c.offset) };
  return touched({ ...song, tracks: song.tracks.map((t) => ({ ...t, clips: t.clips.map(swapped) })) }, now);
}

export function addClip(song: Song, trackId: string, clip: Clip, now: Date): Song {
  return touched(
    // Never onto a group, which plays nothing of its own (src/core/groups.ts).
    { ...song, tracks: song.tracks.map((t) => (t.id === trackId && !t.isGroup ? { ...t, clips: [...t.clips, clip] } : t)) },
    now,
  );
}

export function replaceClip(song: Song, clip: Clip, now: Date): Song {
  return touched(
    { ...song, tracks: song.tracks.map((t) => ({ ...t, clips: t.clips.map((c) => (c.id === clip.id ? clip : c)) })) },
    now,
  );
}

/** The clip `clipId` swapped for `clips` (its pieces, after a split or tightening) where it was in its track. */
export function replaceClipWith(song: Song, clipId: string, clips: readonly Clip[], now: Date): Song {
  return touched({ ...song, tracks: song.tracks.map((t) => ({ ...t, clips: t.clips.flatMap((c) => (c.id === clipId ? [...clips] : [c])) })) }, now);
}

export function removeClip(song: Song, clipId: string, now: Date): Song {
  return touched({ ...song, tracks: song.tracks.map((t) => ({ ...t, clips: t.clips.filter((c) => c.id !== clipId) })) }, now);
}

export function summarize(song: Song): SongSummary {
  const lyricLines = lyricTextLines(song.lyrics);
  return {
    id: song.id,
    title: song.title,
    status: song.status,
    takeCount: ownTakes(song).length,
    // A group isn't a track of its own to count (src/core/groups.ts).
    trackCount: song.tracks.filter((t) => !t.isGroup).length,
    updatedAt: song.updatedAt,
    color: songColorOf(song).key,
    kind: isCover(song) ? 'cover' : 'original',
    artist: isCover(song) ? (song.artist?.trim() ?? '') : '',
    instrumental: !!song.instrumental,
    latestTake: latestTake(song),
    mix: mixSummary(song),
    firstLine: lyricLines[0] ?? '',
    lyricLines,
    tags: song.tags,
  };
}

/** How many sung lines the song list quotes under a title. */
export const PREVIEW_LINES = 3;

/**
 * The start of the lyrics as the song list quotes it: `"I walked outside / I saw the night / there was..."`,
 * the first few sung lines joined with slashes and ended with dots when the song goes on. Empty with no lyrics.
 */
export function lyricPreview(lines: readonly string[]): string {
  if (lines.length === 0) return '';
  const more = lines.length > PREVIEW_LINES ? '...' : '';
  return `"${lines.slice(0, PREVIEW_LINES).join(' / ')}${more}"`;
}

/**
 * The lyric quote under a song's title in a list: the line a search found (`SongMatch.line`), or else the
 * start of the lyrics.
 */
export function quotedLyrics(lines: readonly string[], found: string | null): string {
  return found !== null ? `"${found}"` : lyricPreview(lines);
}

/** The take recorded last, for playing from the song list; null when the song has none. */
export function latestTake(song: Song): SongSummary['latestTake'] {
  let latest: Take | null = null;
  for (const t of ownTakes(song)) if (t.duration > 0 && (!latest || t.recordedAt >= latest.recordedAt)) latest = t;
  // With how far it plays turned up, so the song list plays it as loud as the song does.
  return latest ? { file: latest.file, duration: latest.duration, ...(latest.db !== undefined ? { db: latest.db } : {}) } : null;
}

/** The song's mix as the song list plays it: how long it runs, or null when nothing in it would sound. */
function mixSummary(song: Song): { length: number } | null {
  return scheduleOf(song).length > 0 ? { length: songLength(song) } : null;
}

/** The most characters `exportFileName` keeps. */
export const FILE_NAME_MOST = 80;

/** The name of an exported mix: the title, minus what a file name can't hold. */
export function exportFileName(title: string): string {
  const clean = title.replace(/[\/:\\?%*|"<>\x00-\x1f]/g, '-').replace(/\s+/g, ' ').trim().replace(/^\.+/, '');
  return (clean || 'Untitled').slice(0, FILE_NAME_MOST).trim();
}

/**
 * The song's title at the start of a file sent out beside others ("Porch Light - 01 Guitar", "Porch Light -
 * Tempo and sections"): cut short enough that what follows it, which tells the files apart, always fits.
 * Only the title decides it, so a file coming back is still known as the song's (src/core/roundTrip.ts).
 */
export function sideBySideTitle(title: string): string {
  return exportFileName(title).slice(0, 54).trim();
}

// ==== Reading a file ====

const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const str = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v : fallback);
const bool = (v: unknown): boolean => v === true;
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});

/** A take's `loop`, when it is a valid one; nothing otherwise, so a plain take has no `loop` key. */
function loopOf(v: unknown): Pick<Take, 'loop'> {
  const l = obj(v);
  const id = str(l.id);
  if (!id || typeof l.pass !== 'number' || typeof l.at !== 'number') return {};
  return { loop: { id, pass: Math.max(1, Math.round(l.pass)), at: l.at } };
}

/** A take's marks in time order, when it has any; nothing otherwise, so a take without marks has no `marks` key. */
function marksOf(v: unknown): Pick<Take, 'marks'> {
  const marks: TakeMark[] = arr(v)
    .map((m) => {
      const x = obj(m);
      return { id: str(x.id), at: Math.max(0, num(x.at, 0)), text: str(x.text) };
    })
    .filter((m) => m.id)
    .sort((a, b) => a.at - b.at);
  return marks.length > 0 ? { marks } : {};
}

function wordsOf(v: unknown): Pick<Take, 'words'> {
  const words = parseWords(v);
  return words ? { words } : {};
}

function parseTake(v: unknown, created: string): Take {
  const t = obj(v);
  const takeId = str(t.id);
  return {
    id: takeId,
    file: checked(str(t.file) || takeFile(takeId), isInnerPath),
    name: str(t.name, 'Take'),
    duration: num(t.duration, 0),
    recordedAt: str(t.recordedAt, created),
    starred: bool(t.starred),
    note: str(t.note),
    ...loopOf(t.loop),
    ...marksOf(t.marks),
    ...wordsOf(t.words),
    ...(t.reference === true ? { reference: true as const } : {}),
    // `drums` is what files said before note tracks made takes too (a `drums: true` take is a made one).
    ...(t.made === true || t.drums === true ? { made: true as const } : {}),
    ...(typeof t.played === 'number' && t.played > 0 ? { played: t.played } : {}),
    ...(typeof t.tail === 'number' && t.tail > 0 ? { tail: t.tail } : {}),
    ...takeDbField(t.db),
  };
}

/** A take's own level (`Take.db`), kept only when it's turned up, so a take that isn't reads back as it was. */
function takeDbField(v: unknown): Pick<Take, 'db'> {
  const db = typeof v === 'number' ? storedTakeDb(v) : undefined;
  return db !== undefined ? { db } : {};
}

function parseClip(v: unknown): Clip {
  const c = obj(v);
  const clip: Clip = { id: str(c.id), takeId: str(c.takeId), start: num(c.start, 0), offset: num(c.offset, 0), length: num(c.length, 0) };
  // A fade is kept only when there is one, so a song without fades reads back the same.
  if (num(c.fadeIn, 0) > 0) clip.fadeIn = num(c.fadeIn, 0);
  if (num(c.fadeOut, 0) > 0) clip.fadeOut = num(c.fadeOut, 0);
  // Likewise a volume, which is kept only when it isn't as recorded.
  const db = setClipDb(clip, num(c.db, 0)).db;
  if (db !== undefined) clip.db = db;
  return clip;
}

/** How well lines are known (src/core/memorize.ts), when anything is; nothing otherwise. */
function recallOf(v: unknown): Pick<Song, 'recall'> {
  const recall = arr(v)
    .map((x) => {
      const r = obj(x);
      return { id: str(r.id), streak: Math.max(0, Math.round(num(r.streak, 0))), at: str(r.at) };
    })
    .filter((r) => r.id);
  return recall.length > 0 ? { recall } : {};
}

/** Other versions of lines (src/core/alternates.ts), when there are any; nothing otherwise. */
function alternatesOf(v: unknown): Pick<Song, 'alternates'> {
  const alternates = arr(v)
    .map((x) => {
      const a = obj(x);
      const at = typeof a.at === 'number' && Number.isInteger(a.at) && a.at > 0 ? { at: a.at } : {};
      return { id: str(a.id), line: str(a.line).trim(), options: arr(a.options).filter((o): o is string => typeof o === 'string' && !!o.trim()), ...at };
    })
    .filter((a) => a.id && a.line && a.options.length > 0);
  return alternates.length > 0 ? { alternates } : {};
}

/** Drafts of the lyrics (src/core/drafts.ts), when there are any; nothing otherwise. */
function draftsOf(v: unknown, created: string): Pick<Song, 'drafts'> {
  const drafts = arr(v)
    .map((x) => {
      const d = obj(x);
      const createdAt = str(d.createdAt, created);
      return { id: str(d.id), name: str(d.name).trim() || 'Draft', lyrics: str(d.lyrics), createdAt, updatedAt: str(d.updatedAt, createdAt) };
    })
    .filter((d) => d.id);
  return drafts.length > 0 ? { drafts } : {};
}

/** Rhyme letters corrected by hand (src/core/rhymeOverrides.ts), when there are any; nothing otherwise. */
function rhymeOverridesOf(v: unknown): Pick<Song, 'rhymeOverrides'> {
  const rhymeOverrides = arr(v)
    .map((x) => {
      const r = obj(x);
      const line = str(r.line).trim();
      return { id: str(r.id) || line, line, with: typeof r.with === 'string' && r.with.trim() ? r.with.trim() : null };
    })
    .filter((r) => r.line);
  return rhymeOverrides.length > 0 ? { rhymeOverrides } : {};
}

/** How sure the writer is of each marked line (src/core/sureness.ts), when any is marked; nothing otherwise. */
function surenessOf(v: unknown): Pick<Song, 'sureness'> {
  const sureness = arr(v)
    .map((x) => {
      const r = obj(x);
      const line = str(r.line).trim();
      return { id: str(r.id) || line, line, level: r.level as SurenessLevel };
    })
    .filter((r) => r.line && (SURENESS_LEVELS as readonly string[]).includes(r.level));
  return sureness.length > 0 ? { sureness } : {};
}

/** What's to work on (src/core/workOn.ts), when there's anything; nothing otherwise. */
function workOnOf(v: unknown, created: string): Pick<Song, 'workOn'> {
  const workOn = arr(v)
    .map((x) => {
      const w = obj(x);
      const fixedAt = str(w.fixedAt);
      return { id: str(w.id), text: str(w.text).trim(), addedAt: str(w.addedAt, created), ...(fixedAt ? { fixedAt } : {}) };
    })
    .filter((w) => w.id && w.text);
  return workOn.length > 0 ? { workOn } : {};
}

/** A track's kept recordings to comp from (src/core/comp.ts), when there are any whose take is kept. */
function parseLanes(v: unknown, takeIds: Set<string>): Pick<Track, 'lanes'> {
  const lanes = arr(v)
    .map(parseClip)
    .filter((c) => c.id && takeIds.has(c.takeId));
  return lanes.length > 0 ? { lanes } : {};
}

/** Deleted takes waiting to be put back (src/core/trash.ts), when there are any; nothing otherwise. */
function deletedOf(v: unknown, created: string, liveTakes: Set<string>): Pick<Song, 'deletedTakes'> {
  const deleted: DeletedTake[] = arr(v)
    .map((x) => {
      const d = obj(x);
      const take = parseTake(d.take, created);
      return {
        id: take.id,
        take,
        clips: arr(d.clips)
          .map((cv) => {
            const e = obj(cv);
            return { trackId: str(e.trackId), trackName: str(e.trackName, 'Track'), clip: parseClip(e.clip) };
          })
          .filter((e) => e.trackId && e.clip.id),
        deletedAt: str(d.deletedAt, created),
      };
    })
    // A take that's back in the list (put back on another device) isn't deleted anymore.
    .filter((d) => d.id && !liveTakes.has(d.id));
  return deleted.length > 0 ? { deletedTakes: deleted } : {};
}

/**
 * Reads `song.json`, filling in anything missing with its default rather than refusing the file:
 * a song edited by an older build, or half-written by a sync, still opens with its recordings.
 * Throws only when the text isn't JSON, has no id, or names something outside the song's folder (src/core/storedNames.ts).
 */
export function parseSong(text: string): Song {
  const raw = obj(JSON.parse(text));
  const id = str(raw.id);
  if (!id) throw new SyntaxError('This song file has no id.');
  checked(id, isStoredId);
  const created = str(raw.createdAt, new Date(0).toISOString());
  const status = STATUSES.includes(raw.status as never) ? (raw.status as Song['status']) : 'idea';
  const takes: Take[] = arr(raw.takes).map((v) => parseTake(v, created)).filter((t) => t.id);
  const takeIds = new Set(takes.map((t) => t.id));
  // A lane whose take is deleted stays, so putting the take back brings the lane back too.
  const keptTakeIds = new Set([...takeIds, ...arr(raw.deletedTakes).map((d) => str(obj(obj(d).take).id))]);
  const tracks: Track[] = arr(raw.tracks).map((v) => {
    const t = obj(v);
    return {
      id: str(t.id),
      name: str(t.name, 'Track'),
      volume: Math.min(MOST_VOLUME, Math.max(0, num(t.volume, 1))),
      pan: Math.min(1, Math.max(-1, num(t.pan, 0))),
      muted: bool(t.muted),
      solo: bool(t.solo),
      ...(t.reference === true ? { reference: true as const } : {}),
      // A group plays nothing of its own (src/core/groups.ts).
      clips: t.isGroup === true
        ? []
        : arr(t.clips)
            .map(parseClip)
            // A clip whose take is gone would play nothing; drop it rather than keep a hole.
            .filter((c) => c.id && takeIds.has(c.takeId)),
      ...(t.isGroup === true ? { isGroup: true as const } : {}),
      ...(t.isGroup !== true && str(t.group) ? { group: str(t.group) } : {}),
      ...(t.effects !== undefined ? { effects: parseEffects(t.effects) } : {}),
      ...(parseVolumeLine(t.volumeLine) ? { volumeLine: parseVolumeLine(t.volumeLine) } : {}),
      ...parseSend(t.songReverbSend),
      ...parseEchoSend(t.songEchoSend),
      ...parseLines(t),
      ...parseLanes(t.lanes, keptTakeIds),
      ...(parseDrums(t.drums) ? { drums: parseDrums(t.drums)! } : {}),
      ...(parseNoteTrack(t.notes) ? { notes: parseNoteTrack(t.notes)! } : {}),
      ...(parseTab(t.tab) ? { tab: parseTab(t.tab)! } : {}),
      ...(parseClean(t.clean) ? { clean: parseClean(t.clean)! } : {}),
      ...(parseCleaned(t.cleaned) ? { cleaned: parseCleaned(t.cleaned)! } : {}),
      ...(parseTune(t.tune) ? { tune: parseTune(t.tune)! } : {}),
      ...(parseTuned(t.tuned) ? { tuned: parseTuned(t.tuned)! } : {}),
      ...(parsePlugins(t.plugins) ? { plugins: parsePlugins(t.plugins)! } : {}),
      ...(parseEffectOrder(t.effectOrder) ? { effectOrder: parseEffectOrder(t.effectOrder)! } : {}),
      ...(parseDuck(t.duck) ? { duck: parseDuck(t.duck)! } : {}),
    };
  }).filter((t) => t.id);
  return {
    version: 1,
    id,
    title: str(raw.title).trim() || UNTITLED,
    status,
    key: str(raw.key),
    bpm: typeof raw.bpm === 'number' && raw.bpm > 0 ? raw.bpm : null,
    ...(parseBarOne(raw.barOne) !== null ? { barOne: parseBarOne(raw.barOne)! } : {}),
    ...(raw.dottedClick === true ? { dottedClick: true as const } : {}),
    ...(songCountIn(raw.countInBars) !== null ? { countInBars: songCountIn(raw.countInBars)! } : {}),
    ...(capoOf(typeof raw.capo === 'number' ? raw.capo : 0) > 0 ? { capo: capoOf(raw.capo as number) } : {}),
    ...(storedTuning(raw.tuning) ? { tuning: storedTuning(raw.tuning)! } : {}),
    ...(raw.kind === 'cover' ? { kind: 'cover' as const } : {}),
    ...(raw.instrumental === true ? { instrumental: true as const } : {}),
    ...(str(raw.artist).trim() ? { artist: str(raw.artist).trim() } : {}),
    ...(str(raw.originalKey).trim() ? { originalKey: str(raw.originalKey).trim() } : {}),
    ...(parseOriginal(raw.original) ? { original: parseOriginal(raw.original)! } : {}),
    ...(parseStreamReference(raw.streamReference) ? { streamReference: parseStreamReference(raw.streamReference)! } : {}),
    beatsPerBar: Math.max(1, Math.round(num(raw.beatsPerBar, 4))),
    ...(typeof raw.beatUnit === 'number' && (UNITS as readonly number[]).includes(raw.beatUnit) ? { beatUnit: raw.beatUnit } : {}),
    ...(Array.isArray(raw.grouping) && raw.grouping.every((g) => Number.isInteger(g) && g >= 1) && raw.grouping.length > 0 ? { grouping: raw.grouping as number[] } : {}),
    lyrics: str(raw.lyrics),
    notes: str(raw.notes),
    tags: arr(raw.tags).filter((t): t is string => typeof t === 'string'),
    takes,
    tracks,
    sections: arr(raw.sections)
      .map((v) => {
        const x = obj(v);
        return { id: str(x.id), name: str(x.name, 'Section'), start: Math.max(0, num(x.start, 0)), end: num(x.end, 0) };
      })
      .filter((x) => x.id && x.end > x.start),
    ...recallOf(raw.recall),
    ...alternatesOf(raw.alternates),
    ...draftsOf(raw.drafts, created),
    ...rhymeOverridesOf(raw.rhymeOverrides),
    ...surenessOf(raw.sureness),
    ...(isSongColorKey(raw.color) ? { color: raw.color } : {}),
    ...(isFontId(raw.lyricsFont) ? { lyricsFont: raw.lyricsFont } : {}),
    ...(typeof raw.scrollSpeed === 'number' && Number.isFinite(raw.scrollSpeed) && raw.scrollSpeed >= 0 ? { scrollSpeed: raw.scrollSpeed } : {}),
    ...(typeof raw.noteLoop === 'number' && (NOTE_LOOP_SIDES as readonly number[]).includes(raw.noteLoop) && raw.noteLoop > 0 ? { noteLoop: raw.noteLoop } : {}),
    ...deletedOf(raw.deletedTakes, created, takeIds),
    ...workOnOf(raw.workOn, created),
    ...(parseSongReverb(raw.songReverb) ? { songReverb: parseSongReverb(raw.songReverb) } : {}),
    ...(parseSongEcho(raw.songEcho) ? { songEcho: parseSongEcho(raw.songEcho) } : {}),
    ...(parseWholeMix(raw.wholeMix) ? { wholeMix: parseWholeMix(raw.wholeMix) } : {}),
    ...(parseMixVersions(raw.mixVersions) ? { mixVersions: parseMixVersions(raw.mixVersions) } : {}),
    ...(typeof raw.mixVersion === 'string' && raw.mixVersion ? { mixVersion: raw.mixVersion } : {}),
    createdAt: created,
    updatedAt: str(raw.updatedAt, created),
  };
}

export function serializeSong(song: Song): string {
  // A made take also gets the old `drums: true`, so a device not yet updated still reads it as made
  // (it would list it in Takes otherwise) and writes it back for the updated one to read.
  const withOldKey = (_key: string, v: unknown) => (v && typeof v === 'object' && (v as { made?: unknown }).made === true ? { ...v, drums: true } : v);
  return JSON.stringify(song, (key, v) => markEqs(key, withOldKey(key, v)), 2) + '\n';
}
