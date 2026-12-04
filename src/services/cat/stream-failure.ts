/**
 * Why a Cat answer failed, in plain words, and what may be done about it.
 *
 * Every failure used to read "Cat couldn't generate a response" (and a stored
 * partial reply "cut off by a connection error"), whatever happened: G's turn
 * on 2026-12-04 showed exactly that. The cause is told from the error's class
 * (status code, name, code), and its text is only matched, never echoed: it
 * can carry a key. Pure.
 */

export interface StreamFailureCause {
  /** One sentence for the person: what happened, and what to do. */
  error: string;
  /** The code the client and `TurnFailure` read. */
  code: string;
  /** The cause alone, for the stored reply's marker ("the connection dropped"). */
  short: string;
  /** Worth one more attempt (another model, or the same one): not a key, credit or limit problem. */
  transient: boolean;
}

type ErrLike = {
  statusCode?: unknown;
  status?: unknown;
  name?: unknown;
  code?: unknown;
  message?: unknown;
};

const NETWORK_CODES = /^(ECONNRESET|ECONNREFUSED|EPIPE|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|UND_ERR_.*)$/;

const asErr = (err: unknown): ErrLike =>
  (typeof err === 'object' && err !== null ? err : {}) as ErrLike;

function statusOf(e: ErrLike): number | null {
  if (typeof e.statusCode === 'number') {
    return e.statusCode;
  }
  return typeof e.status === 'number' ? e.status : null;
}

/**
 * What kind of error this is, for a log line: the class name, the status and
 * the code. Never the message (it can hold a key or the person's words).
 */
export function errorClassOf(err: unknown): {
  errorClass: string;
  status: number | null;
  code: string | null;
} {
  const e = asErr(err);
  const ctor = (err as { constructor?: { name?: unknown } } | null)?.constructor?.name;
  const errorClass =
    typeof e.name === 'string' && e.name !== 'Error'
      ? e.name
      : typeof ctor === 'string' && ctor !== 'Object'
        ? ctor
        : typeof err;
  return { errorClass, status: statusOf(e), code: typeof e.code === 'string' ? e.code : null };
}

/**
 * @param started words had already streamed: the reply "stopped partway"
 *                rather than "could not start".
 */
export function describeStreamFailure(
  err: unknown,
  providerName: string,
  started = true
): StreamFailureCause {
  const e = asErr(err);
  const status = statusOf(e);
  const text = typeof e.message === 'string' ? e.message : '';
  const name = providerName || 'The model';
  const lead = started ? 'The reply stopped partway' : 'Cat could not answer';
  const say = (what: string, next: string) => `${lead}: ${what}. ${next}`;

  if (
    status === 402 ||
    /insufficient.(credit|funds|quota|balance)|out of credit|billing|quota exceeded/i.test(text)
  ) {
    return {
      error: say(`${name} ran out of credit`, 'Top it up, or pick another model, then try again.'),
      code: 'INSUFFICIENT_CREDITS',
      short: `${name} ran out of credit`,
      transient: false,
    };
  }
  if (status === 429 || /rate.?limit|too many requests/i.test(text)) {
    return {
      error: say(`${name} was rate-limited`, 'Wait a moment, then try again.'),
      code: 'AI_RATE_LIMITED',
      short: `${name} was rate-limited`,
      transient: false,
    };
  }
  if (
    (status === 400 || status === 415 || status === 422 || status === null) &&
    /image|vision|multimodal|image_url/i.test(text) &&
    /support|not allowed|invalid|cannot|can't|unable/i.test(text)
  ) {
    return {
      error: say(
        `${name} cannot read photos`,
        'Pick a model that sees images, or describe the photo in words.'
      ),
      code: 'NO_VISION_MODEL',
      short: `${name} cannot read photos`,
      transient: true,
    };
  }
  if (
    e.name === 'AbortError' ||
    e.name === 'TimeoutError' ||
    /timeout|timed out|aborted/i.test(text)
  ) {
    return {
      error: say(`${name} took too long`, 'Try again, or pick a faster model.'),
      code: 'STREAM_ERROR',
      short: `${name} took too long`,
      transient: true,
    };
  }
  if (
    (typeof e.code === 'string' && NETWORK_CODES.test(e.code)) ||
    /terminated|fetch failed|socket|network|premature close|stream ended|connection/i.test(text)
  ) {
    return {
      error: say('the connection to the model dropped', 'Try again.'),
      code: 'STREAM_ERROR',
      short: 'the connection dropped',
      transient: true,
    };
  }
  if (status !== null && status >= 500) {
    return {
      error: say(
        `${name} had a problem on its side`,
        'Try again in a minute, or pick another model.'
      ),
      code: 'STREAM_ERROR',
      short: `${name} had a problem on its side`,
      transient: true,
    };
  }
  return {
    error: `${lead}. Try again, or pick another model.`,
    code: 'STREAM_ERROR',
    short: 'something went wrong',
    transient: true,
  };
}

/** What the model that picks up a broken answer is asked. */
export const CONTINUE_INSTRUCTION =
  'Your previous reply was cut off mid-way by a technical fault. Continue it from exactly where it stopped. Do not repeat anything already written, do not apologise or mention the interruption.';

/** How much of a continuation is held back to check it does not repeat the start. */
export const CONTINUATION_HOLD_CHARS = 160;

/**
 * The part of `incoming` that is new after `existing`. A model asked to
 * continue sometimes restarts the answer, or repeats its last words: both
 * are cut, so the person never reads a sentence twice.
 */
export function continuationDelta(existing: string, incoming: string): string {
  if (!incoming) {
    return '';
  }
  const trimmedIn = incoming.replace(/^\s+/, '');
  // Restarted from the top: drop the part it already said.
  let common = 0;
  while (
    common < existing.length &&
    common < trimmedIn.length &&
    existing[common] === trimmedIn[common]
  ) {
    common++;
  }
  if (common >= Math.min(24, existing.length)) {
    return trimmedIn.slice(common);
  }
  // Repeated the tail: the longest suffix of `existing` that `incoming` opens with.
  const max = Math.min(existing.length, trimmedIn.length, 400);
  for (let n = max; n >= 12; n--) {
    if (trimmedIn.startsWith(existing.slice(existing.length - n))) {
      return trimmedIn.slice(n);
    }
  }
  return incoming;
}
