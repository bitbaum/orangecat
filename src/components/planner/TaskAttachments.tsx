'use client';

/**
 * What a to-do carries, under its words: a photo as a small picture, a text
 * file by its name, a link by its site. Each opens the real thing: a photo
 * or file through a short-lived link only its owner gets, a link in a new
 * tab.
 */

import Image from 'next/image';
import { FileText, Link2 } from 'lucide-react';
import { API_ROUTES } from '@/config/api-routes';
import type { TaskAttachment } from '@/services/planner/task-attachment-shape';

export const TASK_ATTACHMENTS_COPY = {
  label: (title: string) => `On ${title}`,
  open: (name: string) => `Open ${name}`,
} as const;

const chip =
  'inline-flex min-h-9 pointer-coarse:min-h-11 max-w-[14rem] items-center gap-1.5 rounded-full border border-subtle px-3 text-sm text-fg-secondary hover:bg-surface-raised hover:text-fg-primary';

export function TaskAttachments({
  title,
  attachments,
}: {
  title: string;
  attachments: readonly TaskAttachment[];
}) {
  if (attachments.length === 0) {
    return null;
  }
  return (
    <ul
      aria-label={TASK_ATTACHMENTS_COPY.label(title)}
      className="m-0 mt-1.5 flex list-none flex-wrap items-center gap-2 p-0"
    >
      {attachments.map((a, i) => (
        <li key={`${a.kind}-${i}`}>
          {a.kind === 'image' ? (
            <a
              href={API_ROUTES.PLANNER_TASKS.FILE(a.path)}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={TASK_ATTACHMENTS_COPY.open(a.name)}
              className="block h-11 w-11 overflow-hidden rounded-lg border border-subtle"
            >
              {/* The file sits behind a signed redirect, so it is not optimised. */}
              <Image
                src={API_ROUTES.PLANNER_TASKS.FILE(a.path)}
                alt={a.name}
                width={44}
                height={44}
                unoptimized
                className="h-full w-full object-cover"
              />
            </a>
          ) : a.kind === 'text' ? (
            <a
              href={API_ROUTES.PLANNER_TASKS.FILE(a.path)}
              target="_blank"
              rel="noopener noreferrer"
              className={chip}
            >
              <FileText className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{a.name}</span>
            </a>
          ) : (
            <a href={a.url} target="_blank" rel="noopener noreferrer" className={chip}>
              <Link2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{a.label}</span>
            </a>
          )}
        </li>
      ))}
    </ul>
  );
}
