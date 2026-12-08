-- Barter is a contract, and each thing owed under it is tracked like a payment.
--
-- A maker builds a website for a winery and is paid one bottle a month for
-- three years instead of money. Neither side holds a wallet for this, so it
-- is not an entity (the admission test in src/config/entity-registry.ts): it
-- is an agreement between two actors, which is what public.contracts already
-- is (party A, party B, typed terms, draft → proposed → active → completed).
-- Barter becomes one more contract_type, and what each side owes becomes a
-- row here: due, delivered (the giver says so), confirmed (the receiver says
-- so). Confirmed by both = delivered_at and confirmed_at are both set.
--
-- Writes are SYSTEM writes. Both parties have an interest in every status, so
-- neither may set one directly: src/domain/barter/ checks that the caller is
-- the right party for the step and writes through the service role. Parties
-- only READ, through is_contract_party().
--
-- A deleted account keeps the other person's record: every reference to an
-- actor or a user is ON DELETE SET NULL, as 20261112203000 set for contracts.
--
-- Rollback:
--   DROP TABLE public.contract_deliveries;
--   DROP FUNCTION public.is_contract_party(uuid);
--   restore the two constraints and the insert policy below to their old text.

-- 1. Barter is a contract type.
ALTER TABLE public.contracts DROP CONSTRAINT IF EXISTS contracts_contract_type_check;
ALTER TABLE public.contracts ADD CONSTRAINT contracts_contract_type_check CHECK (
  contract_type = ANY (ARRAY['employment', 'service', 'rental', 'partnership', 'membership', 'barter'])
);

-- 2. A contract is only ever created as a draft or a proposal. The old policy
--    checked only created_by, so one PostgREST call could insert a contract
--    already 'active' in another person's name. The table had zero rows when
--    this shipped; the app has only ever inserted 'proposed'.
DROP POLICY IF EXISTS "Users can create contracts" ON public.contracts;
CREATE POLICY "Users can create contracts" ON public.contracts
  FOR INSERT TO authenticated
  WITH CHECK (created_by = auth.uid() AND status IN ('draft', 'proposed'));

-- 3. Who may read a contract's rows: a person holding either party's actor.
CREATE OR REPLACE FUNCTION public.is_contract_party(p_contract_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.contracts c
    JOIN public.actors a
      ON a.id IN (c.party_a_actor_id, c.party_b_actor_id)
    WHERE c.id = p_contract_id
      AND a.user_id = auth.uid()
  );
$$;

REVOKE ALL ON FUNCTION public.is_contract_party(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.is_contract_party(uuid) TO authenticated;

-- 4. What each side owes, one row per delivery.
CREATE TABLE IF NOT EXISTS public.contract_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contract_id uuid NOT NULL REFERENCES public.contracts(id) ON DELETE CASCADE,
  from_actor_id uuid REFERENCES public.actors(id) ON DELETE SET NULL,
  to_actor_id uuid REFERENCES public.actors(id) ON DELETE SET NULL,
  seq integer NOT NULL CHECK (seq >= 1),
  what text NOT NULL CHECK (char_length(what) BETWEEN 1 AND 200),
  due_on date NOT NULL,
  status text NOT NULL DEFAULT 'due' CHECK (status IN ('due', 'delivered', 'confirmed')),
  delivered_at timestamptz,
  delivered_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  confirmed_at timestamptz,
  confirmed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  -- A status says no more than its stamps: confirmed means both were stamped.
  CONSTRAINT contract_deliveries_stamps CHECK (
    (status = 'due' AND delivered_at IS NULL AND confirmed_at IS NULL)
    OR (status = 'delivered' AND delivered_at IS NOT NULL AND confirmed_at IS NULL)
    OR (status = 'confirmed' AND delivered_at IS NOT NULL AND confirmed_at IS NOT NULL)
  ),
  CONSTRAINT contract_deliveries_one_per_slot UNIQUE (contract_id, from_actor_id, seq)
);

CREATE INDEX IF NOT EXISTS idx_contract_deliveries_contract
  ON public.contract_deliveries (contract_id, due_on);

ALTER TABLE public.contract_deliveries ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.contract_deliveries FROM anon;
REVOKE INSERT, UPDATE, DELETE ON public.contract_deliveries FROM authenticated;
GRANT SELECT ON public.contract_deliveries TO authenticated;
GRANT ALL ON public.contract_deliveries TO service_role;

DROP POLICY IF EXISTS contract_deliveries_parties_read ON public.contract_deliveries;
CREATE POLICY contract_deliveries_parties_read ON public.contract_deliveries
  FOR SELECT TO authenticated
  USING (public.is_contract_party(contract_id));
