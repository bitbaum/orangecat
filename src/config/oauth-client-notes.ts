/**
 * One quiet line the consent screen shows under what an app may do, for an app
 * we registered ourselves (scripts/oauth/client-specs.ts). It answers a worry
 * the person may have at that moment, so it is only written where there is one.
 *
 * Keyed by client id. A self-registered app gets a generated id (`dcr_…`), so
 * it can never claim a line here.
 */
const OAUTH_CLIENT_NOTES: Readonly<Record<string, string>> = {
  // A computer that asks for an account on its first day reads as one that
  // needs it. It does not.
  virgil: 'Tlonix works without this. You can take it back in Settings at any time.',
};

export function oauthClientNote(clientId: string): string | null {
  return Object.hasOwn(OAUTH_CLIENT_NOTES, clientId) ? OAUTH_CLIENT_NOTES[clientId] : null;
}
