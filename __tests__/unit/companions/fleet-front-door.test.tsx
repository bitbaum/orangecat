// @vitest-environment jsdom
/**
 * The fleet bots are a front door (owner, 2026-11-15): anyone can ask
 * Diplodoctor or Causius here without an account, and they lead to their
 * own products. So they come first when someone makes a bot, nobody is
 * offered a weaker health or legal copy, and the way to the product stays
 * in sight, tagged so the product can tell OrangeCat's visits apart.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { fleetBotVisitUrl } from '@/config/fleet-bots';
import { AI_ASSISTANT_TEMPLATES } from '@/components/create/templates';
import { COMPANION_COPY } from '@/config/companions';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
vi.mock('@bitbaum/chatkit/react', () => ({
  Sheet: ({ open, children }: { open: boolean; children: React.ReactNode }) =>
    open ? <div>{children}</div> : null,
}));

describe('the way to the product', () => {
  it('tags the visit and keeps the address', () => {
    const url = new URL(fleetBotVisitUrl('https://diplodoctor.ch/', 'diplodoctor'));
    expect(url.origin).toBe('https://diplodoctor.ch');
    expect(url.searchParams.get('utm_source')).toBe('orangecat');
    expect(url.searchParams.get('utm_medium')).toBe('bot');
    expect(url.searchParams.get('utm_campaign')).toBe('diplodoctor');
    expect(fleetBotVisitUrl('not a url', 'x')).toBe('not a url');
  });
});

describe('making a bot', () => {
  it('offers no health, medical or legal template to copy the specialists with', () => {
    const titles = AI_ASSISTANT_TEMPLATES.map(t => `${t.name} ${t.defaults.title}`).join(' ');
    expect(titles).not.toMatch(/health|medical|legal|lawyer|doctor/i);
  });

  it('shows the specialists first, and a tap opens their chat', async () => {
    const { NewCompanionSheet } = await import('@/components/companions/talk/NewCompanionSheet');
    render(
      <NewCompanionSheet
        open
        onClose={() => {}}
        fleet={[
          {
            slug: 'causius',
            name: 'Causius',
            what: null,
            job: 'Swiss law, in plain words.',
            url: 'https://causius.ch',
            mark: '/api/ai-assistants/fleet/causius/mark',
          },
        ]}
      />
    );
    const heading = screen.getByText(COMPANION_COPY.talk.create.fleet);
    const shelf = screen.getByText(COMPANION_COPY.talk.create.shelf);
    expect(heading.compareDocumentPosition(shelf) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Causius/ }));
    expect(push).toHaveBeenCalledWith(expect.stringContaining('fleet:causius'));
  });
});
