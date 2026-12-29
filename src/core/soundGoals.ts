/**
 * Sounds someone might ask for ("the vocal is buried", "it's muddy"), each mapped to the controls that
 * get there. The MCP's mixing guide serves them (mcp/src/mixGuide.ts, which also names every control
 * and where it is), and Spotlight finds them in a song (`goalParts`, src/core/songSearch.ts), opening
 * each control without changing it: mixing is taught, never done.
 *
 * The advice is general mixing practice, worded as starting points: it describes how to get to a sound
 * the person asked for, never what the song should be. Every control id is one the guide has
 * (`tests/mcp/mixGuide.test.ts`).
 */

import { EFFECT_STEPS, STEP_LABEL, type ControlStep, type EffectStep } from './effectOrder';
import { REAL_ROOM, canHaveRoom } from './realRoom';
import type { LayersTarget, PartTarget, SongPart } from './songSearch';
import { listed } from './trackPanel';
import type { Song } from './types';

export interface GuideGoal {
  id: string;
  /** The sound as someone might ask for it. */
  goal: string;
  /** Other ways of saying it, for finding it. */
  words: string[];
  /** What is usually going on, in plain mixing terms. */
  why: string;
  /** Controls to try, roughly in the order worth trying them, each with what to do with it. */
  try: { control: string; how: string }[];
  /** What to listen for while trying. */
  listen: string;
  /** Check the mix's checks that measure it, by the names the panel gives them. */
  checks?: string[];
}

