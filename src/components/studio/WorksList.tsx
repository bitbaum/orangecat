'use client';
import { Trash2 } from 'lucide-react';
import { CREATIVE_FORMS } from '@/domain/creative/brief';
import { formatDateTime } from '@/utils/locale';
import type { CreativeStudioState } from './useCreativeStudio';

/** Every work made on this device. Opening one puts its brief back on the left. */
export function WorksList({ studio }: { studio: CreativeStudioState }) {
  const { works, current } = studio;
  if (works.length < 2) {
    return null;
  }
  return (
    <section aria-labelledby="studio-works" className="mt-8">
      <h2 id="studio-works" className="font-heading text-lg font-semibold">
        Your works <span className="font-normal text-fg-tertiary">({works.length})</span>
      </h2>
      <ul className="mt-3 divide-y divide-default overflow-hidden rounded-lg border border-default bg-surface-base">
        {works.map(work => {
          const isCurrent = work.id === current?.id;
          return (
            <li
              key={work.id}
              className={`flex items-center gap-2 pr-2 transition-colors ${isCurrent ? 'bg-surface-overlay' : 'hover:bg-surface-overlay/50'}`}
            >
              <button
                type="button"
                aria-current={isCurrent ? 'true' : undefined}
                onClick={() => studio.open(work.id)}
                disabled={studio.busy}
                className={`flex min-h-14 min-w-0 flex-1 flex-col justify-center border-l-2 px-4 py-2 text-left ${isCurrent ? 'border-fg-primary text-fg-primary' : 'border-transparent text-fg-secondary hover:text-fg-primary'}`}
              >
                <span className="block truncate font-medium">{work.draft.title}</span>
                <span className="block text-xs text-fg-tertiary">
                  {CREATIVE_FORMS[work.form].label}
                  {work.parentId ? ' · revision' : ''}
                  {work.documentId ? ' · in My things' : ''} · {formatDateTime(work.createdAt)}
                </span>
              </button>
              <button
                type="button"
                aria-label={`Delete ${work.draft.title}`}
                disabled={studio.busy}
                onClick={() => {
                  const question = work.documentId
                    ? `Remove “${work.draft.title}” from the Studio? It stays in My things.`
                    : `Delete “${work.draft.title}”? It is only on this device.`;
                  if (window.confirm(question)) {
                    studio.removeWork(work.id);
                  }
                }}
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-fg-tertiary hover:text-fg-primary"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
