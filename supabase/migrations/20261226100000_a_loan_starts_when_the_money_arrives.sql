-- A loan starts when the money arrives, and shrinks as it is paid back.
--
-- Accepting an offer wrote a completed payment and a new debt in the same
-- second, though nobody had sent anything, and either side could do it. Now
-- accepting asks the lender for the money with a payment request, so it can be
-- sent any way the borrower takes. What happens to the loan hangs on that
-- request, in the same transaction that closes it:
--   paid                -> the payment counts, the loan's balance falls, and a
--                          lender's offer becomes a debt owed to that lender
--   declined, cancelled -> the payment failed and the offer is off
-- Paying back is the same request the other way round.
--
-- migration-safety: contract-ok: the previous release loses only the step this
-- replaces (recording a loan payment by hand); columns are nullable.
--
-- Rollback: DROP TRIGGER loan_follows_its_payment_request ON payment_requests;
--   DROP FUNCTION loan_follows_its_payment_request(); drop the two columns.

ALTER TABLE public.payment_requests
  ADD COLUMN IF NOT EXISTS loan_payment_id UUID REFERENCES public.loan_payments(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX IF NOT EXISTS payment_requests_one_per_loan_payment
  ON public.payment_requests (loan_payment_id) WHERE loan_payment_id IS NOT NULL;

-- Who the money is owed to, when that is somebody here.
ALTER TABLE public.loans
  ADD COLUMN IF NOT EXISTS lender_id UUID REFERENCES auth.users(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_loans_lender ON public.loans (lender_id) WHERE lender_id IS NOT NULL;

DROP POLICY IF EXISTS "Lenders can view the loans they gave" ON public.loans;
CREATE POLICY "Lenders can view the loans they gave" ON public.loans
  FOR SELECT TO authenticated USING (lender_id = (SELECT auth.uid()));

-- One open offer per person and loan is the rule. The old one also allowed only
-- one rejected or cancelled offer ever, so a second refusal failed.
ALTER TABLE public.loan_offers DROP CONSTRAINT IF EXISTS loan_offers_loan_id_offerer_id_status_key;
CREATE UNIQUE INDEX IF NOT EXISTS loan_offers_one_open_per_person
  ON public.loan_offers (loan_id, offerer_id) WHERE status = 'pending';

-- A request that moves a loan is written by the server only.
DROP POLICY IF EXISTS payment_requests_insert_own ON public.payment_requests;
CREATE POLICY payment_requests_insert_own ON public.payment_requests FOR INSERT TO authenticated WITH CHECK (
  requester_id = (SELECT auth.uid()) AND status = 'pending' AND paid_intent_id IS NULL AND paid_at IS NULL
  AND claimed_at IS NULL AND claimed_method IS NULL AND loan_payment_id IS NULL);

-- So is the record of a loan payment: neither side may write "completed".
REVOKE INSERT, UPDATE, DELETE ON public.loan_payments FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.loan_follows_its_payment_request()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  pay public.loan_payments%ROWTYPE;
  source public.loans%ROWTYPE;
  offer public.loan_offers%ROWTYPE;
  lender TEXT;
  rest NUMERIC;
BEGIN
  -- The payment's own status is the lock: it leaves 'pending' once.
  UPDATE public.loan_payments
     SET status = CASE WHEN NEW.status = 'paid' THEN 'completed' ELSE 'failed' END,
         processed_at = now()
   WHERE id = NEW.loan_payment_id AND status = 'pending'
  RETURNING * INTO pay;
  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  IF NEW.status <> 'paid' THEN
    UPDATE public.loan_offers SET status = 'cancelled', updated_at = now()
     WHERE id = pay.offer_id AND status = 'accepted';
    RETURN NEW;
  END IF;

  SELECT * INTO source FROM public.loans WHERE id = pay.loan_id FOR UPDATE;
  rest := GREATEST(source.remaining_balance - pay.amount, 0);
  UPDATE public.loans
     SET remaining_balance = rest,
         status = CASE
           WHEN rest > 0 THEN status
           WHEN pay.payment_type = 'refinance' THEN 'refinanced'
           ELSE 'paid_off' END,
         paid_off_at = CASE WHEN rest > 0 THEN paid_off_at ELSE now() END,
         updated_at = now()
   WHERE id = source.id;

  IF pay.payment_type = 'refinance' THEN
    SELECT * INTO offer FROM public.loan_offers WHERE id = pay.offer_id;
    SELECT left(COALESCE(NULLIF(name, ''), username), 100) INTO lender
      FROM public.profiles WHERE id = pay.payer_id;
    INSERT INTO public.loans (
      user_id, actor_id, title, description, loan_type, original_amount, remaining_balance, amount,
      interest_rate, currency, lender_name, lender_id, origination_date, maturity_date, status,
      is_public, show_on_profile, is_negotiable
    ) VALUES (
      source.user_id, source.actor_id, left('Loan from ' || COALESCE(lender, 'a lender'), 200),
      left(source.title, 200), 'existing_refinance', pay.amount, pay.amount, pay.amount,
      offer.interest_rate, pay.currency, lender, pay.payer_id, CURRENT_DATE,
      (CURRENT_DATE + make_interval(months => offer.term_months))::date, 'active',
      false, false, false
    );
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.loan_follows_its_payment_request() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS loan_follows_its_payment_request ON public.payment_requests;
CREATE TRIGGER loan_follows_its_payment_request
  AFTER UPDATE OF status ON public.payment_requests
  FOR EACH ROW
  WHEN (NEW.loan_payment_id IS NOT NULL AND OLD.status = 'pending' AND NEW.status <> 'pending')
  EXECUTE FUNCTION public.loan_follows_its_payment_request();
