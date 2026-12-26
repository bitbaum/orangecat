import { ROUTES } from '@/config/routes';
import {
  joinTogether,
  leaveTogether,
  lookTogether,
  startTogether,
  type TogetherResult,
} from '@/domain/together/service';
import { createAdminClient } from '@/lib/supabase/admin';
import { formatCurrency } from '@/services/currency/formatting';
import { handZone } from '@/services/planner/zone';
import { formatInZone, wallTimeToUtc } from '@/utils/timezone';
import type { ActionHandler } from './types';

const failed = (error: string) => ({ success: false, error });
const NONE = 'This project is not being funded together right now.';

const answer = (result: TogetherResult<unknown>, projectId: string, displayMessage: string) =>
  result.ok
    ? { success: true, data: { url: ROUTES.PROJECTS.VIEW(projectId), displayMessage } }
    : failed(result.message);

/** The sum the person said, or why it cannot be used: never a sum in another currency. */
function sumIn(params: Record<string, unknown>, currency: string): number | string {
  const amount = Number(params.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    return 'Say how much.';
  }
  return String(params.currency).trim().toUpperCase() === currency
    ? amount
    : `This project counts in ${currency}. Ask the person for an amount in ${currency}; do not convert it for them.`;
}

/** The same services the project page calls, so the same rules hold here. */
export const togetherHandlers: Record<string, ActionHandler> = {
  read_together: async (_supabase, userId, _actorId, params) => {
    const id = String(params.project_id);
    const seen = await lookTogether(createAdminClient(), { projectId: id, userId });
    if (!seen.ok) {
      return failed(seen.message);
    }
    const { view, currency } = seen.data;
    return {
      success: true,
      data: {
        url: ROUTES.PROJECTS.VIEW(id),
        modelContext: JSON.stringify({ project_currency: currency, funded_together: view }),
        displayMessage: view
          ? `${formatCurrency(view.promised, view.currency)} of ${formatCurrency(view.target, view.currency)} promised.`
          : NONE,
      },
    };
  },

  start_together: async (supabase, userId, _actorId, params, turn) => {
    const id = String(params.project_id);
    const admin = createAdminClient();
    const seen = await lookTogether(admin, { projectId: id, userId });
    if (!seen.ok) {
      return failed(seen.message);
    }
    const target = sumIn(params, seen.data.currency);
    if (typeof target === 'string') {
      return failed(target);
    }
    // The whole day counts, where the person is.
    const zone = await handZone(supabase, userId, turn?.zone);
    const day = String(params.closes_on);
    const closesAt = /^\d{4}-\d{2}-\d{2}$/.test(day) && wallTimeToUtc(`${day}T23:59:59`, zone);
    if (!closesAt) {
      return failed('Say the last day as a date like 2027-03-31.');
    }
    const result = await startTogether(admin, { projectId: id, userId, target, closesAt });
    const until = formatInZone(closesAt, zone, { day: 'numeric', month: 'long', year: 'numeric' });
    return answer(
      result,
      id,
      `People can join until ${until}. Nobody pays before ${formatCurrency(target, seen.data.currency)} is promised.`
    );
  },

  join_together: async (_supabase, userId, _actorId, params) => {
    const id = String(params.project_id);
    const admin = createAdminClient();
    const seen = await lookTogether(admin, { projectId: id, userId });
    if (!seen.ok || !seen.data.view) {
      return failed(seen.ok ? NONE : seen.message);
    }
    const { currency } = seen.data.view;
    const amount = sumIn(params, currency);
    if (typeof amount === 'string') {
      return failed(amount);
    }
    const result = await joinTogether(admin, { projectId: id, userId, amount });
    const said = formatCurrency(amount, currency);
    return answer(
      result,
      id,
      result.ok && result.data.reached
        ? `You promised ${said}, and now enough people are in. You can pay on the project’s page.`
        : `You promised ${said}. You pay nothing unless enough people join.`
    );
  },

  leave_together: async (_supabase, userId, _actorId, params) => {
    const id = String(params.project_id);
    const input = { projectId: id, userId, promiseId: null };
    return answer(
      await leaveTogether(createAdminClient(), input),
      id,
      'You are out. You owe nothing.'
    );
  },
};
