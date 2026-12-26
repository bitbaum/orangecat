'use client';

import { useCallback, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { API_ROUTES } from '@/config/api-routes';
import type { DealProblemStep, DealProblemView } from '@/config/deal-problems';
import { useDisplayDate } from '@/hooks/useDisplayDate';
import { useStep } from '@/hooks/useStep';
import { WordsForm } from './WordsForm';

/** Where it stands and who has to act, in one sentence. */
export function whatNow(view: DealProblemView): string {
  const { me, helper } = view;
  if (view.sortedAt) {
    return 'This is sorted.';
  }
  if (view.decision) {
    return me === 'helper'
      ? 'You have decided. Thank you.'
      : `${helper?.name ?? 'The person you chose'} has decided. It is now for the two of you to do it.`;
  }
  if (me === 'helper') {
    return helper?.accepted
      ? 'Read both sides, then say what should happen.'
      : `${view.people.customer.name} and ${view.people.provider.name} disagree about this deal, and both want you to decide. If you say yes, you can read what each of them wrote.`;
  }
  if (!helper) {
    return 'Talk to each other first. If that does not help, suggest somebody you both trust to decide.';
  }
  if (helper.accepted) {
    return `${helper.name} is reading what you both wrote and will decide.`;
  }
  if (helper.agreed) {
    return `You both want ${helper.name} to decide. We have asked, and are waiting for a yes.`;
  }
  const them = view.people[me === 'customer' ? 'provider' : 'customer'].name;
  return helper.namedBy === me
    ? `You suggested ${helper.name}. We are waiting for ${them} to agree.`
    : `${them} suggests that ${helper.name} decides. Is that fine with you?`;
}

function Story({ title, text, empty }: { title: string; text: string | null; empty: string }) {
  return (
    <section className="space-y-1">
      <h2 className="mb-2 text-base font-medium text-fg-primary">{title}</h2>
      <p className="whitespace-pre-wrap break-words text-sm text-fg-secondary">{text ?? empty}</p>
    </section>
  );
}

export function DealProblem({ view }: { view: DealProblemView }) {
  const router = useRouter();
  const { formatDate } = useDisplayDate();
  const refresh = useCallback(() => router.refresh(), [router]);
  const { send, busy } = useStep(refresh);
  const [username, setUsername] = useState('');
  const step = (body: DealProblemStep) => send(API_ROUTES.DEALS.PROBLEM_BY_ID(view.id), body);
  const can = (what: DealProblemStep['do']) => view.can.includes(what);
  const { me, helper } = view;
  const mayRead = me !== 'helper' || !!helper?.accepted;
  const sides = [
    view.openedBy,
    view.openedBy === 'customer' ? ('provider' as const) : ('customer' as const),
  ];
  const yesNo = (what: 'agree' | 'accept', yes: string, no: string) => (
    <div className="flex flex-wrap gap-2">
      <Button className="min-h-11" onClick={() => step({ do: what, yes: true })} disabled={busy}>
        {yes}
      </Button>
      <Button
        variant="outline"
        className="min-h-11"
        onClick={() => step({ do: what, yes: false })}
        disabled={busy}
      >
        {no}
      </Button>
    </div>
  );

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">What happens next</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-fg-primary">{whatNow(view)}</p>
          {can('agree') && helper && yesNo('agree', `Yes, ${helper.name}`, 'Somebody else')}
          {can('accept') && yesNo('accept', 'Yes, I will decide', 'No, I cannot')}
          {can('name') && (
            <form
              className="space-y-3"
              onSubmit={async e => {
                e.preventDefault();
                await step({ do: 'name', username });
                setUsername('');
              }}
            >
              <Input
                label="Who could decide?"
                description="Their username. They are only asked once you both agree."
                placeholder="@username"
                autoCapitalize="none"
                autoComplete="off"
                value={username}
                onChange={e => setUsername(e.target.value)}
              />
              <Button type="submit" className="min-h-11" disabled={busy || !username.trim()}>
                Suggest this person
              </Button>
            </form>
          )}
          {can('decide') && (
            <WordsForm
              label="What should happen?"
              description="Both of them read this. It cannot be changed afterwards."
              action="Send my decision"
              busy={busy}
              onSend={decision => step({ do: 'decide', decision })}
            />
          )}
          {can('sorted') && (
            <Button
              variant="outline"
              className="min-h-11"
              onClick={() => step({ do: 'sorted' })}
              disabled={busy}
            >
              It is sorted
            </Button>
          )}
        </CardContent>
      </Card>

      {view.decision && (
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">
              {me === 'helper' ? 'You decided' : `${helper?.name ?? 'They'} decided`},{' '}
              {formatDate(view.decision.at)}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="whitespace-pre-wrap break-words text-fg-primary">{view.decision.text}</p>
          </CardContent>
        </Card>
      )}

      {mayRead && (
        <Card>
          <CardContent className="space-y-6 pt-6">
            {sides.map(side =>
              side === me && can('answer') ? (
                <WordsForm
                  key={side}
                  label="How do you see it?"
                  description="The other side reads this, and so does whoever decides."
                  action="Send my side"
                  busy={busy}
                  onSend={story => step({ do: 'answer', story })}
                />
              ) : (
                <Story
                  key={side}
                  title={side === me ? 'What you wrote' : `What ${view.people[side].name} wrote`}
                  text={view.stories[side]}
                  empty="Nothing yet."
                />
              )
            )}
          </CardContent>
        </Card>
      )}

      <p className="text-sm text-fg-tertiary">
        Nobody else can read this. We cannot take money back or give it back: whatever is decided is
        for the two people in the deal to do.
      </p>
    </div>
  );
}
