-- Two more budget sections for money that is not spending: savings and investments (net paid in), and capital
-- purchases such as a property deposit. Their categories are expense-kind, so money paid out counts as positive.
-- Safe to run more than once.
alter type public.category_group_t add value if not exists 'savings';
alter type public.category_group_t add value if not exists 'capital';
