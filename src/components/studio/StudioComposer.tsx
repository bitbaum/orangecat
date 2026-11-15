'use client';
import Button from '@/components/ui/Button';
import { DictationButton } from '@/components/ui/DictationButton';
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
      className="space-y-6 rounded-2xl border border-default bg-surface-base p-5 sm:p-6"
    >
      <label className="block font-medium">
        What does it feel like?
        <textarea
          className={STUDIO_INPUT_CLASS}
          rows={5}
          maxLength={2000}
          required
          minLength={3}
          value={feeling}
          onChange={e => setFeeling(e.target.value)}
          placeholder={EXAMPLE}
          disabled={busy}
        />
      </label>
      <DictationButton
        ariaLabel="Say what it feels like"
        disabled={busy}
        className="-mt-4"
        onTranscript={t => setFeeling(prev => (prev ? `${prev} ${t}` : t))}
      />
      <fieldset disabled={busy}>
        <legend className="font-medium">Give it a form</legend>
        <div className="mt-3 grid grid-cols-2 gap-2">
          {(Object.keys(CREATIVE_FORMS) as CreativeForm[]).map(key => (
            <label
              key={key}
              className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm ${form === key ? 'border-interactive bg-surface-raised text-fg-primary' : 'border-default text-fg-secondary'}`}
            >
              <input
                type="radio"
                name="creative-form"
                value={key}
                checked={form === key}
                onChange={() => setForm(key)}
              />
              {CREATIVE_FORMS[key].label}
            </label>
          ))}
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
        variant="outline"
        className="w-full"
        onClick={studio.audition}
        disabled={!ready || busy}
      >
        Listen to the morning sketch
      </Button>
    </form>
  );
}
