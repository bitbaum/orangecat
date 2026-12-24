import type { NextResponse } from 'next/server';
import { apiBadRequest, apiConflict } from '@/lib/api/standardResponse';

/**
 * Column names in the words the forms use. Only these are ever shown: a column
 * that is not here gets the general sentence, never its database name.
 */
const FIELD_WORDS: Record<string, string> = {
  title: 'title',
  name: 'name',
  slug: 'web address',
  description: 'description',
  category: 'category',
  currency: 'currency',
  price: 'price',
  hourly_rate: 'hourly rate',
  fixed_price: 'fixed price',
  duration_minutes: 'duration',
  service_location_type: 'place of the service',
  goal_amount: 'goal',
  target_amount: 'target amount',
  minimum_investment: 'smallest investment',
  maximum_investment: 'largest investment',
  expected_return_rate: 'expected return',
  term_months: 'length in months',
  investment_type: 'type of investment',
  risk_level: 'risk',
  maturity_date: 'end date',
  original_amount: 'loan amount',
  remaining_balance: 'amount still owed',
  interest_rate: 'interest rate',
  loan_type: 'type of loan',
  type: 'type',
  asset_type: 'type',
  estimated_value: 'value',
  event_type: 'type of event',
  start_date: 'start date',
  end_date: 'end date',
  max_attendees: 'number of places',
  ticket_price: 'ticket price',
  visibility: 'choice of who can see it',
  system_prompt: 'instructions',
  field: 'field of research',
  funding_goal: 'funding goal',
  bitcoin_address: 'Bitcoin address',
  lightning_address: 'Lightning address',
};

/** Checks that compare two columns, or are named for the rule: the field to look at. */
const NAMED_CHECKS: Record<string, string> = {
  loans_check: 'remaining_balance',
  loans_check1: 'maturity_date',
  pricing_required: 'price',
  check_investment_amounts: 'maximum_investment',
};

interface DatabaseError {
  code?: string;
  message?: string;
  details?: string | null;
}

const text = (v: unknown) => (typeof v === 'string' ? v : '');

/** The column of a refused check: "<table>_<column>_check", by our own naming. */
function columnOfConstraint(message: string): string | undefined {
  const match = /relation "([^"]+)" violates check constraint "([^"]+)"/.exec(message);
  if (!match) {
    return undefined;
  }
  const [, table, constraint] = match;
  if (Object.hasOwn(NAMED_CHECKS, constraint)) {
    return NAMED_CHECKS[constraint];
  }
  const rest = constraint.replace(`${table}_`, '');
  // The longest known name wins, so "hourly_rate" is not read as something shorter.
  return Object.keys(FIELD_WORDS)
    .filter(column => new RegExp(`(^|_)${column}(_|$)`).test(rest))
    .sort((x, y) => y.length - x.length)[0];
}

interface FixableError {
  /** A sentence for the person, naming the field when it is known. */
  message: string;
  details?: { fields: { field: string | undefined; message: string }[] };
  duplicate: boolean;
}

/**
 * What a failed write means for the person who can do something about it: a
 * missing value, a refused one, a duplicate. Names the field. Everything else
 * is null, for the caller's own answer: those are ours to fix, not theirs. The
 * database's own text is never passed on. Also read by the Cat, which answers
 * in a sentence and not in HTTP.
 */
export function fixableWriteError(error: unknown): FixableError | null {
  const { code, message, details } = (error ?? {}) as DatabaseError;
  const about = (
    column: string | undefined,
    say: (word: string) => string,
    general: string
  ): FixableError => {
    const word = column ? FIELD_WORDS[column] : undefined;
    return {
      message: word ? say(word) : general,
      details: word ? { fields: [{ field: column, message: say(word) }] } : undefined,
      duplicate: code === '23505',
    };
  };

  if (code === '23502') {
    return about(
      /column "([^"]+)"/.exec(text(message))?.[1],
      word => `The ${word} is missing. Fill it in and save again.`,
      'Something required is missing. Check the form and save again.'
    );
  }
  if (code === '23514') {
    return about(
      columnOfConstraint(text(message)),
      word => `This ${word} is not accepted. Change it and save again.`,
      'One of the values is not accepted. Check the form and save again.'
    );
  }
  if (code === '22P02' || code === '22003' || code === '22001' || code === '22007') {
    // These carry no column.
    const general = {
      '22P02': 'One of the values has the wrong form. Check numbers and choices, then save again.',
      '22003': 'One of the numbers is too large. Make it smaller and save again.',
      '22001': 'One of the texts is too long. Shorten it and save again.',
      '22007': 'One of the dates is not a date. Check them and save again.',
    }[code];
    return { message: general, duplicate: false };
  }
  if (code === '23505') {
    // "Key (user_id, slug)=(…) already exists.": the last known column is the one typed.
    const columns = /Key \(([^)]+)\)/.exec(text(details))?.[1].split(/,\s*/) ?? [];
    return about(
      columns.filter(c => c in FIELD_WORDS).pop(),
      word => `This ${word} is already taken. Choose another one and save again.`,
      'You already have one like this. Nothing new was saved.'
    );
  }
  return null;
}

/** The same, as an HTTP answer: 409 for a duplicate, 400 for the rest. */
export function insertErrorResponse(error: unknown): NextResponse | null {
  const fixable = fixableWriteError(error);
  if (!fixable) {
    return null;
  }
  const answer = fixable.duplicate ? apiConflict : apiBadRequest;
  return answer(fixable.message, fixable.details);
}
