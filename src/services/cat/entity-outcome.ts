/**
 * What the Cat says after it saved something: the title, the amount with its
 * currency, and who can see it. Read from the stored row, never from what was
 * asked for, so "it is live" is only said about something that is.
 */

import { ENTITY_REGISTRY, type EntityType } from '@/config/entity-registry';
import {
  currentStatusOf,
  isUnpublishedDraft,
  ownerPathFor,
  reachOf,
  sharePathFor,
  type EntityReach,
} from '@/domain/entities/reach';
import type { StatusChangeResult } from '@/domain/entities/status';
import { fixableWriteError } from '@/lib/api/insertError';
import { formatAmountSuffixed } from '@/services/currency/formatting';

type Row = Record<string, unknown>;

/** The amount that matters on each type, and how it reads. */
const AMOUNTS: Partial<Record<EntityType, readonly (readonly [column: string, words: string])[]>> =
  {
    product: [['price', '']],
    service: [
      ['hourly_rate', ' an hour'],
      ['fixed_price', ' fixed price'],
    ],
    project: [['goal_amount', ' goal']],
    cause: [['goal_amount', ' goal']],
    investment: [['target_amount', ' target']],
    loan: [['original_amount', '']],
    event: [['ticket_price', ' a ticket']],
    ai_assistant: [['price_per_message', ' a message']],
    research: [['funding_goal_btc', ' goal']],
  };

/** Columns kept in Bitcoin whatever the row's currency says. */
const BTC_COLUMNS = new Set(['price_per_message', 'funding_goal_btc']);

const REACH_SENTENCE: Record<EntityReach, string> = {
  everyone: 'Anyone can see it.',
  link: 'Anyone with the link can see it.',
  members: 'Only its members can see it.',
  owner: 'Only you can see it.',
};

/** "20.00 CHF", "80.00 CHF an hour"; empty when no amount is stored. */
export function amountWords(type: EntityType, row: Row): string {
  for (const [column, words] of AMOUNTS[type] ?? []) {
    const amount = Number(row[column] ?? 0);
    if (amount > 0) {
      const currency = BTC_COLUMNS.has(column) ? 'BTC' : row.currency;
      return typeof currency === 'string'
        ? `${formatAmountSuffixed(amount, currency)}${words}`
        : `${amount}${words}`;
    }
  }
  return type === 'event' && row.is_free === true ? 'free' : '';
}

/** `Product “Ebook”` */
export function namedThing(type: EntityType, row: Row): string {
  const title = row.title ?? row.name;
  const { name } = ENTITY_REGISTRY[type];
  return typeof title === 'string' && title ? `${name} “${title}”` : `The ${name.toLowerCase()}`;
}

/** `Product “Ebook”, 20.00 CHF, is a draft. Only you can see it.` */
export function storedNow(type: EntityType, row: Row): string {
  const amount = amountWords(type, row);
  const reach = reachOf(type, row);
  let state = 'is saved';
  if (isUnpublishedDraft(type, row)) {
    state = 'is a draft';
  } else if (reach === 'everyone') {
    const status = currentStatusOf(type, row);
    state = status === 'completed' ? 'is completed' : 'is live';
  } else if (reach === 'owner' && typeof row.status === 'string' && row.status !== 'active') {
    state = `is ${row.status.replace(/_/g, ' ')}`;
  }
  return `${namedThing(type, row)}${amount ? `, ${amount},` : ''} ${state}. ${REACH_SENTENCE[reach]}`;
}

/** The row plus the sentence and the address that opens for whoever may see it. */
export function savedEntity(type: EntityType, row: Row, displayMessage: string): Row {
  return {
    ...row,
    entity_type: type,
    url: sharePathFor(type, row) ?? ownerPathFor(type, row),
    displayMessage,
  };
}

/** Why a status change did not happen, as a sentence for the person. */
export function statusRefusal(result: Extract<StatusChangeResult, { ok: false }>): string {
  if (result.reason === 'database') {
    return (
      fixableWriteError(result.error)?.message ??
      'It could not be changed just now. Try again in a moment.'
    );
  }
  if (result.reason === 'not_found') {
    return 'There is nothing of yours with that id.';
  }
  return result.message.endsWith('.') ? result.message : `${result.message}.`;
}
