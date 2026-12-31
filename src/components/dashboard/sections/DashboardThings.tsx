'use client';

import { ThingRow } from '@/components/things/ThingRow';
import { ROUTES } from '@/config/routes';
import type { Thing } from '@/domain/things/service';
import { DashboardSection } from './DashboardSection';

/** Rows shown before "View all N". The same number as the projects list had. */
export const DASHBOARD_THING_ROWS = 5;

/**
 * What a person has, when it is not only projects: the newest few of
 * everything, the same rows as My things. Home listed projects alone, so
 * somebody with a shop of products and services saw an empty Home and the
 * newcomer's examples.
 */
export function DashboardThings({ things }: { things: Thing[] }) {
  if (things.length === 0) {
    return null;
  }
  const newest = [...things]
    .sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''))
    .slice(0, DASHBOARD_THING_ROWS);
  return (
    <DashboardSection
      id="dashboard-things"
      title="Your things"
      action={{ label: `View all ${things.length}`, href: ROUTES.DASHBOARD.THINGS }}
    >
      <ul className="divide-y divide-subtle rounded-lg border border-default bg-surface-base">
        {newest.map(thing => (
          <ThingRow
            key={`${thing.type}:${thing.id}`}
            type={thing.type}
            title={thing.title}
            href={thing.href}
            status={thing.status}
          />
        ))}
      </ul>
    </DashboardSection>
  );
}

export default DashboardThings;
