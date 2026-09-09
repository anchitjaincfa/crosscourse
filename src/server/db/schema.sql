-- Crosscourse — full schema for the `crosscourse` Postgres schema.
--
-- This file is the concatenation of `migrations/0001_core.sql` and
-- `migrations/0002_invariants.sql`, in order. It is the readable reference; the
-- migrations are what actually ran (and what a rebuild should run). Both were
-- applied to Supabase project lhpwdandqrebncxablhe.
--
-- The three properties this schema exists to guarantee, all verified live
-- against the project before this file was committed:
--
--   1. Re-importing the same transaction file inserts ZERO rows.
--      -> unique index `ledger_event_keys_six_part_uniq` on the FULL six-part
--         TransactionKey. transactionId alone is not sufficient.
--   2. A frozen forecast snapshot cannot be edited.
--      -> trigger `forecast_snapshots_immutable` rejects UPDATE and DELETE.
--   3. A journal balances to zero PER CURRENCY.
--      -> deferred constraint trigger `journal_postings_balance`.
--
-- And two properties enforced by shape rather than by trigger:
--   - Every money column is `text` holding a decimal minor-unit string beside a
--     `currency char(3)`. There is no float, real, double precision or numeric
--     money column in this schema.
--   - Every table carries an indexed `tenant_id`.

-- Crosscourse — 0001_core
--
-- Tables live in the `crosscourse` schema, which already exists and is exposed
-- to PostgREST.
--
-- MONEY DISCIPLINE (non-negotiable):
--   Every money column is `text` holding a DECIMAL MINOR-UNIT STRING ("1999" =
--   $19.99) beside a `currency char(3)`. There is no `float`, `real`,
--   `double precision` or bare `numeric` money column anywhere in this schema.
--   `numeric` appears only inside the journal-balance trigger, which casts the
--   text minor units to exact integers to sum them.
--
-- TENANCY:
--   Every table carries `tenant_id text not null` and every table has an index
--   whose leading column is `tenant_id`. The repository layer never issues a
--   query without a tenant predicate; these indexes make that cheap.
--
-- SHAPE:
--   Scoping keys, money and idempotency keys are real columns. The remainder of
--   each domain object is stored in `payload jsonb` exactly as the
--   `@/contracts` type defines it. Money inside a payload is the contract's
--   `{ currency, minor }` string pair, so no float can enter through that door
--   either.

create schema if not exists crosscourse;

-- ------------------------------------------------------------------ tenancy

create table if not exists crosscourse.tenants (
  id            text primary key,
  tenant_id     text not null,
  name          text not null,
  created_at    timestamptz not null default now(),
  payload       jsonb not null default '{}'::jsonb,
  constraint tenants_self_scoped check (tenant_id = id)
);
create index if not exists tenants_tenant_idx on crosscourse.tenants (tenant_id);

create table if not exists crosscourse.users (
  id            text primary key,
  tenant_id     text not null,
  role          text not null check (role in ('operator','rights_holder','partner')),
  party_id      text,
  display_name  text not null,
  payload       jsonb not null default '{}'::jsonb,
  -- A non-operator identity without a party is an unscoped identity. Refuse it
  -- in the schema, not only in application code.
  constraint users_party_required_for_scoped_roles
    check (role = 'operator' or party_id is not null)
);
create index if not exists users_tenant_idx on crosscourse.users (tenant_id);
create index if not exists users_tenant_party_idx on crosscourse.users (tenant_id, party_id);

-- ------------------------------------------------------------------ catalog

create table if not exists crosscourse.courses (
  id               text primary key,
  tenant_id        text not null,
  title            text not null,
  source_platform  text not null,
  source_version   text not null,
  list_price_minor text not null,
  currency         char(3) not null,
  payload          jsonb not null,
  constraint courses_list_price_is_minor_units check (list_price_minor ~ '^-?[0-9]+$')
);
create index if not exists courses_tenant_idx on crosscourse.courses (tenant_id);

create table if not exists crosscourse.source_assets (
  id          text primary key,
  tenant_id   text not null,
  course_id   text not null,
  payload     jsonb not null
);
create index if not exists source_assets_tenant_idx on crosscourse.source_assets (tenant_id);
create index if not exists source_assets_tenant_course_idx on crosscourse.source_assets (tenant_id, course_id);

create table if not exists crosscourse.locale_markets (
  locale      text not null,
  tenant_id   text not null,
  currency    char(3) not null,
  payload     jsonb not null,
  primary key (tenant_id, locale)
);
create index if not exists locale_markets_tenant_idx on crosscourse.locale_markets (tenant_id);

-- ------------------------------------------------------------ opportunities

