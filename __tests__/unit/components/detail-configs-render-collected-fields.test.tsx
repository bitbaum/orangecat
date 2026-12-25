// @vitest-environment jsdom
/**
 * A field a user fills in must appear on the page that shows the entity.
 *
 * Both regressions pinned here shipped and stayed invisible for the same reason:
 * the section rendered SOME of what the form collected, so it looked complete.
 *
 *   - Loans: the refinance form asks for the current rate and the desired rate —
 *     the two numbers that define a refinance — and the public loan page showed
 *     neither, while showing `monthly_payment` from that same form section. A
 *     lender could not see the spread they were being asked to beat.
 *   - Events: the form collects a full postal address, and the page rendered
 *     a free-text `location` (a column events never had), so attendees could not find the venue. The
 *     online join link had the same fate.
 *
 * The class is gated by scripts/check-dead-fields.mjs; these are the instances.
 */

import { render, screen } from '@testing-library/react';
import { loanDetailConfig } from '@/components/public/detail-configs/loan';
import { eventDetailConfig } from '@/components/public/detail-configs/event';
import { serviceDetailConfig } from '@/components/public/detail-configs/service';
import { investmentDetailConfig } from '@/components/public/detail-configs/investment';

// The crew and ticket cards are async server components reading their own rows; this file is
// about the fields the event form collects, so it is stubbed out here.
// Async server components read the database; the total is not what is tested here.
vi.mock('@/components/public/EntityFunding', () => ({ default: () => null }));
vi.mock('@/components/loans/RepayLoan', () => ({ RepayLoan: () => null }));
vi.mock('@/components/events/EventCrewCard', () => ({ default: () => null }));
vi.mock('@/components/events/EventTicketCard', () => ({ default: () => null }));
// Same for the "organized by … co-managed by …" line and the co-managers card.
vi.mock('@/components/events/EventOrganizedBy', () => ({ default: () => null }));
vi.mock('@/components/events/EventCoManagersCard', () => ({ default: () => null }));

describe('loan detail config', () => {
  const refinance = {
    id: 'loan-1',
    created_at: '2026-08-01T00:00:00Z',
    currency: 'CHF',
    original_amount: 10000,
    remaining_balance: 8000,
    loan_type: 'existing_refinance',
    current_lender: 'Zürcher Kantonalbank',
    current_interest_rate: 8.5,
    desired_rate: 5,
    monthly_payment: 500,
  };

  it('shows the current and desired rates a refinance is asking for', () => {
    render(<div>{loanDetailConfig.renderDetails?.(refinance)}</div>);

    expect(screen.getByText('Current Rate')).toBeInTheDocument();
    expect(screen.getByText('8.5% APR')).toBeInTheDocument();
    expect(screen.getByText('Desired Rate')).toBeInTheDocument();
    expect(screen.getByText('5% APR')).toBeInTheDocument();
    expect(screen.getByText(/3\.5 percentage point reduction/)).toBeInTheDocument();
  });

  it('reads the lender from the column the create form actually writes', () => {
    render(<div>{loanDetailConfig.renderDetails?.(refinance)}</div>);
    expect(screen.getByText(/Zürcher Kantonalbank/)).toBeInTheDocument();
  });

  it('falls back to lender_name, which lender-created obligations write instead', () => {
    render(
      <div>
        {loanDetailConfig.renderDetails?.({
          ...refinance,
          current_lender: null,
          lender_name: 'Private Lender',
        })}
      </div>
    );
    expect(screen.getByText(/Private Lender/)).toBeInTheDocument();
  });

  it('still shows the refinance terms when loan_type was never set', () => {
    render(<div>{loanDetailConfig.renderDetails?.({ ...refinance, loan_type: null })}</div>);
    expect(screen.getByText('8.5% APR')).toBeInTheDocument();
  });

  it('omits the refinance block entirely for a plain new-loan request', () => {
    render(
      <div>
        {loanDetailConfig.renderDetails?.({
          ...refinance,
          loan_type: 'new_request',
          current_interest_rate: null,
          desired_rate: null,
        })}
      </div>
    );
    expect(screen.queryByText('Refinancing')).not.toBeInTheDocument();
  });
});

