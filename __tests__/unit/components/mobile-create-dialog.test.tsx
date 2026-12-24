// @vitest-environment jsdom
import { useRef, useState } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { CreateSheet } from '@/components/create/CreateSheet';

vi.mock('@/components/map/TheDoor', () => ({ TheDoor: () => null }));
afterEach(cleanup);

function Harness() {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button ref={trigger} onClick={() => setOpen(true)}>
        Open Create
      </button>
      <CreateSheet isOpen={open} onClose={() => setOpen(false)} returnFocusRef={trigger} />
    </>
  );
}

it('its content may be narrower than its widest row, so a phone does not scroll sideways', () => {
  render(<Harness />);
  fireEvent.click(screen.getByRole('button', { name: 'Open Create' }));
  // The dialog is a grid; jsdom has no layout, so this pins the rule.
  const link = screen.getByRole('link', { name: /^Post/ });
  const column = [...screen.getByRole('dialog').children].find(child => child.contains(link));
  expect(column).toHaveClass('min-w-0');
});

it('offers writing through a named dialog and restores focus after Escape', async () => {
  render(<Harness />);
  const trigger = screen.getByRole('button', { name: 'Open Create' });
  trigger.focus();
  fireEvent.click(trigger);
  expect(screen.getByRole('dialog', { name: 'Create' })).toBeVisible();
  expect(screen.getByRole('link', { name: /^Article/ })).toHaveAttribute('href', '/articles/new');
  expect(screen.getByRole('link', { name: /^Post/ })).toHaveAttribute(
    'href',
    '/timeline?compose=true'
  );
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  await waitFor(() => expect(trigger).toHaveFocus());
  fireEvent.click(trigger);
  fireEvent.click(screen.getByRole('button', { name: 'Close', exact: true }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
});
