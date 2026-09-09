# Crosscourse

**The rights-and-royalty operating system for localized course editions.**

Proven English-language course IP is unmonetized inventory in non-English
markets, and AI dubbing has collapsed the cost of producing a localized edition.
The naive version of that trade — find a course, DM a seller, split 60/40 — is a
to-do list, not a business. Four things decide whether it works, and all four
are quantitative:

1. **Reviews are not rights.** A localized edition needs an explicit grant to
   translate, adapt, dub, use a synthetic voice and likeness, and sublicense to a
   local co-producer — per territory, per term. Third-party assets inside the
   course may not be sublicensable at all.
2. **An affiliate is not a licensee.** The operator is a **co-producer**. That is
   a different instrument, with a different commission order.
3. **The channel constrains the product.** A subscription programme that requires
   fully localized materials and a fluent instructor will reject a dub-only
   edition. Production tier and distribution channel are one coupled decision.
4. **The money is a waterfall, not a percentage.** Platform fees come out first,
   the affiliate is paid on the net, co-producers on the post-affiliate
   remainder, and the producer takes the residual. Refunds claw back, reserves
   restrict cash, and everyone needs a statement they trust.

Crosscourse decides what can legally be made, what is worth making, tracks
production of it, and pays everyone correctly and verifiably.

## What this build is

A deployed demo on a **simulated corpus**. No catalogue is scraped, no platform
account is connected, and there is no LLM on the critical path. It makes **no
legal, tax or accounting determinations** — it records what an operator declares,
computes economics from declared inputs, and shows its work.

## How it decides

- **Gates are boolean and blocking; they never feed a score.** Mixing a blocker
  into a ranking double-counts it.
- **Three separate numbers, never blended**: P50 twelve-month contribution,
  probability of loss, and P90 peak working capital. A median is not
  risk-adjusted, so "risk-adjusted P50" does not exist here.
- **Evidence widens intervals.** Each input's own grade sets its distribution
  width. There is no aggregate grade fed back into any distribution — that would
  be circular.
- **Prospects rank by expected contribution, committed editions by P50.** With a
  rights-close probability below 0.5, the median collapses to minus the diligence
  cost for every prospect and the ranking becomes meaningless.
- **Forecasts freeze at commit** as canonical input + rule JSON with a SHA-256
  digest, so a later corpus edit can never silently reprice a past decision.

## Architecture

```
src/contracts    types, enums, reason codes, schemas, the canonical fixture
src/engine       pure arithmetic: money, rules, settlement, gates, Monte Carlo
src/corpus       immutable, versioned, simulated fixtures
src/server       commands, queries, repositories, authorization
src/composition  view models
src/app          Next.js App Router — never imports src/engine directly
```

Boundaries are enforced by `scripts/check-boundaries.mjs`, which CI runs with a
negative control so it cannot pass green while resolving nothing.

## Development

Nothing is built locally. GitHub Actions generates the lockfile
(`.github/workflows/bootstrap.yml`) and CI runs three independent jobs:
`quality`, `security-and-golden`, and `build`.

Without `SUPABASE_URL` / `SUPABASE_KEY` the app runs in explicit **read-only demo
mode**: it renders seeded corpus data and visibly refuses every write. It never
silently drops one.

Origin: IdeaBrowser Idea of the Day, 2026-09-08 — *"Your very own international school."*