describe('event detail config', () => {
  const event = {
    id: 'event-1',
    start_date: '2026-09-01T18:00:00Z',
    venue_name: 'Community Center',
    venue_address: 'Bahnhofstrasse 1',
    venue_city: 'Zurich',
    venue_postal_code: '8001',
    venue_country: 'Switzerland',
    rsvp_deadline: '2026-08-28T18:00:00Z',
  };

  // When, where and joining online lead the page now (renderLead →
  // EventEssentials): a guest from a group-chat link needs those first.
  const lead = (e: Record<string, unknown>) => (
    <div>{eventDetailConfig.renderLead?.(e, false, false)}</div>
  );

  it('shows the postal address, not just the free-text location', () => {
    render(lead(event));

    expect(screen.getByText('Bahnhofstrasse 1')).toBeInTheDocument();
    expect(screen.getByText('8001 Zurich')).toBeInTheDocument();
    expect(screen.getByText('Switzerland')).toBeInTheDocument();
  });

  it('shows the music and the vibe', () => {
    render(
      <div>
        {eventDetailConfig.renderDetails?.({
          ...event,
          music_genres: ['House', 'Disco'],
          vibe: 'Sunset into a warehouse night',
          latitude: 47.3779,
          longitude: 8.5265,
        })}
      </div>
    );
    expect(screen.getByText('House')).toBeInTheDocument();
    expect(screen.getByText('Disco')).toBeInTheDocument();
    expect(screen.getByText('Sunset into a warehouse night')).toBeInTheDocument();
  });

  it('gives directions to the pin, or to the address when there is no pin', () => {
    const { unmount } = render(lead({ ...event, latitude: 47.3779, longitude: 8.5265 }));
    expect(screen.getByRole('link', { name: 'Directions' })).toHaveAttribute(
      'href',
      expect.stringContaining('mlat=47.3779&mlon=8.5265')
    );
    unmount();
    render(lead(event));
    expect(screen.getByRole('link', { name: 'Directions' })).toHaveAttribute(
      'href',
      expect.stringContaining(encodeURIComponent('Community Center, Bahnhofstrasse 1, Zurich'))
    );
  });

  it('offers to put the event in the guest’s calendar', () => {
    render(lead(event));
    expect(screen.getByRole('link', { name: 'Add to calendar' })).toHaveAttribute(
      'href',
      '/api/events/event-1/calendar'
    );
  });

  it('shows the RSVP deadline the form asks for', () => {
    render(<div>{eventDetailConfig.renderDetails?.(event)}</div>);
    expect(screen.getByText(/RSVP by August 28, 2026/)).toBeInTheDocument();
  });

  it('links an online event to its join URL', () => {
    render(
      <div>
        {eventDetailConfig.renderLead?.(
          { ...event, online_url: 'https://meet.jit.si/BitcoinZurich' },
          false,
          false
        )}
      </div>
    );
    expect(screen.getByRole('link', { name: 'Join online' })).toHaveAttribute(
      'href',
      'https://meet.jit.si/BitcoinZurich'
    );
  });

  it('tells a visitor only the states that change their plans', () => {
    const badge = eventDetailConfig.statusBadge!;
    expect(badge({ status: 'published' }, false)).toBeNull();
    expect(badge({ status: 'open' }, false)).toBeNull();
    expect(badge({ status: 'full' }, false)).toBe('Full');
    expect(badge({ status: 'ongoing' }, false)).toBe('Happening now');
    expect(badge({ status: 'draft' }, true)).toBe('draft');
  });

  it('shows the pay panel only when there is a price to pay', () => {
    const show = eventDetailConfig.paymentSectionFor!;
    expect(show({ is_free: true })).toBe(false);
    expect(show({ is_free: false, ticket_price: 0 })).toBe(false);
    expect(show({ is_free: false, ticket_price: 20, currency: 'CHF' })).toBe(true);
  });

  it('pins "Buy a ticket" on phones only for a paid event with seats', () => {
    const cta = eventDetailConfig.mobileStickyCTA as (e: Record<string, unknown>) => unknown;
    expect(cta({ is_free: true, status: 'published' })).toBeNull();
    expect(cta({ is_free: false, ticket_price: 20, status: 'full' })).toBeNull();
    expect(cta({ is_free: false, ticket_price: 20, status: 'published' })).toEqual({
      href: '#pay',
      label: 'Buy a ticket',
    });
  });

  it('sells nothing, pins nothing and says "Ended" once the event is over', () => {
    const over = {
      is_free: false,
      ticket_price: 20,
      currency: 'CHF',
      status: 'published',
      start_date: '2026-09-13T21:08:47Z',
    };
    const cta = eventDetailConfig.mobileStickyCTA as (e: Record<string, unknown>) => unknown;
    expect(eventDetailConfig.paymentSectionFor!(over)).toBe(false);
    expect(cta(over)).toBeNull();
    expect(eventDetailConfig.statusBadge!(over, false)).toBe('Ended');
    expect(eventDetailConfig.statusBadge!({ ...over, status: 'ongoing' }, false)).toBe('Ended');
    // The organizer keeps their own word for it.
    expect(eventDetailConfig.statusBadge!(over, true)).toBe('published');

    const ahead = { ...over, start_date: new Date(Date.now() + 86_400_000).toISOString() };
    expect(eventDetailConfig.paymentSectionFor!(ahead)).toBe(true);
    expect(cta(ahead)).toEqual({ href: '#pay', label: 'Buy a ticket' });
  });

  it('leaves the details card out when there is nothing beyond when and where', () => {
    const { container } = render(
      <div>{eventDetailConfig.renderDetails?.({ id: 'e', start_date: event.start_date })}</div>
    );
    expect(container.textContent).not.toContain('Event Details');
  });

  it('drops a join URL carrying a script scheme instead of linking it', () => {
    render(
      <div>
        {eventDetailConfig.renderLead?.(
          // eslint-disable-next-line no-script-url
          { ...event, online_url: 'javascript:alert(1)' },
          false,
          false
        )}
      </div>
    );
    expect(screen.queryByRole('link', { name: 'Join online' })).not.toBeInTheDocument();
  });
});

