/**
 * Which server a token is for, when one sign-in covers several (RFC 8707).
 *
 * The code and the renewal token remember the whole set the person agreed to.
 * Every access token is for exactly one of the set, named by the token call.
 * Pure rules, no I/O; oauthProvider.ts applies them.
 */
import { STANDARD_SCOPE_NAMES, findOAuthResource } from '@/lib/oauth/config';

/**
 * RFC 8707 sentinel: the token request named a resource other than the one the
 * grant was bound to. The token endpoint answers `invalid_target`.
 */
export const INVALID_TARGET = 'invalid_target' as const;

/**
 * The sign-in covers several resources and the token request named none. A
 * token is for exactly one, and picking one here would hand the app a token it
 * did not ask for. The token endpoint answers `invalid_target` and lists them.
 */
export interface ResourceNotNamed {
  nameOneOf: string[];
}

/** The resources a stored code or renewal token covers; rows from before sets have one or none. */
export function boundResources(row: {
  resource?: string | null;
  resources?: string[] | null;
}): string[] {
  if (row.resources?.length) {
    return row.resources;
  }
  return row.resource ? [row.resource] : [];
}

/** How a set is stored: the single-resource column stays true for a set of one. */
export function resourceColumns(resources: string[]) {
  return { resources, resource: resources.length === 1 ? resources[0] : null };
}

/** The one resource this token call is for, or why there is none. */
export function pickResource(
  bound: string[],
  requested: string | null | undefined
): { resource: string | null } | typeof INVALID_TARGET | ResourceNotNamed {
  if (requested) {
    return bound.includes(requested) ? { resource: requested } : INVALID_TARGET;
  }
  return bound.length > 1 ? { nameOneOf: bound } : { resource: bound[0] ?? null };
}

/**
 * The scopes of one access token. When the sign-in covers several resources,
 * the token carries only what its own one accepts, plus the standard scopes:
 * the holder of one server's token must not learn or do what was granted for
 * another.
 */
export function accessScopes(
  scopes: string[],
  resources: string[],
  resource: string | null
): string[] {
  if (resources.length < 2) {
    return scopes;
  }
  const accepted = findOAuthResource(resource)?.scopes ?? [];
  return scopes.filter(s => STANDARD_SCOPE_NAMES.includes(s) || accepted.includes(s));
}
