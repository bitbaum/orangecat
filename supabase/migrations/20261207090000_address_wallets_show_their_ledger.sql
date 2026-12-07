-- A plain-address wallet shows its balance and transactions unless its owner
-- turns that off.
--
-- 20260917080000 made the ledger opt-in for every wallet, on the reasoning that
-- the JOIN (this address belongs to this person) was the private part. For a
-- plain address that join is already published: the wallet's page prints the
-- address under the owner's name so it can be paid, and anyone who has an
-- address can read its balance and history from the chain. Keeping the ledger
-- off only sent the visitor to a block explorer to paste it in.
--
-- So createWallet now starts a plain address with the switch ON, and this
-- brings the wallets that already exist in line with it. The owner's switch is
-- unchanged and still decides.
--
-- Extended keys are deliberately NOT touched. Their page shows no address at
-- all (each payer is handed a freshly derived one), so their history cannot be
-- found from outside, and publishing it is a real disclosure that stays the
-- owner's to make.
UPDATE public.wallets
   SET open_accounting = true
 WHERE wallet_type = 'address'
   AND is_active
   AND NOT open_accounting;

COMMENT ON COLUMN public.wallets.open_accounting IS
  'Owner''s switch: show this wallet''s balance and recent transactions on its public page. Starts true for a plain address, false for an extended key (see createWallet).';
