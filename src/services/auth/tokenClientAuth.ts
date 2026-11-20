/**
 * Client authentication at POST /oauth/token.
 *
 * Confidential client → its secret must match, sent in the form
 * (client_secret_post) or an `Authorization: Basic` header (client_secret_basic).
 * Public client (every self-registered one) → any secret it sends, in either
 * place, is ignored and PKCE binds the code. A client that asked for a secret
 * method at registration may believe it kept it; refusing its request would
 * only break sign-in without adding any protection. See oauthRegistration.ts.
 */
import { readClientCredentials } from '@/lib/oauth/clientCredentials';
import { getClient, verifyClientSecret, type OAuthClient } from './oauthProvider';

export type TokenClientAuth =
  | { client: OAuthClient }
  | { error: 'invalid_request' | 'invalid_client'; description: string; status: 400 | 401 };

export async function authenticateTokenClient(input: {
  authorization: string | null;
  formClientId: string | null;
  formClientSecret: string | null;
}): Promise<TokenClientAuth> {
  const credentials = readClientCredentials(input);
  if (!credentials.ok) {
    return { error: 'invalid_request', description: credentials.description, status: 400 };
  }
  if (!credentials.clientId) {
    return { error: 'invalid_request', description: 'client_id is required', status: 400 };
  }
  const client = await getClient(credentials.clientId);
  if (!client) {
    return { error: 'invalid_client', description: 'unknown or disabled client', status: 401 };
  }
  if (client.is_confidential && !verifyClientSecret(client, credentials.clientSecret)) {
    return { error: 'invalid_client', description: 'client authentication failed', status: 401 };
  }
  return { client };
}
