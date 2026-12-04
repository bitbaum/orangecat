// @vitest-environment jsdom
/** A co-manager gets the manage bar (Edit) but never Delete: that is the organizer's. */
import { render, screen, cleanup } from '@testing-library/react';
import { PublicEntityOwnerBar } from '@/components/public/PublicEntityOwnerBar';

vi.mock('@/components/entity/DeleteEntityButton', () => ({
  DeleteEntityButton: () => <button type="button">Delete</button>,
}));

afterEach(cleanup);

const props = {
  isOwnerPreview: true,
  entityName: 'Event',
  entityStatus: 'draft',
  editHref: '/dashboard/events/create?edit=ev1',
  fundingLink: null,
  entityType: 'event' as const,
  entityId: 'ev1',
  entityTitle: 'JD night',
};

it('shows Delete to the organizer', () => {
  render(<PublicEntityOwnerBar {...props} />);
  expect(screen.getByRole('button', { name: 'Delete' })).toBeTruthy();
});

it('hides Delete from a co-manager, keeps Edit', () => {
  render(<PublicEntityOwnerBar {...props} canDelete={false} />);
  expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull();
  expect(screen.getByText('Edit')).toBeTruthy();
});
