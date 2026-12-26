/** Who sees what of a problem, and who may do what now. Pure, so it can be tested whole. */

import type { DealProblemStep, DealProblemView } from '@/config/deal-problems';
import type { ReviewerRole } from '@/config/reputation';

export interface ProblemRow {
  id: string;
  deal_id: string;
  opened_by: ReviewerRole;
  customer_story: string | null;
  provider_story: string | null;
  helper_user_id: string | null;
  helper_named_by: ReviewerRole | null;
  helper_agreed_at: string | null;
  helper_accepted_at: string | null;
  decision: string | null;
  decided_at: string | null;
  sorted_at: string | null;
}

export type ProblemReader = DealProblemView['me'];

const storyOf = (p: ProblemRow, side: ReviewerRole) =>
  side === 'customer' ? p.customer_story : p.provider_story;

export function stepsFor(p: ProblemRow, me: ProblemReader): Array<DealProblemStep['do']> {
  if (p.sorted_at || p.decided_at) {
    return [];
  }
  if (me === 'helper') {
    // Asked only once both sides want them.
    return !p.helper_agreed_at ? [] : p.helper_accepted_at ? ['decide'] : ['accept'];
  }
  const can: Array<DealProblemStep['do']> = [];
  if (!storyOf(p, me)) {
    can.push('answer');
  }
  if (!p.helper_user_id) {
    can.push('name');
  } else if (!p.helper_agreed_at && p.helper_named_by !== me) {
    can.push('agree');
  }
  if (p.opened_by === me) {
    can.push('sorted');
  }
  return can;
}

/** The two sides read each other. The helper reads nothing before saying yes. */
export function storiesFor(p: ProblemRow, me: ProblemReader): DealProblemView['stories'] {
  const open = me !== 'helper' || !!p.helper_accepted_at;
  return {
    customer: open ? p.customer_story : null,
    provider: open ? p.provider_story : null,
  };
}
