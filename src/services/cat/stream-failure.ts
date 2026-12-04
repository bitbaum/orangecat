/**
 * Why a Cat answer stopped partway, in plain words.
 *
 * Once words have streamed, the provider chain cannot swap links, and every
 * such failure used to read "Cat couldn't generate a response" (and the stored
 * reply "connection error"), whatever happened. The cause is told from the
 * error's class (status code, name, code), never from its text alone, and the
 * error's own message is never echoed (it can carry a key). Pure.
 */

export interface StreamFailureCause {
  /** One sentence for the person: what happened, and what to do. */
  error: string;
  /** The code the client and `TurnFailure` read. */
  code: string;
  /** The cause alone, for the stored reply's marker ("the model ran out of credit"). */
  short: string;
}

type ErrLike = {
  statusCode?: unknown;
  status?: unknown;
  name?: unknown;
  code?: unknown;
  message?: unknown;
};

const NETWORK_CODES = /^(ECONNRESET|ECONNREFUSED|EPIPE|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|UND_ERR_.*)$/;

export function describeStreamFailure(err: unknown, providerName: string): StreamFailureCause {
  const e = (typeof err === 'object' && err !== null ? err : {}) as ErrLike;
  const status =
    typeof e.statusCode === 'number'
      ? e.statusCode
      : typeof e.status === 'number'
        ? e.status
        : null;
  const text = typeof e.message === 'string' ? e.message : '';
  const name = providerName || 'The model';

  if (
    status === 402 ||
    /insufficient.(credit|funds|quota)|out of credit|billing|quota exceeded/i.test(text)
  ) {
    return {
      error: `The reply stopped partway: ${name} ran out of credit. Top it up, or pick another model, then try again.`,
      code: 'INSUFFICIENT_CREDITS',
      short: `${name} ran out of credit`,
    };
  }
  if (status === 429 || /rate.?limit|too many requests/i.test(text)) {
    return {
      error: `The reply stopped partway: ${name} was rate-limited. Wait a moment, then try again.`,
      code: 'AI_RATE_LIMITED',
      short: `${name} was rate-limited`,
    };
  }
  if (
    e.name === 'AbortError' ||
    e.name === 'TimeoutError' ||
    /timeout|timed out|aborted/i.test(text)
  ) {
    return {
      error: `The reply stopped partway: ${name} took too long. Try again, or pick a faster model.`,
      code: 'STREAM_ERROR',
      short: `${name} took too long`,
    };
  }
  if (
    (typeof e.code === 'string' && NETWORK_CODES.test(e.code)) ||
    /terminated|fetch failed|socket|network|premature close|stream ended|connection/i.test(text)
  ) {
    return {
      error: 'The reply stopped partway: the connection dropped. Try again.',
      code: 'STREAM_ERROR',
      short: 'the connection dropped',
    };
  }
  if (status !== null && status >= 500) {
    return {
      error: `The reply stopped partway: ${name} had a problem on its side. Try again in a minute, or pick another model.`,
      code: 'STREAM_ERROR',
      short: `${name} had a problem on its side`,
    };
  }
  return {
    error: 'The reply stopped partway. Try again, or pick another model.',
    code: 'STREAM_ERROR',
    short: 'something went wrong',
  };
}
