/**
 * Runs what it's given one at a time, in the order asked. A client can call several tools at once, and
 * each write reads a file, changes it and saves it: two side by side would both start from the same
 * version, and the second to save could drop the first's change.
 */
export function oneAtATime(): <T>(run: () => Promise<T>) => Promise<T> {
  let last: Promise<unknown> = Promise.resolve();
  return (run) => {
    const mine = last.then(run);
    // A failure is its caller's to hear about, and doesn't hold up the next.
    last = mine.catch(() => undefined);
    return mine;
  };
}