describe('event recurrence', () => {
  const base = {
    id: 'event-2',
    created_at: '2026-08-01T00:00:00Z',
    title: 'Weekly standup',
    start_date: '2026-09-01T17:00:00Z',
  };

  it('says how often a repeating event repeats, and on which days', () => {
    render(
      <div>
        {eventDetailConfig.renderDetails?.({
          ...base,
          is_recurring: true,
          recurrence_pattern: {
            frequency: 'weekly',
            interval: 2,
            days_of_week: ['monday', 'wednesday'],
          },
        })}
      </div>
    );
    expect(screen.getByText('Every 2 weeks on Mon, Wed')).toBeInTheDocument();
  });

  it('renders the rule even when is_recurring was never set', () => {
    render(
      <div>
        {eventDetailConfig.renderDetails?.({
          ...base,
          recurrence_pattern: { frequency: 'monthly', day_of_month: 3 },
        })}
      </div>
    );
    expect(screen.getByText('Every month on the 3rd')).toBeInTheDocument();
  });

  it('shows nothing for a one-off event', () => {
    render(<div>{eventDetailConfig.renderDetails?.({ ...base, is_recurring: false })}</div>);
    expect(screen.queryByText(/^Every /)).not.toBeInTheDocument();
    expect(screen.queryByText('Repeats')).not.toBeInTheDocument();
  });

  it('links a video URL', () => {
    render(
      <div>{eventDetailConfig.renderDetails?.({ ...base, video_url: 'https://ex.tld/v' })}</div>
    );
    expect(screen.getByRole('link', { name: 'Watch the video' })).toHaveAttribute(
      'href',
      'https://ex.tld/v'
    );
  });
});

describe('service location', () => {
  // Deliberately priceless. PriceDisplay suspends under jsdom (no app providers
  // or Suspense boundary), and an unresolved suspense discards the WHOLE card —
  // silently, with no thrown error, so the assertion fails as "text not found"
  // and reads like a missing render. Production is fine: the live page for a
  // priced service returns 200 with Price/Duration/Book this present, checked
  // directly. Location fields do not depend on price, so leaving it out tests
  // exactly what changed instead of mocking a component this file does not own.
  const service = {
    id: 'svc-1',
    created_at: '2026-08-01T00:00:00Z',
    title: 'Roof repair',
    currency: 'CHF',
  };

  it('shows how the service is delivered and how far the provider travels', () => {
    render(
      <div>
        {serviceDetailConfig.renderDetails?.({
          ...service,
          service_location_type: 'onsite',
          service_area: 'Zürich and Winterthur',
        })}
      </div>
    );
    expect(screen.getByText('On-site Only')).toBeInTheDocument();
    expect(screen.getByText('Zürich and Winterthur')).toBeInTheDocument();
  });
});

