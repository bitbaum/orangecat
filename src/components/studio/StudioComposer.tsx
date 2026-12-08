'use client';
import Button from '@/components/ui/Button';
import { Textarea } from '@/components/ui/Textarea';
import { CREATIVE_FORMS, type CreativeForm } from '@/domain/creative/brief';
import { EXAMPLE } from './morningSketch';
import type { CreativeStudioState } from './useCreativeStudio';

export const STUDIO_INPUT_CLASS =
  'mt-2 w-full rounded-lg border border-default bg-surface-base p-3 text-base text-fg-primary';

/** The brief: a feeling, a form, a style. */
export function StudioComposer({ studio }: { studio: CreativeStudioState }) {
  const { ready, busy, feeling, setFeeling, form, setForm, style, setStyle } = studio;
  return (
    <form
      onSubmit={e => {
        e.preventDefault();
        void studio.create();
      }}
      className="space-y-6 rounded-lg border border-default bg-surface-base p-5 sm:p-6"
    >
      <Textarea
        label="What does it feel like?"
        rows={5}
        maxLength={2000}
        required
        minLength={3}
        value={feeling}
        onValueChange={setFeeling}
        placeholder={EXAMPLE}
        disabled={busy}
      />
      <fieldset disabled={busy}>
        <legend className="font-medium">Give it a form</legend>
        <div className="mt-3 grid grid-cols-2 gap-2">
          {(Object.keys(CREATIVE_FORMS) as CreativeForm[]).map(key => {
            const active = form === key;
            return (
              <label
                key={key}
                className={`flex min-h-11 cursor-pointer items-center justify-between gap-2 rounded-lg border px-3 text-sm transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-fg-primary ${
                  active
                    ? 'border-fg-primary bg-surface-overlay font-medium text-fg-primary'
                    : 'border-default text-fg-secondary hover:bg-surface-overlay/50 hover:text-fg-primary'
                }`}
              >
                <input
                  type="radio"
                  name="creative-form"
                  value={key}
                  checked={active}
                  onChange={() => setForm(key)}
                  className="sr-only"
                />
                <span>{CREATIVE_FORMS[key].label}</span>
                {active && (
                  <span
                    className="h-2 w-2 shrink-0 rounded-full bg-fg-primary"
                    aria-hidden="true"
                  />
                )}
              </label>
            );
          })}
        </div>
        <p className="mt-3 mb-0 text-sm text-fg-secondary">{CREATIVE_FORMS[form].detail}.</p>
      </fieldset>
      <label className="block font-medium">
        Style or genre <span className="font-normal text-fg-tertiary">(optional)</span>
        <input
          className={STUDIO_INPUT_CLASS}
          maxLength={160}
          value={style}
          onChange={e => setStyle(e.target.value)}
          placeholder="Dream pop, spare piano, magical realism…"
          disabled={busy}
        />
      </label>
      <Button
        type="submit"
        className="w-full"
        disabled={!ready || busy || feeling.trim().length < 3}
        isLoading={busy}
      >
        {busy ? 'Creating…' : `Create ${CREATIVE_FORMS[form].label.toLowerCase()}`}
      </Button>
      <p className="mb-0 text-sm text-fg-tertiary">
        No account needed. Your brief is sent when you create. Your works stay on this device until
        you delete them. Nothing is posted anywhere.
      </p>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="w-full text-fg-secondary hover:text-fg-primary"
        onClick={studio.audition}
        disabled={!ready || busy}
      >
        Listen to the morning sketch
      </Button>
    </form>
  );
}
