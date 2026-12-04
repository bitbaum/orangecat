import { describe, it, expect } from 'vitest';
import { safeJson } from '@/utils/logger';

describe('safeJson: a log line that always prints', () => {
  it('writes a circular provider error instead of throwing', () => {
    const err = Object.assign(new Error('upstream 500'), { statusCode: 500 }) as Error & {
      request?: unknown;
    };
    const request: Record<string, unknown> = { url: 'x' };
    request.self = request;
    err.request = request;
    const line = safeJson({ message: 'Cat chat stream error', data: { err, request } });
    expect(line).toContain('upstream 500');
    expect(line).toContain('[circular]');
  });

  it('cuts a key quoted in an error message', () => {
    const line = safeJson({ err: new Error('bad header Bearer gsk_9aZ8bY7cX6dW5eV4fU3gT2') });
    expect(line).not.toContain('gsk_9aZ8bY7cX6dW5eV4fU3gT2');
    expect(line).toContain('[redacted]');
  });
});
