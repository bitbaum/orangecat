/**
 * Money out of an event: who may pay, whom, and that each payment happens
 * once. The wallet is asked only after the payment's key is claimed in the
 * table, so a second click, a second tab or a retried request meets the first
 * claim; a send with no answer stays unconfirmed and is not sent again until
 * the organizer has said what their wallet shows.
 */
const sendToRecipient = vi.fn();
const convertToBtcOrNull = vi.fn();
const dispatch = vi.fn();

vi.mock('@/domain/payments/sendPaymentService', () => ({
  sendToRecipient: (...a: unknown[]) => sendToRecipient(...a),
}));
vi.mock('@/services/currency/rates.server', () => ({
  convertToBtcOrNull: (...a: unknown[]) => convertToBtcOrNull(...a),
}));
vi.mock('@/services/notifications/dispatcher', () => ({
  NotificationDispatcher: { dispatch: (...a: unknown[]) => dispatch(...a) },
}));

import { PayoutError, payCrewMember, refundTicket } from '@/domain/events/payouts';
import { settleUnconfirmedPayout } from '@/domain/events/payoutOutcome';
import { HOLDING_STATUSES, PENDING_IS_STALE_AFTER_MS } from '@/domain/events/payoutEffects';
import { DATABASE_TABLES } from '@/config/database-tables';
import { ENTITY_REGISTRY } from '@/config/entity-registry';
import { createFakeSupabase, type Row } from '../../../test-utils/fakeSupabase';

const PAYOUTS = DATABASE_TABLES.EVENT_PAYOUTS;
const TICKETS = DATABASE_TABLES.EVENT_ATTENDEES;
const INTENTS = DATABASE_TABLES.PAYMENT_INTENTS;
const ORDERS = DATABASE_TABLES.ORDERS;

const EVENT = { id: 'e1', title: 'Electronic night', user_id: 'org', currency: 'CHF' };
const ROLE = {
  id: 'r1',
  event_id: 'e1',
  role_title: 'DJ',
  fee_amount: 200,
  assignee_user_ids: ['dj'],
};

const holds = (row: Row) =>
  typeof row.effect_key === 'string' && HOLDING_STATUSES.includes(row.status as never);
/** The table's rule (the migration's unique index): one holding row per key. */
const onePerEffect = (a: Row, b: Row) => holds(a) && holds(b) && a.effect_key === b.effect_key;

const UNCONFIRMED = { ok: false, reason: 'payment_unconfirmed', message: 'could not confirm' };
const REFUSED = { ok: false, reason: 'payment_failed', message: 'Not enough balance' };

/** The tables an event's payments touch, and a context for the organizer. */
function world(seed: Record<string, Row[]> = {}) {
  const rpcErrors: unknown[] = [];
  const failing: { insertError: Record<string, unknown> } = { insertError: {} };
  let tick = 0;
  // refund_ticket as the database does it: only a paid ticket is cancelled.
  const refundTicketRpc = vi.fn((args: Row, tables: Record<string, Row[]>) => {
    if (rpcErrors.length > 0) {
      return { error: rpcErrors.shift() };
    }
    const ticket = tables[TICKETS]?.find(t => t.id === args.p_attendee_id);
    if (!ticket || ticket.payment_status !== 'paid') {
      return { error: { message: 'No paid ticket to refund' } };
    }
    Object.assign(ticket, { status: 'cancelled', payment_status: 'refunded' });
    return { error: null };
  });
  const db = createFakeSupabase(
    {
      [ENTITY_REGISTRY.event.tableName]: [EVENT],
      [DATABASE_TABLES.EVENT_ROLES]: [ROLE],
      [DATABASE_TABLES.PROFILES]: [
        { id: 'dj', username: 'djmarco' },
        { id: 'buyer', username: 'lena' },
      ],
      [PAYOUTS]: [],
      ...seed,
    },
    {
      unique: { [PAYOUTS]: onePerEffect },
      // Each payment row is a second later than the last.
      defaults: {
        [PAYOUTS]: count => ({
          id: `payout-${count + 1}`,
          created_at: new Date(Date.now() + tick++ * 1000).toISOString(),
        }),
      },
      rpc: { refund_ticket: refundTicketRpc },
      insertError: failing.insertError,
    }
  );
  const ctx = { supabase: db.client, admin: db.client, organizerId: 'org' };
  const rpc = () => db.rpcs.map(call => [call.fn, call.args]);
  return { db, ctx, rpc, rpcErrors, failing, payouts: () => db.tables[PAYOUTS] };
}

