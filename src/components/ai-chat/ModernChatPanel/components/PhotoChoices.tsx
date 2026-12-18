import { useState } from 'react';

export function PhotoChoices({
  choices,
  send,
  focus,
}: {
  choices: string[];
  send: (text: string) => Promise<boolean>;
  focus: () => void;
}) {
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function submit() {
    setBusy(true);
    try {
      setFailed(!(await send(selected.join('\n'))));
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <fieldset disabled={busy} className="mt-3 min-w-0 text-sm">
      <legend className="font-medium text-fg-primary">Choose one or more</legend>
      <div className="mt-2 grid grid-cols-2 gap-2">
        {choices.map(choice => {
          const checked = selected.includes(choice);
          return (
            <button
              type="button"
              key={choice}
              aria-pressed={checked}
              className="min-h-11 min-w-0 break-words rounded-xl border border-subtle px-3 text-left text-fg-primary aria-pressed:border-current aria-pressed:font-semibold"
              onClick={() =>
                setSelected(items =>
                  checked ? items.filter(item => item !== choice) : [...items, choice]
                )
              }
            >
              {checked && <span aria-hidden="true">✓ </span>}
              {choice}
            </button>
          );
        })}
      </div>
      <div className="mt-2 grid grid-cols-2 items-center gap-2">
        <button
          type="button"
          disabled={!selected.length}
          onClick={submit}
          className="min-h-11 rounded-xl bg-fg-primary px-4 font-medium text-fg-inverted disabled:opacity-50"
        >
          Continue{selected.length > 0 && ' (' + selected.length + ')'}
        </button>
        <button type="button" className="min-h-11 px-2 text-fg-secondary underline" onClick={focus}>
          Or type or dictate your own idea
        </button>
      </div>
      {failed && <p role="alert">Couldn’t send. Check your message and try again.</p>}
    </fieldset>
  );
}
