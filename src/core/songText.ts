import { chordsKey, isChordMark, keyTonic, plainAccidentals, shapeOffset, transposeKey, transposeLyrics } from './chords';
import { editSong, newSong, tempoToSave, titleFromLyrics } from './song';
import { MAX_BEATS, UNITS } from './timeSignature';
import { STANDARD_TUNING, TUNING_PRESETS, noteName, sameTuning, storedTuning, type Tuning } from './tuning';
import type { Song } from './types';

/**
 * A song written somewhere else, read from its text: a ChordPro file ("{title: ...}", "[G]Hello"), or a page
 * with the chords typed on the line over the words, as chord sites have them. It comes out in the app's own
 * form, chords in brackets before the letter they fall on and sections as "[Verse 1]". Whatever has no
 * place in a song is either put in its notes or named in `leftOut`, never dropped in silence.
 */

export interface ReadSong {
  title: string;
  artist: string;
  key: string;
  capo: number;
  tuning: Tuning;
  bpm: number | null;
  beatsPerBar: number | null;
  beatUnit: number | null;
  lyrics: string;
  /** What the text says about the song that the app has no field for ("Album: Kitchen Tapes"), a line each. */
  notes: string[];
  /** What was not brought in, as sentences to show. */
  leftOut: string[];
}

/** A section's name written without brackets: "Verse 2:", "CHORUS", "Pre-Chorus (x2)". */
const SECTION = /^(?:intro|verse|pre-?\s?chorus|post-?\s?chorus|chorus|bridge|outro|solo|(?:guitar |piano )?solo|interlude|instrumental|hook|refrain|tag|ending|coda|breakdown|turnaround|middle (?:8|eight)|vamp)(?:\s+(?:\d+|[ivx]+|[a-c]))?(?:\s*\(?x\s?\d+\)?)?$/i;

function sectionName(line: string): string | null {
  const t = line.trim().replace(/\s*:$/, '');
  return SECTION.test(t) ? t : null;
}

/** "VERSE 1" as "Verse 1"; anything not all capitals stays as written. */
function heading(name: string): string {
  const t = name.replace(/[[\]\n]/g, '').trim();
  const caps = t.replace(/\(?x\s?\d+\)?/i, '');
  return `[${caps === caps.toUpperCase() && /[A-Z]{3}/.test(caps) ? t.toLowerCase().replace(/(^|[\s-])([a-z])/g, (_, gap: string, l: string) => gap + l.toUpperCase()) : t}]`;
}

const BAR_MARK = /^(?:\|+:?|:?\|+|:|-|\/|%|\.|\u2013)$/;
const TIMES = /^\(?(?:x\s?\d+|\d+\s?x)\)?$/i;

/** The words of a line as chords with where each starts, or null when it isn't a line of chords. `extra` is what else it says ("x2"). */
function chordLine(line: string): { chords: { chord: string; at: number }[]; extra: string[] } | null {
  const chords: { chord: string; at: number }[] = [];
  const extra: string[] = [];
  for (const m of line.matchAll(/\S+/g)) {
    // "(G)", "G*", "|G|" are G, and "G-C-D" is three.
    const word = m[0].replace(/^[(|:]+|[)*,|:]+$/g, '');
    if (TIMES.test(m[0])) extra.push(m[0].replace(/[()]/g, ''));
    else if (BAR_MARK.test(m[0]) || word === '') continue;
    else if (isChordMark(word)) chords.push({ chord: word, at: m.index });
    else {
      const run = word.split('-');
      if (run.length < 2 || !run.every((r) => isChordMark(r))) return null;
      let at = m.index;
      for (const r of run) {
        chords.push({ chord: r, at });
        at += r.length + 1;
      }
    }
  }
  return chords.length > 0 ? { chords, extra } : null;
}

const untabbed = (line: string) => {
  let out = '';
  for (const ch of line) out += ch === '\t' ? ' '.repeat(8 - (out.length % 8)) : ch;
  return out;
};

/** A line of chords put into the line of words under it, each before the letter it stood over. */
function merged(top: NonNullable<ReturnType<typeof chordLine>>, words: string): string {
  let text = words.trimEnd();
  const past = top.chords.filter((c) => c.at >= text.length);
  // One typed over the gap between two words is the next word's.
  const over = (at: number) => (text[at] === ' ' && text[at + 1] && text[at + 1] !== ' ' ? at + 1 : at);
  for (const c of top.chords.filter((x) => x.at < text.length).map((x) => ({ ...x, at: over(x.at) })).reverse()) text = `${text.slice(0, c.at)}[${c.chord}]${text.slice(c.at)}`;
  const tail = [...past.map((c) => `[${c.chord}]`), ...top.extra.map((x) => `(${x})`)];
  return tail.length > 0 ? `${text} ${tail.join(' ')}`.trimStart() : text.trimStart();
}

