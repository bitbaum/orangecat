-- A bank account can be scanned.
--
-- A banking app fills in a transfer from a code, but the code needs more than
-- the IBAN: the name on the account and, for a Swiss one, the postal address.
-- They belong to the way to be paid, so they are kept on its row and shown to
-- whoever may see its handle, never to anyone else.
--
-- Its shape is the app's (AccountHolder in src/config/payment-methods.ts); here
-- it is only kept an object of a sane size.
--
-- Rollback: ALTER TABLE public.payment_methods DROP COLUMN holder;

ALTER TABLE public.payment_methods ADD COLUMN IF NOT EXISTS holder JSONB;
ALTER TABLE public.payment_methods DROP CONSTRAINT IF EXISTS payment_methods_holder_check;
ALTER TABLE public.payment_methods ADD CONSTRAINT payment_methods_holder_check
  CHECK (holder IS NULL OR (jsonb_typeof(holder) = 'object' AND char_length(holder::text) <= 600));
