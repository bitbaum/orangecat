'use client';

/**
 * Send this to-do to one of your projects in Loki, and see how it stands
 * there. The state is what Loki reported, kept on the to-do; nothing here
 * guesses it.
 */
import { useCallback, useEffect, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { API_ROUTES } from '@/config/api-routes';
import { APP_NAME } from '@/config/brand';
import { ECOSYSTEM, LOKI_PAGES, lokiPageUrl } from '@/config/ecosystem';
import type { Todo, TodoLoki, TodoLokiState } from '@/services/planner/todo-shape';
import { plannerCall, type PlannerAnswer } from '../planner-call';
import { TryAgain } from '../TryAgain';

export const LOKI_COPY = {
  label: 'Loki',
  send: 'Send to Loki',
  again: 'Send it again',
  which: 'Which project?',
  hint: 'An agent in that project gets the title, the notes and the links. Photos and files stay here.',
  loading: 'Reading your projects…',
  sending: 'Sending…',
  failed: 'Your projects in Loki could not be read.',
  notLinked: `Your account is not linked to Loki yet. Open Loki and sign in with your ${APP_NAME} account, then come back here. If you use Loki already, add ${APP_NAME} in its settings, under Account.`,
  noProjects: 'You have no project in Loki yet. Make one there, then come back here.',
  look: 'Look again',
  open: 'Open Loki',
  see: 'See it in Loki',
  more: 'Only your first projects are shown.',
  cancel: 'Not now',
  running: 'It is in Loki already. Sending it again starts it a second time.',
  state: {
    waiting: (where: string) => `Sent to ${where}. It has not started yet.`,
    working: (where: string) => `Being worked on in ${where}.`,
    needs_you: (where: string) => `${where} needs an answer from you.`,
    done: (where: string) => `Finished in ${where}.`,
    failed: (where: string) => `It did not work in ${where}.`,
    stopped: (where: string) => `It was stopped in ${where}.`,
  } satisfies Record<TodoLokiState, (where: string) => string>,
} as const;

const RUNNING: readonly TodoLokiState[] = ['waiting', 'working', 'needs_you'];

/** Where a to-do stands in Loki, in one sentence, with the way there. */
export function LokiLine({ loki }: { loki: TodoLoki }) {
  return (
    <span className="block text-sm text-fg-secondary">
      {LOKI_COPY.state[loki.state](loki.project ?? LOKI_COPY.label)} {loki.note}{' '}
      <a
        href={loki.url ?? ECOSYSTEM.loki.siteUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1 whitespace-nowrap underline underline-offset-2"
      >
        {LOKI_COPY.see}
        <ExternalLink className="h-3 w-3" aria-hidden="true" />
      </a>
    </span>
  );
}

interface Choices {
  linked: boolean;
  projects: Array<{ id: string; name: string }>;
  more: boolean;
}

const PILL =
  'min-h-11 rounded-full border border-default px-4 text-sm text-fg-primary hover:bg-surface-raised disabled:opacity-60';

export function LokiSend({
  todo,
  write,
}: {
  todo: Pick<Todo, 'id' | 'loki'>;
  /** Makes the change in line with the others; resolves to null, or why not. */
  write: (call: () => Promise<PlannerAnswer<{ todo: Todo }>>) => Promise<string | null>;
}) {
  const [choices, setChoices] = useState<Choices | 'loading' | 'failed' | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const url = API_ROUTES.PLANNER_TASKS.LOKI(todo.id);
  const running = todo.loki !== null && RUNNING.includes(todo.loki.state);

  const look = useCallback(async () => {
    setChoices('loading');
    setError(null);
    const read = await plannerCall<Choices>(url);
    setChoices(read.ok ? read.data : 'failed');
  }, [url]);

  // Back from Loki, where they signed in or made a project: read it again unasked.
  const stuck =
    choices !== null &&
    typeof choices === 'object' &&
    (!choices.linked || choices.projects.length === 0);
  useEffect(() => {
    if (!stuck) {
      return;
    }
    const back = () => {
      if (document.visibilityState === 'visible') {
        void look();
      }
    };
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, [stuck, look]);

  async function send(project: string) {
    setSending(true);
    setError(null);
    const refused = await write(() =>
      plannerCall<{ todo: Todo }>(url, 'POST', { project, again: running })
    );
    setSending(false);
    if (refused) {
      setError(refused);
    } else {
      setChoices(null);
    }
  }

  return (
    <section aria-label={LOKI_COPY.label} className="flex flex-col gap-2">
      <div role="status">{todo.loki && <LokiLine loki={todo.loki} />}</div>
      {choices === null && (
        <button type="button" onClick={() => void look()} className={`${PILL} self-start`}>
          {todo.loki ? LOKI_COPY.again : LOKI_COPY.send}
        </button>
      )}
      {choices === 'loading' && (
        <p role="status" className="mb-0 text-sm text-fg-secondary">
          {LOKI_COPY.loading}
        </p>
      )}
      {choices === 'failed' && <TryAgain message={LOKI_COPY.failed} onRetry={() => void look()} />}
      {choices !== null && typeof choices === 'object' && (
        <>
          {stuck ? (
            <>
              <p className="mb-0 text-sm text-fg-secondary">
                {choices.linked ? LOKI_COPY.noProjects : LOKI_COPY.notLinked}
              </p>
              <div className="flex flex-wrap gap-2">
                <a
                  href={lokiPageUrl(LOKI_PAGES.projects)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`${PILL} inline-flex items-center`}
                >
                  {LOKI_COPY.open}
                </a>
                <button type="button" onClick={() => void look()} className={PILL}>
                  {LOKI_COPY.look}
                </button>
              </div>
            </>
          ) : (
            <>
              <h3 className="mb-0 text-sm font-medium text-fg-primary">{LOKI_COPY.which}</h3>
              <p className="mb-0 text-sm text-fg-secondary">
                {sending ? LOKI_COPY.sending : running ? LOKI_COPY.running : LOKI_COPY.hint}
              </p>
              <div className="flex flex-wrap gap-2">
                {choices.projects.map(p => (
                  <button
                    key={p.id}
                    type="button"
                    disabled={sending}
                    onClick={() => void send(p.name)}
                    className={PILL}
                  >
                    {p.name}
                  </button>
                ))}
              </div>
              {choices.more && <p className="mb-0 text-sm text-fg-secondary">{LOKI_COPY.more}</p>}
              <button
                type="button"
                disabled={sending}
                onClick={() => setChoices(null)}
                className="min-h-11 self-start text-sm text-fg-secondary underline underline-offset-2"
              >
                {LOKI_COPY.cancel}
              </button>
            </>
          )}
        </>
      )}
      {error && (
        <p role="alert" className="mb-0 text-sm text-status-negative">
          {error}
        </p>
      )}
    </section>
  );
}