const TAB_CHARS = '[-|:\\d\\shpbrxtv~/\\\\^()*=<>.]';
/** A line of a guitar tab: a string's letter and a bar line, or a bar line or fret somewhere, among a run of dashes. */
const TAB_LINE = new RegExp(`^\\s*(?:[A-Ga-g][#b]?\\s*[|:]${TAB_CHARS}*-{2}|(?=.*[|\\d])${TAB_CHARS}*-{4})${TAB_CHARS}*$`);

const LAYOUT = /^(?:new_?page|np|new_?physical_page|npp|new_?song|ns|column_?break|colb|columns|col|(?:text|chord|tab|chorus|footer|grid|label|title|toc)(?:font|size|colou?r)|[tc][fs]|pagetype|titles|diagrams|grid|g|no_?grid|ng|image|start_of_(?:textblock|svg|ly|abc)|end_of_(?:textblock|svg|ly|abc))$/;

const LABELS: Record<string, string> = { album: 'Album', year: 'Year', composer: 'Composer', lyricist: 'Lyricist', arranger: 'Arranger', copyright: 'Copyright', duration: 'Length', ccli: 'CCLI', sorttitle: 'Sort title', keywords: 'Keywords', flow: 'Order', topic: 'Topic', book: 'Book', number: 'Number' };

/** What a sheet says at its top about the song, in any of the ways it's written: "Capo: 2nd fret", "{capo: 2}", "Capo 2". Returns whether it was one. */
function takeFact(song: ReadSong, name: string, raw: string): boolean {
  const v = raw.trim();
  if (!v) return false;
  switch (name) {
    case 'title':
    case 't':
      song.title ||= v;
      return true;
    case 'artist':
    case 'subtitle':
    case 'st':
    case 'by':
      if (song.artist && song.artist !== v) song.notes.push(`Subtitle: ${v}`);
      song.artist ||= v;
      return true;
    case 'key': {
      const key = plainAccidentals(v);
      if (keyTonic(key) === null) return false;
      song.key ||= key;
      return true;
    }
    case 'capo': {
      const fret = /\d+/.exec(v);
      if (!fret && !/^(?:no|none)\b/i.test(v)) return false;
      song.capo = Math.min(11, Number(fret?.[0] ?? 0));
      return true;
    }
    case 'tempo':
    case 'bpm': {
      const bpm = Number(/\d+(?:\.\d+)?/.exec(v)?.[0]);
      if (!(bpm >= 20 && bpm <= 400)) return false;
      song.bpm = bpm;
      return true;
    }
    case 'time':
    case 'time signature': {
      const m = /^(\d{1,2})\s*\/\s*(\d{1,2})$/.exec(v);
      if (!m || Number(m[1]) < 1 || Number(m[1]) > MAX_BEATS || !(UNITS as readonly number[]).includes(Number(m[2]))) return false;
      song.beatsPerBar = Number(m[1]);
      song.beatUnit = Number(m[2]);
      return true;
    }
    case 'tuning':
      return takeTuning(song, v);
    default:
      return false;
  }
}

