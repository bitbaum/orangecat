/**
 * Sending one task to several of the user's Loki projects.
 *
 * A request like "make it so I can post prompts in OrangeCat and Loki" is one
 * piece of work spread over several repositories. Loki owns everything about
 * running it — which names are real projects, which builder takes each one,
 * how the agents are told about each other — so this module only carries the
 * words across the signed rail and reports back what Loki said, in sentences
 * the model can repeat without inventing anything.
 *
 * What it must never do is report work as done. Loki answers when the task is
 * DISPATCHED (typed into a live session, or queued for a builder); the agents
 * take minutes to hours after that. Every sentence below says "sent", never
 * "built" or "changed".
 */
import { postSignedToLoki, lokiRailConfigured } from './signed-post';
import { logger } from '@/utils/logger';

const TASK_URL = process.env.LOKI_TASK_URL || 'https://loki.orangecat.ch/api/orangecat/task';

/** Mirrors Loki's own ceilings (lib/multi-dispatch-prompt.ts there). UX only:
 *  Loki checks again and its answer wins. */
export const LOKI_TASK_MAX_PROJECTS = 8;
export const LOKI_TASK_MAX_LENGTH = 4000;

export interface LokiTaskInput {
  /** OrangeCat actor the task runs for — Loki maps it to the linked account. */
  actorId: string;
  task: string;
  projects: string[];
  /** Prefer this builder ("cloud" = the always-on runner) where the project allows it. */
  builder?: 'cloud' | 'local';
  /** Queue behind a project's open run. Without it Loki refuses a busy project, in words. */
  queueIfBusy?: boolean;
  /**
   * A busy project starts a separate agent session for this task, in its own
   * worktree: for a one-off question that should neither wait for the open
   * run nor be folded into it.
   */
  separateSession?: boolean;
  originUrl?: string;
  /**
   * What this is for on our side ("todo:<id>"). Loki does not read it; it
   * comes back with every update about the run.
   */
  ref?: string;
}

export type LokiTaskProjectResult = {
  project: string;
  ok: boolean;
  mode?: 'direct' | 'queued';
  /** The run Loki opened for this project; read it with loki_run_status. */
  runId?: string;
  /** Where the run is followed in Loki. */
  statusUrl?: string;
  message?: string;
  /** "runner-offline": kept, and no builder is there to take it now. */
  warning?: string;
  /** It waits for the project's open run to end. */
  queuedBehind?: boolean;
  /** Kept in Loki until a person starts it there: the account has no builder. */
  queuedForLoki?: boolean;
  /** Another tool than the project's own took it, and why. */
  agentNotice?: string;
};

export type LokiTaskOutcome =
  | { ok: true; results: LokiTaskProjectResult[]; summary: string }
  | {
      ok: false;
      /** For the model: it may hold what to tell or ask the person. */
      reason: string;
      available?: string[];
      /** Loki's own sentence for the person, when it gave one. */
      detail?: string;
      /** True when Loki may have it all the same: it did not answer, or not readably. */
      unsure?: boolean;
    };

/** Accepts an array or a comma/"and"-separated string — models produce both. */
export function parseProjectList(raw: unknown): string[] {
  const parts = Array.isArray(raw)
    ? raw.map(v => String(v))
    : typeof raw === 'string'
      ? raw.split(/,|\band\b|&|\n/i)
      : [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const p of parts) {
    const name = p.trim();
    if (name && !seen.has(name.toLowerCase())) {
      seen.add(name.toLowerCase());
      out.push(name);
    }
  }
  return out;
}