create table if not exists crosscourse.opportunities (
  id                text primary key,
  tenant_id         text not null,
  course_id         text not null,
  locale            text not null,
  stage             text not null check (stage in ('prospect','committed','archived')),
  assumption_set_id text not null,
  created_at        timestamptz not null default now(),
  payload           jsonb not null
);
create index if not exists opportunities_tenant_idx on crosscourse.opportunities (tenant_id);
create index if not exists opportunities_tenant_stage_idx on crosscourse.opportunities (tenant_id, stage);

create table if not exists crosscourse.editions (
  id              text primary key,
  tenant_id       text not null,
  opportunity_id  text not null,
  tier            text not null,
  channel         text not null,
  status          text not null,
  source_version  text not null,
  payload         jsonb not null
);
create index if not exists editions_tenant_idx on crosscourse.editions (tenant_id);
create index if not exists editions_tenant_opportunity_idx on crosscourse.editions (tenant_id, opportunity_id);

-- The audience-projection join. A rights_holder or partner may only ever reach
-- an edition (and everything hanging off it) through a row here. Operators do
-- not consult it. Without this table party scoping would have to be inferred
-- from payload contents, which is exactly how an unscoped read gets shipped.
create table if not exists crosscourse.edition_parties (
  tenant_id    text not null,
  edition_id   text not null,
  party_id     text not null,
  party_role   text not null,
  primary key (tenant_id, edition_id, party_id, party_role)
);
create index if not exists edition_parties_tenant_idx on crosscourse.edition_parties (tenant_id);
create index if not exists edition_parties_tenant_party_idx on crosscourse.edition_parties (tenant_id, party_id);

create table if not exists crosscourse.pipeline_stages (
  id           text primary key,
  tenant_id    text not null,
  edition_id   text not null,
  kind         text not null,
  status       text not null,
  cost_minor   text not null,
  currency     char(3) not null,
  payload      jsonb not null,
  constraint pipeline_stages_cost_is_minor_units check (cost_minor ~ '^-?[0-9]+$')
);
create index if not exists pipeline_stages_tenant_idx on crosscourse.pipeline_stages (tenant_id);
create index if not exists pipeline_stages_tenant_edition_idx on crosscourse.pipeline_stages (tenant_id, edition_id);

-- --------------------------------------------------------------------- rights

create table if not exists crosscourse.rights_declarations (
  id           text primary key,
  tenant_id    text not null,
  edition_id   text not null,
  right_kind   text not null,
  territory    text not null,
  state        text not null,
  term_from    date not null,
  term_to      date not null,
  payload      jsonb not null
);
create index if not exists rights_declarations_tenant_idx on crosscourse.rights_declarations (tenant_id);
create index if not exists rights_declarations_tenant_edition_idx on crosscourse.rights_declarations (tenant_id, edition_id);

create table if not exists crosscourse.asset_clearances (
  id               text primary key,
  tenant_id        text not null,
  edition_id       text not null,
  source_asset_id  text not null,
  status           text not null,
  payload          jsonb not null
);
create index if not exists asset_clearances_tenant_idx on crosscourse.asset_clearances (tenant_id);
create index if not exists asset_clearances_tenant_edition_idx on crosscourse.asset_clearances (tenant_id, edition_id);

create table if not exists crosscourse.voice_consents (
  id           text primary key,
  tenant_id    text not null,
  edition_id   text not null,
  state        text not null,
  payload      jsonb not null
);
create index if not exists voice_consents_tenant_idx on crosscourse.voice_consents (tenant_id);
create index if not exists voice_consents_tenant_edition_idx on crosscourse.voice_consents (tenant_id, edition_id);

create table if not exists crosscourse.offer_ownership (
  edition_id   text not null,
  tenant_id    text not null,
  payload      jsonb not null,
  primary key (tenant_id, edition_id)
);
create index if not exists offer_ownership_tenant_idx on crosscourse.offer_ownership (tenant_id);

-- ------------------------------------------------------------------ partners

create table if not exists crosscourse.partners (
  id           text primary key,
  tenant_id    text not null,
  locale       text not null,
  party_id     text,
  contactable  boolean not null default true,
  payload      jsonb not null
);
create index if not exists partners_tenant_idx on crosscourse.partners (tenant_id);
create index if not exists partners_tenant_locale_idx on crosscourse.partners (tenant_id, locale);

create table if not exists crosscourse.reviewers (
  id                text primary key,
  tenant_id         text not null,
  locale            text not null,
  hourly_rate_minor text not null,
  currency          char(3) not null,
  payload           jsonb not null,
  constraint reviewers_rate_is_minor_units check (hourly_rate_minor ~ '^-?[0-9]+$')
);
create index if not exists reviewers_tenant_idx on crosscourse.reviewers (tenant_id);
create index if not exists reviewers_tenant_locale_idx on crosscourse.reviewers (tenant_id, locale);

