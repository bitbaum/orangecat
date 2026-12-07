// @vitest-environment jsdom
/**
 * A project page on a phone (journey review 2026-12-07, V2): empty "Recent
 * Activity" and "Project Updates" cards sat between About and paying. A
 * visitor sees them only when they hold something; the owner gets one line.
 */
import { render, screen, waitFor } from '@testing-library/react';

const getProjectFeed = vi.fn();
vi.mock('@/services/timeline', () => ({
  timelineService: { getProjectFeed: (...args: unknown[]) => getProjectFeed(...args) },
}));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: null }) }));
vi.mock('@/components/timeline/TimelineView', () => ({
  default: () => <div data-testid="timeline-view" />,
}));
vi.mock('@/components/timeline/TimelineComposer', () => ({ default: () => null }));
vi.mock('@/hooks/useDisplayCurrency', () => ({
  useDisplayCurrency: () => ({ formatAmountBtc: (n: number) => `${n} BTC` }),
}));

import ProjectTimeline from '@/components/project/ProjectTimeline';
import { ProjectUpdatesTimeline } from '@/components/project/ProjectUpdatesTimeline';

const fetchMock = global.fetch as ReturnType<typeof vi.fn>;

describe('empty project sections', () => {
  afterEach(() => {
    fetchMock.mockReset();
    getProjectFeed.mockReset();
  });

  it('no activity is no card', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ data: { updates: [] } }),
    });
    const { container } = render(<ProjectUpdatesTimeline projectId="p1" />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    await waitFor(() => expect(container.textContent).toBe(''));
    expect(screen.queryByText(/No recent activity/)).toBeNull();
  });

  it('activity shows', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({
          data: {
            updates: [
              { id: 'u', type: 'update', title: 'Shipped v1', created_at: '2026-12-01T00:00:00Z' },
            ],
          },
        }),
    });
    render(<ProjectUpdatesTimeline projectId="p1" />);
    expect(await screen.findByText('Shipped v1')).toBeTruthy();
  });

  it('an empty wall is hidden from a visitor', async () => {
    getProjectFeed.mockResolvedValue({ events: [] });
    const { container } = render(
      <ProjectTimeline projectId="p1" projectTitle="Solon" isOwner={false} />
    );
    await waitFor(() => expect(getProjectFeed).toHaveBeenCalled());
    expect(container.textContent).toBe('');
  });

  it('an empty wall is one line for the owner', async () => {
    getProjectFeed.mockResolvedValue({ events: [] });
    render(<ProjectTimeline projectId="p1" projectTitle="Solon" isOwner />);
    expect(await screen.findByRole('button', { name: 'Post the first update' })).toBeTruthy();
    expect(screen.queryByTestId('timeline-view')).toBeNull();
  });

  it('a wall with updates shows them', async () => {
    getProjectFeed.mockResolvedValue({ events: [{ id: 'e' }] });
    render(<ProjectTimeline projectId="p1" projectTitle="Solon" isOwner={false} />);
    expect(await screen.findByTestId('timeline-view')).toBeTruthy();
  });
});
