import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CONTROLS, GOALS, lookUp } from '../../mcp/src/mixGuide';
import { TOOLS } from '../../mcp/src/tools';
import { MIX_CHECKS } from '../../src/core/mixCheck';

const SRC = join(__dirname, '../../src');

describe('the mixing guide', () => {
  it("names every control as its screen writes it, so a renamed control fails here until the guide follows", () => {
    for (const c of CONTROLS) {
      for (const { text, file } of c.shown) {
        const source = readFileSync(join(SRC, file), 'utf8');
        // As a string literal or as JSX text.
        const quoted = [`'${text}'`, `"${text}"`, `>${text}<`, `\`${text}\``].some((q) => source.includes(q));
        expect(quoted, `"${text}" (${c.id}) is not written in src/${file}`).toBe(true);
      }
    }
  });

  it("names Check the mix's checks as the panel does", () => {
    const names = new Set(MIX_CHECKS.map((c) => c.name));
    for (const g of GOALS) for (const check of g.checks ?? []) expect(names.has(check), `${g.id}: ${check}`).toBe(true);
  });

  it('only sends a goal to controls the guide has', () => {
    const ids = new Set(CONTROLS.map((c) => c.id));
    for (const g of GOALS) for (const t of g.try) expect(ids.has(t.control), `${g.id}: ${t.control}`).toBe(true);
    expect(ids.size).toBe(CONTROLS.length);
    expect(new Set(GOALS.map((g) => g.id)).size).toBe(GOALS.length);
  });

  it('follows the copy rules', () => {
    const texts = [...CONTROLS.flatMap((c) => [c.name, c.where, c.does]), ...GOALS.flatMap((g) => [g.goal, g.why, g.listen, ...g.try.map((t) => t.how)])];
    for (const t of texts) {
      expect(t, t).not.toMatch(/—|–/);
      expect(t, t).not.toMatch(/ · /);
      expect(t.trim()).toBe(t);
    }
  });
});

describe('lookUp', () => {
  it('finds the goal for a sound described in the person\'s own words, with where each control is', () => {
    const r = lookUp("I can't hear the vocal, the words get lost") as { goals: { goal: string; try: { name: string; where: string; how: string }[] }[] };
    expect(r.goals[0].goal).toBe('The vocal is buried');
    expect(r.goals[0].try[0]).toMatchObject({ name: 'Volume', where: expect.stringContaining('Tracks tab') });
  });

  it('finds several kinds of ask', () => {
    const first = (ask: string) => (lookUp(ask) as { goals: { goal: string }[] }).goals[0]?.goal;
    expect(first('it sounds really muddy and boomy')).toBe('It sounds muddy or boomy');
    expect(first('make it wider')).toBe('I want it wider');
    expect(first('the s sounds are too sharp')).toBe("It's harsh or piercing");
    expect(first('everything sounds like separate parts, not one band')).toBe("The parts don't sound like one band");
  });

  it('answers a control named outright', () => {
    expect(lookUp('what does compression do')).toMatchObject({ controls: [expect.objectContaining({ name: 'Compression' })] });
  });

  it('lists everything when nothing is asked, or nothing matches', () => {
    const all = lookUp(undefined) as { goals: string[]; controls: string[] };
    expect(all.goals).toHaveLength(GOALS.length);
    expect(all.controls).toHaveLength(CONTROLS.length);
    expect(lookUp('zebra xylophone')).toMatchObject({ found: expect.stringContaining('Nothing matched'), goals: all.goals });
  });

  it('is a read tool with no free-text input', () => {
    const tool = TOOLS.find((t) => t.name === 'mixing_guide')!;
    expect(tool.write).toBe(false);
    expect(Object.values(tool.input).map((i) => i.kind)).toEqual(['query']);
  });
});