-- ----------------------------------------------------------------- forecasts

create table if not exists crosscourse.assumption_sets (
  id           text primary key,
  tenant_id    text not null,
  name         text not null,
  version      integer not null,
  payload      jsonb not null
);
create index if not exists assumption_sets_tenant_idx on crosscourse.assumption_sets (tenant_id);

-- A frozen forecast that can be edited is not frozen. Immutability is enforced
-- by a trigger in 0002, not by convention.
create table if not exists crosscourse.forecast_snapshots (
  id                    text primary key,
  tenant_id             text not null,
  opportunity_id        text not null,
  edition_id            text,
  as_of                 date not null,
  seed                  bigint not null,
  draws                 integer not null,
  engine_version        text not null,
  corpus_version        text not null,
  rule_snapshot_id      text not null,
  input_canonical_json  text not null,
  rule_canonical_json   text not null,
  sha256                text not null,
  result                jsonb not null,
  frozen_at             timestamptz not null default now(),
  payload               jsonb not null,
  constraint forecast_snapshots_sha256_shape check (sha256 ~ '^[0-9a-f]{64}$')
);
create index if not exists forecast_snapshots_tenant_idx on crosscourse.forecast_snapshots (tenant_id);
create index if not exists forecast_snapshots_tenant_opportunity_idx
  on crosscourse.forecast_snapshots (tenant_id, opportunity_id);

create table if not exists crosscourse.forecast_variances (
  id           text primary key,
  tenant_id    text not null,
  snapshot_id  text not null,
  cause        text not null,
  note         text not null,
  recorded_at  timestamptz not null default now()
);
create index if not exists forecast_variances_tenant_idx on crosscourse.forecast_variances (tenant_id);
create index if not exists forecast_variances_tenant_snapshot_idx
  on crosscourse.forecast_variances (tenant_id, snapshot_id);

create table if not exists crosscourse.experiments (
  id                text primary key,
  tenant_id         text not null,
  opportunity_id    text not null,
  decision          text not null,
  loss_limit_minor  text not null,
  currency          char(3) not null,
  payload           jsonb not null,
  constraint experiments_loss_limit_is_minor_units check (loss_limit_minor ~ '^-?[0-9]+$')
);
create index if not exists experiments_tenant_idx on crosscourse.experiments (tenant_id);

-- -------------------------------------------------------------------- ledger

create table if not exists crosscourse.ledger_events (
  id            text primary key,
  tenant_id     text not null,
  edition_id    text not null,
  kind          text not null,
  occurred_at   timestamptz not null,
  imported_at   timestamptz not null default now(),
  currency      char(3) not null,
  -- Null for kinds that carry no single scalar amount (sale/refund carry lines).
  amount_minor  text,
  gross_minor   text,
  -- Every party named anywhere in this event (explicit partyId plus every
  -- settlement line partyId). This is the party-scoping column.
  party_ids     text[] not null default '{}',
  payload       jsonb not null,
  constraint ledger_events_amount_is_minor_units check (amount_minor is null or amount_minor ~ '^-?[0-9]+$'),
  constraint ledger_events_gross_is_minor_units  check (gross_minor  is null or gross_minor  ~ '^-?[0-9]+$')
);
create index if not exists ledger_events_tenant_idx on crosscourse.ledger_events (tenant_id);
create index if not exists ledger_events_tenant_edition_idx on crosscourse.ledger_events (tenant_id, edition_id);
create index if not exists ledger_events_party_ids_idx on crosscourse.ledger_events using gin (party_ids);

-- IDEMPOTENCY.
-- A LedgerEvent carries MANY TransactionKeys (one per reported line), so the
-- key cannot live on ledger_events. One row per key, and the unique index below
-- is what makes re-importing the same file insert zero rows.
create table if not exists crosscourse.ledger_event_keys (
  tenant_id            text not null,
  event_id             text not null,
  platform_account     text not null,
  event_type           text not null,
  transaction_id       text not null,
  transaction_version  text not null,
  currency             char(3) not null,
  line_id              text not null
);
create index if not exists ledger_event_keys_tenant_idx on crosscourse.ledger_event_keys (tenant_id);
create index if not exists ledger_event_keys_tenant_event_idx on crosscourse.ledger_event_keys (tenant_id, event_id);

-- The full six-part transaction key, exactly as `TransactionKey` defines it.
-- transaction_id alone is deliberately NOT the key: a transaction has many
-- lines and a corrected file re-reports the same transaction at a new version.
create unique index if not exists ledger_event_keys_six_part_uniq
  on crosscourse.ledger_event_keys
  (platform_account, event_type, transaction_id, transaction_version, currency, line_id);

