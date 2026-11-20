/**
 * Where a client's id and secret come from at the token endpoint.
 *
 * RFC 6749 §2.3.1 allows two places: the form body (`client_secret_post`) and
 * an `Authorization: Basic` header (`client_secret_basic`), where id and secret
 * are each form-urlencoded before being joined with ":" and base64-encoded. A
 * public client sends only `client_id` in the form (`none`).
 *
 * This only READS the credentials. Whether a secret is checked at all is the
 * caller's decision: for a public client it is ignored (see
 * src/services/auth/oauthRegistration.ts for why), for a confidential one it
 * must match.
 */

export type ClientCredentials =
  | { ok: true; clientId: string | null; clientSecret: string | null }
  | { ok: false; description: string };

/** application/x-www-form-urlencoded decoding: "+" is a space. */
function formDecode(s: string): string {
  return decodeURIComponent(s.replace(/\+/g, ' '));
}

/** Parse `Authorization: Basic …`; null when the header is absent or another scheme. */
function parseBasic(header: string | null): { id: string; secret: string } | 'malformed' | null {
  if (!header) {
    return null;
  }
  const match = /^Basic\s+(\S+)\s*$/i.exec(header.trim());
  if (!match) {
    // Another scheme (Bearer, DPoP…) is not client authentication; ignore it.
    return /^Basic(\s|$)/i.test(header.trim()) ? 'malformed' : null;
  }
  let decoded: string;
  try {
    decoded = Buffer.from(match[1], 'base64').toString('utf8');
  } catch {
    return 'malformed';
  }
  const colon = decoded.indexOf(':');
  if (colon < 0) {
    return 'malformed';
  }
  try {
    return {
      id: formDecode(decoded.slice(0, colon)),
      secret: formDecode(decoded.slice(colon + 1)),
    };
  } catch {
    return 'malformed';
  }
}

/**
 * Combine the form fields with an optional Basic header. A Basic header whose
 * client id differs from the form's is refused: the request would name two
 * clients. Otherwise the header's secret wins over a form one.
 */
export function readClientCredentials(input: {
  authorization: string | null;
  formClientId: string | null;
  formClientSecret: string | null;
}): ClientCredentials {
  const basic = parseBasic(input.authorization);
  if (basic === 'malformed') {
    return { ok: false, description: 'malformed Basic authorization header' };
  }
  if (!basic) {
    return { ok: true, clientId: input.formClientId, clientSecret: input.formClientSecret };
  }
  if (input.formClientId && input.formClientId !== basic.id) {
    return { ok: false, description: 'client_id in the form and the Authorization header differ' };
  }
  return { ok: true, clientId: basic.id || input.formClientId, clientSecret: basic.secret };
}
