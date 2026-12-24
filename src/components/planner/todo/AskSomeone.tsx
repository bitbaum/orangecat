'use client';

/**
 * Ask one named person to do this to-do: picked from the people you know, or
 * found by name. It then shows on their list, with your name, to accept or not.
 */
import { useState } from 'react';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import { Textarea } from '@/components/ui/Textarea';
import { PeoplePicker } from '@/components/money/PeoplePicker';
import { API_ROUTES } from '@/config/api-routes';
import type { FoundPerson } from '@/domain/people/rankPeople';
import { usePeopleFinder } from '@/hooks/usePeopleFinder';
import { plannerCall } from '../planner-call';
import { TODO_COPY as C } from './copy';

export function AskSomeone({ todoId }: { todoId: string }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [person, setPerson] = useState<FoundPerson | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [asked, setAsked] = useState<string | null>(null);
  const { people } = usePeopleFinder(query, open && person === null);
  const nameOf = (p: FoundPerson) => p.name ?? `@${p.username}`;

  async function ask(who: FoundPerson) {
    setBusy(true);
    setError(null);
    const done = await plannerCall(API_ROUTES.TASKS.REQUEST(todoId), 'POST', {
      requested_user_id: who.id,
      message: message.trim() || null,
    });
    setBusy(false);
    if (!done.ok) {
      setError(done.error);
      return;
    }
    setAsked(nameOf(who));
    setOpen(false);
    setPerson(null);
    setQuery('');
    setMessage('');
  }

  return (
    <section aria-label={C.ask} className="flex flex-col gap-2">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(o => !o)}
        className="min-h-11 self-start rounded-full border border-default px-4 text-sm text-fg-primary hover:bg-surface-raised"
      >
        {C.ask}
      </button>
      {asked && !open && (
        <p role="status" className="mb-0 text-sm text-fg-secondary">
          {C.asked(asked)}
        </p>
      )}
      {open && !person && (
        <>
          <Input
            label={C.askWho}
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder={C.askPlaceholder}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
          />
          <PeoplePicker people={people} onPick={(_handle, found) => setPerson(found)} />
        </>
      )}
      {open && person && (
        <>
          <p className="mb-0 text-base text-fg-primary">{nameOf(person)}</p>
          <p className="mb-0 text-sm text-fg-secondary">{C.askWarn}</p>
          <Textarea
            label={C.askMessage}
            value={message}
            onValueChange={setMessage}
            rows={2}
            maxLength={500}
          />
          {error && (
            <p role="alert" className="mb-0 text-sm text-status-negative">
              {error}
            </p>
          )}
          <div className="grid grid-cols-2 gap-2">
            <Button type="button" variant="outline" onClick={() => setPerson(null)}>
              {C.askChange}
            </Button>
            <Button type="button" isLoading={busy} onClick={() => void ask(person)}>
              {C.askSend}
            </Button>
          </div>
        </>
      )}
    </section>
  );
}
