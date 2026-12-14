import { describe, expect, it } from 'vitest';
import { startGate } from '../../src/core/starting';

/** A promise and the function that settles it, for a step a test lets through by hand. */
function step(): { wait: Promise<void>; go(): void } {
  let go = () => {};
  const wait = new Promise<void>((r) => (go = r));
  return { wait, go };
}

describe('startGate', () => {
  it("doesn't run a second start while the first is still starting", async () => {
    const gate = startGate();
    const load = step();
    const ran: string[] = [];
    const first = gate.begin(async () => {
      ran.push('first');
      await load.wait;
      ran.push('first started');
    });
    const second = gate.begin(async () => {
      ran.push('second');
    });
    expect(gate.starting()).toBe(true);
    load.go();
    await Promise.all([first, second]);
    expect(ran).toEqual(['first', 'first started']);
    expect(gate.starting()).toBe(false);
  });

  it('runs the next start once the first has finished', async () => {
    const gate = startGate();
    const ran: string[] = [];
    await gate.begin(async () => void ran.push('first'));
    await gate.begin(async () => void ran.push('second'));
    expect(ran).toEqual(['first', 'second']);
  });

  it('tells a start in flight that it was called off, and waits for it', async () => {
    const gate = startGate();
    const load = step();
    const seen: boolean[] = [];
    let wound = false;
    void gate.begin(async (gone) => {
      seen.push(gone());
      await load.wait;
      seen.push(gone());
      wound = true;
    });
    const cancelled = gate.cancel();
    expect(wound).toBe(false);
    load.go();
    await cancelled;
    expect(wound).toBe(true);
    expect(seen).toEqual([false, true]);
  });

  it("doesn't carry a cancel over to the next start", async () => {
    const gate = startGate();
    const load = step();
    void gate.begin(async () => load.wait);
    const cancelled = gate.cancel();
    load.go();
    await cancelled;
    let gone = true;
    await gate.begin(async (g) => void (gone = g()));
    expect(gone).toBe(false);
  });

  it('is free again after a start that throws, and cancel with nothing starting does nothing', async () => {
    const gate = startGate();
    await gate.begin(async () => {
      throw new Error('no microphone');
    });
    expect(gate.starting()).toBe(false);
    await gate.cancel();
    let ran = false;
    await gate.begin(async () => void (ran = true));
    expect(ran).toBe(true);
  });
});
