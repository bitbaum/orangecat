/**
 * A task that is with a bot, as it is stored and as people are told about it.
 * Pure: the pages, the jobs and the runner all read it from here, so "how does
 * this stand?" has one answer.
 */
import { ECOSYSTEM } from '@/config/ecosystem';

/** Turns a bot gets on one hand-over. After them it says what is left. */
export const HAND_OVER_TURNS = 5;
/** A turn that has not reported after this long was lost (a restart, a crash). */
export const TURN_LOST_MS = 10 * 60_000;
/** Work in Loki is waited for this long, then the person decides. */
export const RUN_WAIT_MS = 24 * 60 * 60_000;

export const HAND_OVER_STOPPED = 'The bot stopped before it finished. Hand it over again?';
export const HAND_OVER_UNANSWERED =
  'It asked for your yes and got no answer in a day, so nothing was done. Hand it over again?';
export const HAND_OVER_RUN_TOO_LONG =
  'The work in Loki has not finished after a day, so the bot stopped waiting for it. Look at it in Loki, or hand the task over again.';

export type DelegateState = 'working' | 'needs_you' | 'reported' | 'failed';

export interface WaitedRun {
  project: string;
  runId: string;
}

/** What a hand-over waits for. `sentence` is exactly what the person's yes does. */
export type HandOverWait =
  | { kind: 'yes'; action: string; sentence: string; until: string }
  | { kind: 'run'; runs: WaitedRun[]; since: string };

/** The last word from Loki about a to-do. */
export interface LokiRunOnTodo {
  runId: string;
  project: string;
  state: LokiRunState;
  /** The run's page in Loki; null when the address was not Loki's own. */
  url: string | null;
  summary: string | null;
}

export const LOKI_RUN_STATES = ['working', 'needs_you', 'done', 'failed', 'stopped'] as const;
export type LokiRunState = (typeof LOKI_RUN_STATES)[number];

/** A run in one of these does not change again. */
export const isFinalRun = (state: LokiRunState) => state !== 'working' && state !== 'needs_you';

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);

/** Pure. */
export function waitOf(stored: unknown): HandOverWait | null {
  if (!isRecord(stored)) {
    return null;
  }
  const [action, sentence, until] = [
    text(stored.action),
    text(stored.sentence),
    text(stored.until),
  ];
  if (stored.kind === 'yes' && action && sentence && until) {
    return { kind: 'yes', action, sentence, until };
  }
  if (stored.kind === 'run' && Array.isArray(stored.runs)) {
    const runs = stored.runs.flatMap(r => {
      const [project, runId] = isRecord(r) ? [text(r.project), text(r.runId)] : [null, null];
      return project && runId ? [{ project, runId }] : [];
    });
    return runs.length ? { kind: 'run', runs, since: text(stored.since) ?? '' } : null;
  }
  return null;
}

/** An address on Loki's own site, or null: nothing else is ever offered as "the run". */
export function lokiOwnUrl(url: unknown): string | null {
  if (typeof url !== 'string') {
    return null;
  }
  try {
    const parsed = new URL(url);
    // The origin carries the protocol, so "javascript:" and a look-alike host both fail here.
    return parsed.origin === new URL(ECOSYSTEM.loki.siteUrl).origin && !parsed.username
      ? parsed.toString()
      : null;
  } catch {
    return null;
  }
}

/** Pure. */
export function lokiRunOf(stored: unknown): LokiRunOnTodo | null {
  if (!isRecord(stored)) {
    return null;
  }
  const [runId, project] = [text(stored.run_id), text(stored.project)];
  const state = LOKI_RUN_STATES.find(s => s === stored.state);
  return runId && project && state
    ? { runId, project, state, url: lokiOwnUrl(stored.url), summary: text(stored.summary) }
    : null;
}

/** How a run in Loki stands, in the words a person reads. */
export function lokiRunWords(run: Pick<LokiRunOnTodo, 'state' | 'project'>): string {
  switch (run.state) {
    case 'working':
      return `Loki is working on it in ${run.project}`;
    case 'needs_you':
      return `Loki needs your answer in ${run.project}`;
    case 'done':
      return `Loki finished it in ${run.project}`;
    case 'failed':
      return `It did not work out in Loki, in ${run.project}`;
    case 'stopped':
      return `It was stopped in Loki, in ${run.project}`;
  }
}

/** True when a turn that began then will not report any more. Pure. */
export function turnLost(turnAt: unknown, now: Date): boolean {
  const began = typeof turnAt === 'string' ? Date.parse(turnAt) : NaN;
  return Number.isFinite(began) && now.getTime() - began > TURN_LOST_MS;
}

/** The end of a turn, in the bot's own mark; null when it made none. */
export type TurnEnd = 'finished' | 'stuck' | null;

/** What the bot is asked to end with, and what is read back. */
export const FINISHED_MARK = '[task: finished]';
export const STUCK_MARK = '[task: stuck]';

/** The bot's words, and whether it said it was finished or could not go on. Pure. */
export function readTurnEnd(reply: string): { words: string; end: TurnEnd } {
  const marks = [...reply.matchAll(/\[task:\s*(finished|stuck)\s*\]/gi)];
  const last = marks.at(-1)?.[1]?.toLowerCase();
  return {
    words: reply.replace(/\s*\[task:\s*(?:finished|stuck)\s*\]/gi, '').trim(),
    end: last === 'finished' ? 'finished' : last === 'stuck' ? 'stuck' : null,
  };
}

/** Marks and ids are for the machine; a person never reads them. Pure. */
export function withoutTaskMarks(words: string): string {
  return words
    .replace(/[ \t]*\[(?:task:\s*(?:finished|stuck)\s*|(?:task_id|entry_id):[^\]\n]*)\]/gi, '')
    .replace(/\n{3,}/g, '\n\n')
    .trimEnd();
}
