/**
 * A calendar file (iCalendar, RFC 5545) read into agenda items between two
 * instants. Repeating events are expanded into the occurrences that fall in
 * the span, with their moved and cancelled occurrences applied; each time is
 * read in the zone the file names. No fetch here.
 *
 * The reading itself (ical.js) never runs on the app's thread. It runs in a
 * worker (workers/calendar-reader.cjs) that is terminated after a time limit.
 * ical.js has inner loops with no guard, and on 14 Nov 2026, after linked
 * calendars went live, the app hung four times, each stop needing a
 * SIGKILL, while orangecat.ch answered nothing. Bounding the steps between
 * calls (#1763) could not stop a spin inside one call; ending the thread can.
 */

import path from 'node:path';
import { Worker } from 'node:worker_threads';
// Not used on this thread. Imported so the self-hosted build traces ical.js
// into its node_modules, where the worker file requires it.
import 'ical.js';
import type { AgendaItem } from './calendar';

/** Recurrence steps one file may take in all (the worker's own budget). */
export const STEPS_MAX = 60_000;
/** How long one file may take before its worker is ended. */
export const READ_TIME_LIMIT_MS = 6_000;
/**
 * Reads run one at a time, and only this many wait. A worker reading a big
 * file holds tens of megabytes; six at once (six views) took a test process
 * from 52 to 430 MB, and on 14 Nov the app stalled at the box's memory
 * ceiling. One at a time keeps that flat.
 */
export const READS_WAITING_MAX = 8;
let running: Promise<unknown> = Promise.resolve();
let waiting = 0;

/** What a file gave for a span; `complete` is false when the step budget ran out first. */
export interface CalendarRead {
  items: AgendaItem[];
  complete: boolean;
}

export class CalendarFileError extends Error {}

/** Where the worker file is: beside the app, in the repo and in the standalone build alike. */
export const READER_PATH = path.join(process.cwd(), 'workers', 'calendar-reader.cjs');

const BOOTSTRAP = "require(require('node:worker_threads').workerData.readerPath);";

type Answer = { ok: true; read: CalendarRead } | { ok: false; error: string; notCalendar: boolean };

/**
 * Read a calendar file in a worker. Throws CalendarFileError when it is not
 * a calendar file, or when reading it takes longer than the limit.
 */
export function readCalendarFile(
  text: string,
  from: Date,
  until: Date,
  calendarName: string,
  opts: { stepsMax?: number; timeLimitMs?: number; readerPath?: string } = {}
): Promise<CalendarRead> {
  if (waiting >= READS_WAITING_MAX) {
    return Promise.reject(
      new CalendarFileError('Calendars are being read just now. Try again in a moment.')
    );
  }
  waiting++;
  const turn = running.then(() => {
    waiting--;
    return readInWorker(text, from, until, calendarName, opts);
  });
  running = turn.catch(() => undefined);
  return turn;
}

function readInWorker(
  text: string,
  from: Date,
  until: Date,
  calendarName: string,
  opts: { stepsMax?: number; timeLimitMs?: number; readerPath?: string } = {}
): Promise<CalendarRead> {
  const limit = opts.timeLimitMs ?? READ_TIME_LIMIT_MS;
  return new Promise((resolve, reject) => {
    let settled = false;
    // Started from a one-line bootstrap, not by path: given a path built
    // from process.cwd(), Turbopack treats it as a worker entry and tries to
    // bundle every file in the project. The bootstrap is opaque to it.
    const worker = new Worker(BOOTSTRAP, {
      eval: true,
      workerData: {
        job: 'calendar-read',
        readerPath: opts.readerPath ?? READER_PATH,
        text,
        fromMs: from.getTime(),
        untilMs: until.getTime(),
        calendarName,
        stepsMax: opts.stepsMax ?? STEPS_MAX,
      },
      // A runaway file cannot take the app's memory with it either.
      resourceLimits: { maxOldGenerationSizeMb: 64, maxYoungGenerationSizeMb: 16 },
    });
    const finish = (fn: () => void) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      void worker.terminate();
      fn();
    };
    const timer = setTimeout(
      () =>
        finish(() =>
          reject(
            new CalendarFileError(
              'This calendar took too long to read. It may be very large or have a rule we cannot follow.'
            )
          )
        ),
      limit
    );
    worker.once('message', (answer: Answer) =>
      finish(() =>
        answer.ok
          ? resolve(answer.read)
          : reject(
              new CalendarFileError(
                answer.notCalendar ? answer.error : 'This calendar could not be read.'
              )
            )
      )
    );
    worker.once('error', () =>
      finish(() => reject(new CalendarFileError('This calendar could not be read.')))
    );
    worker.once('exit', () =>
      finish(() => reject(new CalendarFileError('This calendar could not be read.')))
    );
  });
}
