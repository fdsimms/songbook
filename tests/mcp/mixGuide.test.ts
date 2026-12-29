import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CHECKS, CONTROLS, GOALS, MAKE_UP, lookUp } from '../../mcp/src/mixGuide';
import { TOOLS } from '../../mcp/src/tools';
import { MIX_CHECKS } from '../../src/core/mixCheck';
import { EFFECT_STEPS } from '../../src/core/effectOrder';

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

  it('has an entry for every effect a track can have, so a new one reaches the guide', () => {
    for (const e of EFFECT_STEPS) expect(CONTROLS.map((c) => c.id)).toContain(e);
  });

  it('only sends a goal to controls the guide has', () => {
    const ids = new Set(CONTROLS.map((c) => c.id));
    for (const g of GOALS) for (const t of g.try) expect(ids.has(t.control), `${g.id}: ${t.control}`).toBe(true);
    expect(ids.size).toBe(CONTROLS.length);
    expect(new Set(GOALS.map((g) => g.id)).size).toBe(GOALS.length);
  });

  it('follows the copy rules', () => {
    const texts = [...CONTROLS.flatMap((c) => [c.name, c.where, c.does, ...(c.values ? [c.values] : [])]), ...CHECKS.flatMap((c) => [c.name, c.measures, c.figure, c.flaggedWhen]), ...GOALS.flatMap((g) => [g.goal, g.why, g.listen, ...g.try.map((t) => t.how)])];
    for (const t of texts) {
      expect(t, t).not.toMatch(/—|–/);
      expect(t, t).not.toMatch(/ · /);
      expect(t.trim()).toBe(t);
    }
  });
});

describe('what the guide says in numbers', () => {
  it('says what compression does to the level, from what the engine is told', () => {
    expect(MAKE_UP).toContain('+2.4 dB at Amount 0%, +7.2 dB at 50% and +12 dB at 100%');
    expect(CONTROLS.find((c) => c.id === 'compression')!.values).toContain(MAKE_UP);
  });

  it('gives a range and a starting point for the controls with numbers', () => {
    const values = (id: string) => CONTROLS.find((c) => c.id === id)!.values;
    expect(values('gate')).toContain('−70 dB to −20 dB, starting at −50 dB');
    expect(values('eq')).toContain('18 dB either way');
    expect(values('deEsser')).toContain('4 kHz, 6 kHz, 8 kHz, starting at 6 kHz');
    for (const id of ['volume', 'pan', 'lowCut', 'compression', 'saturation', 'amp', 'filter', 'width', 'reverb', 'echo', 'songReverb', 'glue', 'duck', 'order', 'share']) expect(values(id), id).toBeTruthy();
  });

  it('says what each of the six checks measures and whether it is per section', () => {
    expect(CHECKS.map((c) => c.name)).toEqual(['Tracks crowding each other', 'Ringing', 'Mono', 'Clipping', 'Left and right', 'Loudness']);
    expect(CHECKS.find((c) => c.name === 'Loudness')!.figure).toContain('One figure for the whole song');
    expect(CHECKS.find((c) => c.name === 'Clipping')!.figure).toContain('recordings as they were made');
  });

  it('puts the checks in the answer when the ask is about them', () => {
    expect(lookUp('what does check the mix measure')).toMatchObject({ checks: CHECKS });
    expect(lookUp('is loudness per section')).toMatchObject({ checks: [expect.objectContaining({ name: 'Loudness' })] });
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
    expect(first('my electric guitar through the irig sounds scratchy')).toBe('My plugged-in guitar sounds thin or scratchy');
    expect(first('I want the guitar gritty and lo-fi')).toBe('I want it gritty or lo-fi');
    expect(first('the keys are static, I want them to swirl')).toBe('It sounds static and I want movement');
  });

  it('sends each effect a goal could want to it, the transient shaper first for punch', () => {
    const punch = (lookUp('the drums need more punch') as { goals: { try: { name: string }[] }[] }).goals[0];
    expect(punch.try[0].name).toBe('Transient shaper');
    const used = new Set(GOALS.flatMap((g) => g.try.map((t) => t.control)));
    for (const id of ['transientShaper', 'bitcrusher', 'distortion', 'amp', 'tremolo', 'matchEq', 'soundRow']) expect(used).toContain(id);
  });

  it('answers a control named outright', () => {
    expect(lookUp('what does compression do')).toMatchObject({ controls: [expect.objectContaining({ name: 'Compression' })] });
  });

  it('lists everything when nothing is asked, or nothing matches', () => {
    const all = lookUp(undefined) as { goals: string[]; controls: string[] };
    expect(all.goals).toHaveLength(GOALS.length);
    expect(all.controls).toHaveLength(CONTROLS.length);
    expect(all).toHaveProperty('checkTheMix');
    expect(lookUp('zebra xylophone')).toMatchObject({ found: expect.stringContaining('Nothing matched'), goals: all.goals });
  });

  it('is a read tool with no free-text input', () => {
    const tool = TOOLS.find((t) => t.name === 'mixing_guide')!;
    expect(tool.write).toBe(false);
    expect(Object.values(tool.input).map((i) => i.kind)).toEqual(['query']);
  });
});
