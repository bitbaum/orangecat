-- Plans paid here and started in another of our apps (Heidi, Loki).
--
-- One row per payment for such a plan. It is written when the payment starts,
-- with the order the buyer came with, and it stays until the other app has
-- answered that the plan is running: a message that does not arrive is sent
-- again, so nobody pays for something that never starts.
--
-- migration-safety: contract-ok: one new table, nothing existing is touched.
--
-- Rollback: DROP TABLE public.plan_deliveries;

CREATE TABLE IF NOT EXISTS public.plan_deliveries (
  payment_intent_id UUID PRIMARY KEY REFERENCES public.payment_intents(id) ON DELETE CASCADE,
  app TEXT NOT NULL CHECK (app IN ('heidi', 'loki')),
  plan TEXT NOT NULL CHECK (char_length(plan) BETWEEN 1 AND 40),
  days INTEGER NOT NULL CHECK (days BETWEEN 1 AND 3660),
  price NUMERIC(20, 8) NOT NULL CHECK (price >= 0),
  currency TEXT NOT NULL CHECK (char_length(currency) BETWEEN 3 AND 10),
  -- The order the other app made for this buyer. Loki needs none.
  order_ref TEXT CHECK (char_length(order_ref) BETWEEN 8 AND 100),
  -- Null: not paid yet.
  paid_at TIMESTAMPTZ,
  -- The other app has said the plan is running.
  delivered_at TIMESTAMPTZ,
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  next_attempt_at TIMESTAMPTZ,
  last_error TEXT CHECK (char_length(last_error) <= 400),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS plan_deliveries_due ON public.plan_deliveries (next_attempt_at)
  WHERE paid_at IS NOT NULL AND delivered_at IS NULL;

-- No policies: only the server reads or writes these.
ALTER TABLE public.plan_deliveries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.plan_deliveries FROM anon, authenticated;
GRANT ALL ON public.plan_deliveries TO service_role;
