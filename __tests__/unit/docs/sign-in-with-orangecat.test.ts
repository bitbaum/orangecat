/**
 * The developer page quotes endpoints, scopes and lifetimes. Every one of them
 * is derived from the provider's config, and this pins it: a snippet that
 * names an endpoint the discovery document does not serve is a red build.
 */
import { buildAuthorizationServerMetadata } from '@/lib/oauth/metadata';
import { OAUTH_RESOURCES, OAUTH_SCOPES, STANDARD_SCOPE_NAMES } from '@/lib/oauth/config';
import {
  authJsSnippet,
  authorizeSnippet,
  desktopSnippet,
  refreshSnippet,
  registerSnippet,
  resourceTokenSnippet,
  revokeSnippet,
  severalServersSnippet,
  SIGN_IN_SCOPE,
  tokenSnippet,
  userinfoSnippet,
} from '@/app/(public)/docs/sign-in-with-orangecat/snippets';

const meta = buildAuthorizationServerMetadata();

describe('/docs/sign-in-with-orangecat snippets', () => {
  it('quote the endpoints the discovery document serves', () => {
    expect(registerSnippet).toContain(meta.registration_endpoint);
    expect(authorizeSnippet).toContain(meta.authorization_endpoint);
    expect(tokenSnippet).toContain(meta.token_endpoint);
    expect(refreshSnippet).toContain(meta.token_endpoint);
    expect(userinfoSnippet).toContain(meta.userinfo_endpoint);
    expect(revokeSnippet).toContain(`${meta.revocation_endpoint} `);
    expect(desktopSnippet).toContain(`${meta.authorization_endpoint}\n`);
    expect(resourceTokenSnippet).toContain(meta.token_endpoint);
    expect(authJsSnippet).toContain(`issuer: "${meta.issuer}"`);
  });

  it('ask for exactly the standard OIDC scopes for a sign-in', () => {
    expect(SIGN_IN_SCOPE.split(' ')).toEqual(STANDARD_SCOPE_NAMES);
    expect(OAUTH_SCOPES.filter(s => s.standard).map(s => s.name)).toEqual(STANDARD_SCOPE_NAMES);
    expect(authJsSnippet).toContain(`scope: "${SIGN_IN_SCOPE}"`);
  });

  it('use only what the server supports: PKCE S256, client_secret_post or none', () => {
    expect(meta.code_challenge_methods_supported).toEqual(['S256']);
    expect(authorizeSnippet).toContain('code_challenge_method=S256');
    for (const method of ['client_secret_post', 'none']) {
      expect(meta.token_endpoint_auth_methods_supported).toContain(method);
      expect(authJsSnippet).toContain(`"${method}"`);
    }
  });

  it('ask for both servers with one `resource` each, by the addresses tokens are made for', () => {
    const query = severalServersSnippet.replace(/\s+/g, '').split('?…')[1];
    expect(new URLSearchParams(query).getAll('resource')).toEqual(
      Object.values(OAUTH_RESOURCES).map(r => r.uri)
    );
  });

  it('narrow the actor id instead of casting it (a cast printed "undefined" on the page)', () => {
    expect(authJsSnippet).toContain('if (typeof token.actorId === "string") session.actorId');
    expect(authJsSnippet).not.toMatch(/\bundefined\b/);
  });

  it('tell a relying party what invalid_grant means', () => {
    expect(refreshSnippet).toMatch(/invalid_grant.*disconnected/);
  });
});
