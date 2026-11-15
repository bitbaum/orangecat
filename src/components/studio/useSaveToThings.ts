'use client';
import { useState } from 'react';
import { API_ROUTES } from '@/config/api-routes';
import { studioWorkToDocument, type StudioWork } from '@/domain/creative/works';

/**
 * Save a work into My things as a document: on every device, readable by the
 * Cat, and shareable from there. The Studio keeps working for visitors; only
 * saving asks you to sign in.
 */
export function useSaveToThings(work: StudioWork, onSaved: (documentId: string) => void) {
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [needsSignIn, setNeedsSignIn] = useState(false);

  async function save() {
    if (saving || work.documentId) {
      return;
    }
    setSaving(true);
    setSaveError('');
    setNeedsSignIn(false);
    try {
      const response = await fetch(API_ROUTES.DOCUMENTS.BASE, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(studioWorkToDocument(work)),
      });
      if (response.status === 401) {
        setNeedsSignIn(true);
        return;
      }
      const result = await response.json().catch(() => null);
      const id = result?.data?.id;
      if (!response.ok || !result?.success || typeof id !== 'string') {
        throw new Error(result?.error?.message || 'Could not save this work. Try again.');
      }
      onSaved(id);
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : 'Could not save this work. Try again.');
    } finally {
      setSaving(false);
    }
  }

  return { save, saving, saveError, needsSignIn };
}
