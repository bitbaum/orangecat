'use client';

import { useCallback, useEffect, useState } from 'react';
import { listAccountDrafts, type AccountDraft } from '@/services/articles/drafts';
import { deleteArticle } from '@/services/articles/update';

export interface AccountDrafts {
  drafts: AccountDraft[];
  /** The list could not be read, which is not the same as having no drafts. */
  failed: boolean;
  refresh: () => void;
  remove: (id: string) => Promise<boolean>;
}

/** The drafts on the writer's account, wherever they were written. */
export function useAccountDrafts(ownerId: string): AccountDrafts {
  const [list, setList] = useState<{ drafts: AccountDraft[]; failed: boolean }>({
    drafts: [],
    failed: false,
  });
  const refresh = useCallback(() => {
    listAccountDrafts(ownerId)
      .catch(() => null)
      .then(drafts =>
        setList(now => (drafts ? { drafts, failed: false } : { ...now, failed: true }))
      );
  }, [ownerId]);
  useEffect(refresh, [refresh]);

  const remove = async (id: string) => {
    const result = await deleteArticle(id);
    if (result.success) {
      setList(now => ({ ...now, drafts: now.drafts.filter(draft => draft.id !== id) }));
    }
    return result.success;
  };
  return { ...list, refresh, remove };
}
