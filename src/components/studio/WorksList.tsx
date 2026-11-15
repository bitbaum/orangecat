'use client';
import { Trash2 } from 'lucide-react';
import { CREATIVE_FORMS } from '@/domain/creative/brief';
import type { CreativeStudioState } from './useCreativeStudio';

const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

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
      <ul className="mt-3 divide-y divide-default rounded-2xl border border-default">
        {works.map(work => (
          <li key={work.id} className="flex items-center gap-2 pr-2">
            <button
              type="button"
              aria-current={work.id === current?.id ? 'true' : undefined}
              onClick={() => studio.open(work.id)}
              disabled={studio.busy}
              className={`flex min-h-14 min-w-0 flex-1 flex-col justify-center px-4 py-2 text-left ${work.id === current?.id ? 'text-fg-primary' : 'text-fg-secondary hover:text-fg-primary'}`}
            >
              <span className="block truncate font-medium">{work.draft.title}</span>
              <span className="block text-xs text-fg-tertiary">
                {CREATIVE_FORMS[work.form].label}
                {work.parentId ? ' · revision' : ''} · {when(work.createdAt)}
              </span>
            </button>
            <button
              type="button"
              aria-label={`Delete ${work.draft.title}`}
              disabled={studio.busy}
              onClick={() => {
                if (window.confirm(`Delete “${work.draft.title}” from this device?`)) {
                  studio.removeWork(work.id);
                }
              }}
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-fg-tertiary hover:text-fg-primary"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