function takeTuning(song: ReadSong, text: string): boolean {
  const plain = plainAccidentals(text).replace(/^tuned\s+(?:a\s+|to\s+)?/i, '').replace(/\s*tuning$/i, '').trim();
  const preset = TUNING_PRESETS.find((p) => p.name.toLowerCase() === plain.toLowerCase());
  if (preset) {
    song.tuning = preset.tuning;
    return true;
  }
  if (/^standard$/i.test(plain)) return true;
  const notes = plain.match(/[A-Ga-g][#b]?/g) ?? [];
  if (notes.length !== 6 || plain.replace(/[A-Ga-g#b\s,-]/g, '')) return false;
  const all = Array.from({ length: 12 }, (_, n) => n);
  const pitch = (n: string) => all.find((p) => [noteName(p), noteName(p, true)].includes(n[0].toUpperCase() + n.slice(1)));
  const tuning = notes.map(pitch);
  if (tuning.some((p) => p === undefined)) return false;
  song.tuning = tuning as Tuning;
  return true;
}

/** Reads `text` as a song. `fileName` names it when the text doesn't. */
export function readSongText(text: string, fileName = ''): ReadSong {
  const song: ReadSong = { title: '', artist: '', key: '', capo: 0, tuning: STANDARD_TUNING, bpm: null, beatsPerBar: null, beatUnit: null, lyrics: '', notes: [], leftOut: [] };
  // "[ch]" and "[tab]" are how one big chord site marks up its pages.
  const lines = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/\[\/?(?:ch|tab)\]/gi, '').split('\n').map(untabbed);
  const chordPro = lines.some((l) => /^\s*\{\s*[a-z_]+\s*(?::[^{}]*)?\}\s*$/i.test(l));
  const out: string[] = [];
  let tabLines = 0;
  let shapes = 0;
  let layout = 0;
  let inTab = false;
  // Until the first line of the song itself, a line like "Key: G" says something about it.
  let top = true;

  const addHeading = (name: string) => {
    const h = heading(name);
    const last = [...out].reverse().find((l) => l.trim());
    // "{start_of_chorus}" and then its own "Chorus" are one heading.
    if (last && last.toLowerCase() === h.toLowerCase()) return;
    if (out.length > 0 && out[out.length - 1].trim()) out.push('');
    out.push(h);
    top = false;
  };

  const directive = (name: string, v: string): void => {
    const n = name.toLowerCase();
    if (n === 'meta') {
      const m = /^(\S+)\s+(.*)$/.exec(v);
      if (m) directive(m[1], m[2]);
      return;
    }
    const start = /^(?:start_of_(\w+)|so([vcbtg]))$/.exec(n);
    if (start) {
      const what = start[1] ?? { v: 'verse', c: 'chorus', b: 'bridge', t: 'tab', g: 'grid' }[start[2]]!;
      const label = (/label\s*=\s*"([^"]*)"/.exec(v)?.[1] ?? (/^[\w-]+\s*=/.test(v) ? '' : v)).trim();
      if (LAYOUT.test(n)) {
        inTab = true;
        layout++;
        return;
      }
      inTab = what === 'tab';
      if (label) addHeading(label);
      else if (what !== 'tab' && what !== 'grid') addHeading(what[0].toUpperCase() + what.slice(1));
      return;
    }
    if (/^(?:end_of_\w+|eo[vcbtg])$/.test(n)) {
      const tab = inTab;
      inTab = false;
      if (!tab && out.length > 0 && out[out.length - 1].trim()) out.push('');
      return;
    }
    if (n === 'chorus') {
      addHeading('Chorus');
      out.push('');
      return;
    }
    if (/^(?:c|ci|cb|comment|comment_italic|comment_box|highlight)$/.test(n)) {
      if (sectionName(v)) addHeading(v.replace(/\s*:$/, ''));
      else if (top && /tun(?:ed|ing)/i.test(v) && takeTuning(song, v)) return;
      else if (v.trim()) out.push(`(${v.trim()})`);
      return;
    }
    // A key partway through is a change of key, which the lyrics hold on a line of their own.
    if (n === 'key' && !top && keyTonic(plainAccidentals(v)) !== null) {
      out.push(`{key: ${plainAccidentals(v.trim())}}`);
      return;
    }
    if (takeFact(song, n, v)) return;
    if (/^(?:define|chord)$/.test(n)) shapes++;
    else if (LAYOUT.test(n)) layout++;
    else if (v.trim()) song.notes.push(`${LABELS[n] ?? n.replace(/^x_/, '').replace(/_/g, ' ').replace(/^./, (l) => l.toUpperCase())}: ${v.trim()}`);
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const t = line.trim();
    if (!t) {
      if (!inTab && out.length > 0) out.push('');
      continue;
    }
    const d = chordPro ? /^\{\s*([a-z_]+)(?:-\w+)?\s*(?:[:\s]\s*([^{}]*))?\}$/i.exec(t) : null;
    if (d) {
      directive(d[1], (d[2] ?? '').trim());
      continue;
    }
    if (inTab || TAB_LINE.test(line)) {
      tabLines++;
      continue;
    }
    if (chordPro && line.startsWith('#')) {
      const remark = t.replace(/^#+\s*/, '');
      if (remark) song.notes.push(remark);
      continue;
    }
    if (top) {
      const site = /^(.+?)\s+chords\s+by\s+(.+)$/i.exec(t);
      if (site && !song.title) {
        song.title = site[1].trim();
        song.artist ||= site[2].trim();
        continue;
      }
      const fact = /^(title|artist|by|key|capo|tempo|bpm|time signature|time|tuning)\s*(?::|\s+(?=\d|on\b|no\b))\s*(.+)$/i.exec(t) ?? /^(key) of (.+)$/i.exec(t);
      if (fact && takeFact(song, fact[1].toLowerCase(), fact[2])) continue;
      if (/^by\s+\S/i.test(t) && song.title && takeFact(song, 'artist', t.slice(3))) continue;
      if (/tun(?:ed|ing)\b/i.test(t) && takeTuning(song, t)) continue;
      const bpm = /^(\d{2,3})\s*bpm$/i.exec(t);
      if (bpm && takeFact(song, 'bpm', bpm[1])) continue;
      if (/^\d{1,2}\/(?:2|4|8|16)(?: time)?$/i.test(t) && takeFact(song, 'time', t.replace(/ time$/i, ''))) continue;
      // One line by itself at the top of a sheet is its name.
      if (!song.title && out.length === 0 && !chordLine(line) && !/\[/.test(line) && !sectionName(line) && isTitleLine(lines, i)) {
        song.title = t;
        continue;
      }
    }
    const bare = sectionName(line);
    const bracketed = /^\[([^\[\]]+)\]\s*:?$/.exec(t);
    if (bare || (bracketed && !isChordMark(bracketed[1]))) {
      addHeading(bare ?? bracketed![1]);
      continue;
    }
    top = false;
    const chords = /\[/.test(line) ? null : chordLine(line);
    if (!chords) {
      // ChordPro's "[*softly]" is a remark, not a chord.
      out.push(line.trimEnd().replace(/\[\*([^\]]*)\]/g, '($1)').replace(/^\s+/, ''));
      continue;
    }
    const next = lines[i + 1] ?? '';
    const sung = next.trim() && !/[[{]/.test(next) && !chordLine(next) && !sectionName(next) && !TAB_LINE.test(next);
    if (sung) {
      out.push(merged(chords, next));
      i++;
    } else out.push([...chords.chords.map((c) => `[${c.chord}]`), ...chords.extra.map((x) => `(${x})`)].join(' '));
  }

  song.lyrics = out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  song.title ||= nameOfFile(fileName) || titleFromLyrics(song.lyrics);
  if (tabLines > 0) song.leftOut.push(`${tabLines} ${tabLines === 1 ? 'line' : 'lines'} of guitar tab. Paste tab, in a track's Tab, can bring it in.`);
  if (shapes > 0) song.leftOut.push(`${shapes} chord ${shapes === 1 ? 'diagram' : 'diagrams'}.`);
  if (layout > 0) song.leftOut.push('Settings for how the page was laid out.');
  return song;
}

/** Whether the first line of the text is the song's name: a blank line, or something that isn't the song's words, comes after it, and there is a sheet below. */
function isTitleLine(lines: string[], at: number): boolean {
  const next = lines[at + 1]?.trim() ?? '';
  const rest = lines.slice(at + 1);
  const sheet = rest.some((l) => /\[[^\]]+\]/.test(l) || !!sectionName(l) || !!chordLine(l));
  if (!sheet || lines[at].trim().length > 60) return false;
  return !next || /^(?:by|key|capo|tempo|bpm|time|tuning|artist|tuned)\b/i.test(next) || !!sectionName(next) || /^\[[^\]]+\]$/.test(next);
}

function nameOfFile(name: string): string {
  return name.replace(/\.[A-Za-z]\w{0,8}$/, '').replace(/[_]+/g, ' ').trim();
}

/** Whether the sheet's chords are ones to play with a capo on (or a guitar tuned down), so they sound higher or lower than written. */
export function writtenAsShapes(read: ReadSong): boolean {
  return shapeOffset({ key: read.key, capo: read.capo, tuning: storedTuning(read.tuning) }) !== 0 && /\[/.test(read.lyrics);
}

/**
 * The song to save. `shapes` is whether the chords are written as the fingers play them with the capo on:
 * the app keeps chords as they sound, so they're moved up. The key moves with them unless it's already the
 * key they sound in, as some sites give it. `cover` is whether it's someone else's song, by `artist`.
 */
export function songFromText(read: ReadSong, choice: { title: string; cover: boolean; shapes: boolean }, now: Date): Song {
  const tuning = storedTuning(read.tuning);
  const up = choice.shapes ? shapeOffset({ key: read.key, capo: read.capo, tuning }) : 0;
  const written = chordsKey(read.lyrics);
  const sounding = up !== 0 && read.key !== '' && written !== null && keyTonic(written) !== keyTonic(read.key) && keyTonic(transposeKey(written, up)) === keyTonic(read.key);
  const key = up === 0 || !read.key || sounding ? read.key : transposeKey(read.key, up);
  const meter = read.beatsPerBar ? { beatsPerBar: read.beatsPerBar, beatUnit: read.beatUnit ?? 4 } : {};
  return editSong(
    newSong(choice.title, now),
    {
      title: choice.title.trim() || read.title || newSong('', now).title,
      lyrics: up === 0 ? read.lyrics : transposeLyrics(read.lyrics, up, key),
      key,
      ...(read.capo > 0 ? { capo: read.capo } : {}),
      ...(tuning && !sameTuning(tuning, STANDARD_TUNING) ? { tuning } : {}),
      ...meter,
      ...(read.bpm ? { bpm: tempoToSave(String(read.bpm), { beatsPerBar: 4, ...meter })?.bpm ?? null } : {}),
      ...(read.notes.length > 0 ? { notes: read.notes.join('\n') } : {}),
      ...(choice.cover && read.artist ? { kind: 'cover' as const, artist: read.artist } : {}),
    },
    now,
  );
}
