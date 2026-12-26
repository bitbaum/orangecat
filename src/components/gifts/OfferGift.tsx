'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Card, CardContent } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Textarea } from '@/components/ui/Textarea';
import { API_ROUTES } from '@/config/api-routes';
import { useStep } from '@/hooks/useStep';

const EMPTY = { what: '', details: '', place: '' };

export function OfferGift({ onOffered }: { onOffered: () => void }) {
  const { send, busy } = useStep(onOffered);
  const [open, setOpen] = useState(false);
  const [gift, setGift] = useState(EMPTY);
  const set = (field: keyof typeof EMPTY) => (e: { target: { value: string } }) =>
    setGift({ ...gift, [field]: e.target.value });

  if (!open) {
    return (
      <Button className="min-h-11" onClick={() => setOpen(true)}>
        Give something away
      </Button>
    );
  }
  return (
    <Card>
      <CardContent className="space-y-4 pt-6">
        <Input
          label="What do you give?"
          placeholder="A child’s bike, or an hour of help"
          maxLength={120}
          value={gift.what}
          onChange={set('what')}
        />
        <Textarea
          label="Anything to know? (optional)"
          rows={3}
          maxLength={1000}
          value={gift.details}
          onChange={set('details')}
        />
        <Input
          label="Where? (optional)"
          description="A town or a part of it. Everybody signed in can read this, so not your address."
          maxLength={80}
          value={gift.place}
          onChange={set('place')}
        />
        <div className="flex flex-wrap gap-2">
          <Button
            className="min-h-11"
            isLoading={busy}
            disabled={busy || gift.what.trim().length < 2}
            onClick={async () => {
              if (await send(API_ROUTES.GIFTS.BASE, gift)) {
                setGift(EMPTY);
                setOpen(false);
              }
            }}
          >
            Offer it
          </Button>
          <Button
            variant="ghost"
            className="min-h-11"
            onClick={() => setOpen(false)}
            disabled={busy}
          >
            Not now
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
