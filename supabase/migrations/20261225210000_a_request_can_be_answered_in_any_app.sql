-- A request can be answered in any app, not only with Bitcoin.
--
-- Twint, PayPal or a bank transfer settle where OrangeCat cannot look. So the
-- payer says they paid (claimed_at, claimed_method) and the person who asked
-- says it arrived, which is what marks the request paid. A claim is testimony
-- and changes nothing by itself: the only one who can close the request as
-- paid is the one who would lose by saying so wrongly.
--
-- shares_details: the asker saw, before sending, that the person asked gets
-- the details behind "on request" (a Twint number). Requests made before this
-- column never said so, and stay false.
--
-- Rollback: ALTER TABLE public.payment_requests DROP COLUMN claimed_at,
--   DROP COLUMN claimed_method, DROP COLUMN shares_details;

ALTER TABLE public.payment_requests
  ADD COLUMN IF NOT EXISTS claimed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS claimed_method TEXT CHECK (char_length(claimed_method) <= 40),
  ADD COLUMN IF NOT EXISTS shares_details BOOLEAN NOT NULL DEFAULT false;

-- A claim is written by the server for the payer. Column grants from
-- 20261224165000 already keep it out of an UPDATE; this keeps it out of an INSERT.
DROP POLICY IF EXISTS payment_requests_insert_own ON public.payment_requests;
CREATE POLICY payment_requests_insert_own ON public.payment_requests FOR INSERT TO authenticated WITH CHECK (
  requester_id = (SELECT auth.uid()) AND status = 'pending' AND paid_intent_id IS NULL AND paid_at IS NULL
  AND claimed_at IS NULL AND claimed_method IS NULL);
