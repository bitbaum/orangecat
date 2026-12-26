/**
 * A fetch for an address a person typed in: it can only ever reach a public
 * server. The lookup the socket itself uses refuses every private or reserved
 * address (lib/security/pinned-get.ts), so a name that answers one address to
 * a check and another to the request gets nowhere. https on its own port only,
 * no redirect followed, and an answer larger than the cap is refused. The
 * answer is read as text: MCP speaks JSON and event streams, nothing binary.
 *
 * Shaped like fetch because the MCP client takes one (`fetchImpl`).
 */
import { request } from 'node:https';
import { isIP } from 'node:net';
import { isPrivateAddress } from '@/lib/security/private-address';
import { publicOnlyLookup } from '@/lib/security/pinned-get';

export const ANSWER_MAX_BYTES = 2 * 1024 * 1024;
const TIMEOUT_MS = 60_000;

export class ConnectionRefused extends Error {}

const REPACKED = new Set(['content-length', 'content-encoding', 'transfer-encoding']);

/** Why this address may not be connected, or null when it may. Pure. */
export function addressProblem(rawUrl: string): string | null {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return 'That is not an address. One looks like https://example.com/mcp';
  }
  if (url.protocol !== 'https:') {
    return 'The address has to start with https://';
  }
  if (url.port && url.port !== '443') {
    return 'Only the usual https port is allowed.';
  }
  if (url.username || url.password) {
    return 'Leave the user name and password out of the address.';
  }
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.internal')) {
    return 'That address is not on the public internet.';
  }
  if (isIP(host) && isPrivateAddress(host)) {
    return 'That address is not on the public internet.';
  }
  return null;
}

export const pinnedFetch: typeof fetch = (input, init) =>
  new Promise<Response>((resolve, reject) => {
    const raw = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const problem = addressProblem(raw);
    if (problem) {
      reject(new ConnectionRefused(problem));
      return;
    }
    const url = new URL(raw);
    const headers: Record<string, string> = {};
    new Headers(init?.headers).forEach((value, key) => {
      headers[key] = value;
    });
    // Nothing here unpacks a compressed answer, so none is asked for.
    headers['accept-encoding'] = 'identity';
    const body = typeof init?.body === 'string' ? init.body : undefined;
    const req = request(
      {
        host: url.hostname,
        port: 443,
        path: `${url.pathname}${url.search}`,
        method: init?.method ?? 'GET',
        headers: body ? { ...headers, 'content-length': String(Buffer.byteLength(body)) } : headers,
        lookup: publicOnlyLookup as never,
        timeout: TIMEOUT_MS,
      },
      res => {
        const chunks: Buffer[] = [];
        let size = 0;
        res.on('data', (chunk: Buffer) => {
          size += chunk.length;
          if (size > ANSWER_MAX_BYTES) {
            req.destroy(new ConnectionRefused('The server answered with too much.'));
            return;
          }
          chunks.push(chunk);
        });
        res.on('end', () => {
          const answerHeaders = new Headers();
          for (const [key, value] of Object.entries(res.headers)) {
            // The body is handed on as plain text: its old length and packing no longer hold.
            if (typeof value === 'string' && !REPACKED.has(key)) {
              answerHeaders.set(key, value);
            }
          }
          const status = res.statusCode ?? 502;
          // A redirect is an answer, never a second request to somewhere else.
          const empty = status === 204 || status === 304 || (status >= 300 && status < 400);
          resolve(
            new Response(empty ? null : Buffer.concat(chunks).toString('utf8'), {
              status,
              headers: answerHeaders,
            })
          );
        });
        res.on('error', reject);
      }
    );
    req.on('timeout', () => req.destroy(new ConnectionRefused('The server took too long.')));
    req.on('error', reject);
    init?.signal?.addEventListener('abort', () => req.destroy(new Error('aborted')), {
      once: true,
    });
    if (body) {
      req.write(body);
    }
    req.end();
  });
