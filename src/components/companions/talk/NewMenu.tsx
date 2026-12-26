'use client';

/** The list's one "+": New bot · New message · New group of bots. */

import { useState } from 'react';
import { Plus } from 'lucide-react';
import { COMPANION_COPY } from '@/config/companions';

export function NewMenu({
  onNewCompanion,
  onNewRoom,
  onNewPeople,
}: {
  onNewCompanion: () => void;
  onNewRoom: () => void;
  /** Write to a person, or start a group with people in it. */
  onNewPeople?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const copy = COMPANION_COPY.talk;
  const item = 'block w-full px-4 py-3 text-left text-base text-fg-primary hover:bg-surface-hover';
  return (
    <div className="relative">
      <button
        type="button"
        aria-label={copy.newAny}
        title={copy.newAny}
        aria-expanded={open}
        onClick={() => setOpen(v => !v)}
        className="flex h-11 w-11 items-center justify-center rounded-full bg-surface-raised text-fg-primary hover:bg-surface-hover"
      >
        <Plus className="h-5 w-5" />
      </button>
      {open && (
        <div
          role="menu"
          className="absolute left-0 top-12 z-20 w-56 overflow-hidden rounded-2xl border border-subtle bg-surface-base shadow-lg lg:left-auto lg:right-0"
        >
          <button
            type="button"
            role="menuitem"
            className={item}
            onClick={() => {
              setOpen(false);
              onNewCompanion();
            }}
          >
            {copy.newCompanion}
          </button>
          {onNewPeople && (
            <button
              type="button"
              role="menuitem"
              className={item}
              onClick={() => {
                setOpen(false);
                onNewPeople();
              }}
            >
              {copy.people.newMessage}
            </button>
          )}
          <button
            type="button"
            role="menuitem"
            className={item}
            onClick={() => {
              setOpen(false);
              onNewRoom();
            }}
          >
            {copy.newGroup}
          </button>
        </div>
      )}
    </div>
  );
}
