'use client';

import { useState } from 'react';
import Link from '@/components/ui/Link';
import { Button } from '@/components/ui/Button';
import { Card, CardContent } from '@/components/ui/Card';
import { Textarea } from '@/components/ui/Textarea';
import { ROUTES } from '@/config/routes';
import type { GiftStep, GiftView } from '@/config/gifts';
import type { ShownPerson } from '@/domain/profile/shownPeople';

interface GiftCardProps {
  gift: GiftView;
  busy: boolean;
  onStep: (step: GiftStep) => Promise<unknown>;
}

const Name = ({ person }: { person: ShownPerson }) =>
  person.username ? (
    <Link href={ROUTES.PROFILES.VIEW(person.username)} className="underline underline-offset-2">
      {person.name}
    </Link>
  ) : (
    <>{person.name}</>
  );

export function GiftCard({ gift, busy, onStep }: GiftCardProps) {
  return (
    <Card>
      <CardContent className="space-y-3 pt-6">
        <div>
          <p className="break-words font-medium text-fg-primary">{gift.what}</p>
          <p className="mb-0 text-sm text-fg-secondary">
            {gift.mine ? 'You' : <Name person={gift.giver} />}
            {gift.place && ` · ${gift.place}`}
          </p>
        </div>
        {gift.details && (
          <p className="whitespace-pre-wrap break-words text-sm text-fg-secondary">
            {gift.details}
          </p>
        )}
        {gift.mine ? (
          <Giving gift={gift} busy={busy} onStep={onStep} />
        ) : gift.givenTo ? (
          <Received gift={gift} busy={busy} onStep={onStep} />
        ) : (
          <Asking gift={gift} busy={busy} onStep={onStep} />
        )}
      </CardContent>
    </Card>
  );
}

/** The giver's own: who would like it, and choosing one of them. */
function Giving({ gift, busy, onStep }: GiftCardProps) {
  if (gift.given) {
    return (
      <div className="space-y-2 text-sm text-fg-secondary">
        <p className="mb-0">
          {gift.givenTo ? (
            <>
              Goes to <Name person={gift.givenTo} />.
            </>
          ) : (
            'Given.'
          )}
        </p>
        {gift.thanks && <blockquote className="text-fg-primary">“{gift.thanks}”</blockquote>}
        {gift.givenTo && !gift.thanks && <WriteTo person={gift.givenTo} />}
      </div>
    );
  }
  return (
    <div className="space-y-3">
      {gift.asks.length === 0 && (
        <p className="text-sm text-fg-secondary">Nobody has asked for it yet.</p>
      )}
      <ul className="divide-y divide-subtle">
        {gift.asks.map(person => (
          <li key={person.userId} className="space-y-2 py-3">
            <p className="mb-0 text-sm text-fg-primary">
              <Name person={person} /> would like it.
            </p>
            {person.note && <p className="break-words text-sm text-fg-secondary">{person.note}</p>}
            <Button
              className="min-h-11"
              variant="outline"
              disabled={busy}
              onClick={() => onStep({ do: 'give', user_id: person.userId })}
            >
              Give it to {person.name}
            </Button>
          </li>
        ))}
      </ul>
      <Button
        variant="ghost"
        className="min-h-11"
        disabled={busy}
        onClick={() => onStep({ do: 'close' })}
      >
        Take it off the list
      </Button>
    </div>
  );
}

function Asking({ gift, busy, onStep }: GiftCardProps) {
  const [writing, setWriting] = useState(false);
  const [note, setNote] = useState('');
  if (gift.asked) {
    return (
      <div className="flex flex-wrap items-center gap-3 text-sm text-fg-secondary">
        <span>You have asked for it. {gift.giver.name} chooses.</span>
        <Button
          variant="ghost"
          className="min-h-11"
          disabled={busy}
          onClick={() => onStep({ do: 'unask' })}
        >
          I no longer need it
        </Button>
      </div>
    );
  }
  if (!writing) {
    return (
      <Button variant="outline" className="min-h-11" onClick={() => setWriting(true)}>
        I would like it
      </Button>
    );
  }
  return (
    <div className="space-y-3">
      <Textarea
        label={`Anything you want to say to ${gift.giver.name}? (optional)`}
        rows={2}
        maxLength={300}
        value={note}
        onChange={e => setNote(e.target.value)}
      />
      <Button
        className="min-h-11"
        isLoading={busy}
        disabled={busy}
        onClick={() => onStep({ do: 'ask', note })}
      >
        Ask for it
      </Button>
    </div>
  );
}

/** Got it: write to each other, and room for a thank-you that nobody asks for. */
function Received({ gift, busy, onStep }: GiftCardProps) {
  const [words, setWords] = useState('');
  if (gift.thanks) {
    return <p className="text-sm text-fg-secondary">You said: “{gift.thanks}”</p>;
  }
  return (
    <div className="space-y-3">
      <WriteTo person={gift.giver} />
      <Textarea
        label="Say thank you, if you like"
        rows={2}
        maxLength={500}
        value={words}
        onChange={e => setWords(e.target.value)}
      />
      <Button
        variant="outline"
        className="min-h-11"
        disabled={busy || words.trim().length < 2}
        onClick={() => onStep({ do: 'thank', words })}
      >
        Send
      </Button>
    </div>
  );
}

const WriteTo = ({ person }: { person: ShownPerson }) => (
  <Button variant="outline" className="min-h-11" href={ROUTES.MESSAGES_TO(person.userId)}>
    Write to {person.name}
  </Button>
);
