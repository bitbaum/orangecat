import { describe, it, expect } from 'vitest';
import { describeStreamFailure } from '@/services/cat/stream-failure';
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
    [{ code: 'ECONNRESET' }, 'STREAM_ERROR', 'connection dropped'],
    [{ message: 'terminated' }, 'STREAM_ERROR', 'connection dropped'],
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
