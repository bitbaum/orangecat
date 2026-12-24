-- Starting a research project failed for everybody, whatever they typed.
--
-- wallet_address had to be there, and the app stopped writing it when a
-- project's wallet became a row of its own. And the goal was kept as a whole
-- number of bitcoin, so 5,000 francs (0.06) became 0 and was refused.
--
-- Safe to run twice.
ALTER TABLE public.research_entities ALTER COLUMN wallet_address DROP NOT NULL;
ALTER TABLE public.research_entities ALTER COLUMN funding_goal_btc TYPE numeric(18,8);