describe('loan term', () => {
  it('shows origination, maturity and the lender reference', () => {
    render(
      <div>
        {loanDetailConfig.renderDetails?.({
          id: 'loan-2',
          created_at: '2026-08-01T00:00:00Z',
          currency: 'CHF',
          // Required by the loan schema (z.number().positive()) and read
          // unguarded by the Financial Details card — a fixture without them
          // exercises a state no stored loan can be in.
          original_amount: 10000,
          remaining_balance: 8000,
          origination_date: '2024-03-15',
          maturity_date: '2034-03-15',
          loan_number: 'ZKB-99812',
        })}
      </div>
    );
    expect(screen.getByText('15 March 2024')).toBeInTheDocument();
    expect(screen.getByText('15 March 2034')).toBeInTheDocument();
    expect(screen.getByText('ZKB-99812')).toBeInTheDocument();
  });

  it('falls back to the raw string rather than printing Invalid Date', () => {
    render(
      <div>
        {loanDetailConfig.renderDetails?.({
          id: 'loan-3',
          created_at: '2026-08-01T00:00:00Z',
          currency: 'CHF',
          original_amount: 10000,
          remaining_balance: 8000,
          maturity_date: 'whenever the roof is done',
        })}
      </div>
    );
    expect(screen.getByText('whenever the roof is done')).toBeInTheDocument();
  });
});

describe('investment return cadence', () => {
  const base = {
    id: 'inv-1',
    created_at: '2026-08-01T00:00:00Z',
    currency: 'BTC',
    target_amount: 1,
    minimum_investment: 0.01,
    expected_return_rate: 12,
  };

  it('shows how often the return is paid, not just the rate', () => {
    render(
      <div>
        {investmentDetailConfig.renderDetails?.({ ...base, return_frequency: 'quarterly' })}
      </div>
    );
    // The rate was already rendered; the cadence beside it is what was missing.
    expect(screen.getByText('12.0%')).toBeInTheDocument();
    expect(screen.getByText('Return Paid')).toBeInTheDocument();
    expect(screen.getByText('Quarterly')).toBeInTheDocument();
  });

  it('falls back to the stored value if the options list ever drifts', () => {
    render(
      <div>
        {investmentDetailConfig.renderDetails?.({ ...base, return_frequency: 'fortnightly' })}
      </div>
    );
    expect(screen.getByText('fortnightly')).toBeInTheDocument();
  });

  it('renders no cadence row when the investment did not state one', () => {
    render(
      <div>{investmentDetailConfig.renderDetails?.({ ...base, return_frequency: null })}</div>
    );
    expect(screen.queryByText('Return Paid')).not.toBeInTheDocument();
  });

  it('renders the Markdown terms instead of printing "## The deal"', () => {
    render(
      <div>
        {investmentDetailConfig.renderDetails?.({
          ...base,
          terms: '## The deal\n- Pre-revenue\n- Ten years',
        })}
      </div>
    );
    expect(screen.getByText('The deal')).toBeInTheDocument();
    expect(screen.queryByText(/## The deal/)).not.toBeInTheDocument();
    expect(screen.getByText('Pre-revenue').tagName).toBe('LI');
  });
});

describe('event page visibility', () => {
  // Events are never 'active'; the default filter made every published event
  // a 404 to everyone but its organizer.
  it('opens in every public status and in no private one', async () => {
    const { applyVisibility } = await import('@/components/public/public-entity-detail-config');
    const calls: Array<[string, string, unknown]> = [];
    const builder = {
      eq: (c: string, v: unknown) => (calls.push(['eq', c, v]), builder),
      in: (c: string, v: unknown) => (calls.push(['in', c, v]), builder),
    };
    applyVisibility(builder, eventDetailConfig.visibilityFilter);
    expect(calls).toHaveLength(1);
    const [op, column, values] = calls[0];
    expect([op, column]).toEqual(['in', 'status']);
    expect(values).toEqual(expect.arrayContaining(['published', 'open', 'full', 'ongoing']));
    expect(values).not.toContain('draft');
    expect(values).not.toContain('cancelled');
    expect(values).not.toContain('active');
  });
});
