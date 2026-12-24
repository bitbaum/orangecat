'use client';

import EntityDashboardPage from '@/components/entity/EntityDashboardPage';
import { researchEntityConfig } from '@/config/entities/research';
import type { ResearchEntity } from '@/types/research';

/** Your own studies, drafts included, in the list every kind of thing has. */
export default function ResearchDashboardPage() {
  return (
    <EntityDashboardPage<ResearchEntity>
      config={researchEntityConfig}
      title="My Research"
      description="Questions you study, and what they need to go on"
      createButtonLabel="Create Research"
      searchableFields={['title', 'description', 'field']}
    />
  );
}
