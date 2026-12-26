'use client';

import { useCallback, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Textarea } from '@/components/ui/Textarea';
import { SumField } from '@/components/together/SumField';
import { API_ROUTES } from '@/config/api-routes';
import { ROUTES } from '@/config/routes';
import { useDisplayCurrency } from '@/hooks/useDisplayCurrency';
import { useStep } from '@/hooks/useStep';

export function PromiseMatching() {
  const router = useRouter();
  const { displayCurrency } = useDisplayCurrency();
  const stay = useCallback(() => {}, []);
  const { send, busy } = useStep(stay);
  const [amount, setAmount] = useState('');
  const [day, setDay] = useState('');
  const [links, setLinks] = useState('');
  const projects = links.split(/\s+/).filter(Boolean);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Promise a sum</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-fg-secondary">
          Ten people who give 10 count for more than one who gives 100. A project needs at least two
          people to get a part. We never hold your money: at the end you see each project’s part and
          pay it yourself. Everybody can see whether you did.
        </p>
        <SumField label="You add" currency={displayCurrency} value={amount} onChange={setAmount} />
        <Input
          type="date"
          label="Last day to give"
          value={day}
          onChange={e => setDay(e.target.value)}
        />
        <Textarea
          label="The projects"
          description="Paste the links to their pages, one per line. At least two, and not your own."
          rows={4}
          value={links}
          onChange={e => setLinks(e.target.value)}
        />
        <Button
          className="min-h-11"
          isLoading={busy}
          disabled={busy || !(Number(amount) > 0) || !day || projects.length < 2}
          onClick={async () => {
            const made = await send<{ id: string }>(API_ROUTES.MATCHING.BASE, {
              amount: Number(amount),
              currency: displayCurrency,
              // The whole day counts, where the person is.
              closes_at: new Date(`${day}T23:59:59`).toISOString(),
              projects,
            });
            if (made) {
              router.push(ROUTES.MATCHING_POT(made.id));
            }
          }}
        >
          Promise it
        </Button>
      </CardContent>
    </Card>
  );
}