export const GOALS: readonly GuideGoal[] = [
  {
    id: 'vocalBuried',
    goal: 'The vocal is buried',
    words: ['vocal', 'voice', 'singing', 'words', 'lyrics', 'buried', 'quiet', 'lost', 'hear', 'upfront', 'forward', 'on top', 'clear', 'clarity'],
    why: "Usually the other parts are loud next to it, or they fill the same middle pitches a voice lives in (roughly 1 to 4 kHz), or the vocal's level jumps around so its quiet words drop under.",
    try: [
      { control: 'volume', how: 'Balance first: bring the other tracks down before reaching for effects, then set the vocal.' },
      { control: 'compression', how: 'On the vocal, a medium Amount evens it out so quiet words stay heard.' },
      { control: 'eq', how: 'On the guitar or keys rather than the vocal, a small cut around 2 to 3 kHz makes room for the words.' },
      { control: 'pan', how: 'Move the other parts a little left and right; keep the vocal in the center.' },
      { control: 'duck', how: 'Turn a busy part down a few dB under the vocal, so it steps back only while someone sings.' },
    ],
    listen: 'Can you follow every word at a low volume, without straining?',
    checks: ['Tracks crowding each other'],
  },
  {
    id: 'muddy',
    goal: 'It sounds muddy or boomy',
    words: ['muddy', 'mud', 'boomy', 'boom', 'murky', 'cloudy', 'thick', 'heavy', 'bass', 'low end', 'woolly', 'unclear'],
    why: 'Too many parts piling up in the low middle (about 200 to 500 Hz), plus rumble under everything from microphones and handling. A long, dark reverb adds to it.',
    try: [
      { control: 'lowCut', how: 'Turn it on for every track except bass and kick drum.' },
      { control: 'eq', how: 'On the worst offender, a bell cut of a few dB somewhere around 250 to 400 Hz; sweep the Pitch to find where it is boomiest.' },
      { control: 'songReverb', how: 'Shorter Length or a brighter Tone, or send less of the bass-heavy parts to it.' },
      { control: 'volume', how: "Sometimes it's just the bass or a guitar too loud." },
    ],
    listen: 'The low end should sound full but stay defined, with each part easy to pick out.',
    checks: ['Tracks crowding each other', 'Ringing'],
  },
  {
    id: 'harsh',
    goal: "It's harsh or piercing",
    words: ['harsh', 'piercing', 'shrill', 'sharp', 'tinny', 'brittle', 'painful', 'ear', 'fatiguing', 'sibilant', 'sibilance', 'esses', 's sounds', 'hissy'],
    why: 'Too much in the upper middle (about 2 to 5 kHz) where ears are most sensitive, or sharp "s" sounds on a vocal, or one pitch that rings.',
    try: [
      { control: 'deEsser', how: 'If it\'s the "s" and "t" sounds on a voice.' },
      { control: 'eq', how: 'A narrow bell cut at the harshest pitch: boost a narrow band, sweep it until it hurts, then turn that into a cut.' },
      { control: 'saturation', how: 'A little can soften sharp peaks; too much adds harshness back.' },
      { control: 'volume', how: 'A track too loud reads as harsh; try it lower before EQ.' },
    ],
    listen: 'Can you play it loud for a whole song without it tiring your ears?',
    checks: ['Ringing'],
  },
  {
    id: 'thin',
    goal: 'It sounds thin and needs warmth',
    words: ['thin', 'weak', 'small', 'warm', 'warmth', 'body', 'fuller', 'full', 'fat', 'thicker', 'richer', 'cold', 'sterile', '808', 'phone speaker', 'small speaker', 'no bass'],
    why: 'Missing low middle or bass, sometimes from cutting too much, or a clean recording with nothing to round it out.',
    try: [
      { control: 'eq', how: 'A gentle Bass boost (a low shelf) of a few dB, or check that a cut is not taking out the body.' },
      { control: 'saturation', how: 'Adds warmth and thickness; start low.' },
      { control: 'bass808', how: 'If the 808 disappears on a phone, turn up its Drive until you can follow its notes there.' },
      { control: 'compression', how: 'With a Slow attack it can make a part feel denser.' },
      { control: 'chorus', how: 'A little thickens a clean guitar or keys; keep it low on a lead voice.' },
      { control: 'songReverb', how: 'A little shared room can make a dry part sound bigger.' },
    ],
    listen: 'Fuller without getting muddy: if it starts to cloud the other parts, back off.',
  },
  {
    id: 'dull',
    goal: 'It sounds dull and needs brightness',
    words: ['dull', 'dark', 'muffled', 'flat', 'lifeless', 'bright', 'brighter', 'air', 'airy', 'sparkle', 'crisp', 'shine', 'presence'],
    why: 'Not enough high end, often from the microphone or a part masking it, or a filter or dark reverb taking it away.',
    try: [
      { control: 'eq', how: 'A gentle Treble boost (a high shelf) on the vocal or acoustic guitar.' },
      { control: 'filter', how: 'If a Filter is on the track, raise its Brightness.' },
      { control: 'reverb', how: 'Set Tone to Brighter, or the Song reverb\'s Tone.' },
      { control: 'wholeMix', how: 'A small Treble boost in the whole mix\'s EQ brightens everything together.' },
    ],
    listen: 'Brighter but not harsh; listen to the "s" sounds as you boost.',
    checks: ['Tracks crowding each other'],
  },
  {
    id: 'wider',
    goal: 'I want it wider',
    words: ['wide', 'wider', 'width', 'stereo', 'spread', 'narrow', 'mono', 'big', 'bigger', 'spacious', 'panning', 'pan', 'left', 'right'],
    why: 'Everything in the center makes a mix sound narrow. Width comes mostly from placing parts left and right, especially two takes of the same part.',
    try: [
      { control: 'pan', how: 'Put two takes of the same guitar or backing vocal opposite each other, say 60% left and 60% right. Keep the vocal, bass and kick in the center.' },
      { control: 'width', how: 'On a stereo recording, a little more than As recorded.' },
      { control: 'doubler', how: 'With only one take, Spread left and right gives a part a copy on each side.' },
      { control: 'songReverb', how: 'A shared reverb spreads around both sides.' },
      { control: 'mono', how: 'Check with Hear in mono that nothing disappears.' },
    ],
    listen: 'Wide on headphones, and still whole in mono.',
    checks: ['Mono', 'Left and right'],
  },
  {
    id: 'space',
    goal: 'I want more space or depth',
    words: ['space', 'room', 'depth', 'reverb', 'ambient', 'ambience', 'atmosphere', 'dreamy', 'distant', 'far', 'behind', 'deep', 'echo', 'wet', 'lush', 'big room'],
    why: 'Reverb and echo place parts in a space; more reverb, less treble and a lower volume push a part further back.',
    try: [
      { control: 'songReverb', how: 'Send several tracks to it so they share one room; the parts you want further back get more.' },
      { control: 'reverb', how: 'Set Wait before it starts to 20 to 50 ms: the vocal stays clear and still has a tail.' },
      { control: 'songEcho', how: 'An echo in time with the song adds space without washing things out.' },
      { control: 'realRoom', how: 'Put the phone in a stairwell or a bathroom and record the part playing there. It sounds like that place because it is.' },
      { control: 'eq', how: 'Cutting a little treble on a part makes it sound further away.' },
    ],
    listen: 'Some parts in front, some behind; the vocal still clear.',
  },
  {
    id: 'dry',
    goal: 'It sounds washy and I want it closer',
    words: ['washy', 'wash', 'too much reverb', 'drier', 'dry', 'close', 'closer', 'intimate', 'upfront', 'tight', 'swimming', 'smeared', 'echoey'],
    why: 'Too much reverb or a long one, so the tails blur the words and the parts run together.',
    try: [
      { control: 'songReverb', how: 'Send less of each track, or a shorter Length.' },
      { control: 'reverb', how: 'Lower the Amount, or a longer Wait before it starts so the start of each word is dry.' },
      { control: 'echo', how: 'A short echo can give a dry vocal a sense of space without a wash.' },
    ],
    listen: 'Close and clear, with the space still there between phrases.',
  },
  {
    id: 'uneven',
    goal: 'It jumps from quiet to loud',
    words: ['uneven', 'jumps', 'jumpy', 'inconsistent', 'level', 'dynamics', 'too loud', 'too quiet', 'some words', 'louder', 'quieter', 'spikes', 'peaks', 'consistent'],
    why: 'A performance naturally rises and falls. Compression evens it as it plays; a line or a clip\'s own volume fixes particular moments.',
    try: [
      { control: 'compression', how: 'A medium Amount; Fast attack catches sudden peaks.' },
      { control: 'clipVolume', how: 'For one phrase that is much louder or quieter, split it and change that clip.' },
      { control: 'lines', how: 'Draw Volume up or down for a section, so the compressor isn\'t doing all the work.' },
    ],
    listen: 'Steady enough to follow, but still with its rises and falls.',
    checks: ['Clipping'],
  },
  {
    id: 'lofi',
    goal: 'I want it gritty or lo-fi',
    words: ['lo fi', 'lofi', 'gritty', 'grit', 'dirty', 'crunchy', 'crunch', 'vintage', 'retro', 'old', 'tape', 'cassette', 'sampler', 'grainy', 'degraded', 'telephone'],
    why: 'A lo-fi sound is a recording that seems to have gone through old or cheap gear: fewer highs and lows, some grit, and sometimes the grainy sound of an early digital sampler.',
    try: [
      { control: 'soundRow', how: 'On a vocal, Lo-fi vocal or Radio voice is a ready-made starting point.' },
      { control: 'filter', how: 'Bring Brightness down so the top end goes, like a small speaker.' },
      { control: 'saturation', how: 'For warm, tape-like grit: raise it until it starts to fuzz, then back off a little.' },
      { control: 'distortion', how: 'For more obvious dirt, on one part rather than everything.' },
      { control: 'bitcrusher', how: 'For the grainy sound of an old sampler: lower Crush or Sample rate a little at a time, and blend it in with Amount.' },
      { control: 'realRoom', how: 'Record the part through a jar or a small room a few times. Each time through wears it down a little more.' },
    ],
    listen: 'The part still sits in the mix and the words are still clear. Lo-fi on every track at once usually sounds broken rather than vintage.',
  },
  {
    id: 'guitarAmp',
    goal: 'My plugged-in guitar sounds thin or scratchy',
    words: ['guitar', 'electric', 'plugged in', 'direct', 'di', 'interface', 'irig', 'amp', 'amplifier', 'cab', 'scratchy', 'plinky', 'rock', 'overdrive', 'overdriven', 'riff', 'solo', 'strat', 'les paul'],
    why: "An electric guitar plugged straight into an interface has no amp or speaker in it. Those are most of what an electric guitar sounds like: they round it off, fill it out and distort it.",
    try: [
      { control: 'amp', how: 'Start here. Pick Clean, Crunch or Lead, then bring Drive up until it is as distorted as you want.' },
      { control: 'gate', how: 'If it hums or hisses between phrases, put a Gate before the Amp and raise Silent below until the noise stops.' },
      { control: 'reverb', how: 'After the Amp, a little Room or Plate so it sounds like it was played somewhere.' },
      { control: 'eq', how: 'After the Amp, turn on the low cut so it stays out of the way of the bass.' },
    ],
    listen: 'It sounds like a guitar coming out of a speaker, and you can still hear each note of a chord.',
  },
  {
    id: 'movement',
    goal: 'It sounds static and I want movement',
    words: ['movement', 'moving', 'motion', 'static', 'boring', 'alive', 'wobble', 'wobbly', 'swirl', 'swirly', 'swirling', 'pulse', 'pulsing', 'shimmer', 'wavy', 'evolving', 'pump', 'pumping', 'sidechain', 'house', 'dance'],
    why: "A part that sounds exactly the same from start to end can feel static. Something that changes slowly over time, in level, tone or place, makes it feel played.",
    try: [
      { control: 'tremolo', how: 'In time with the song, Smooth for a gentle pulse or Choppy for a rhythmic one.' },
      { control: 'duck', how: 'On a pad, keys or bass, under the drums On each hit, so it dips on every kick and swells back: the pump of house music.' },
      { control: 'phaser', how: 'A slow sweep over four or eight bars swirls a guitar or keys.' },
      { control: 'chorus', how: 'A little shimmer on a clean guitar or keys.' },
      { control: 'filter', how: "Set Sweep so Brightness opens and closes in time with the song." },
      { control: 'lines', how: 'Draw a setting changing through the song, such as Left and right drifting or a reverb send rising.' },
    ],
    listen: 'The movement is felt more than noticed. If it pulls attention from the vocal, use less.',
  },
  {
    id: 'punch',
    goal: 'I want more punch',
    words: ['punch', 'punchy', 'impact', 'hit', 'hits', 'drums', 'kick', 'snare', 'attack', 'weak drums', 'snappy', 'tight', 'energy'],
    why: "Punch is the start of each hit standing out. Too much compression flattens it; letting the hit through and cutting the ring after it brings it back.",
    try: [
      { control: 'transientShaper', how: 'Attack up makes the start of each hit stand out; Sustain down shortens a ringing snare or a boomy kick.' },
      { control: 'drumRow', how: 'If one drum is lost, turn that row up before adding an effect. Move the kick or snare to its own track to treat it by itself.' },
      { control: 'compression', how: 'Slow attack and Short release, so each hit gets through before it acts.' },
      { control: 'gate', how: 'Cut the ring and bleed between hits.' },
      { control: 'eq', how: 'Cut a little of the low middle on the drums, rather than boosting the highs.' },
      { control: 'saturation', how: 'A little adds weight to each hit.' },
    ],
    listen: 'Each hit is clear and the song feels like it moves.',
    checks: ['Clipping'],
  },
  {
    id: 'glue',
    goal: 'The parts don\'t sound like one band',
    words: ['glue', 'glued', 'together', 'cohesive', 'one band', 'separate', 'disconnected', 'pasted', 'sit together', 'blend', 'gel', 'same room'],
    why: 'Parts recorded at different times in different places each carry their own space and level. Sharing a room and a little compression across the whole mix pulls them together.',
    try: [
      { control: 'songReverb', how: 'Send every track to it, more or less; it is the one room they all play in.' },
      { control: 'glue', how: 'A gentle Amount on the whole mix.' },
      { control: 'groups', how: 'Group parts that belong together (backing vocals, a drum kit) and compress the group.' },
      { control: 'wholeMix', how: 'A touch of Saturation on the whole mix also helps.' },
    ],
    listen: 'It sounds like one performance rather than parts laid on top of each other.',
  },
  {
    id: 'build',
    goal: 'I want the chorus to lift',
    words: ['chorus', 'lift', 'build', 'bigger chorus', 'section', 'flat', 'boring', 'same all the way', 'movement', 'change', 'automation', 'swell', 'drop', 'bridge'],
    why: 'A mix that is the same all the way through sounds flat. Small changes from section to section (a little louder, wider, more reverb) make a section arrive.',
    try: [
      { control: 'lines', how: 'Draw Volume up a couple of dB for the chorus on a few tracks, or more Song reverb send on the last line.' },
      { control: 'pan', how: 'With a Left and right line, parts can spread out for the chorus.' },
      { control: 'filter', how: 'A Filter brightness line opening into the chorus is a common build.' },
      { control: 'phaser', how: 'A Phaser amount line brought up for one section makes it sound different from the rest.' },
      { control: 'fades', how: 'A long, Steep fade in on the clip that leads into the chorus swells into it.' },
    ],
    listen: 'Does the chorus arrive, without the verse sounding small?',
  },
  {
    id: 'noise',
    goal: 'There is hiss, hum or noise',
    words: ['hiss', 'hum', 'noise', 'noisy', 'buzz', 'background', 'room noise', 'rumble', 'breathing', 'bleed', 'between phrases'],
    why: 'Hiss and hum are recorded in; noise between phrases is the room or other instruments heard by the microphone.',
    try: [
      { control: 'cleanUp', how: 'Hiss for hiss, Hum for hum; Hear it to compare Before and After.' },
      { control: 'gate', how: 'For noise only between phrases.' },
      { control: 'lowCut', how: 'For rumble.' },
    ],
    listen: 'Quieter without the voice or instrument sounding watery.',
  },
  {
    id: 'pitch',
    goal: 'The vocal is a little out of tune',
    words: ['out of tune', 'pitchy', 'pitch', 'tuning', 'flat notes', 'sharp notes', 'autotune', 'tune', 'off key'],
    why: "Some notes land a little off. Correcting gently keeps it unnoticed; strongly is the obvious effect.",
    try: [{ control: 'pitchCorrection', how: "Pick the song's key and start with Natural or Light." }],
    listen: 'In tune, but still like the person sang it.',
  },
  {
    id: 'timing',
    goal: 'The timing is loose',
    words: ['timing', 'loose', 'sloppy', 'off beat', 'late', 'early', 'rushed', 'dragging', 'in time', 'groove', 'quantize'],
    why: 'Notes landing ahead of or behind the beat.',
    try: [
      { control: 'tighten', how: 'Start with a low Strength so it stays human.' },
      { control: 'stretch', how: 'For a whole phrase that was played too slowly or too fast: drag its edge to the bar line it should reach.' },
    ],
    listen: 'Tighter, but still with feel.',
  },
  {
    id: 'loud',
    goal: 'It should be as loud as other songs',
    words: ['loud', 'louder', 'loudness', 'quiet', 'quieter than', 'other songs', 'streaming', 'mastering', 'master', 'lufs', 'level'],
    why: 'Finished songs are brought to a set loudness. Raising every track until it clips is not the way: Share mix does it with a limiter.',
    try: [
      { control: 'share', how: 'Pick Streaming (or Loud) as the Loudness.' },
      { control: 'glue', how: 'A little helps the mix hold together when it is made louder.' },
      { control: 'compare', how: 'Compare with a song you like, with Same loudness on, so you judge the mix, not the level.' },
    ],
    listen: 'Compare at the same loudness; louder always sounds better at first.',
    checks: ['Loudness', 'Clipping'],
  },
  {
    id: 'reference',
    goal: 'I want it to sound like a song I like',
    words: ['sound like', 'reference', 'like this song', 'compare', 'match', 'similar', 'professional', 'radio'],
    why: 'Hearing a finished song next to your mix shows what is different much faster than memory does.',
    try: [
      { control: 'compare', how: 'Add the song as a reference, keep Same loudness on, and switch with A/B.' },
      { control: 'matchEq', how: 'Once the reference is added, A little or Halfway nudges the whole mix toward its balance. Listen, then Undo if it took away something you liked.' },
    ],
    listen: 'Where does yours have more or less: low end, voice, space, brightness?',
  },
  {
    id: 'distorting',
    goal: 'It crackles or distorts when it gets loud',
    words: ['crackle', 'crackles', 'distorts', 'distorted', 'clipping', 'clips', 'clip', 'crunchy', 'breaking up', 'too hot', 'overload', 'red', 'went over'],
    why: 'The mix or a recording went over full volume. The mix meter says when it happened.',
    try: [
      { control: 'volume', how: 'Turn tracks down rather than the loudest one up.' },
      { control: 'clipVolume', how: 'For a recording that is too loud in one place.' },
    ],
    listen: 'No crackle at the loudest moment. If the recording itself distorted, turning it down won\'t fix it: record it again quieter.',
    checks: ['Clipping'],
  },
];

