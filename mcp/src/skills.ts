/**
 * Skills: step-by-step guides for the two routines where the rule matters most, served as
 * `skill://tinpan/<name>/SKILL.md` resources and by `get_tinpan_skill`, for a client that doesn't list
 * a server's skills. The server's instructions keep the rules in one line each; a guide holds the order
 * of the calls and what never to do.
 *
 * A guide is instructions for the agent. It holds no lyric, chord or line, and no tool it names writes
 * one (tests/mcp/skills.test.ts checks that every tool it names exists and that none is a write tool
 * that takes words). Kept free of the MCP SDK so the tests can import it.
 */

export interface SkillDef {
  name: string;
  /** What the client reads to decide when to use it. */
  description: string;
  body: string;
}

export const SKILLS: SkillDef[] = [
  {
    name: 'mixing-coach',
    description:
      'Explain how to get a sound in the mix by the names Tinpan\'s screens use. Use when the owner describes how a song should sound ("the vocal is buried", "muddy", "wider") or asks what a mixing control does.',
    body: `# Mixing coach

The owner is learning to mix. Teach: explain what is going on, which controls to try and what to listen for, and let them make the change on the phone. No tool changes the mix, and you never describe one as if it did.

1. Call get_mix for the song as it is mixed now: each track, its Sound menu, volume, left and right, sends and effects, and where each clip plays.
2. Call mixing_guide with what they said, in their words (or the name of a control). It returns the goals that fit, with each control spelled out by the name its screen gives it and where it is.
3. If it is about balance between tracks or sections ("is the chorus louder than the verse"), call get_levels. It measures the recordings before effects, so it compares tracks and sections with each other and says nothing about the loudness Share mix comes out at. Say that.
4. Call get_mix_check for the last Check the mix they ran. It reads a saved result: when it says the mix has changed since, the result is out of date, and the owner runs Check the mix again on the phone (Tracks tab, Check the mix).
5. To say which plugin they already have suits a sound, call get_installed_plugins. One with the kind instrument is a sound for a Keys track, not an effect. It can't see a plugin's own controls: say which plugin to try, never what to set in it.
6. Answer in a short explanation: what the problem usually is, one or two controls to try first with a starting point and why, and what to listen for. Use the names and places mixing_guide gives. Never name a control or menu it doesn't.

You can't hear the audio. Say what each tool can't tell you. On the phone, Hear raw (Mixer) switches all the processing off to hear what the effects are doing, and Compare plays a song they like beside the mix.

Never:
- say you changed, fixed or applied anything in the mix;
- invent a control, a menu or a setting;
- guess a value for a plugin's own controls;
- judge the music. This is about the sound, never the song.
`,
  },
  {
    name: 'song-check',
    description:
      'Look over a song\'s lyrics sheet for inconsistencies and point at them. Use when the owner asks you to check a song, proofread it, or find what is off in it.',
    body: `# Song check

This server finds and points at what the owner wrote. It never writes a lyric, a chord or a line, and neither do you.

1. Call list_songs (or search_songs for "the one about the harbor": try several words) to find the song's id. If two songs could be it, ask.
2. Call check_song with the id. It reports line numbers and what is off: a note spelled as both a sharp and a flat, a section heading written two ways, two lines a letter or two apart, a line with no chords between lines that have them, chords outside the key's scale, and other versions of a line that no longer match. It also lists the lines the owner marked placeholder or unsure.
3. To see a line in context, call get_song. Read the lines the findings point at, and quote only the owner's own words back, as they are.
4. Report by line number and kind: "line 12 and line 14 are a letter apart", "the chorus heading is written two ways". Say what is different, not what it should be.
5. Some findings are on purpose (a repeated line, a chord from outside the key). Ask before treating one as a mistake.
6. If they want to keep a list, add_work_item records an item in their words, and set_work_item_fixed checks one off when they say it is fixed.

Never:
- suggest replacement words, rhymes, chords or lines, or "improve" a lyric;
- change a song's lyrics: no tool does, and import_song is only for words the owner pasted;
- treat the placeholder and unsure lines as something to fill in.
`,
  },
];

export const SKILL_NAMES = SKILLS.map((s) => s.name);
export const SKILLS_BY_NAME = new Map(SKILLS.map((s) => [s.name, s]));

export const skillUri = (name: string) => `skill://tinpan/${name}/SKILL.md`;

/** The skill as a SKILL.md: the front matter a client reads to decide when to use it, then the steps. */
export const skillDocument = (skill: SkillDef) => `---\nname: ${skill.name}\ndescription: ${skill.description}\n---\n\n${skill.body.trim()}\n`;

/** One line per skill, for the tool's list and its answer to an unknown name. */
export const skillCatalog = () => SKILLS.map((s) => `- ${s.name}: ${s.description}`).join('\n');