const payDj = (ctx: ReturnType<typeof world>['ctx'], method: 'lightning' | 'other' = 'lightning') =>
  payCrewMember(ctx, { roleId: 'r1', recipientUserId: 'dj', method });

beforeEach(() => {
  sendToRecipient.mockReset();
  convertToBtcOrNull.mockReset().mockResolvedValue(0.0025);
  dispatch.mockReset().mockResolvedValue(undefined);
});

describe('paying the crew', () => {
  it('claims the payment, sends the fee from the organizer, records it, tells the DJ', async () => {
    const { ctx, payouts } = world();
    let duringSend: Row[] = [];
    sendToRecipient.mockImplementation(async () => {
      duringSend = payouts().map(row => ({ ...row }));
      return { ok: true, paymentHash: 'h1' };
    });

    const payout = await payDj(ctx);

    expect(convertToBtcOrNull).toHaveBeenCalledWith(200, 'CHF');
    expect(sendToRecipient).toHaveBeenCalledWith('org', 'djmarco', 0.0025, 'DJ — Electronic night');
    // The claim was in the table before the wallet was asked.
    expect(duringSend).toEqual([
      expect.objectContaining({ status: 'pending', effect_key: 'crew:r1:dj', created_by: 'org' }),
    ]);
    expect(payout).toMatchObject({ status: 'sent', method: 'lightning', amount: 200 });
    expect(payouts()).toEqual([expect.objectContaining({ status: 'sent', payment_hash: 'h1' })]);
    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ userId: 'dj' }));
  });

  it('only the organizer can pay', async () => {
    const { ctx } = world();
    await expect(payDj({ ...ctx, organizerId: 'someone' }, 'other')).rejects.toMatchObject({
      code: 'forbidden',
    });
    expect(sendToRecipient).not.toHaveBeenCalled();
  });

  it('only someone on the crew', async () => {
    const { ctx } = world();
    await expect(
      payCrewMember(ctx, { roleId: 'r1', recipientUserId: 'stranger', method: 'other' })
    ).rejects.toMatchObject({ code: 'invalid' });
  });

  it('never twice: a second request pays nothing', async () => {
    sendToRecipient.mockResolvedValue({ ok: true, paymentHash: 'h1' });
    const { ctx, payouts } = world();
    await payDj(ctx);
    await expect(payDj(ctx)).rejects.toMatchObject({ code: 'already' });
    await expect(payDj(ctx, 'other')).rejects.toMatchObject({ code: 'already' });
    expect(sendToRecipient).toHaveBeenCalledTimes(1);
    expect(payouts()).toHaveLength(1);
  });

  it('never twice: a payment recorded before payments had keys still counts', async () => {
    const { ctx } = world({
      [PAYOUTS]: [
        { id: 'old', kind: 'crew', role_id: 'r1', recipient_user_id: 'dj', status: 'sent' },
      ],
    });
    await expect(payDj(ctx)).rejects.toMatchObject({ code: 'already' });
    expect(sendToRecipient).not.toHaveBeenCalled();
  });

  it('never twice: two requests at once send one payment', async () => {
    const { ctx, payouts } = world();
    let second: unknown;
    sendToRecipient.mockImplementationOnce(async () => {
      // The second click arrives while the first payment is still on its way.
      second = await payDj(ctx).catch(e => e);
      return { ok: true, paymentHash: 'h1' };
    });

    await payDj(ctx);

    expect(second).toBeInstanceOf(PayoutError);
    expect(second).toMatchObject({ code: 'already', message: expect.stringMatching(/right now/) });
    expect(sendToRecipient).toHaveBeenCalledTimes(1);
    expect(payouts()).toHaveLength(1);
  });

  it('sends nothing when the claim cannot be written', async () => {
    const { ctx, failing, payouts } = world();
    failing.insertError[PAYOUTS] = { message: 'connection lost' };
    await expect(payDj(ctx)).rejects.toMatchObject({ code: 'invalid' });
    expect(sendToRecipient).not.toHaveBeenCalled();
    expect(payouts()).toEqual([]);
  });

  it('Bitcoin needs a fee; another way does not', async () => {
    const { ctx } = world({ [DATABASE_TABLES.EVENT_ROLES]: [{ ...ROLE, fee_amount: null }] });
    await expect(payDj(ctx)).rejects.toThrow(/Set a fee/);
    const paid = await payDj(ctx, 'other');
    expect(paid).toMatchObject({ method: 'other', status: 'sent', amount: null });
  });

  it('a refused send is recorded as failed, reported, and can be tried again', async () => {
    sendToRecipient.mockResolvedValueOnce(REFUSED);
    const { ctx, payouts } = world();
    const err = await payDj(ctx).catch(e => e);
    expect(err).toBeInstanceOf(PayoutError);
    expect(err.code).toBe('send_failed');
    expect(payouts()).toEqual([
      expect.objectContaining({ status: 'failed', note: 'Not enough balance' }),
    ]);
    expect(dispatch).not.toHaveBeenCalled();

    sendToRecipient.mockResolvedValueOnce({ ok: true, paymentHash: 'h2' });
    await expect(payDj(ctx)).resolves.toMatchObject({ status: 'sent' });
    expect(sendToRecipient).toHaveBeenCalledTimes(2);
  });
});

