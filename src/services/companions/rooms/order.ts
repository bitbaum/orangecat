/**
 * One group answers one request at a time.
 *
 * A person can press Stop and then "Try again" while the member that was
 * writing is still writing on the server: the page gave up waiting, the
 * server did not. Asked in that moment who has not answered yet, the server
 * would name that member again and it would answer twice. So each group's
 * requests run in the order they came in, and the second one reads the group
 * only after the first has stored its line.
 *
 * Held in this server's memory: the site is one process. Should it ever be
 * several, this has to move to the database.
 */

const tails = new Map<string, Promise<unknown>>();

export function inRoomOrder<T>(roomId: string, work: () => Promise<T>): Promise<T> {
  const before = tails.get(roomId) ?? Promise.resolve();
  const run = before.then(work, work);
  const tail: Promise<unknown> = run
    .catch(() => undefined)
    .finally(() => {
      if (tails.get(roomId) === tail) {
        tails.delete(roomId);
      }
    });
  tails.set(roomId, tail);
  return run;
}

/** How many groups have a request running or waiting (for the tests). */
export const roomsInOrder = () => tails.size;
