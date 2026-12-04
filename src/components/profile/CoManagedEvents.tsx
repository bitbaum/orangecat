/**
 * The events this person co-manages, on their profile (F7). Public events only.
 */
import Link from '@/components/ui/Link';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { ROUTES } from '@/config/routes';
import { listCoManagedEvents } from '@/domain/events/co-managers';

export default async function CoManagedEvents({ actorId }: { actorId: string }) {
  const events = await listCoManagedEvents(actorId);
  if (events.length === 0) {
    return null;
  }
  return (
    <Card className="mx-auto mt-6 max-w-4xl">
      <CardHeader>
        <CardTitle className="text-lg">Co-manages</CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="space-y-2">
          {events.map(e => (
            <li key={e.id}>
              <Link href={ROUTES.EVENTS.VIEW(e.id)} className="font-medium underline">
                {e.title}
              </Link>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
