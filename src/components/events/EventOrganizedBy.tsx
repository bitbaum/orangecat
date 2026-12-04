/**
 * "Organized by X · co-managed by Y": who runs the event, on its public page,
 * with a link to each co-manager's profile.
 */
import Link from '@/components/ui/Link';
import { DATABASE_TABLES } from '@/config/database-tables';
import { ROUTES } from '@/config/routes';
import { listEventCoManagers } from '@/domain/events/co-managers';
import { looseClient } from '@/lib/supabase/untyped';
import { getAdminClient } from '@/lib/supabase/admin';

async function organizerOf(userId: string | null, actorId: string | null) {
  const admin = looseClient(getAdminClient());
  if (userId) {
    const { data } = await admin
      .from(DATABASE_TABLES.PROFILES)
      .select('username, name')
      .eq('id', userId)
      .maybeSingle();
    if (data) {
      return {
        name: (data.name as string | null) || (data.username as string | null),
        handle: (data.username as string | null) ?? null,
      };
    }
  }
  if (actorId) {
    const { data } = await admin
      .from(DATABASE_TABLES.ACTORS)
      .select('display_name, slug')
      .eq('id', actorId)
      .maybeSingle();
    if (data) {
      return {
        name: (data.display_name as string | null) ?? null,
        handle: (data.slug as string | null) ?? null,
      };
    }
  }
  return null;
}

export default async function EventOrganizedBy({
  eventId,
  userId,
  actorId,
}: {
  eventId: string;
  userId: string | null;
  actorId: string | null;
}) {
  const [organizer, managers] = await Promise.all([
    organizerOf(userId, actorId),
    listEventCoManagers(eventId),
  ]);
  if (!organizer?.name && managers.length === 0) {
    return null;
  }
  return (
    <p className="mb-0 text-sm text-fg-secondary">
      {organizer?.name && (
        <>
          Organized by{' '}
          {organizer.handle ? (
            <Link href={ROUTES.PROFILES.VIEW(organizer.handle)} className="font-medium underline">
              {organizer.name}
            </Link>
          ) : (
            <span className="font-medium">{organizer.name}</span>
          )}
        </>
      )}
      {managers.length > 0 && (
        <>
          {organizer?.name ? ' · ' : ''}co-managed by{' '}
          {managers.map((m, i) => (
            <span key={m.id}>
              {i > 0 && ', '}
              {m.pageHandle ? (
                <Link href={ROUTES.PROFILES.VIEW(m.pageHandle)} className="font-medium underline">
                  {m.name}
                </Link>
              ) : (
                <span className="font-medium">{m.name}</span>
              )}
            </span>
          ))}
        </>
      )}
    </p>
  );
}
