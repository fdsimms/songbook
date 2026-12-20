import { describe, expect, it } from 'vitest';
import { SKILLS, SKILLS_BY_NAME, SKILL_NAMES, skillDocument, skillUri } from '../../mcp/src/skills';
import { TOOLS } from '../../mcp/src/tools';
import { Library, MemoryFiles } from '../../src/core/library';

const tool = (name: string) => TOOLS.find((t) => t.name === name)!;

describe('the skills', () => {
  it('name only tools the server has, and no tool that writes words', () => {
    for (const skill of SKILLS) {
      for (const name of new Set([...skill.body.matchAll(/\b([a-z]+(?:_[a-z]+)+)\b/g)].map((m) => m[1]))) {
        const found = TOOLS.find((t) => t.name === name);
        expect({ skill: skill.name, tool: name, exists: !!found }).toEqual({ skill: skill.name, tool: name, exists: true });
        // The two writes a guide may name take the owner's own words or a flag, never words an agent wrote.
        if (found!.write) expect(['add_work_item', 'set_work_item_fixed', 'import_song']).toContain(name);
      }
    }
  });

  it('keep the rules that matter most', () => {
    expect(SKILLS_BY_NAME.get('mixing-coach')!.body).toMatch(/No tool changes the mix/);
    expect(SKILLS_BY_NAME.get('song-check')!.body).toMatch(/never writes a lyric, a chord or a line/);
    expect(SKILLS_BY_NAME.get('song-check')!.body).toMatch(/suggest replacement words/);
  });

  it('are read through a read tool whose only input is a choice, and refuse an unknown name', async () => {
    const t = tool('get_tinpan_skill');
    expect(t.write).toBe(false);
    expect(Object.values(t.input).every((i) => i.kind === 'choice')).toBe(true);
    const ctx = { library: new Library(new MemoryFiles(), '/songs'), now: new Date(2026, 11, 11, 12) };
    for (const skill of SKILLS) {
      expect(await t.run(ctx, { name: skill.name })).toBe(skillDocument(skill));
      expect(skillDocument(skill)).toMatch(new RegExp(`^---\\nname: ${skill.name}\\ndescription: .+\\n---\\n\\n# `));
      expect(skillUri(skill.name)).toBe(`skill://tinpan/${skill.name}/SKILL.md`);
    }
    expect(await t.run(ctx, {})).toContain('mixing-coach');
    await expect(t.run(ctx, { name: 'nope' })).rejects.toThrow(/song-check/);
    expect(t.input.name.description).toContain(SKILL_NAMES.join(', '));
  });
});
