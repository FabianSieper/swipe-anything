/**
 * Serial task queue — paste imports run one at a time (design §2.5), and
 * each import task additionally waits for in-flight swipe persists before
 * reading IndexedDB. The queue itself is the plain promise chain: every
 * task starts only after its predecessor SETTLED (success or failure — a
 * broken import must never wedge the queue), and the chain never rejects
 * on account of a previous task.
 */
export function createSerialQueue(): <T>(task: () => Promise<T>) => Promise<T> {
  let tail: Promise<unknown> = Promise.resolve();
  return <T>(task: () => Promise<T>): Promise<T> => {
    const run = tail.then(task, task);
    tail = run.then(
      () => {},
      () => {},
    );
    return run;
  };
}
