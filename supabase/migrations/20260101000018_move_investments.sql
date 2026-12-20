-- Moves the category named "Investments" from cash savings to the new investments group. Run after
-- 20260101000017_investments_group.sql. Safe to run more than once. Other categories can be moved in Budget > Settings.
update public.categories set "group" = 'investments' where "group" = 'savings' and lower(name) = 'investments';
