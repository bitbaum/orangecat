-- A payment made in any app is a payment: an order, a contribution, a ticket.
--
-- A listing showed its owner's Twint or bank account, and paying that way left
-- nothing behind: no order, no stock change, nothing added to what a project
-- raised. Now the payer says "I've paid", the person paid says "It arrived",
-- and from there it is settled like any other payment.
--
-- payment_method 'direct' = settled where OrangeCat cannot look. Such a row has
-- no invoice, address or receiving wallet; direct_method names the app, and
-- stated_amount/stated_currency keep the figure in the money it was paid in
-- (amount_btc is what that was worth when it was reported).
--
-- migration-safety: contract-ok: both CHECKs are replaced by wider ones and the
-- columns are nullable, so the previous release keeps working.
--
-- Rollback: delete no rows; re-create the two CHECKs as they were once no
--   'direct' row and no handle over 160 characters exists.

ALTER TABLE public.payment_intents
  ADD COLUMN IF NOT EXISTS direct_method TEXT CHECK (char_length(direct_method) <= 40),
  ADD COLUMN IF NOT EXISTS stated_amount NUMERIC(20, 8) CHECK (stated_amount > 0),
  ADD COLUMN IF NOT EXISTS stated_currency TEXT CHECK (char_length(stated_currency) <= 10);

ALTER TABLE public.payment_intents DROP CONSTRAINT IF EXISTS payment_intents_payment_method_check;
ALTER TABLE public.payment_intents ADD CONSTRAINT payment_intents_payment_method_check
  CHECK (payment_method IN ('nwc', 'lightning_address', 'onchain', 'direct'));

ALTER TABLE public.payment_intents DROP CONSTRAINT IF EXISTS payment_intents_direct_names_its_app;
ALTER TABLE public.payment_intents ADD CONSTRAINT payment_intents_direct_names_its_app
  CHECK ((payment_method = 'direct') = (direct_method IS NOT NULL));

-- A Zcash address that carries every kind of receiver is 213 characters long.
ALTER TABLE public.payment_methods DROP CONSTRAINT IF EXISTS payment_methods_handle_check;
ALTER TABLE public.payment_methods ADD CONSTRAINT payment_methods_handle_check
  CHECK (char_length(handle) BETWEEN 1 AND 300);

-- Public totals. A listing without a linked Bitcoin wallet showed no total at
-- all, because the wallet link is where "private" is set. A direct payment has
-- no wallet, so it counts unless the owner made the listing's money private.
CREATE OR REPLACE FUNCTION get_entities_funding_stats(
  p_entity_type text,
  p_entity_ids uuid[]
)
RETURNS TABLE (
  entity_id uuid,
  total_btc numeric,
  contributor_count bigint,
  named_supporter_count bigint
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    c.entity_id,
    COALESCE(SUM(c.amount_btc), 0)::numeric AS total_btc,
    COUNT(*)::bigint AS contributor_count,
    COUNT(*) FILTER (WHERE c.is_anonymous = false)::bigint AS named_supporter_count
  FROM contributions c
  JOIN payment_intents pi ON pi.id = c.payment_intent_id
  WHERE c.entity_type = p_entity_type
    AND c.entity_id = ANY(p_entity_ids)
    AND pi.status = 'paid'
    AND COALESCE(
      (
        SELECT ew.visibility
        FROM entity_wallets ew
        WHERE ew.entity_type = c.entity_type
          AND ew.entity_id = c.entity_id
          AND ew.is_primary = true
        ORDER BY ew.created_at
        LIMIT 1
      ),
      CASE WHEN pi.payment_method = 'direct' THEN 'public' ELSE 'private' END
    ) <> 'private'
  GROUP BY c.entity_id;
$$;

-- One definition: the single-entity total is the batch total of one. A row is
-- always returned for a listing whose money is not private, as before.
CREATE OR REPLACE FUNCTION get_entity_funding_stats(
  p_entity_type text,
  p_entity_id uuid
)
RETURNS TABLE (
  total_btc numeric,
  contributor_count bigint,
  named_supporter_count bigint
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  SELECT s.total_btc, s.contributor_count, s.named_supporter_count
  FROM get_entities_funding_stats(p_entity_type, ARRAY[p_entity_id]) s;

  IF NOT FOUND AND EXISTS (
    SELECT 1 FROM (
      SELECT ew.visibility
      FROM entity_wallets ew
      WHERE ew.entity_type = p_entity_type
        AND ew.entity_id = p_entity_id
        AND ew.is_primary = true
      ORDER BY ew.created_at
      LIMIT 1
    ) link WHERE link.visibility <> 'private'
  ) THEN
    RETURN QUERY SELECT 0::numeric, 0::bigint, 0::bigint;
  END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION get_entities_funding_stats(text, uuid[]) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION get_entity_funding_stats(text, uuid) TO anon, authenticated;
