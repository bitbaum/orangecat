import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/**
 * The Cat's own log lines, by a fixed label. Only a line whose message is
 * one of these is labelled; anything else is "other". A message is never
 * printed, so a line that carries private text cannot leak through here.
 */
const CAT_STEPS = {
  'Cat chat: provider failed, trying next fallback': 'link_failed_next',
  'Cat chat (non-streaming): provider failed, trying next fallback': 'link_failed_next',
  'Cat chat stream error': 'turn_failed',
  'Cat chat: no first word in time, answered in code': 'answered_in_code',
  'Cat chat rate-limited after fallback (both providers exhausted)': 'all_rate_limited',
  'Cat chat: could not store a photo': 'photo',
  'Cat chat: could not publish a photo': 'photo',
  'Failed to persist streaming messages': 'persist',
  'Failed to persist failed turn': 'persist',
  'Failed to persist messages': 'persist',
};
const LABEL = /^[A-Za-z][A-Za-z0-9_.-]{0,39}$/;
const label = value => (typeof value === 'string' && LABEL.test(value) ? value : 'unknown');

/** Public CI logs receive counts and HTTP status classes, never journal text,
 * provider error messages, prompts, identifiers, headers or credentials. */
export function summarizeCatJournal(input) {
  const counts = new Map();
  // A bot turn the shared pool could not answer, per vendor and status
  // (services/ai/chain-failure-summary.ts writes exactly those two).
  const botLinks = new Map();
  let botTurns = 0;
  let matched = 0;
  // Which step of a Cat turn failed, through which provider, as what kind of
  // error, and whether on the person's own key: fixed labels only.
  const steps = new Map();
  const reads = new Map();
  for (const line of input.split('\n')) {
    let row;
    try {
      row = JSON.parse(line);
    } catch {
      continue;
    }
    if (row?.source === 'companions/chat' && Array.isArray(row.data?.links)) {
      botTurns++;
      for (const link of row.data.links) {
        const provider =
          typeof link?.provider === 'string' && /^[a-z0-9_-]{1,40}$/.test(link.provider)
            ? link.provider
            : 'unknown';
        // "cap" is OrangeCat's own daily spending cap refusing the call; a
        // number is what the vendor answered.
        const status =
          link?.cap === true
            ? 'cap'
            : Number.isInteger(link?.status) && link.status >= 400 && link.status <= 599
              ? link.status
              : 'unknown';
        const key = `${provider}:${status}`;
        botLinks.set(key, (botLinks.get(key) ?? 0) + 1);
      }
      continue;
    }
    // A read done before the model (connectors/pre-read.ts): which one, and
    // whether it threw, ran out of time or was refused.
    if (row?.source === 'connectors/pre-read') {
      const hand = label(row.data?.handId);
      const kind =
        row.message === 'Pre-read refused'
          ? 'refused'
          : ['timeout', 'threw'].includes(row.data?.kind)
            ? row.data.kind
            : 'unknown';
      const readKey = `${hand}:${kind}`;
      reads.set(readKey, (reads.get(readKey) ?? 0) + 1);
      continue;
    }
    if (row?.source !== 'cat/chat' || !['warn', 'error'].includes(row.level)) continue;
    matched++;
    const error = row.data?.err;
    const candidate = error?.statusCode ?? error?.status;
    const status =
      Number.isInteger(candidate) && candidate >= 400 && candidate <= 599 ? candidate : null;
    const message = typeof error?.message === 'string' ? error.message : '';
    const category =
      status === 429 || /rate.limit|quota/i.test(message)
        ? 'rate_limit'
        : status === 401 || status === 403
          ? 'credentials'
          : status === 404
            ? 'unavailable_model_or_endpoint'
            : status === 413 || /context.length|too.many.tokens/i.test(message)
              ? 'request_size'
              : /tool|function/i.test(message)
                ? 'tool_protocol'
                : /timeout|abort/i.test(message)
                  ? 'deadline'
                  : status !== null && status >= 500
                    ? 'upstream'
                    : 'unclassified';
    const key = `${category}:${status ?? 'unknown'}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
    const step = Object.hasOwn(CAT_STEPS, row.message) ? CAT_STEPS[row.message] : 'other';
    const provider = label(row.data?.from?.provider ?? row.data?.provider);
    // The class name, and the provider's own kind where it set one (invalid_model, rate_limit).
    const errName =
      error?.type && LABEL.test(error.type)
        ? `${label(error?.name)}/${error.type}`
        : label(error?.name);
    const own =
      row.data?.hasByok === true ? 'own_key' : row.data?.hasByok === false ? 'platform' : 'unknown';
    const stepKey = [step, provider, errName, own, status ?? 'unknown'].join(':');
    steps.set(stepKey, (steps.get(stepKey) ?? 0) + 1);
  }
  return {
    matched,
    failures: [...counts]
      .sort()
      .map(([key, count]) => ({ category: key.split(':')[0], status: key.split(':')[1], count })),
    reads: [...reads].sort().map(([key, count]) => {
      const [hand, kind] = key.split(':');
      return { hand, kind, count };
    }),
    steps: [...steps].sort().map(([key, count]) => {
      const [step, provider, error, key_owner, status] = key.split(':');
      return { step, provider, error, key: key_owner, status, count };
    }),
    // Bot sends no link of the shared pool answered, and how each link failed.
    bots: {
      unanswered: botTurns,
      links: [...botLinks]
        .sort()
        .map(([key, count]) => ({ provider: key.split(':')[0], status: key.split(':')[1], count })),
    },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.stdout.write(
    JSON.stringify(summarizeCatJournal(readFileSync(0, 'utf8')), null, 2) + '\n'
  );
}
