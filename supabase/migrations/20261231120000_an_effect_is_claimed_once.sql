-- An effect is claimed in the database before money moves, and once.
--
-- 1. event_payouts.effect_key: what a payment is for ("this crew fee", "the
--    refund of this purchase"). The server writes the row with its key BEFORE
--    it asks the wallet to pay, and the index lets one such row exist per key
--    while it is pending, unconfirmed or sent. A second request for the same
--    effect finds the key taken and sends nothing. A failed payment frees it.
--    Rows from before this have no key and are left as they are; the server
--    still reads them.
--
--    event_payouts_one_refund (one sent refund per ticket) goes: a ticket that
--    was refunded, bought again and refunded again is two refunds of two
--    purchases, and that index refused to record the second after it was paid.
--    The key, which names the purchase, takes its place. Nothing reads the old
--    index by name, and the previous release runs unchanged without it.
--
-- 2. payment_intents.onchain_txid: the Bitcoin transaction an order was
--    settled by. One transaction settles one order on an address, so a second
--    order shown the same address is not marked paid by the first one's money.
--
-- 3. project_support: a signed-in person writes a row in their own name or in
--    nobody's (the app's "anonymous"), not in somebody else's.
--
-- Rollback:
--   DROP INDEX IF EXISTS public.event_payouts_one_effect;
--   ALTER TABLE public.event_payouts DROP COLUMN IF EXISTS effect_key;
--   CREATE UNIQUE INDEX IF NOT EXISTS event_payouts_one_refund
--     ON public.event_payouts (attendee_id) WHERE kind = 'refund' AND status = 'sent';
--   DROP INDEX IF EXISTS public.payment_intents_one_order_per_transaction;
--   ALTER TABLE public.payment_intents DROP COLUMN IF EXISTS onchain_txid;
--   DROP POLICY IF EXISTS "Authenticated users can create support" ON public.project_support;
--   CREATE POLICY "Authenticated users can create support" ON public.project_support
--     FOR INSERT WITH CHECK (auth.role() = 'authenticated');

------------------------------------------------------------------------------
-- 1. One payment per effect.
------------------------------------------------------------------------------

ALTER TABLE public.event_payouts ADD COLUMN IF NOT EXISTS effect_key text;

COMMENT ON COLUMN public.event_payouts.effect_key IS
  'What this payment is for (a crew fee, the refund of one purchase). Written before the money moves; one row per key may be pending, unconfirmed or sent.';

CREATE UNIQUE INDEX IF NOT EXISTS event_payouts_one_effect
  ON public.event_payouts (effect_key)
  WHERE effect_key IS NOT NULL AND status IN ('pending', 'unconfirmed', 'sent');

DROP INDEX IF EXISTS public.event_payouts_one_refund;

------------------------------------------------------------------------------
-- 2. One order per Bitcoin transaction on an address.
------------------------------------------------------------------------------

ALTER TABLE public.payment_intents ADD COLUMN IF NOT EXISTS onchain_txid text;

COMMENT ON COLUMN public.payment_intents.onchain_txid IS
  'The Bitcoin transaction this order was settled by. A transaction settles one order on an address.';

CREATE UNIQUE INDEX IF NOT EXISTS payment_intents_one_order_per_transaction
  ON public.payment_intents (onchain_address, onchain_txid)
  WHERE onchain_txid IS NOT NULL;

------------------------------------------------------------------------------
-- 3. Support is written in one's own name, or in nobody's.
------------------------------------------------------------------------------

DROP POLICY IF EXISTS "Authenticated users can create support" ON public.project_support;
CREATE POLICY "Authenticated users can create support" ON public.project_support
  FOR INSERT WITH CHECK (
    auth.role() = 'authenticated'
    AND (user_id IS NULL OR user_id = (SELECT auth.uid()))
  );
