'use client';

/**
 * Propose a barter: who with, what each side gives and when. Nothing is
 * binding until the other person agrees; then each delivery is tracked.
 */

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import Textarea from '@/components/ui/Textarea';
import { PeoplePicker } from '@/components/money/PeoplePicker';
import { PayerStatus, isRequestablePayer } from '@/components/requests/PayerStatus';
import { useRecipientCheck } from '@/components/send/useRecipientCheck';
import { BarterFrame } from '@/components/barter/BarterFrame';
import { BarterSideFields } from '@/components/barter/BarterSideFields';
import { useRequireAuth } from '@/hooks/useAuth';
import { usePeopleFinder } from '@/hooks/usePeopleFinder';
import { proposeBarter } from '@/services/barter/barter-client';
import {
  BARTER_COPY,
  BARTER_NOTE_MAX_LENGTH,
  BARTER_TITLE_MAX_LENGTH,
  createBarterSchema,
  type BarterSide,
} from '@/config/barter';
import { ROUTES } from '@/config/routes';
import { haptic } from '@/lib/haptics';

const today = () => new Date().toISOString().slice(0, 10);
const blankSide = (every: BarterSide['every'], times: number): BarterSide => ({
  gives: '',
  every,
  times,
  starts_on: today(),
});

export function BarterForm() {
  const router = useRouter();
  const { user } = useRequireAuth();
  const [partner, setPartner] = useState('');
  const [picked, setPicked] = useState(false);
  const check = useRecipientCheck(partner);
  const { people } = usePeopleFinder(partner, !!user?.id && !picked && !partner.includes('@'));
  const [title, setTitle] = useState('');
  const [mine, setMine] = useState<BarterSide>(blankSide('once', 1));
  const [theirs, setTheirs] = useState<BarterSide>(blankSide('month', 12));
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // A person who exists is enough: a barter needs no wallet on either side.
  const found = isRequestablePayer(check);
  const input = {
    with_username: partner.trim().replace(/^@/, ''),
    title,
    a: mine,
    b: theirs,
    ...(note.trim() ? { note } : {}),
  };
  const valid = found && createBarterSchema.safeParse(input).success;

  const submit = async () => {
    setSubmitting(true);
    setError(null);
    try {
      const id = await proposeBarter(input);
      router.push(ROUTES.BARTER_DETAIL(id));
    } catch (e) {
      haptic('error');
      setError(e instanceof Error ? e.message : 'Could not send that proposal.');
      setSubmitting(false);
    }
  };

  return (
    <BarterFrame title={BARTER_COPY.newTitle} subtitle={BARTER_COPY.subtitle}>
      <div className="space-y-4">
        <Input
          label={BARTER_COPY.form.with}
          value={partner}
          onChange={e => {
            setPartner(e.target.value);
            setPicked(false);
          }}
          placeholder={BARTER_COPY.form.withPlaceholder}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          className="min-h-11"
        />
        {!picked && (
          <PeoplePicker
            people={people}
            onPick={handle => {
              setPartner(handle);
              setPicked(true);
            }}
          />
        )}
        {(picked || people.length === 0) && <PayerStatus check={check} handle={partner} />}

        <Textarea
          multiline={false}
          label={BARTER_COPY.form.title}
          value={title}
          onValueChange={setTitle}
          placeholder={BARTER_COPY.form.titlePlaceholder}
          maxLength={BARTER_TITLE_MAX_LENGTH}
        />
        <BarterSideFields
          legend={BARTER_COPY.form.youGive}
          placeholder={BARTER_COPY.form.givesPlaceholderYou}
          value={mine}
          onChange={setMine}
        />
        <BarterSideFields
          legend={BARTER_COPY.form.theyGive}
          placeholder={BARTER_COPY.form.givesPlaceholderThem}
          value={theirs}
          onChange={setTheirs}
        />
        <Textarea
          label={BARTER_COPY.form.note}
          value={note}
          onValueChange={setNote}
          rows={3}
          maxLength={BARTER_NOTE_MAX_LENGTH}
        />
        {error && <p className="text-sm text-status-negative">{error}</p>}
        <Button
          variant="primary"
          className="w-full"
          onClick={submit}
          disabled={!valid || submitting}
          isLoading={submitting}
        >
          {submitting ? BARTER_COPY.form.sending : BARTER_COPY.form.submit}
        </Button>
      </div>
    </BarterFrame>
  );
}
