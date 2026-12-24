'use client';

import { useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import { cn } from '@/lib/utils';
import { HeaderIconButton } from '@/components/layout/HeaderIconButton';
import { CreateSheet } from '@/components/create/CreateSheet';

/** The header's plus: the same sheet as the phone's, from `sm` up. */
export function HeaderCreateButton() {
  const [isOpen, setIsOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);

  return (
    <>
      <HeaderIconButton
        ref={triggerRef}
        icon={Plus}
        label="Create new"
        variant="inverse"
        active={isOpen}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        onClick={() => setIsOpen(true)}
        iconClassName={cn('transition-transform duration-200', isOpen && 'rotate-45')}
      />
      <CreateSheet isOpen={isOpen} onClose={() => setIsOpen(false)} returnFocusRef={triggerRef} />
    </>
  );
}
