/**
 * The organizer's "Co-managers" card on the event page. Everyone else sees no
 * card: they read "Organized by … · co-managed by …" instead (EventOrganizedBy).
 */
import { listEventCoManagers } from '@/domain/events/co-managers';
import EventCoManagersEditor from './EventCoManagersEditor';

export default async function EventCoManagersCard({
  eventId,
  isOrganizer,
}: {
  eventId: string;
  isOrganizer: boolean;
}) {
  if (!isOrganizer) {
    return null;
  }
  const managers = await listEventCoManagers(eventId);
  return <EventCoManagersEditor eventId={eventId} initialManagers={managers} />;
}
