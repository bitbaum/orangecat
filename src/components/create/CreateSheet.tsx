'use client';

import type { RefObject } from 'react';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { CreateMenu } from '@/components/create/CreateMenu';
import { CREATE_PAGE } from '@/config/create-options';
import { ENTITY_REGISTRY, type EntityType } from '@/config/entity-registry';

interface CreateSheetProps {
  /** Whether the sheet is visible */
  isOpen: boolean;
  /** Callback when sheet should close */
  onClose: () => void;
  returnFocusRef?: RefObject<HTMLButtonElement | null>;
  /** The kind of thing on the current page; its create row is drawn first. */
  suggestedType?: EntityType;
}

/**
 * Making something, from anywhere: the phone's plus and the header's open this.
 * A sheet from the bottom on a phone, a dialog in the middle from `sm` up. The
 * header had a dropdown menu instead, and a menu cannot hold a field to type in.
 */
export function CreateSheet({ isOpen, onClose, returnFocusRef, suggestedType }: CreateSheetProps) {
  return (
    <Dialog
      open={isOpen}
      onOpenChange={open => {
        if (!open) {
          onClose();
        }
      }}
    >
      <DialogContent
        aria-describedby={undefined}
        className="oc-interface bottom-0 left-0 top-auto z-modal max-h-[85dvh] max-w-none translate-x-0 translate-y-0 gap-3 rounded-t-lg p-4 pb-8 sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:max-w-lg sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-lg"
        style={{ paddingBottom: 'max(2rem, env(safe-area-inset-bottom))' }}
        // The field on top would take the focus, and a phone would open its
        // keyboard over the list the person came to pick from.
        onOpenAutoFocus={event => {
          event.preventDefault();
          (event.currentTarget as HTMLElement | null)?.focus();
        }}
        onCloseAutoFocus={event => {
          if (returnFocusRef?.current) {
            event.preventDefault();
            returnFocusRef.current.focus();
          }
        }}
      >
        <DialogTitle className="flex min-h-11 items-center pr-12">{CREATE_PAGE.title}</DialogTitle>
        {/* The dialog is a grid, and a grid column grows to its widest row: the
            calendar's fifteen start times in one line pushed the field and the
            Add button off a phone. */}
        <div className="min-w-0">
          <CreateMenu
            onDone={onClose}
            suggestedHref={suggestedType ? ENTITY_REGISTRY[suggestedType].createPath : undefined}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default CreateSheet;
