-- A debt stays until it is paid.
--
-- The loan a borrower owes is a row the borrower owns, like any other page of
-- theirs, so they could delete it or lower what is left, and the lender lost
-- the only record. The terms and the balance now move with payments alone
-- (loan_follows_its_payment_request), and the row goes only once it is paid.
-- The same for a listing whose money is on its way: deleting it would drop the
-- payment, and "It arrived" would create no debt.
--
-- Only what a signed-in person does directly is refused. The server, the
-- payment trigger and closing an account are not.
--
-- migration-safety: contract-ok: no column changes; nothing the previous
-- release does to a loan without a lender is refused.
--
-- Rollback: DROP TRIGGER a_debt_stays ON public.loans; DROP FUNCTION a_debt_stays();

CREATE OR REPLACE FUNCTION public.a_debt_stays()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.lender_id IS NOT NULL THEN
      RAISE EXCEPTION 'Only a payment makes somebody a lender.' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'DELETE' THEN
    IF OLD.lender_id IS NOT NULL AND OLD.remaining_balance > 0 THEN
      RAISE EXCEPTION 'This loan is not paid back yet.' USING ERRCODE = '42501';
    END IF;
    IF EXISTS (SELECT 1 FROM public.loan_payments WHERE loan_id = OLD.id AND status = 'pending') THEN
      RAISE EXCEPTION 'Money for this loan is on its way.' USING ERRCODE = '42501';
    END IF;
    RETURN OLD;
  END IF;

  IF NEW.lender_id IS DISTINCT FROM OLD.lender_id OR (
    OLD.lender_id IS NOT NULL AND
    (NEW.user_id, NEW.actor_id, NEW.original_amount, NEW.remaining_balance, NEW.amount, NEW.currency,
     NEW.interest_rate, NEW.maturity_date, NEW.lender_name, NEW.loan_type, NEW.status, NEW.paid_off_at)
    IS DISTINCT FROM
    (OLD.user_id, OLD.actor_id, OLD.original_amount, OLD.remaining_balance, OLD.amount, OLD.currency,
     OLD.interest_rate, OLD.maturity_date, OLD.lender_name, OLD.loan_type, OLD.status, OLD.paid_off_at)
  ) THEN
    RAISE EXCEPTION 'What is owed changes with payments only.' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS a_debt_stays ON public.loans;
CREATE TRIGGER a_debt_stays
  BEFORE INSERT OR UPDATE OR DELETE ON public.loans
  FOR EACH ROW EXECUTE FUNCTION public.a_debt_stays();