create table if not exists crosscourse.journal_entries (
  id               text primary key,
  tenant_id        text not null,
  edition_id       text not null,
  source_event_id  text not null,
  occurred_at      timestamptz not null,
  narrative        text not null,
  payload          jsonb not null
);
create index if not exists journal_entries_tenant_idx on crosscourse.journal_entries (tenant_id);
create index if not exists journal_entries_tenant_edition_idx on crosscourse.journal_entries (tenant_id, edition_id);

-- Signed amounts: positive = debit, negative = credit. The per-journal,
-- per-currency zero-sum invariant is enforced by a deferred constraint trigger
-- in 0002 so a multi-row insert can be checked at commit.
create table if not exists crosscourse.journal_postings (
  id                text primary key,
  tenant_id         text not null,
  journal_entry_id  text not null,
  ordinal           integer not null,
  account           text not null,
  amount_minor      text not null,
  currency          char(3) not null,
  party_id          text,
  memo              text,
  constraint journal_postings_amount_is_minor_units check (amount_minor ~ '^-?[0-9]+$')
);
create index if not exists journal_postings_tenant_idx on crosscourse.journal_postings (tenant_id);
create index if not exists journal_postings_tenant_entry_idx on crosscourse.journal_postings (tenant_id, journal_entry_id);

create table if not exists crosscourse.reconciliation_results (
  event_id            text not null,
  tenant_id           text not null,
  edition_id          text not null,
  status              text not null check (status in ('matched','variance','unvalidated')),
  reason_code         text not null,
  currency            char(3) not null,
  reported_net_minor  text not null,
  quoted_net_minor    text,
  variance_minor      text,
  age_days            integer not null default 0,
  note                text,
  party_ids           text[] not null default '{}',
  primary key (tenant_id, event_id),
  constraint reconciliation_reported_is_minor_units check (reported_net_minor ~ '^-?[0-9]+$'),
  constraint reconciliation_quoted_is_minor_units   check (quoted_net_minor is null or quoted_net_minor ~ '^-?[0-9]+$'),
  constraint reconciliation_variance_is_minor_units check (variance_minor   is null or variance_minor   ~ '^-?[0-9]+$')
);
create index if not exists reconciliation_results_tenant_idx on crosscourse.reconciliation_results (tenant_id);
create index if not exists reconciliation_results_tenant_edition_idx
  on crosscourse.reconciliation_results (tenant_id, edition_id);

create table if not exists crosscourse.statements (
  id                          text primary key,
  tenant_id                   text not null,
  party_id                    text not null,
  party_name                  text not null,
  period_from                 timestamptz not null,
  period_to                   timestamptz not null,
  currency                    char(3) not null,
  gross_earned_minor          text not null,
  refunds_reversed_minor      text not null,
  withholding_declared_minor  text not null,
  net_payable_minor           text not null,
  payout_state                text not null check (payout_state in ('draft','approved','marked_paid')),
  excluded_unreconciled_count integer not null default 0,
  payload                     jsonb not null,
  constraint statements_gross_is_minor_units       check (gross_earned_minor ~ '^-?[0-9]+$'),
  constraint statements_refunds_is_minor_units     check (refunds_reversed_minor ~ '^-?[0-9]+$'),
  constraint statements_withholding_is_minor_units check (withholding_declared_minor ~ '^-?[0-9]+$'),
  constraint statements_net_is_minor_units         check (net_payable_minor ~ '^-?[0-9]+$')
);
create index if not exists statements_tenant_idx on crosscourse.statements (tenant_id);
create index if not exists statements_tenant_party_idx on crosscourse.statements (tenant_id, party_id);

create table if not exists crosscourse.statement_lines (
  id            text primary key,
  tenant_id     text not null,
  statement_id  text not null,
  ordinal       integer not null,
  label         text not null,
  account       text not null,
  amount_minor  text not null,
  currency      char(3) not null,
  event_count   integer not null default 0,
  constraint statement_lines_amount_is_minor_units check (amount_minor ~ '^-?[0-9]+$')
);
create index if not exists statement_lines_tenant_idx on crosscourse.statement_lines (tenant_id);
create index if not exists statement_lines_tenant_statement_idx on crosscourse.statement_lines (tenant_id, statement_id);

create table if not exists crosscourse.audit_entries (
  id          text primary key,
  tenant_id   text not null,
  at          timestamptz not null default now(),
  actor       text not null,
  area        text not null check (area in ('rights','gate','money','approval','forecast','production')),
  action      text not null,
  subject_id  text not null,
  detail      text not null
);
create index if not exists audit_entries_tenant_idx on crosscourse.audit_entries (tenant_id);
create index if not exists audit_entries_tenant_at_idx on crosscourse.audit_entries (tenant_id, at desc);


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
