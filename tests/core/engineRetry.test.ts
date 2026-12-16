import { describe, expect, it } from 'vitest';
import { retryOnNewEngine } from '../../src/core/engineRetry';

const refused = () => new Error("Calling the 'play' function has failed\n→ Caused by: The audio didn't start. Details: error 2003329396.");

function run(failures: unknown[], wanted: boolean[] = []) {
  const log: string[] = [];
  const result = retryOnNewEngine(
    async () => {
      log.push('start');
      const e = failures.shift();
      if (e) throw e;
      return 7;
    },
    {
      stillWanted: () => wanted.shift() ?? true,
      rebuild: async () => void log.push('rebuild'),
      wait: async () => void log.push('wait'),
    },
  );
  return { log, result };
}

describe('retryOnNewEngine', () => {
  it('plays once when the engine starts', async () => {
    const { log, result } = run([]);
    await expect(result).resolves.toBe(7);
    expect(log).toEqual(['start']);
  });

  it('tries again on a new engine when the engine would not start', async () => {
    const { log, result } = run([refused()]);
    await expect(result).resolves.toBe(7);
    expect(log).toEqual(['start', 'rebuild', 'wait', 'start']);
  });

  it('gives up after the second try, with its error', async () => {
    const second = refused();
    const { log, result } = run([refused(), second]);
    await expect(result).rejects.toBe(second);
    expect(log).toEqual(['start', 'rebuild', 'wait', 'start']);
  });

  it('leaves any other failure alone', async () => {
    const other = new Error('The file could not be read.');
    const { log, result } = run([other]);
    await expect(result).rejects.toBe(other);
    expect(log).toEqual(['start']);
  });

  it('does not rebuild once something else has the engine', async () => {
    const first = refused();
    const { log, result } = run([first], [false]);
    await expect(result).rejects.toBe(first);
    expect(log).toEqual(['start']);
  });

  it('does not play again if something else took the engine while it waited', async () => {
    const first = refused();
    const { log, result } = run([first], [true, false]);
    await expect(result).rejects.toBe(first);
    expect(log).toEqual(['start', 'rebuild', 'wait']);
  });
});