describe('a payment the wallet gave no answer for', () => {
  it.each([
    ['a timeout', () => sendToRecipient.mockResolvedValueOnce(UNCONFIRMED)],
    ['an error nobody expected', () => sendToRecipient.mockRejectedValueOnce(new Error('boom'))],
  ])('%s stays unconfirmed and is never sent again by asking again', async (_label, arrange) => {
    arrange();
    const { ctx, payouts } = world();

    const first = await payDj(ctx).catch(e => e);
    expect(first).toMatchObject({ code: 'unconfirmed', payoutId: payouts()[0].id });
    expect(payouts()).toEqual([expect.objectContaining({ status: 'unconfirmed' })]);
    expect(dispatch).not.toHaveBeenCalled();

    // Asking again, either way, points back at the same payment.
    for (const method of ['lightning', 'other'] as const) {
      await expect(payDj(ctx, method)).rejects.toMatchObject({
        code: 'unconfirmed',
        payoutId: payouts()[0].id,
      });
    }
    expect(sendToRecipient).toHaveBeenCalledTimes(1);
    expect(payouts()).toHaveLength(1);
  });

  it('"it arrived" records it as paid and tells the DJ; it cannot be paid again', async () => {
    sendToRecipient.mockResolvedValueOnce(UNCONFIRMED);
    const { ctx, payouts } = world();
    await payDj(ctx).catch(() => null);

    const settled = await settleUnconfirmedPayout(ctx, {
      payoutId: payouts()[0].id as string,
      arrived: true,
    });

    expect(settled).toMatchObject({ status: 'sent' });
    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ userId: 'dj' }));
    await expect(payDj(ctx)).rejects.toMatchObject({ code: 'already' });
    expect(sendToRecipient).toHaveBeenCalledTimes(1);
  });

  it('"it did not arrive" frees it to be paid again', async () => {
    sendToRecipient.mockResolvedValueOnce(UNCONFIRMED);
    const { ctx, payouts } = world();
    await payDj(ctx).catch(() => null);

    await settleUnconfirmedPayout(ctx, { payoutId: payouts()[0].id as string, arrived: false });
    expect(payouts()[0]).toMatchObject({ status: 'failed' });

    sendToRecipient.mockResolvedValueOnce({ ok: true, paymentHash: 'h2' });
    await expect(payDj(ctx)).resolves.toMatchObject({ status: 'sent' });
    expect(sendToRecipient).toHaveBeenCalledTimes(2);
  });

  it('only the organizer says what happened', async () => {
    sendToRecipient.mockResolvedValueOnce(UNCONFIRMED);
    const { ctx, payouts } = world();
    await payDj(ctx).catch(() => null);
    await expect(
      settleUnconfirmedPayout(
        { ...ctx, organizerId: 'dj' },
        { payoutId: payouts()[0].id as string, arrived: true }
      )
    ).rejects.toMatchObject({ code: 'forbidden' });
    expect(payouts()[0]).toMatchObject({ status: 'unconfirmed' });
  });

  it('a payment that is sent is never changed by a late word', async () => {
    sendToRecipient.mockResolvedValue({ ok: true, paymentHash: 'h1' });
    const { ctx, payouts } = world();
    await payDj(ctx);
    await expect(
      settleUnconfirmedPayout(ctx, { payoutId: payouts()[0].id as string, arrived: false })
    ).rejects.toMatchObject({ code: 'already' });
    expect(payouts()[0]).toMatchObject({ status: 'sent', payment_hash: 'h1' });
  });

  it('a payment still on its way cannot be settled; one whose request died can', async () => {
    const { ctx, payouts } = world();
    let early: unknown;
    sendToRecipient.mockImplementationOnce(async () => {
      early = await settleUnconfirmedPayout(ctx, {
        payoutId: payouts()[0].id as string,
        arrived: false,
      }).catch(e => e);
      return { ok: true, paymentHash: 'h1' };
    });
    await payDj(ctx);
    expect(early).toMatchObject({ code: 'already' });

    // A claim left at 'pending' by a request that never came back.
    const dead = world({
      [PAYOUTS]: [
        {
          id: 'stuck',
          event_id: 'e1',
          kind: 'crew',
          role_id: 'r1',
          recipient_user_id: 'dj',
          status: 'pending',
          effect_key: 'crew:r1:dj',
          created_at: new Date(Date.now() - PENDING_IS_STALE_AFTER_MS - 1000).toISOString(),
        },
      ],
    });
    await expect(payDj(dead.ctx)).rejects.toMatchObject({ code: 'unconfirmed', payoutId: 'stuck' });
    expect(sendToRecipient).toHaveBeenCalledTimes(1);
    await expect(
      settleUnconfirmedPayout(dead.ctx, { payoutId: 'stuck', arrived: false })
    ).resolves.toMatchObject({ status: 'failed' });
  });
});

