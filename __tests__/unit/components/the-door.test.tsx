// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { TheDoor } from '@/components/map/TheDoor';
import { CAT_DOOR } from '@/config/cat-door';
import { CAT_SEND_EVENT, type CatSendDetail } from '@/lib/chat/cat-send-event';

const { push } = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

describe('the Cat door through the shared composer', () => {
  beforeEach(() => push.mockReset());

  it('encodes intent as data and retains the draft until navigation succeeds', async () => {
    render(<TheDoor />);
    const input = screen.getByRole('textbox', { name: CAT_DOOR.prompt });
    expect(document.activeElement).not.toBe(input);
    const text = 'Write an article & explain ?q=hello #world';
    fireEvent.change(input, { target: { value: `  ${text}  ` } });
    fireEvent.click(screen.getByRole('button', { name: CAT_DOOR.submit }));
    await waitFor(() =>
      expect(push).toHaveBeenCalledWith(`/dashboard/cat?q=${encodeURIComponent(text)}`)
    );
    expect(input).toHaveValue(`  ${text}  `);
  });

  it("on the Cat's own page the words go into the open chat, which reads its address only once", async () => {
    const asked: CatSendDetail[] = [];
    const listen = (event: Event) => asked.push((event as CustomEvent<CatSendDetail>).detail);
    window.addEventListener(CAT_SEND_EVENT, listen);
    // vitest.setup.ts puts a plain object in place of the address.
    const before = window.location.pathname;
    window.location.pathname = '/dashboard/cat';
    const onSent = vi.fn();
    render(<TheDoor sentenceFor={words => `Make this for me: ${words}`} onSent={onSent} />);
    fireEvent.change(screen.getByRole('textbox', { name: CAT_DOOR.prompt }), {
      target: { value: 'old bike, 200' },
    });
    fireEvent.click(screen.getByRole('button', { name: CAT_DOOR.submit }));
    await waitFor(() => expect(onSent).toHaveBeenCalled());
    expect(asked).toEqual([{ text: 'Make this for me: old bike, 200', send: true }]);
    expect(push).not.toHaveBeenCalled();
    window.removeEventListener(CAT_SEND_EVENT, listen);
    window.location.pathname = before;
  });

  it('blocks short or oversized input without truncating the user’s words', () => {
    render(<TheDoor />);
    const input = screen.getByRole('textbox', { name: CAT_DOOR.prompt });
    fireEvent.change(input, { target: { value: ' a ' } });
    expect(screen.getByRole('button', { name: CAT_DOOR.submit })).toBeDisabled();
    const long = 'a'.repeat(CAT_DOOR.maxLength + 1);
    fireEvent.change(input, { target: { value: long } });
    expect(screen.getByRole('alert')).toHaveTextContent('500 characters');
    expect(input).toHaveValue(long);
    expect(screen.getByRole('button', { name: CAT_DOOR.submit })).toBeDisabled();
    expect(push).not.toHaveBeenCalled();
  });
});
