'use client';

/**
 * Where making something starts: say it to the Cat, or pick from the list. A
 * to-do or a calendar entry opens its small form in place of the list. The
 * Create sheet and the /create page both show this.
 */

import { useState, type ReactNode } from 'react';
import { TheDoor } from '@/components/map/TheDoor';
import {
  CREATE_PAGE,
  CREATE_PLANNER_ROWS,
  createAskFor,
  type PlannerCreateKind,
} from '@/config/create-options';
import { useAuthStore } from '@/stores/auth';
import { CreateOptionList } from './CreateOptionList';
import { PlannerQuickCreate } from './PlannerQuickCreate';

export function CreateMenu({
  onDone,
  suggestedHref,
  extra,
}: {
  /** Something was chosen or saved: a sheet around this closes. */
  onDone?: () => void;
  suggestedHref?: string;
  extra?: ReactNode;
}) {
  const signedIn = useAuthStore(state => !!state.user);
  const [planning, setPlanning] = useState<PlannerCreateKind | null>(null);

  if (planning) {
    return (
      <section aria-label={CREATE_PLANNER_ROWS.find(row => row.kind === planning)?.name}>
        <PlannerQuickCreate
          kind={planning}
          onBack={() => setPlanning(null)}
          onAdded={() => {
            setPlanning(null);
            onDone?.();
          }}
        />
      </section>
    );
  }

  return (
    <div className="space-y-6">
      <TheDoor
        prompt={CREATE_PAGE.say}
        placeholder={CREATE_PAGE.sayPlaceholder}
        sentenceFor={createAskFor}
        onSent={onDone}
      />
      <CreateOptionList
        onNavigate={onDone}
        onPlan={signedIn ? setPlanning : undefined}
        suggestedHref={suggestedHref}
        extra={extra}
      />
    </div>
  );
}