export async function sendTaskToLoki(input: LokiTaskInput): Promise<LokiTaskOutcome> {
  if (!lokiRailConfigured()) {
    return {
      ok: false,
      reason:
        'Sending tasks to Loki is not configured on this deployment, so nothing was sent. Tell the user plainly.',
    };
  }
  const task = input.task.trim();
  if (!task) {
    return { ok: false, reason: 'The task is empty. Ask the user what the agents should do.' };
  }
  if (task.length > LOKI_TASK_MAX_LENGTH) {
    return {
      ok: false,
      reason: `The task is ${task.length} characters; Loki takes at most ${LOKI_TASK_MAX_LENGTH}. Nothing was sent. Ask the user to shorten it or split it in two.`,
    };
  }
  if (input.projects.length === 0) {
    return {
      ok: false,
      reason: 'No project was named. Ask the user which Loki projects should get this task.',
    };
  }
  if (input.projects.length > LOKI_TASK_MAX_PROJECTS) {
    return {
      ok: false,
      reason: `${input.projects.length} projects is more than the ${LOKI_TASK_MAX_PROJECTS} Loki takes at once. Nothing was sent. Ask the user to send it in two batches.`,
    };
  }

  const result = await postSignedToLoki(TASK_URL, {
    actorId: input.actorId,
    // Loki refuses a signed task older than five minutes, so a captured
    // request cannot be replayed to start sessions later.
    issuedAt: new Date().toISOString(),
    task,
    projects: input.projects,
    ...(input.builder ? { builderChannel: input.builder } : {}),
    ...(input.queueIfBusy ? { queueIfBusy: true } : {}),
    ...(input.separateSession ? { separateSession: true } : {}),
    ...(input.originUrl ? { originUrl: input.originUrl } : {}),
    ...(input.ref ? { ref: input.ref } : {}),
  });

  if (!result.ok) {
    const parsed = safeJson(result.body);
    const detail = typeof parsed?.detail === 'string' ? parsed.detail : null;
    const available = Array.isArray(parsed?.available)
      ? (parsed.available as unknown[]).filter((v): v is string => typeof v === 'string')
      : undefined;
    logger.warn('[loki-task] refused', {
      actorId: input.actorId,
      status: result.status,
      projects: input.projects,
    });
    // No answer is not a no: the task can have arrived before the line broke.
    if (!detail && (result.status === null || result.status >= 500)) {
      return {
        ok: false,
        unsure: true,
        reason: `It is unknown whether Loki got the task: ${result.error} Tell the user to look in Loki before it is sent again.`,
      };
    }
    return {
      ok: false,
      reason: `Nothing was sent: ${detail ?? result.error}`,
      ...(available ? { available } : {}),
      ...(detail ? { detail } : {}),
    };
  }

  const parsed = safeJson(result.body);
  const rows = Array.isArray(parsed?.results) ? (parsed.results as unknown[]) : null;
  if (!rows) {
    // A 2xx we cannot read is not a dispatch we may report.
    return {
      ok: false,
      unsure: true,
      reason:
        'Loki accepted the request but its answer could not be read, so it is unknown whether the agents got it. Tell the user to check Control in Loki rather than saying it was sent.',
    };
  }
  const results: LokiTaskProjectResult[] = rows.flatMap(r => {
    if (!r || typeof r !== 'object') {
      return [];
    }
    const row = r as Record<string, unknown>;
    if (typeof row.project !== 'string') {
      return [];
    }
    return [
      {
        project: row.project,
        ok: row.ok === true,
        mode: row.mode === 'queued' ? 'queued' : row.mode === 'direct' ? 'direct' : undefined,
        ...(typeof row.runId === 'string' && row.runId ? { runId: row.runId } : {}),
        ...(typeof row.statusUrl === 'string' && /^https?:\/\//i.test(row.statusUrl)
          ? { statusUrl: row.statusUrl }
          : {}),
        message: typeof row.message === 'string' ? row.message : undefined,
        ...(typeof row.warning === 'string' && row.warning ? { warning: row.warning } : {}),
        ...(row.queuedBehind === true ? { queuedBehind: true } : {}),
        ...(row.queuedForLoki === true ? { queuedForLoki: true } : {}),
        ...(typeof row.agentNotice === 'string' && row.agentNotice
          ? { agentNotice: row.agentNotice }
          : {}),
      },
    ];
  });
  return { ok: true, results, summary: summarise(results) };
}

/** Taken, but nobody works on it yet. Pure. */
const isWaiting = (r: LokiTaskProjectResult): boolean =>
  r.mode === 'queued' || Boolean(r.queuedBehind || r.queuedForLoki || r.warning);

/** Why it waits: Loki's own sentence where it gave one. Pure. */
function whyWaiting(r: LokiTaskProjectResult): string {
  if (r.message) {
    return `${r.project} is queued: ${r.message}`;
  }
  return r.queuedBehind
    ? `${r.project} is queued behind the work already open in that project.`
    : r.warning || r.queuedForLoki
      ? `${r.project} is queued, and no builder is there to take it now.`
      : `${r.project} is queued until a builder picks it up.`;
}

/** The sentence the model repeats. Sent is not started, and started is not done; a failure is named. */
export function summarise(results: LokiTaskProjectResult[]): string {
  const sent = results.filter(r => r.ok);
  const failed = results.filter(r => !r.ok);
  const started = sent.filter(r => !isWaiting(r));
  const parts: string[] = [];
  if (sent.length > 0) {
    parts.push(
      `The task was SENT to ${sent.map(r => r.project).join(', ')} in Loki; nothing has been changed yet.`
    );
  }
  if (started.length > 0) {
    parts.push(`Agents are starting on it in ${started.map(r => r.project).join(', ')}.`);
    parts.push(...started.flatMap(r => (r.message ? [`${r.project}: ${r.message}`] : [])));
  }
  parts.push(...sent.filter(isWaiting).map(whyWaiting));
  parts.push(...sent.flatMap(r => (r.agentNotice ? [`${r.project}: ${r.agentNotice}`] : [])));
  const runs = sent.filter(r => r.runId);
  if (runs.length > 0) {
    parts.push(`Run ${runs.map(r => `${r.project}: ${r.runId}`).join(', ')}.`);
  }
  if (failed.length > 0) {
    parts.push(
      `NOT sent to ${failed.map(r => `${r.project} (${r.message ?? 'refused'})`).join(', ')}.`
    );
  }
  parts.push(
    'Progress shows in Loki → Control, and the outcome is announced when each agent finishes.'
  );
  return parts.join(' ');
}

function safeJson(text: string | undefined): Record<string, unknown> | null {
  if (!text) {
    return null;
  }
  try {
    const v = JSON.parse(text);
    return v && typeof v === 'object' ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}
