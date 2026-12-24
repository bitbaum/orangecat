// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HeaderCreateButton } from '@/components/dashboard/HeaderCreateButton';

vi.mock('@/components/map/TheDoor', () => ({ TheDoor: () => null }));

describe('the header plus', () => {
  it('opens the same sheet as the phone, closes on Escape, and restores trigger focus', async () => {
    const user = userEvent.setup();
    const { container } = render(<HeaderCreateButton />);
    const trigger = screen.getByRole('button', { name: 'Create new' });
    await user.click(trigger);
    expect(await screen.findByRole('dialog', { name: 'Create' })).toBeVisible();
    const article = screen.getByRole('link', { name: /^Article/ });
    expect(article).toHaveAttribute('href', '/articles/new');
    expect(container).not.toContainElement(article);
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(trigger).toHaveFocus();
  });

  it('opens from the keyboard and reaches the first row with no pointer', async () => {
    const user = userEvent.setup();
    render(<HeaderCreateButton />);
    screen.getByRole('button', { name: 'Create new' }).focus();
    await user.keyboard('{Enter}');
    await screen.findByRole('dialog', { name: 'Create' });
    await user.tab();
    expect(screen.getByRole('link', { name: /^Post/ })).toHaveFocus();
  });
});
