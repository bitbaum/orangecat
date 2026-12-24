'use client';

import { useEffect, useRef, useState } from 'react';
import Button from '@/components/ui/Button';

/** A web address as a link needs it, or null when it is not one. */
export function linkAddress(typed: string): string | null {
  const address = typed.trim();
  if (/^(https?:\/\/\S+|\/(?!\/)\S*)$/i.test(address)) {
    return address;
  }
  // "orangecat.ch/articles" is how people write an address.
  return /^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(address) ? `https://${address}` : null;
}

/** Asks where the selected words should lead, inside the editor. */
export default function LinkBar({
  current,
  onUse,
  onRemove,
  onClose,
}: {
  /** The address of the link the caret is in, if it is in one. */
  current: string;
  onUse: (address: string) => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  const [typed, setTyped] = useState(current);
  const [wrong, setWrong] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    input.current?.focus();
  }, []);

  function use() {
    const address = linkAddress(typed);
    if (address) {
      onUse(address);
    } else {
      setWrong(true);
    }
  }

  return (
    <div className="space-y-2 border-b border-subtle bg-surface-raised/40 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={input}
          type="text"
          inputMode="url"
          value={typed}
          onChange={e => {
            setTyped(e.target.value);
            setWrong(false);
          }}
          onKeyDown={e => {
            if (e.key === 'Enter') {
              e.preventDefault();
              use();
            } else if (e.key === 'Escape') {
              e.preventDefault();
              onClose();
            }
          }}
          aria-label="Link address"
          aria-invalid={wrong}
          placeholder="Paste or type a web address"
          className="min-h-11 min-w-0 flex-1 basis-48 rounded-md border border-default bg-surface-page px-3 text-sm text-fg-primary placeholder:text-fg-tertiary focus:border-fg-primary focus:outline-none"
        />
        <Button type="button" variant="outline" onClick={use}>
          Add link
        </Button>
        {current && (
          <Button type="button" variant="ghost" onClick={onRemove}>
            Remove link
          </Button>
        )}
        <Button type="button" variant="ghost" onClick={onClose}>
          Cancel
        </Button>
      </div>
      {wrong && (
        <p role="alert" className="mb-0 text-sm text-status-negative">
          That is not a web address. It looks like https://example.org.
        </p>
      )}
    </div>
  );
}
