import { isNoChord, type Segment } from './chords';

/**
 * Lyrics and chords as VoiceOver says them. It would read "C#m" as "C number m" and "Bb" as one odd word, so a
 * chord's marks are written out, and a line is one sentence with each chord said just before the words it's over.
 */

const SUFFIXES: [RegExp, string][] = [
  [/^maj/, ' major '],
  [/^M(?=\d|$)/, ' major '],
  [/^min/, ' minor '],
  [/^m(?!aj)/, ' minor '],
  [/^(?:dim|°)/, ' diminished '],
  [/^ø/, ' half diminished '],
  [/^(?:aug|\+)/, ' augmented '],
  [/^sus/, ' suspended '],
  [/^add/, ' add '],
  [/^(?:b|-)(?=\d)/, ' flat '],
  [/^#(?=\d)/, ' sharp '],
  [/^\//, ' over '],
];

/** A chord as said: "C#m7" is "C sharp minor 7", "Bb/D" is "B flat over D", "b7" (in numbers) is "flat 7". */
export function spokenChord(chord: string): string {
  if (isNoChord(chord)) return 'no chord';
  let rest = chord.trim().replace(/♯/g, '#').replace(/♭/g, 'b').replace(/[()]/g, ' ');
  let said = '';
  while (rest) {
    const root = /^(?:[A-G]|(?<!\d)[1-7])([#b]?)(?!\d)/.exec(rest);
    if (root && (said === '' || said.endsWith(' over '))) {
      said += root[0][0] + (root[1] === '#' ? ' sharp' : root[1] === 'b' ? ' flat' : '');
      rest = rest.slice(root[0].length);
      continue;
    }
    const suffix = SUFFIXES.find(([mark]) => mark.test(rest));
    if (suffix) {
      said += suffix[1];
      rest = rest.replace(suffix[0], '');
      continue;
    }
    // A number as a whole; anything else (a mark not listed here) as it's written.
    const next = /^(?:\d+|\s+|.)/.exec(rest)![0];
    said += /^\d/.test(next) ? ` ${next} ` : next;
    rest = rest.slice(next.length);
  }
  return said.replace(/\s+/g, ' ').trim();
}

/**
 * A lyric line as one sentence: "G, Leave the, D, porch light on". A chord in the middle of a word is said before the
 * word, which stays whole. `chordText` is how the sheet shows a chord (capo shapes, numbers).
 */
export function spokenLine(segments: readonly Segment[], chordText: (chord: string) => string = (chord) => chord): string {
  // Each bit of words with the chords said before it.
  const parts: { chords: string[]; text: string }[] = [];
  for (const s of segments) {
    const chords = s.chord ? [spokenChord(chordText(s.chord))] : [];
    const last = parts[parts.length - 1];
    if (last && /\S$/.test(last.text) && /^\S/.test(s.text)) {
      const word = /\S+$/.exec(last.text)![0];
      // A word with nothing before it in its part takes this chord too: both are over it.
      if (word === last.text) parts[parts.length - 1] = { chords: [...last.chords, ...chords], text: word + s.text };
      else {
        last.text = last.text.slice(0, -word.length);
        parts.push({ chords, text: word + s.text });
      }
    } else parts.push({ chords, text: s.text });
  }
  return parts.flatMap((p) => [...p.chords, p.text.replace(/\s+/g, ' ').trim()]).filter(Boolean).join(', ');
}
