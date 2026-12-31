// @vitest-environment jsdom
/**
 * A link sent to a friend, opened on a phone (walked on orangecat.ch,
 * 2026-12-31): the pay form came before a word about the thing, a bot's page
 * opened on "Support, CHF 0" with Talk a screen and a half down, the sign-in
 * behind Talk no longer named the bot, and somebody without Bitcoin read
 * "Bitcoin … 1 other way" and never learned it was Twint.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { authWords } from '@/app/auth/AuthTitle';
import { aiAssistantDetailConfig } from '@/components/public/detail-configs/ai-assistant';
import { PaidInAnotherApp } from '@/components/payment/PaidInAnotherApp';
import { WayChooser, WAYS_NAMED_AT_ONCE } from '@/components/payment/WayChooser';
import PublicEntityGlance, {
  firstLinesBeforePay,
  fitsGlance,
} from '@/components/public/PublicEntityGlance';
import { DIRECT_COPY, PAYMENT_FLOW_COPY } from '@/config/payment-flow';
import { PAYMENT_METHODS_COPY } from '@/config/payment-methods';
import type { PublicPaymentMethod } from '@/domain/payments/paymentMethodsService';
import { botIdOfReturnPath } from '@/lib/auth/talk-return';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: null, hydrated: true }) }));

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

const way = (
  id: string,
  method: PublicPaymentMethod['method'],
  over: Partial<PublicPaymentMethod> = {}
): PublicPaymentMethod => ({
  id,
  method,
  handle: '+41790000000',
  label: null,
  visibility: 'public',
  ...over,
});

describe('the ways to pay, when there are few', () => {
  it('names Twint beside Bitcoin, and one tap chooses it', () => {
    const onChoose = vi.fn();
    render(
      <WayChooser bitcoin methods={[way('m1', 'twint')]} chosen="bitcoin" onChoose={onChoose} />
    );
    expect(screen.queryByRole('button', { name: PAYMENT_METHODS_COPY.otherWays(1) })).toBeNull();
    expect(screen.getByRole('button', { name: 'Bitcoin' }).getAttribute('aria-pressed')).toBe(
      'true'
    );
    // What the open way asks of the payer is said under it.
    expect(screen.getByText(PAYMENT_METHODS_COPY.bitcoinWayHint)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Twint' }));
    expect(onChoose).toHaveBeenCalledWith('m1');
  });

  it('names three, and tells two of one kind apart by their label', () => {
    render(
      <WayChooser
        bitcoin
        methods={[way('m1', 'twint', { label: 'Shop' }), way('m2', 'twint', { label: 'Private' })]}
        chosen="m1"
        onChoose={() => undefined}
      />
    );
    expect(WAYS_NAMED_AT_ONCE).toBe(3);
    expect(screen.getByRole('button', { name: 'Shop' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Private' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Bitcoin' })).toBeTruthy();
  });

  it('keeps a longer list behind one row, as before', () => {
    render(
      <WayChooser
        bitcoin
        methods={[way('m1', 'twint'), way('m2', 'paypal'), way('m3', 'bank')]}
        chosen="bitcoin"
        onChoose={() => undefined}
      />
    );
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: PAYMENT_METHODS_COPY.otherWays(3) }));
    expect(screen.getAllByRole('radio')).toHaveLength(4);
  });
});

describe('"I’ve paid" on a way whose details are only shared when asked', () => {
  const askFirst = way('m1', 'twint', { handle: null, visibility: 'on_request' });
  const paid = () => screen.queryByRole('button', { name: PAYMENT_FLOW_COPY.iPaid });

  it('is not offered before the payer could have seen where to pay', () => {
    render(
      <PaidInAnotherApp
        to={{ recipientId: 'p1' }}
        way={askFirst}
        recipientName="Cato"
        amount={{ value: 20, currency: 'CHF' }}
      >
        <p>ask row</p>
      </PaidInAnotherApp>
    );
    expect(screen.getByText('ask row')).toBeTruthy();
    expect(paid()).toBeNull();
    // Somebody who asked, got the number and paid can still say so.
    fireEvent.click(screen.getByRole('button', { name: DIRECT_COPY.paidAfterAsking }));
    expect(paid()).toBeTruthy();
  });

  it('is offered at once where the details are on the page', () => {
    render(
      <PaidInAnotherApp
        to={{ recipientId: 'p1' }}
        way={way('m1', 'twint')}
        recipientName="Cato"
        amount={{ value: 20, currency: 'CHF' }}
      />
    );
    expect(paid()).toBeTruthy();
    expect(screen.queryByRole('button', { name: DIRECT_COPY.paidAfterAsking })).toBeNull();
  });
});

describe('what a shared link is, before its pay form', () => {
  const owner = {
    id: 'a1',
    user_id: 'u1',
    username: 'lena',
    name: 'Lena',
    avatar_url: null,
    created_at: null,
  };

  it('says the first lines and who it is from, with the way to their page', () => {
    render(<PublicEntityGlance description="A print of the cat at sunrise." owner={owner} />);
    expect(screen.getByText('A print of the cat at sunrise.')).toBeTruthy();
    const by = screen.getByRole('link', { name: /By Lena/ });
    expect(by.getAttribute('href')).toBe('/profiles/lena');
  });

  it('is a phone’s alone, and comes before the pay block there', () => {
    const { container } = render(<PublicEntityGlance description="Short." owner={owner} />);
    const box = container.firstElementChild as HTMLElement;
    expect(box.className).toContain('order-first');
    expect(box.className).toContain('lg:hidden');
  });

  it('renders nothing without a text or an owner', () => {
    const { container } = render(<PublicEntityGlance description="  " owner={null} />);
    expect(container.firstElementChild).toBeNull();
  });

  it('stands only in front of a pay form, never right above the same text', () => {
    expect(firstLinesBeforePay(true, 'product')).toBe(true);
    expect(firstLinesBeforePay(true, 'project')).toBe(true);
    // A project nobody can pay yet has no form: its About card follows the title.
    expect(firstLinesBeforePay(false, 'project')).toBe(false);
    // A service is booked first; a visitor gets no pay form on its page.
    expect(firstLinesBeforePay(true, 'service')).toBe(false);
  });

  it('knows when its lines are the whole text, so a phone need not show it twice', () => {
    expect(fitsGlance('A print of the cat at sunrise.')).toBe(true);
    expect(fitsGlance('One line.\nAnd another.')).toBe(false);
    expect(fitsGlance('word '.repeat(60))).toBe(false);
  });
});

describe('a shared bot link', () => {
  it('leads with Talk, and its support card comes last on a phone', () => {
    expect(aiAssistantDetailConfig.payLastOnPhone).toBe(true);
    expect(aiAssistantDetailConfig.mobileStickyCTA).toBeNull();
    render(
      <>
        {aiAssistantDetailConfig.renderLead?.(
          { id: 'c1', title: 'Guide', is_public: true },
          false,
          false
        )}
      </>
    );
    expect(screen.getByRole('link', { name: 'Talk' })).toBeTruthy();
  });

  it('is found in the path a sign-in returns to, and nothing else is', () => {
    const id = '59e5d14b-0000-4000-8000-000000000001';
    expect(botIdOfReturnPath(`/companions/${id}/talk`)).toBe(id);
    expect(botIdOfReturnPath(`/catbot?with=${id}`)).toBe(id);
    expect(botIdOfReturnPath(`/catbot?app=catbot&with=${id}`)).toBe(id);
    for (const from of [
      null,
      undefined,
      '',
      '/catbot',
      '/catbot?with=fleet:heidi',
      '/companions/not-an-id/talk',
      `/dashboard?with=${id}`,
      `//evil.example/companions/${id}/talk`,
      `https://evil.example/companions/${id}/talk`,
    ]) {
      expect(botIdOfReturnPath(from)).toBeNull();
    }
  });

  it('is named on the sign-in screen its Talk button opens', () => {
    const to = { clientName: null, talkTo: 'Guide', ownApp: 'Catbot' };
    expect(authWords('login', to).title).toBe('Sign in to talk to Guide');
    expect(authWords('register', to).title).toBe('Create your account to talk to Guide');
    expect(authWords('login', to).lede).toBe('You come straight back to the conversation.');
    // Without a bot it is as it was.
    expect(authWords('login', { ...to, talkTo: null }).title).toBe('Sign in to Catbot');
    expect(authWords('register', { clientName: null, talkTo: null, ownApp: null }).title).toBe(
      'Get started'
    );
    expect(authWords('login', { clientName: 'Solon', talkTo: 'Guide', ownApp: null }).title).toBe(
      'Sign in to continue to Solon'
    );
    expect(authWords('forgot', to).title).toBe('Reset password');
  });
});
