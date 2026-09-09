-- 0003: reconciliation_results was the one table that missed the `payload jsonb`
-- column the other 21 carry.
--
-- This is a value-level seam, not a type error: `reconciliationRow` writes
-- `payload: r` and `reconciliationFromRow` reads it back through `payloadOf`,
-- but the table had no such column. It compiled, and it passed every test that
-- used the in-memory transport. It only failed the moment the seed ran against
-- the real schema — and then it failed on the WRITE, hiding the fact that every
-- READ would also have returned null.
alter table crosscourse.reconciliation_results
  add column if not exists payload jsonb not null default '{}'::jsonb;

notify pgrst, 'reload schema';
