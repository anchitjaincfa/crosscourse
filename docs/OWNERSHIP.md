# Path ownership and merge order

Exclusive path ownership is what makes parallel agents safe. Two agents editing
one file is the failure this table prevents.

## Wave 0 — integration owner (complete)

Owns everything below. No parallel work until this is merged with green CI.

| Path | Purpose |
|---|---|
| `package.json`, `tsconfig.json`, `next.config.ts`, `eslint.config.mjs`, `postcss.config.mjs`, `vitest.config.ts` | Toolchain. Frozen; nobody else edits these. |
| `.github/workflows/**` | Bootstrap (writes) and CI (read-only). |
| `src/contracts/**` | The only source of domain vocabulary. |
| `scripts/check-boundaries.mjs` | Layer guard with negative control. |
| `src/components/ScopeLabel.tsx` | The single scope-label implementation. |
| `src/app/layout.tsx`, `src/app/globals.css`, `src/app/api/health/route.ts` | Shell and smoke target. |
| `docs/**` | This contract. |

## Wave 1 — foundations (parallel)

| Agent | Owns | Must not touch |
|---|---|---|
| W1-money-rules | `src/engine/money/**`, `src/engine/rules/**` | anything else |
| W1-forecast | `src/engine/forecast/**` | `src/engine/rules/**` |
| W1-gates | `src/engine/gates/**` | `src/engine/forecast/**` |
| W1-corpus | `src/corpus/**` | `src/engine/**` |
| W1-storage | `src/server/db/**`, `src/server/repositories/**` | `src/engine/**` |
| W1-auth | `src/server/auth/**` | `src/server/repositories/**` |
| W1-ui-shell | `src/components/ui/**`, `src/app/(app)/layout.tsx` | `src/contracts/**` |
| W1-deploy | `vercel.json`, `README.md` | source |

`W1-money-rules` and `W1-corpus` merge **before** `W1-forecast` and `W1-storage`
finalize: the settlement contract and the rule fixtures are inputs to both.

## Wave 2 — surfaces (parallel, over `src/server` and `src/composition` only)

| Agent | Owns |
|---|---|
| W2-opportunity | `src/app/(app)/opportunities/**`, `src/composition/opportunity/**` |
| W2-rights | `src/app/(app)/rights/**`, `src/composition/rights/**` |
| W2-studio | `src/app/(app)/studio/**`, `src/composition/studio/**` |
| W2-partners | `src/app/(app)/partners/**`, `src/composition/partners/**` |
| W2-ledger | `src/app/(app)/ledger/**`, `src/composition/ledger/**` |
| W2-statements | `src/app/(app)/statements/**`, `src/composition/statements/**` |
| W2-tests | `tests/**` |
| W2-marketing | `src/app/(site)/**`, `src/app/(app)/exports/**` |

Economics and ledger agents **may not edit settlement formulas**. Statement work
begins only after the ledger-event schema is merged.

## Merge order

Serial, integration owner only: money-rules → corpus → gates → forecast →
storage → auth → ui-shell → deploy, then Wave 2 in the order agents report
green. After each merge, `compare` the result and reject unexpected deletions.
