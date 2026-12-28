'use client';

/**
 * A bot's page: everything its owner set or can set, in one place. The job,
 * what it may do alone and what it asks for first, when it writes first, the
 * files and what it remembers, where its answers come from, and its
 * conversations. It takes the place of the chat and goes back to it.
 *
 * The parts are the ones the details sheet had as rows and three pages had
 * apart; nothing is kept twice.
 */

import type { ReactNode } from 'react';
import { ChevronLeft } from 'lucide-react';
import { COMPANION_COPY } from '@/config/companions';
import { ENTITY_REGISTRY } from '@/config/entity-registry';
import type { CompanionRow } from '@/services/companions/talk-home';
import { LibraryList } from '../LibraryList';
import { MemoryList } from '../MemoryList';
import { AbilitiesRow } from './AbilitiesRow';
import { BotPictureRow } from './BotPictureRow';
import { ConnectionsPart } from './ConnectionsPart';
import { LiveCallRow } from './LiveCallRow';
import { SharePart } from './SharePart';
import { Face } from './CompanionFace';
import { ModelRow } from './ModelRow';
import { RoutineRow } from './RoutineRow';
import { RulesRow } from './RulesRow';
import { DetailRow } from './TalkDetailsSheet';
import { whenLabel } from './format';

export interface BotPageThread {
  id: string;
  title?: string | null;
  last_message_at?: string | null;
  created_at: string;
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-1">
      <h2 className="mb-0 px-4 text-xs font-medium uppercase tracking-wide text-fg-tertiary">
        {title}
      </h2>
      <div className="flex flex-col rounded-2xl bg-surface-raised py-1">{children}</div>
    </section>
  );
}

export function BotPage({
  row,
  threads,
  activeThreadId,
  onBack,
  onSaved,
  onNewThread,
  onThread,
}: {
  row: CompanionRow;
  threads: readonly BotPageThread[];
  activeThreadId: string | null;
  /** Back to the chat. */
  onBack: () => void;
  /** Something the list shows changed (the picture). */
  onSaved: () => void;
  onNewThread: () => void;
  onThread: (id: string) => void;
}) {
  const copy = COMPANION_COPY.talk.page;
  const name = row.title;
  return (
    <div className="flex h-full min-h-0 flex-1 flex-col bg-surface-base">
      <header className="flex shrink-0 items-center gap-1 px-2 py-2">
        <button
          type="button"
          onClick={onBack}
          className="flex min-h-[44px] items-center gap-1 rounded-full pl-2 pr-4 text-base text-fg-primary hover:bg-surface-hover"
        >
          <ChevronLeft className="h-5 w-5" aria-hidden="true" />
          {copy.back}
        </button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-2xl flex-col gap-8 px-4 pb-16 pt-2">
          <div className="flex flex-col items-center gap-2 text-center">
            <Face name={name} avatarUrl={row.avatarUrl} size={96} />
            <h1 className="mb-0 text-xl font-semibold text-fg-primary">{name}</h1>
            <p className="mb-0 max-w-prose text-base text-fg-secondary">
              {row.description || copy.noJob}
            </p>
            <p className="mb-0 text-sm text-fg-tertiary">{COMPANION_COPY.disclosure(name)}</p>
          </div>

          <Part title={copy.job}>
            <DetailRow href={`${ENTITY_REGISTRY['ai_assistant'].createPath}?edit=${row.id}`}>
              {copy.changeJob}
            </DetailRow>
            <BotPictureRow
              key={row.avatarUrl ?? 'own'}
              id={row.id}
              name={name}
              avatarUrl={row.avatarUrl}
              onSaved={onSaved}
            />
          </Part>

          <Part title={copy.may}>
            <AbilitiesRow assistantId={row.id} startOpen />
          </Part>

          <Part title={COMPANION_COPY.talk.connections.title}>
            <ConnectionsPart from={row.id} />
          </Part>

          <Part title={COMPANION_COPY.talk.share.title}>
            <SharePart id={row.id} />
          </Part>

          <Part title={copy.routines}>
            <RoutineRow assistantId={row.id} />
          </Part>

          <Part title={copy.files}>
            <div className="px-4 py-2">
              <LibraryList companionId={row.id} name={name} embedded />
            </div>
          </Part>

          <Part title={copy.remembers}>
            <div className="px-4 py-2">
              <MemoryList companionId={row.id} name={name} embedded />
            </div>
          </Part>

          <Part title={copy.answers}>
            <ModelRow assistantId={row.id} />
            <LiveCallRow />
            <RulesRow />
          </Part>

          <Part title={copy.conversations}>
            <DetailRow onClick={onNewThread}>{COMPANION_COPY.room.newConversation}</DetailRow>
            {threads.map(t => (
              <DetailRow key={t.id} onClick={() => onThread(t.id)}>
                <span className={t.id === activeThreadId ? 'text-fg-primary' : 'text-fg-secondary'}>
                  {whenLabel(t.last_message_at ?? t.created_at)}
                  {t.title ? ` · ${t.title}` : ''}
                </span>
              </DetailRow>
            ))}
          </Part>
        </div>
      </div>
    </div>
  );
}
