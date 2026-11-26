// @vitest-environment jsdom
/**
 * Found 2026-11-21: a signed-in organization page stayed blank ~4 s because its
 * members, wallets and two permission checks were fetched one after another
 * (~12 browser round trips), and one of the checks (canVote) was never used.
 */

import { renderHook, waitFor } from '@testing-library/react';
import type * as UseGroupDetailModule from '@/components/groups/useGroupDetail';

const auth = vi.hoisted(() => ({ user: { id: 'member-1' } as null | { id: string } }));
const started = vi.hoisted(() => [] as string[]);
const gate = vi.hoisted(() => {
  let open!: () => void;
  const opened = new Promise<void>(r => (open = r));
  return { opened, open: () => open() };
});
const service = vi.hoisted(() => ({
  getGroup: vi.fn(),
  getGroupMembers: vi.fn(async () => {
    started.push('members');
    await gate.opened;
    return { success: true, members: [] };
  }),
  getGroupWallets: vi.fn(async () => {
    started.push('wallets');
    await gate.opened;
    return { success: true, wallets: [] };
  }),
}));
const permission = vi.hoisted(() =>
  vi.fn(async (_g: string, _u: string, key: string) => {
    started.push(`permission:${key}`);
    await gate.opened;
    return true;
  })
);

vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: auth.user, hydrated: true }) }));
vi.mock('@/services/groups', () => ({ default: service }));
vi.mock('@/services/groups/utils/helpers', () => ({ getUserRole: vi.fn(async () => 'member') }));
vi.mock('@/services/groups/permissions', () => ({ checkGroupPermission: permission }));
vi.mock('sonner', () => ({ toast: { error: vi.fn() } }));

const group = {
  id: 'g1',
  slug: 'bitbaum',
  name: 'bitbaum',
  label: 'company',
  is_public: true,
  visibility: 'public',
  governance_preset: 'consensus',
  created_by: 'founder',
};

it('asks for members, wallets and the proposal permission at the same time', async () => {
  service.getGroup.mockResolvedValue({ success: true, group });
  const { useGroupDetail } = await vi.importActual<typeof UseGroupDetailModule>(
    '@/components/groups/useGroupDetail'
  );
  const { result } = renderHook(() => useGroupDetail('bitbaum'));

  // Nothing has answered yet, and all three are already on their way.
  await waitFor(() =>
    expect([...started].sort()).toEqual(['members', 'permission:canCreateProposals', 'wallets'])
  );
  expect(result.current.loading).toBe(true);

  gate.open();
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(result.current.canCreateProposal).toBe(true);
  // canVote was asked for and thrown away; it is not asked for at all now.
  expect(permission.mock.calls.map(c => c[2])).toEqual(['canCreateProposals']);
});
