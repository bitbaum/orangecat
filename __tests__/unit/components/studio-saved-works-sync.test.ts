// @vitest-environment jsdom
/**
 * A work saved to My things on the phone shows in the Studio on the laptop:
 * signed in, the Studio reads the person's Studio documents and adds them to
 * the device's list. Signed out it asks nothing; removing a saved work there
 * hides it on this device and leaves the document alone.
 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { studioWorkToDocument, newStudioWork } from '@/domain/creative/works';

let currentUser: { id: string } | null = null;
vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({ user: currentUser, hydrated: true }),
}));

import { useCreativeStudio } from '@/components/studio/useCreativeStudio';

const savedOnPhone = () => {
  const work = newStudioWork(
    {
      feeling: 'Rain on hot asphalt',
      style: '',
      form: 'poem',
      draft: { title: 'Rain on Hot Asphalt', text: 'The scent of rain\nhis hand lets go' },
      source: 'AI-assisted draft',
    },
    new Date('2026-11-15T10:00:00Z')
  );
  const doc = studioWorkToDocument(work);
  return { id: 'doc-phone', ...doc, created_at: '2026-11-15T10:00:00Z' };
};

const documentsApi = vi.fn();

beforeEach(() => {
  window.localStorage.clear();
  currentUser = null;
  documentsApi.mockReset();
  documentsApi.mockResolvedValue({
    ok: true,
    json: async () => ({
      success: true,
      data: [
        savedOnPhone(),
        {
          id: 'other',
          title: 'Budget',
          content: 'x',
          tags: [],
          created_at: '2026-11-14T10:00:00Z',
        },
      ],
    }),
  });
  vi.stubGlobal('fetch', documentsApi);
});

afterEach(() => vi.unstubAllGlobals());

describe('the Studio on another device', () => {
  it('shows the works saved to My things, and only those', async () => {
    currentUser = { id: 'u1' };
    const { result } = renderHook(() => useCreativeStudio());
    await waitFor(() => expect(result.current.works).toHaveLength(1));
    expect(String(documentsApi.mock.calls[0][0])).toContain('/api/documents');
    expect(result.current.current?.draft.title).toBe('Rain on Hot Asphalt');
    expect(result.current.current?.documentId).toBe('doc-phone');
  });

  it('asks nothing when signed out', async () => {
    const { result } = renderHook(() => useCreativeStudio());
    await act(async () => {});
    expect(documentsApi).not.toHaveBeenCalled();
    expect(result.current.works).toEqual([]);
  });

  it('keeps a removed saved work out of the list on this device', async () => {
    currentUser = { id: 'u1' };
    const first = renderHook(() => useCreativeStudio());
    await waitFor(() => expect(first.result.current.works).toHaveLength(1));
    act(() => first.result.current.removeWork(first.result.current.works[0].id));
    expect(first.result.current.works).toEqual([]);
    first.unmount();

    const again = renderHook(() => useCreativeStudio());
    await waitFor(() => expect(documentsApi).toHaveBeenCalledTimes(2));
    await act(async () => {});
    expect(again.result.current.works).toEqual([]);
  });
});
