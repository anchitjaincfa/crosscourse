-- Crosscourse — 0002_invariants
--
-- Two invariants that must not depend on application code remembering them:
--   1. A frozen forecast snapshot is immutable after insert.
--   2. A journal balances to zero per currency.
--
-- Both are stated in docs/AGENT-CONTRACT.md. A constraint that only lives in
-- TypeScript is a convention; a constraint in the database is an invariant.

-- ------------------------------------------------ 1. frozen means immutable

create or replace function crosscourse.forecast_snapshot_is_immutable()
returns trigger
language plpgsql
as $$
begin
  raise exception
    'FROZEN_SNAPSHOT: forecast snapshot % is frozen and cannot be % (create a new forecast instead)',
    coalesce(old.id, '?'), lower(tg_op)
    using errcode = 'restrict_violation';
end;
$$;

drop trigger if exists forecast_snapshots_immutable on crosscourse.forecast_snapshots;
create trigger forecast_snapshots_immutable
  before update or delete on crosscourse.forecast_snapshots
  for each row execute function crosscourse.forecast_snapshot_is_immutable();

-- ------------------------------------------- 2. journals balance per currency

-- Signed minor units, cast to exact `numeric` only to sum them. The stored
-- values remain decimal minor-unit text; nothing is ever rounded here.
create or replace function crosscourse.journal_must_balance()
returns trigger
language plpgsql
as $$
declare
  offending record;
  target_entry text := coalesce(new.journal_entry_id, old.journal_entry_id);
begin
  select p.currency, sum(p.amount_minor::numeric) as total
    into offending
    from crosscourse.journal_postings p
   where p.journal_entry_id = target_entry
   group by p.currency
  having sum(p.amount_minor::numeric) <> 0
   limit 1;

  if found then
    raise exception
      'journal % does not balance: currency % sums to % (a journal must sum to zero per currency)',
      target_entry, offending.currency, offending.total
      using errcode = 'check_violation';
  end if;

  return null;
end;
$$;

drop trigger if exists journal_postings_balance on crosscourse.journal_postings;
create constraint trigger journal_postings_balance
  after insert or update or delete on crosscourse.journal_postings
  deferrable initially deferred
  for each row execute function crosscourse.journal_must_balance();

-- ------------------------------------------------------------------ grants

grant usage on schema crosscourse to anon, authenticated, service_role;
grant select, insert, update, delete on all tables in schema crosscourse
  to anon, authenticated, service_role;
alter default privileges in schema crosscourse
  grant select, insert, update, delete on tables to anon, authenticated, service_role;
