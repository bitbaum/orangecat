/**
 * Rules for the "draft a profile for someone" form, shared with the claim
 * page that previews it.
 */

import { USERNAME_MIN_LENGTH } from '@/config/usernames';
import { usernameSchema } from '@/lib/validation/base';
import { safeHref } from '@/lib/security/safeHref';

/**
 * Why a suggested username will not do, in words — or null when it is fine or
 * blank (blank is allowed: the platform assigns one).
 *
 * The 3-character floor is deliberate, not an oversight: a username becomes a
 * Lightning address (<username>@orangecat.ch) when the person claims the
 * profile. So the form checks the SAME schema the API does (`usernameSchema`)
 * and says so before the request, instead of a "Invalid request" toast.
 */
export function suggestedUsernameProblem(value: string): string | null {
  const name = value.trim();
  if (!name) {
    return null;
  }
  if (name.length < USERNAME_MIN_LENGTH) {
    return `Usernames need at least ${USERNAME_MIN_LENGTH} characters, e.g. jd-zurich.`;
  }
  const parsed = usernameSchema.safeParse(name);
  return parsed.success
    ? null
    : (parsed.error.issues[0]?.message ?? 'That username will not work.');
}

/** `instagram.com/jd` — a host and maybe a path, no scheme, no spaces. */
const BARE_HOST = /^(?:[a-z0-9-]+\.)+[a-z]{2,}(?:[/?#]\S*)?$/i;
const HAS_SCHEME = /^[a-z][a-z0-9+.-]*:/i;

/**
 * The address a draft's social link can safely point at, or null when it is a
 * handle ("@jd") or anything that is not a web address. Only http(s) ever
 * becomes an href — a `javascript:` value typed into the form never does.
 */
export function socialLinkHref(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  if (HAS_SCHEME.test(trimmed)) {
    return safeHref(trimmed);
  }
  return BARE_HOST.test(trimmed) ? safeHref(`https://${trimmed}`) : null;
}
