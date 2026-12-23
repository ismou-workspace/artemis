/**
 * Runs the work of one key one at a time, in the order asked; different keys don't wait for each
 * other. A work that fails doesn't stop the ones after it.
 */
export function createKeyedQueue() {
  const queues = new Map<string, Promise<unknown>>();

  return function inTurn<Result>(key: string, work: () => Promise<Result>): Promise<Result> {
    const done = (queues.get(key) ?? Promise.resolve()).then(work);
    const settled = done.catch(() => undefined);
    queues.set(key, settled);
    void settled.then(() => {
      if (queues.get(key) === settled) queues.delete(key);
    });
    return done;
  };
}
