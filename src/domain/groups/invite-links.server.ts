/**
 * Shareable group invite links (server-only).
 *
 * Uses the existing `group_invitations` table (`user_id = null, email = null,
 * token = <24-byte base64url>`). The token itself is the bearer credential —
 * never listed to non-admins and never indexed — so founders/admins can invite
 * family members or collaborators who do not yet have an OrangeCat account.
 */

import { randomBytes } from 'node:crypto';
import { DATABASE_TABLES } from '@/config/database-tables';
import { STATUS } from '@/config/database-constants';
import { ROUTES } from '@/config/routes';
import { logger } from '@/utils/logger';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import type { InvitationCollectionResult, InvitationResult } from './invitations.server';

export interface CreateInviteLinkInput {
  role: 'admin' | 'member';
  message?: string;
  expires_in_days: number;
}

export interface InviteLinkPreview {
  status: string;
  role: string;
  message: string | null;
  expires_at: string | null;
  group: {
    id: string;
    name: string;
    slug: string;
    description: string | null;
    label: string | null;
  } | null;
  inviter: { name: string } | null;
}

/** Mint a 7-day (configurable) single-use invite link for an already-authorized group. */
export async function createGroupInviteLink(
  supabase: AnySupabaseClient,
  groupId: string,
  invitedBy: string,
  input: CreateInviteLinkInput
): Promise<
  InvitationCollectionResult<{ invitation: Record<string, unknown>; invite_path: string }>
> {
  const token = randomBytes(24).toString('base64url');
  const expiresAt = new Date();
  expiresAt.setDate(expiresAt.getDate() + input.expires_in_days);

  const { data: invitation, error: insertError } = await supabase
    .from(DATABASE_TABLES.GROUP_INVITATIONS)
    .insert({
      group_id: groupId,
      user_id: null,
      email: null,
      token,
      role: input.role,
      message: input.message || null,
      invited_by: invitedBy,
      expires_at: expiresAt.toISOString(),
    })
    .select()
    .single();

  if (insertError || !invitation) {
    logger.error('Failed to create group invite link', { error: insertError, groupId }, 'Groups');
    return { ok: false, dbError: insertError };
  }

  return {
    ok: true,
    data: {
      invitation: invitation as Record<string, unknown>,
      invite_path: ROUTES.GROUPS_JOIN(token),
    },
  };
}

/** Public preview for whoever holds the secret link (service-role lookup of one exact token). */
export async function getInviteLinkPreview(
  admin: AnySupabaseClient,
  token: string
): Promise<InviteLinkPreview | null> {
  if (!token || token.length < 16 || token.length > 128) {
    return null;
  }
  const { data: inv } = await admin
    .from(DATABASE_TABLES.GROUP_INVITATIONS)
    .select('status, role, message, expires_at, group_id, invited_by')
    .eq('token', token)
    .maybeSingle();

  if (!inv) {
    return null;
  }

  const row = inv as {
    status: string;
    role: string;
    message: string | null;
    expires_at: string | null;
    group_id: string;
    invited_by: string;
  };

  const [{ data: group }, { data: inviter }] = await Promise.all([
    admin
      .from(DATABASE_TABLES.GROUPS)
      .select('id, name, slug, description, label')
      .eq('id', row.group_id)
      .maybeSingle(),
    admin
      .from(DATABASE_TABLES.PROFILES)
      .select('name, username')
      .eq('id', row.invited_by)
      .maybeSingle(),
  ]);

  const who = inviter as { name?: string | null; username?: string | null } | null;
  return {
    status: row.status,
    role: row.role,
    message: row.message,
    expires_at: row.expires_at,
    group: (group as InviteLinkPreview['group']) ?? null,
    inviter: who ? { name: who.name || (who.username ? `@${who.username}` : 'Someone') } : null,
  };
}

/**
 * Redeem a shareable invite link for the signed-in user.
 *
 * Uses an atomic compare-and-swap on `status = 'pending'` so two concurrent
 * clicks cannot both redeem the same link. If the caller is already a member,
 * returns success without consuming the link.
 */
export async function acceptGroupInviteLink(
  admin: AnySupabaseClient,
  token: string,
  userId: string
): Promise<InvitationResult> {
  if (!token || token.length < 16 || token.length > 128) {
    return { ok: false, code: 'not_found', message: 'Invitation link not found' };
  }

  const { data: inv, error: fetchError } = await admin
    .from(DATABASE_TABLES.GROUP_INVITATIONS)
    .select('id, group_id, role, status, expires_at, invited_by')
    .eq('token', token)
    .maybeSingle();

  if (fetchError) {
    return { ok: false, dbError: fetchError };
  }
  if (!inv) {
    return { ok: false, code: 'not_found', message: 'Invitation link not found' };
  }

  const row = inv as {
    id: string;
    group_id: string;
    role: string;
    status: string;
    expires_at: string | null;
    invited_by: string;
  };

  const { data: group } = await admin
    .from(DATABASE_TABLES.GROUPS)
    .select('slug')
    .eq('id', row.group_id)
    .maybeSingle();
  const groupSlug = (group as { slug?: string } | null)?.slug;
  if (!groupSlug) {
    return { ok: false, code: 'not_found', message: 'This group no longer exists' };
  }

  // Already a member: send them straight to the group without burning the link.
  const { data: existingMember } = await admin
    .from(DATABASE_TABLES.GROUP_MEMBERS)
    .select('id')
    .eq('group_id', row.group_id)
    .eq('user_id', userId)
    .maybeSingle();
  if (existingMember) {
    return { ok: true, message: 'You are already a member', group_slug: groupSlug };
  }

  if (row.status !== STATUS.GROUP_INVITATIONS.PENDING) {
    return {
      ok: false,
      code: 'invalid',
      message: 'This invitation link is no longer active.',
    };
  }
  if (row.expires_at && new Date(row.expires_at) < new Date()) {
    return {
      ok: false,
      code: 'invalid',
      message: 'This invitation link has expired. Ask for a new one.',
    };
  }

  // Atomic compare-and-swap: claim the pending link before inserting membership.
  const { data: claimed, error: claimError } = await admin
    .from(DATABASE_TABLES.GROUP_INVITATIONS)
    .update({
      status: STATUS.GROUP_INVITATIONS.ACCEPTED,
      user_id: userId,
      responded_at: new Date().toISOString(),
    })
    .eq('id', row.id)
    .eq('status', STATUS.GROUP_INVITATIONS.PENDING)
    .select('id')
    .maybeSingle();

  if (claimError) {
    return { ok: false, dbError: claimError };
  }
  if (!claimed) {
    return {
      ok: false,
      code: 'invalid',
      message: 'This invitation link has already been used.',
    };
  }

  const { error: memberError } = await admin.from(DATABASE_TABLES.GROUP_MEMBERS).insert({
    group_id: row.group_id,
    user_id: userId,
    role: row.role,
    invited_by: row.invited_by,
  });

  if (memberError) {
    // Best-effort rollback so the link is not lost on a transient insert error.
    await admin
      .from(DATABASE_TABLES.GROUP_INVITATIONS)
      .update({
        status: STATUS.GROUP_INVITATIONS.PENDING,
        user_id: null,
        responded_at: null,
      })
      .eq('id', row.id);
    return { ok: false, dbError: memberError };
  }

  return { ok: true, message: 'You joined the group', group_slug: groupSlug };
}
