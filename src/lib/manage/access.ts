import { isNamedOwner } from '@bitbaum/accountkit/auth/managers';
import type { Actor, Manager, ManagerRole } from '@bitbaum/adminkit';
import { DATABASE_TABLES } from '@/config/database-tables';
import { getAdminClient } from '@/lib/supabase/admin';
import { fromTable } from '@/lib/supabase/untyped';
import { createServerClient } from '@/lib/supabase/server';
import { logger } from '@/utils/logger';

/**
 * Who runs OrangeCat (fleet AGENTS.md, "The back office"). A place in
 * OrangeCat's own team group, the same groups everybody uses: its founder and
 * admins run it, its members work in it. The group is named by its slug in
 * ORANGECAT_TEAM_GROUP, and people are invited and removed on its page, so
 * there is no second list of people and no second kind of invitation.
 *
 * The owner the deployment names (OWNER_EMAILS, a confirmed address, or
 * OWNER_ACTOR_IDS, a user id) is always an admin: they get in before the team
 * group exists and can never be locked out of it. With neither set, nobody is.
 */
export type ManagerActor = Actor & { role: ManagerRole };

export const roleInTeam = (role: unknown): ManagerRole | null =>
  role === 'founder' || role === 'admin' ? 'admin' : role === 'member' ? 'staff' : null;

export interface Team {
  id: string;
  slug: string;
  members: Manager[];
}

/** The team group and everybody in it; null when none is named or it cannot be read. */
export async function team(slug = process.env.ORANGECAT_TEAM_GROUP?.trim()): Promise<Team | null> {
  if (!slug) {
    return null;
  }
  const db = getAdminClient();
  const { data: group, error } = await fromTable(db, DATABASE_TABLES.GROUPS)
    .select('id, slug')
    .eq('slug', slug)
    .maybeSingle();
  if (error || !group) {
    logger.error('Team group not found', { error: error?.message }, 'Manage');
    return null;
  }
  const { data: rows, error: failed } = await fromTable(db, DATABASE_TABLES.GROUP_MEMBERS)
    .select('user_id, role')
    .eq('group_id', group.id);
  if (failed || !rows) {
    logger.error('Team group not readable', { error: failed?.message }, 'Manage');
    return null;
  }
  const people = rows as { user_id: string; role: string }[];
  const { data: profiles } = await fromTable(db, DATABASE_TABLES.PROFILES)
    .select('id, name, username')
    .in(
      'id',
      people.map(p => p.user_id)
    );
  const named = new Map(
    ((profiles ?? []) as { id: string; name: string | null; username: string | null }[]).map(p => [
      p.id,
      p.name || p.username,
    ])
  );
  return {
    id: group.id as string,
    slug: group.slug as string,
    members: people.flatMap(p => {
      const role = roleInTeam(p.role);
      return role
        ? [{ userId: p.user_id, name: named.get(p.user_id) ?? null, email: null, role }]
        : [];
    }),
  };
}

interface Person {
  id: string;
  email?: string | null;
  email_confirmed_at?: string | null;
}

/** What this person may do here, given the team. Pure: the one rule, tested. */
export function managerIn(
  person: Person | null,
  group: Pick<Team, 'members'> | null,
  env: Record<string, string | undefined> = process.env
): ManagerActor | null {
  if (!person) {
    return null;
  }
  const owner = isNamedOwner(
    {
      id: person.id,
      email: person.email ?? null,
      emailVerified: Boolean(person.email_confirmed_at),
    },
    env
  );
  if (owner) {
    return { userId: person.id, role: 'admin' };
  }
  const role = group?.members.find(m => m.userId === person.id)?.role;
  return role ? { userId: person.id, role } : null;
}

/** The signed-in person as a manager, or null. Asked again in every action. */
export async function caller(): Promise<ManagerActor | null> {
  const supabase = await createServerClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) {
    return null;
  }
  return managerIn(data.user, null) ?? managerIn(data.user, await team());
}
