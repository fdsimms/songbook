import { caretPlace } from './caretPlace';
import { letteredSections, parseLine, stripChords } from './chords';
import { rhymeKey } from './rhymeScheme';
import { insertScrap, isOfKind, type Scrap } from './scraps';
import { lastWord, lineSyllables, lyricWords, rhymeVowels } from './words';

/**
 * Deal, one of the writing tools (src/core/slash.ts): three lines from Scraps that could go here, picked by chance from the ones that fit
 * (src/ui/song/DealPanel.tsx). They're the writer's own lines, filtered by sound and length and never changed. One can
 * be held on to while the others are dealt again.
 */

export const HAND = 3;

export interface DealCard {
  /** The scrap and which of its lines this is. */
  id: string;
  scrap: Scrap;
  /** The line, chords and all. */
  text: string;
  syllables: number;
  /** How it goes with the line it would follow: ends in the same sounds, or only the same vowels. */
  rhyme: 'full' | 'near' | null;
}

/** What a dealt line has to go with. */
export interface DealFor {
  /** The word to rhyme with: the last of the line it would follow. Empty on a section's first line. */
  word: string;
  /** The syllables of that line; 0 when there's none. */
  syllables: number;
}

/** The line a scrap put in at the caret would follow: the caret's own when it has words, since the scrap goes under it, else the one above in its section. */
export function dealFor(lyrics: string, cursor: number): DealFor {
  const place = caretPlace(lyrics, cursor);
  const line = place.words ? place.raw : place.above;
  return { word: lastWord(line), syllables: lineSyllables(line) };
}

/** How near in length counts as the same: a syllable either way is sung without noticing. */
const NEAR_LENGTH = 1;

/** Every line of the scraps of words that fits, leaving out the ones already in the lyrics. A choice with nothing to go by leaves nothing out. */
export function dealCards(scraps: readonly Scrap[], lyrics: string, to: DealFor, only: { rhymes: boolean; sameLength: boolean }): DealCard[] {
  const said = (line: string) => lyricWords(line).join(' ');
  const taken = new Set(lyrics.split('\n').map(said));
  const cards: DealCard[] = [];
  for (const scrap of scraps) {
    // What's typed for a recording more often says what it is than holds its words (`songFromScrap`).
    if (!isOfKind(scrap, 'lyrics')) continue;
    const lettered = letteredSections(scrap.text);
    scrap.text.split('\n').forEach((raw, i) => {
      if (parseLine(raw, lettered).kind !== 'lyric' || !said(raw) || taken.has(said(raw))) return;
      taken.add(said(raw));
      const card: DealCard = { id: `${scrap.id}:${i}`, scrap, text: raw.trim(), syllables: lineSyllables(raw), rhyme: to.word ? rhymeOf(to.word, lastWord(raw)) : null };
      if (only.rhymes && to.word && !card.rhyme) return;
      if (only.sameLength && to.syllables > 0 && Math.abs(card.syllables - to.syllables) > NEAR_LENGTH) return;
      cards.push(card);
    });
  }
  return cards;
}

function rhymeOf(a: string, b: string): DealCard['rhyme'] {
  const x = rhymeKey(a);
  const y = rhymeKey(b);
  if (x === null || y === null) return null;
  return x === y ? 'full' : rhymeVowels(x) === rhymeVowels(y) ? 'near' : null;
}

/** What's on the table: the cards showing and held, and every one dealt since the last time round, all by id. */
export interface Hand {
  cards: string[];
  held: string[];
  seen: string[];
}

export const NO_HAND: Hand = { cards: [], held: [], seen: [] };

/**
 * The next deal: held cards stay, and the rest are picked by chance from the ones that fit, those not dealt yet first,
 * so every line comes up before one comes round again. `random` gives numbers from 0 up to 1, as `Math.random` does.
 */
export function deal(hand: Hand, cards: readonly DealCard[], random: () => number): Hand {
  const held = hand.held.filter((id) => cards.some((c) => c.id === id));
  const rest = shuffled(cards.map((c) => c.id).filter((id) => !held.includes(id)), random);
  const fresh = rest.filter((id) => !hand.seen.includes(id));
  const again = rest.filter((id) => hand.seen.includes(id) && !hand.cards.includes(id));
  const last = rest.filter((id) => hand.seen.includes(id) && hand.cards.includes(id));
  const room = Math.max(0, HAND - held.length);
  const picked = [...fresh, ...again, ...last].slice(0, room);
  // Held cards keep their places, so the ones under a finger don't move.
  const next = [...picked];
  const kept = hand.cards.map((id) => (held.includes(id) ? id : next.shift())).filter((id): id is string => id !== undefined);
  const all = [...kept, ...next];
  return { cards: all, held, seen: fresh.length > room ? [...new Set([...hand.seen, ...all])] : all };
}

export function toggleHeld(hand: Hand, id: string): Hand {
  return { ...hand, held: hand.held.includes(id) ? hand.held.filter((h) => h !== id) : [...hand.held, id] };
}

/** `list` in an order chosen by chance. */
export function shuffled<T>(list: readonly T[], random: () => number): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** What a card says under its line. */
export function cardNote(card: DealCard, to: DealFor, held: boolean): string {
  if (held) return 'Holding on to this one';
  if (card.rhyme) return `${card.rhyme === 'full' ? 'Rhymes' : 'Nearly rhymes'} with "${to.word}"`;
  return `${card.syllables} ${card.syllables === 1 ? 'syllable' : 'syllables'}`;
}

/** The lyrics with a dealt line put in: on the caret's line when it's empty, else on a line of its own under it, so nothing written is moved or lost. */
export function putCard(lyrics: string, cursor: number, text: string): { lyrics: string; cursor: number } {
  const at = Math.max(0, Math.min(cursor, lyrics.length));
  const brk = lyrics.indexOf('\n', at);
  return insertScrap(lyrics, brk < 0 ? lyrics.length : brk, text);
}

/** A scrap's line as it's shown on its card. */
export function cardText(card: DealCard): string {
  return stripChords(card.text).trim();
}
