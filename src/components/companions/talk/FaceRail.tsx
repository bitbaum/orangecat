'use client';

/** The list folded to faces: one column, the open one ringed, the name on hover. */

import Link from '@/components/ui/Link';
import { PanelLeftOpen } from 'lucide-react';
import { COMPANION_COPY } from '@/config/companions';
import { NewMenu } from './NewMenu';
import type { Row, TalkListProps } from './TalkList';
import { sameTarget } from './types';

export const FOLD =
  'flex h-11 w-11 items-center justify-center rounded-full text-fg-secondary hover:bg-surface-hover hover:text-fg-primary';

/** Faces only: one column of faces, the open one ringed, the name on hover. */
export function FaceRail({
  open,
  rows,
  onNewCompanion,
  onNewRoom,
  onNewPeople,
  onToggleCollapsed,
}: TalkListProps & { rows: Row[] }) {
  const copy = COMPANION_COPY.talk;
  return (
    <nav aria-label={copy.title} className="flex h-full min-h-0 flex-col items-center">
      <div className="flex flex-col items-center gap-1 pb-2 pt-3">
        {onToggleCollapsed && (
          <button
            type="button"
            onClick={onToggleCollapsed}
            aria-label={copy.lane.expand}
            title={copy.lane.expand}
            className={FOLD}
          >
            <PanelLeftOpen className="h-5 w-5" aria-hidden="true" />
          </button>
        )}
        <NewMenu onNewCompanion={onNewCompanion} onNewRoom={onNewRoom} onNewPeople={onNewPeople} />
      </div>
      <ul className="flex min-h-0 w-full flex-1 flex-col items-center gap-1 overflow-y-auto py-1">
        {rows.map(row => {
          const active = sameTarget(open, row.target);
          return (
            <li key={row.key}>
              <Link
                href={row.href}
                aria-label={row.title}
                title={row.title}
                aria-current={active ? 'page' : undefined}
                className={`flex h-12 w-12 items-center justify-center rounded-2xl ${
                  active ? 'bg-surface-raised ring-2 ring-fg-primary' : 'hover:bg-surface-hover'
                }`}
              >
                {row.face(40)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