describe('refunding a ticket', () => {
  const TICKET = {
    id: 'a1',
    event_id: 'e1',
    user_id: 'buyer',
    payment_status: 'paid',
    transaction_id: 'pi1',
  };
  const intent = (
    id: string,
    amountBtc: number,
    paidAt: string,
    buyer: string | null = 'buyer'
  ) => ({
    id,
    entity_type: 'event',
    entity_id: 'e1',
    status: 'paid',
    buyer_id: buyer,
    amount_btc: amountBtc,
    paid_at: paidAt,
  });
  /** A time relative to now: refunds are recorded now, payments before or after. */
  const daysFromNow = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();
  const FIRST = intent('pi1', 0.0002, daysFromNow(-1));
  const refundWorld = (ticket: Row | null = TICKET, intents: Row[] = [FIRST]) =>
    world({
      [TICKETS]: ticket ? [ticket] : [],
      [INTENTS]: intents,
      [ORDERS]: intents.map(i => ({ id: `o-${i.id}`, payment_intent_id: i.id, status: 'paid' })),
    });
  const refund = (
    ctx: ReturnType<typeof world>['ctx'],
    method: 'lightning' | 'other' = 'lightning'
  ) => refundTicket(ctx, { eventId: 'e1', attendeeId: 'a1', method });

  it('sends back what was paid, cancels the ticket, marks the order refunded', async () => {
    sendToRecipient.mockResolvedValue({ ok: true, paymentHash: 'h2' });
    const { ctx, db, rpc } = refundWorld();

    const payout = await refund(ctx);

    expect(sendToRecipient).toHaveBeenCalledWith(
      'org',
      'lena',
      0.0002,
      'Refund — Electronic night'
    );
    expect(rpc()).toEqual([['refund_ticket', { p_event_id: 'e1', p_attendee_id: 'a1' }]]);
    expect(db.tables[TICKETS][0]).toMatchObject({ payment_status: 'refunded' });
    expect(db.tables[ORDERS][0]).toMatchObject({ status: 'refunded' });
    expect(payout).toMatchObject({
      kind: 'refund',
      status: 'sent',
      amount_btc: 0.0002,
      payment_hash: 'h2',
      effect_key: 'refund:a1:pi1',
    });
  });

  it('refuses a ticket that was not paid', async () => {
    const { ctx } = refundWorld({ ...TICKET, payment_status: 'free' }, []);
    await expect(refund(ctx, 'other')).rejects.toMatchObject({ code: 'not_found' });
  });

  it('cannot send back Bitcoin it has no record of receiving', async () => {
    const { ctx, payouts } = refundWorld(TICKET, []);
    await expect(refund(ctx)).rejects.toThrow(/refund it another way/);
    expect(sendToRecipient).not.toHaveBeenCalled();
    expect(payouts()).toEqual([]);
  });

  it('refunds once: asked twice at the same moment, one payment goes back', async () => {
    const { ctx, payouts } = refundWorld();
    let second: unknown;
    sendToRecipient.mockImplementationOnce(async () => {
      second = await refund(ctx).catch(e => e);
      return { ok: true, paymentHash: 'h2' };
    });

    await refund(ctx);

    expect(second).toMatchObject({ code: 'already' });
    expect(sendToRecipient).toHaveBeenCalledTimes(1);
    expect(payouts()).toHaveLength(1);
  });

  it('a ticket bought again after a refund gets back only what was paid for it again', async () => {
    sendToRecipient.mockResolvedValue({ ok: true, paymentHash: 'h2' });
    const { ctx, db, payouts } = refundWorld();
    await refund(ctx);

    // Bought again: the same ticket row is paid again, by a new payment.
    Object.assign(db.tables[TICKETS][0], { payment_status: 'paid', transaction_id: 'pi2' });
    db.tables[INTENTS].push(intent('pi2', 0.0005, daysFromNow(1)));
    db.tables[ORDERS].push({ id: 'o-pi2', payment_intent_id: 'pi2', status: 'paid' });

    const again = await refund(ctx);

    // 0.0005, not 0.0007: the first payment already went back.
    expect(sendToRecipient).toHaveBeenLastCalledWith('org', 'lena', 0.0005, expect.any(String));
    expect(again).toMatchObject({ status: 'sent', amount_btc: 0.0005 });
    expect(payouts().map(p => p.effect_key)).toEqual(['refund:a1:pi1', 'refund:a1:pi2']);
    expect(db.tables[ORDERS].map(o => o.status)).toEqual(['refunded', 'refunded']);
  });

  it('a refund with no answer leaves the ticket alone and is not sent again', async () => {
    sendToRecipient.mockResolvedValueOnce(UNCONFIRMED);
    const { ctx, db, payouts } = refundWorld();

    await expect(refund(ctx)).rejects.toMatchObject({ code: 'unconfirmed' });
    expect(db.tables[TICKETS][0]).toMatchObject({ payment_status: 'paid' });
    for (const method of ['lightning', 'other'] as const) {
      await expect(refund(ctx, method)).rejects.toMatchObject({ code: 'unconfirmed' });
    }
    expect(sendToRecipient).toHaveBeenCalledTimes(1);

    // The organizer finds it in their wallet: the ticket is cancelled now.
    await settleUnconfirmedPayout(ctx, { payoutId: payouts()[0].id as string, arrived: true });
    expect(payouts()[0]).toMatchObject({ status: 'sent' });
    expect(db.tables[TICKETS][0]).toMatchObject({ payment_status: 'refunded' });
    expect(db.tables[ORDERS][0]).toMatchObject({ status: 'refunded' });
    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ title: 'Ticket refunded' }));
  });

  it('keeps a record when the money went back but the ticket could not be cancelled, and finishes without sending again', async () => {
    sendToRecipient.mockResolvedValue({ ok: true, paymentHash: 'h3' });
    const { ctx, db, payouts, rpcErrors } = refundWorld();
    rpcErrors.push({ message: 'could not serialize access' });

    await expect(refund(ctx)).rejects.toMatchObject({ code: 'invalid' });
    expect(payouts()).toEqual([
      expect.objectContaining({
        status: 'sent',
        payment_hash: 'h3',
        note: expect.stringMatching(/ticket was not cancelled/),
      }),
    ]);
    expect(db.tables[TICKETS][0]).toMatchObject({ payment_status: 'paid' });

    // Asked again: nothing is sent, the ticket is cancelled.
    const finished = await refund(ctx);
    expect(finished).toMatchObject({ id: payouts()[0].id, status: 'sent' });
    expect(sendToRecipient).toHaveBeenCalledTimes(1);
    expect(payouts()).toHaveLength(1);
    expect(db.tables[TICKETS][0]).toMatchObject({ payment_status: 'refunded' });
    expect(db.tables[ORDERS][0]).toMatchObject({ status: 'refunded' });
  });

  it('given back another way: recorded once, and the person is told so, not "paid you"', async () => {
    const { ctx, db, payouts } = refundWorld();
    const payout = await refund(ctx, 'other');
    expect(payout).toMatchObject({ method: 'other', status: 'sent', amount_btc: 0.0002 });
    expect(db.tables[TICKETS][0]).toMatchObject({ payment_status: 'refunded' });
    expect(sendToRecipient).not.toHaveBeenCalled();
    expect(dispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Ticket refunded',
        message: expect.stringMatching(/ticket was cancelled.*gave the money back/),
      })
    );
    await expect(refund(ctx, 'other')).rejects.toMatchObject({ code: 'not_found' });
    expect(payouts()).toHaveLength(1);
  });

  describe('a guest who bought without an account', () => {
    const GUEST = { ...TICKET, user_id: null, transaction_id: 'pi9' };
    const PAID_BY_GUEST = intent('pi9', 0.0003, daysFromNow(-1), null);

    it('is refunded another way: recorded with what they paid, no one to notify', async () => {
      const { ctx, rpc, payouts } = refundWorld(GUEST, [PAID_BY_GUEST]);
      const payout = await refund(ctx, 'other');
      expect(rpc()).toEqual([['refund_ticket', { p_event_id: 'e1', p_attendee_id: 'a1' }]]);
      expect(payouts()[0]).toMatchObject({
        recipient_user_id: null,
        amount_btc: 0.0003,
        method: 'other',
        status: 'sent',
      });
      expect(payout).toMatchObject({ kind: 'refund' });
      expect(dispatch).not.toHaveBeenCalled();
    });

    it('cannot be sent Bitcoin: there is no wallet on record', async () => {
      const { ctx, rpc } = refundWorld(GUEST, [PAID_BY_GUEST]);
      await expect(refund(ctx)).rejects.toThrow(/no wallet on record/);
      expect(sendToRecipient).not.toHaveBeenCalled();
      expect(rpc()).toEqual([]);
    });
  });
});
