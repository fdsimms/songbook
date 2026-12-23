/**
 * Saving a file another device wrote with a newer Tinpan. A file is read into what this version knows
 * and written back from it, so anything newer (a setting it hasn't heard of, a kind of take it can't
 * read) would be gone from the file, and from the newer device, after one edit here. `keepUnknown` puts
 * those back.
 *
 * It compares three versions of the file: `raw` as it is on disk, `known` as this version writes back
 * what it read from it, and `next` as it's about to write it.
 *
 * - A field `raw` has and `known` doesn't is one this version can't read: it stays.
 * - A value this version read as something else (a status it doesn't know read as Idea) stays as it was,
 *   while nothing here changed it.
 * - Things with an id (takes, tracks, clips, sections) are matched by it wherever they are now, so a take
 *   moved to Recently Deleted takes its fields along. One this version couldn't read at all goes back at
 *   the end of its list. One removed here stays removed.
 *
 * What comes out is only used when this version reads it as exactly what it was writing, so a field an
 * older file kept under another name can't change the song by coming back.
 */

type Json = Record<string, unknown>;

const isObject = (v: unknown): v is Json => !!v && typeof v === 'object' && !Array.isArray(v);
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
const idOf = (v: unknown): string | null => (isObject(v) && typeof v.id === 'string' && v.id ? v.id : null);

/** What a list or field holds, so a thing is found again after it moves: a deleted take's `take` was one of the `takes`, a lane was a clip. */
const KINDS: Record<string, string> = { take: 'takes', lanes: 'clips' };
const kindOf = (key: string): string => KINDS[key] ?? key;

/** Every thing with an id in `v`, by what it is and its id. */
function indexed(v: unknown, key: string, into: Map<string, Json>): Map<string, Json> {
  if (Array.isArray(v)) for (const item of v) indexed(item, key, into);
  else if (isObject(v)) {
    const id = idOf(v);
    if (id && !into.has(`${kindOf(key)} ${id}`)) into.set(`${kindOf(key)} ${id}`, v);
    for (const [k, inner] of Object.entries(v)) if (inner && typeof inner === 'object') indexed(inner, k, into);
  }
  return into;
}

interface Before {
  raw: Map<string, Json>;
  known: Map<string, Json>;
  next: Map<string, Json>;
}

function keepObject(raw: Json, known: Json, next: Json, before: Before): Json {
  const out: Json = { ...next };
  // Fields this version adds as it reads mean an older file, whose odd values are old ones it has already put right.
  const older = Object.keys(known).some((k) => !(k in raw));
  for (const [key, was] of Object.entries(raw)) {
    if (!(key in known)) {
      if (!(key in next)) out[key] = was;
    } else if (key in next) out[key] = keepValue(was, known[key], next[key], key, older, before);
  }
  return out;
}

function keepList(raw: unknown[], known: unknown[], next: unknown[], key: string, before: Before): unknown[] {
  const byId = [...raw, ...next].every((v) => idOf(v) !== null);
  if (!byId) {
    if (same(known, next)) return raw;
    // With nothing to match them by, only a list as long as it was is known to hold the same things in the same places.
    if (raw.length !== next.length || known.length !== next.length) return next;
    return next.map((v, i) => keepValue(raw[i], known[i], v, key, false, before));
  }
  const kind = kindOf(key);
  const unread = raw.filter((v) => !before.known.has(`${kind} ${idOf(v)}`) && !before.next.has(`${kind} ${idOf(v)}`));
  return [...next, ...unread];
}

function keepValue(raw: unknown, known: unknown, next: unknown, key: string, older: boolean, before: Before): unknown {
  if (Array.isArray(raw) && Array.isArray(known) && Array.isArray(next)) return keepList(raw, known, next, key, before);
  if (isObject(raw) && isObject(known) && isObject(next)) return idOf(next) !== null ? next : keepObject(raw, known, next, before);
  return !older && same(known, next) && !same(raw, known) ? raw : next;
}

/** `v` with every thing in it that has an id given back what the file kept on it, innermost first. */
function keepThings(v: unknown, key: string, before: Before): unknown {
  if (Array.isArray(v)) return v.map((item) => keepThings(item, key, before));
  if (!isObject(v)) return v;
  const inner = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, x && typeof x === 'object' ? keepThings(x, k, before) : x]));
  const id = idOf(v);
  const [raw, known] = id ? [before.raw.get(`${kindOf(key)} ${id}`), before.known.get(`${kindOf(key)} ${id}`)] : [];
  return raw && known ? keepObject(raw, known, inner, before) : inner;
}

/**
 * The text to write for `next`, with what `raw` (the file's text now) holds that this version can't read
 * put back in. `next` itself, as `serialize` writes it, when there's nothing to keep or `raw` can't be read.
 */
export function keepUnknown<T>(raw: string | null, next: T, parse: (text: string) => T, serialize: (value: T) => string): string {
  return keepUnknownIn(raw, serialize(next), parse, serialize);
}

/** As `keepUnknown`, for a `text` ready to write, which may hold things this version can't read already. */
export function keepUnknownIn<T>(raw: string | null, text: string, parse: (text: string) => T, serialize: (value: T) => string): string {
  if (raw === null) return text;
  try {
    const known = serialize(parse(raw));
    if (known === raw) return text;
    const [r, k, n] = [raw, known, text].map((t) => JSON.parse(t) as unknown);
    if (!isObject(r) || !isObject(k) || !isObject(n) || same(r, k)) return text;
    const before: Before = { raw: indexed(r, '', new Map()), known: indexed(k, '', new Map()), next: indexed(n, '', new Map()) };
    // The file itself has no id of its own in some (ear training's), so it's given its fields back by name.
    const things = Object.fromEntries(Object.entries(n).map(([key, v]) => [key, keepThings(v, key, before)]));
    const kept = JSON.stringify(keepObject(r, k, things, before), null, 2) + (text.endsWith('\n') ? '\n' : '');
    return serialize(parse(kept)) === serialize(parse(text)) ? kept : text;
  } catch {
    return text;
  }
}

/**
 * Whether the file is in a shape newer than `version`, the one this app writes. A new field needs no new
 * version, since `keepUnknown` carries it; a version goes up only when an older app writing the file
 * would damage it, so such a file is never written over.
 */
export function isNewerThan(raw: string, version: number): boolean {
  try {
    const v = (JSON.parse(raw) as Json).version;
    return typeof v === 'number' && v > version;
  } catch {
    return false;
  }
}

/** The file's text under another id, with everything else in it as it was. */
export function withId(raw: string, id: string): string {
  return JSON.stringify({ ...(JSON.parse(raw) as Json), id }, null, 2) + '\n';
}