const STOP = new Set(['the', 'a', 'an', 'and', 'or', 'it', 'its', "it's", 'is', 'my', 'i', 'to', 'of', 'too', 'more', 'less', 'want', 'sound', 'sounds', 'like', 'make', 'how', 'do', 'get', 'in', 'on', 'with', 'this', 'that', 'be', 'so', 'mix', 'song', 'track', 'feel', 'feels', 'bit', 'little', 'very', 'really', 'kind', 'of']);

const tokens = (text: string) => text.toLowerCase().replace(/[^a-z0-9' ]+/g, ' ').split(/\s+/).filter((w) => w.length > 1 && !STOP.has(w));

/** How well a goal fits what was asked: each of its words or phrases found in the ask, a phrase counting double. */
export function goalScore(goal: GuideGoal, ask: string): number {
  const said = ` ${tokens(ask).join(' ')} `;
  return goal.words.reduce((n, w) => (said.includes(` ${w} `) ? n + (w.includes(' ') ? 2 : 1) : n), 0) + tokens(goal.goal).filter((w) => said.includes(` ${w} `)).length;
}

/** The effects a goal's control can be, as a track's effect of the same id. */
const EFFECT_CONTROLS: readonly string[] = EFFECT_STEPS;

/** A goal's controls opened from Spotlight: a track's effect, its panel, or one of the mixer's strips or buttons (Song reverb, Whole mix, Compare...). */
const MIX_ROWS: Record<string, { title: string; open: LayersTarget }> = {
  songReverb: { title: 'Song reverb', open: { kind: 'songReverb' } },
  songEcho: { title: 'Song echo', open: { kind: 'songEcho' } },
  wholeMix: { title: 'Whole mix', open: { kind: 'wholeMix' } },
  glue: { title: 'Glue on the whole mix', open: { kind: 'wholeMix' } },
  mono: { title: 'Hear in mono', open: { kind: 'wholeMix' } },
  compare: { title: 'Compare with a reference', open: { kind: 'compare' } },
  matchEq: { title: 'Match the EQ', open: { kind: 'compare' } },
};
/** Controls in a track's panel, by the names the panel gives them. */
const IN_TRACK_PANEL: Record<string, string> = { volume: 'Volume', pan: 'Left and right', duck: 'Turn down under another track', lines: 'Change over the song', cleanUp: 'Clean up', pitchCorrection: 'Pitch correction', groups: 'Group' };

const MIN_PREFIX = 3;

/**
 * The goal a search describes, best first, as Spotlight finds it: every word of the search starts one
 * of the goal's words or a word of its name ("mud" is muddy), leaving out words that name a track or a
 * section ("vocal buried" with a Vocals track is the vocal, buried) and an effect's own name, which is
 * the effect. Null when nothing is left, or nothing fits: "bass" with a Bass track is the track.
 */
export function goalFor(query: string, song: Pick<Song, 'tracks' | 'sections'>): GuideGoal | null {
  const names = [...song.tracks.map((t) => t.name), ...song.sections.map((s) => s.name)].flatMap((n) => tokens(n));
  const effectNames = EFFECT_STEPS.flatMap((e) => tokens(STEP_LABEL[e]));
  const words = tokens(query).filter((w) => !names.some((n) => n.startsWith(w)) && !effectNames.includes(w));
  if (words.length === 0 || words.some((w) => w.length < MIN_PREFIX)) return null;
  let best: { goal: GuideGoal; n: number } | null = null;
  for (const goal of GOALS) {
    const own = [...goal.words.flatMap(tokens), ...tokens(goal.goal)];
    if (!words.every((w) => own.some((o) => o.startsWith(w)))) continue;
    // A whole word or phrase said counts for more than the start of one.
    const n = goalScore(goal, query) + 1;
    if (!best || n > best.n) best = { goal, n };
  }
  return best?.goal ?? null;
}

/**
 * A goal's controls to try as Spotlight's results, under the goal as their heading, the first one
 * carrying why it happens and what to listen for. A track's effect opens on the picked track
 * (`picked`); with none picked it searches for the effect instead, which lists it on every track. A
 * control in the track's panel opens the panel, and is left out with no track picked. Check the mix
 * comes last when the goal has checks that measure it.
 */
export function goalParts(query: string, song: Song, picked: string | null): SongPart[] {
  const goal = goalFor(query, song);
  if (!goal) return [];
  const track = picked ? song.tracks.find((t) => t.id === picked) ?? null : null;
  const parts: SongPart[] = [];
  const seen = new Set<string>();
  for (const t of goal.try) {
    const id = `goal:${goal.id}:${t.control}`;
    const effect: ControlStep | null = t.control === 'lowCut' ? 'eq' : t.control === 'realRoom' ? 'room' : EFFECT_CONTROLS.includes(t.control) ? (t.control as EffectStep) : null;
    // A group or a reference has no recordings of its own to play in a room.
    if (effect === 'room' && track && !canHaveRoom(track)) continue;
    if (effect) {
      const name = effect === 'room' ? REAL_ROOM : STEP_LABEL[effect];
      const title = t.control === 'lowCut' ? 'Cut low rumble' : name;
      const target: PartTarget = track ? { tab: 'layers', open: { kind: 'effect', track: track.id, effect } } : { search: name };
      parts.push({ id, kind: 'control', title, subtitle: t.how, target });
    } else if (MIX_ROWS[t.control]) {
      parts.push({ id, kind: 'panel', title: MIX_ROWS[t.control].title, subtitle: t.how, target: { tab: 'layers', open: MIX_ROWS[t.control].open } });
    } else if (IN_TRACK_PANEL[t.control] && track) {
      if (seen.has('track')) continue;
      seen.add('track');
      parts.push({ id, kind: 'track', title: IN_TRACK_PANEL[t.control], subtitle: t.how, target: { tab: 'layers', open: { kind: 'track', id: track.id } } });
    }
  }
  if (goal.checks?.length) parts.push({ id: `goal:${goal.id}:check`, kind: 'panel', title: 'Check the mix', subtitle: `Looks for ${listed(goal.checks.map((c) => c.toLowerCase()))}`, target: { tab: 'layers', open: { kind: 'mixCheck' } } });
  return parts.map((p, i) => ({ ...p, context: goal.goal, ...(i === 0 ? { explain: { why: goal.why, listen: goal.listen } } : {}) }));
}
