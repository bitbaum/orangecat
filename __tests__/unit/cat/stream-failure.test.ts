import { describe, it, expect } from 'vitest';
import {
  continuationDelta,
  describeStreamFailure,
  errorClassOf,
} from '@/services/cat/stream-failure';
import {
  buildFailedTurnMessages,
  isTruncatedReply,
  TRUNCATED_REPLY_SUFFIX,
} from '@/services/cat/failed-turn';

describe('describeStreamFailure: the real cause, in plain words', () => {
  it.each([
    [{ statusCode: 402 }, 'INSUFFICIENT_CREDITS', 'ran out of credit'],
    [{ status: 429 }, 'AI_RATE_LIMITED', 'rate-limited'],
    [{ name: 'AbortError' }, 'STREAM_ERROR', 'took too long'],
    [{ code: 'ECONNRESET' }, 'STREAM_ERROR', 'connection to the model dropped'],
    [{ message: 'terminated' }, 'STREAM_ERROR', 'connection to the model dropped'],
    [{ statusCode: 503 }, 'STREAM_ERROR', 'problem on its side'],
  ])('%j', (err, code, words) => {
    const c = describeStreamFailure(err, 'Groq');
    expect(c.code).toBe(code);
    expect(c.error).toContain(words);
    expect(c.error).toContain('stopped partway');
  });

  it('has a sentence for an unknown error and never echoes its text', () => {
    const c = describeStreamFailure(new Error('Bearer sk-secret'), 'Groq');
    expect(c.error).not.toContain('sk-secret');
    expect(c.error).toContain('stopped partway');
  });
});

describe('the stored partial reply names the cause', () => {
  it('ends in the cause, not a blanket "connection error"', () => {
    const rows = buildFailedTurnMessages({
      message: 'q',
      partialContent: 'half',
      errorText: 'x',
      cause: 'Groq ran out of credit',
    });
    const text = rows[1].content;
    expect(text).toBe('half\n\n[This reply stopped partway: Groq ran out of credit.]');
    expect(isTruncatedReply(text)).toBe(true);
  });

  it('still recognises the old marker in saved chats', () => {
    expect(isTruncatedReply(`half${TRUNCATED_REPLY_SUFFIX}`)).toBe(true);
    expect(isTruncatedReply('a complete answer')).toBe(false);
  });
});

describe('describeStreamFailure before any word streamed', () => {
  it('says the model could not answer, not "stopped partway"', () => {
    const c = describeStreamFailure({ statusCode: 503 }, 'Groq', false);
    expect(c.error).toMatch(/^Cat could not answer: Groq had a problem/);
  });

  it('names a model that cannot read the photo it was sent', () => {
    const c = describeStreamFailure(
      { statusCode: 400, message: 'image input is not supported by this model' },
      'Groq',
      false
    );
    expect(c.code).toBe('NO_VISION_MODEL');
    expect(c.error).toContain('cannot read photos');
  });

  it('marks key, credit and limit faults as not worth retrying on the same link', () => {
    expect(describeStreamFailure({ statusCode: 402 }, 'x').transient).toBe(false);
    expect(describeStreamFailure({ statusCode: 429 }, 'x').transient).toBe(false);
    expect(describeStreamFailure({ code: 'ECONNRESET' }, 'x').transient).toBe(true);
  });
});

describe('errorClassOf: a log line with no secrets', () => {
  it('gives the class, status and code, never the message', () => {
    class APICallError extends Error {
      statusCode = 500;
    }
    const out = errorClassOf(new APICallError('Bearer sk-live-123456789012345678901234'));
    expect(out).toEqual({ errorClass: 'APICallError', status: 500, code: null });
    expect(JSON.stringify(out)).not.toContain('sk-live');
  });
});

describe('continuationDelta: a picked-up answer is never read twice', () => {
  const said = 'Lightning is a payment layer on top of Bitcoin that lets';

  it('keeps a clean continuation as it is', () => {
    expect(continuationDelta(said, ' you pay in seconds.')).toBe(' you pay in seconds.');
  });

  it('cuts a restart from the top', () => {
    expect(continuationDelta(said, `${said} you pay in seconds.`)).toBe(' you pay in seconds.');
  });

  it('cuts a repeated tail', () => {
    expect(continuationDelta(said, 'on top of Bitcoin that lets you pay in seconds.')).toBe(
      ' you pay in seconds.'
    );
  });
});
