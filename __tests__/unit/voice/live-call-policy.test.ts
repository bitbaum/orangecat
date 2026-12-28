/**
 * A live call is a socket from the browser to the provider. The site's
 * content policy must name every provider a call can go to, or the day the
 * policy is enforced every call drops with nothing on screen to say why.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { pickLiveCallKey } from '@/services/voice/live-call-key';

describe("the content policy and a live call's providers", () => {
  const config = readFileSync(join(process.cwd(), 'next.config.js'), 'utf8');
  const connect = /"connect-src ([^"]+)"/.exec(config)?.[1] ?? '';

  it.each(['xai', 'openai'])('lets the browser reach %s', provider => {
    const key = pickLiveCallKey([{ provider, key: 'k' }]);
    if (!key) {
      throw new Error(`${provider} holds no call`);
    }
    const socket = `wss://${new URL(key.baseUrl).host}`;
    expect(connect.split(' ')).toContain(socket);
  });
});
