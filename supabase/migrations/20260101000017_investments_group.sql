-- A budget group for money invested, apart from cash savings ('savings'). Run this on its own, then run
-- 20260101000018_move_investments.sql in a second run: a new enum value cannot be used in the transaction that adds it.
-- Safe to run more than once.
alter type public.category_group_t add value if not exists 'investments';
