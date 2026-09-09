# Agent contract

Every agent working on Crosscourse operates under these rules. They are not
style preferences; each one exists because ignoring it has previously broken a
build in this codebase's lineage.

## DISK RULE

Do not clone the repository. Do not run `npm install`. Do not create
`node_modules`. Do not write repository files to local disk.

Read files with `gh api repos/anchitjaincfa/crosscourse/contents/<path> --jq .content | base64 -d`
and commit through the Git Data API. GitHub Actions is the execution
environment. A previous session ignored this and left 6 GB of `node_modules`
behind, which had to be deleted by hand.

## Branch discipline

- Work from the immutable base SHA stated in your assignment.
- One branch per agent. **Never merge your own branch.** The integration owner
  merges serially and runs a `compare` check that rejects unexpected deletions.
- Commit **one atomic Git tree**, then report: the commit SHA, the changed-file
  list, your assumptions, and the CI run URL.

## Ownership

- Edit only the paths assigned to you (see `docs/OWNERSHIP.md`).
- If your task requires changing a file you do not own, **abort and report it**.
  Do not edit it "just this once" — that is how eight agents produce eight
  incompatible enums.
- Do not add dependencies. Do not edit `package.json`, `package-lock.json`,
  `tsconfig.json`, `next.config.ts` or the workflows.

## Vocabulary

- Import every domain type, schema, enum, role and reason code from
  `@/contracts`. **Never redefine them.**
- Never invent a reason string. Use `src/contracts/reason-codes.ts`.

## Layering

- `src/app` and `src/components` must not import `src/engine` directly. Consume
  `src/server` or `src/composition`. `scripts/check-boundaries.mjs` enforces this
  and CI runs it with a negative control.
- `src/engine` is pure: no I/O, no repositories, no framework imports.

## Money

- Money is a **minor-unit decimal string** at boundaries and **`bigint`** inside
  the engine. Rates are **integer ppm**. Floating point never touches a money path.
- **Imported transaction amounts are authoritative.** Settlement quotes validate
  them; they never replace them. A missing rule produces an `unvalidated`
  reconciliation result and **must never block an import**.
- Journals balance per journal **and per currency**.
- A refund reverses the **stored** original lines. It never recomputes them.
- A reserve reclassifies available cash to restricted cash. It is not an expense.

## Authorization

- All repository access is tenant-scoped and role-filtered, in the repository
  layer. **UI hiding is not authorization.**

## Scope discipline

- Use the shared `ScopeLabel` component on rights, withholding, pricing and
  simulated-history surfaces.
- Do not implement legal conclusions, binary uploads, fund transmission, or
  platform behaviour that is not on file as a rule.

## The canonical fixture

`src/contracts/fixtures/canonical-lifecycle.ts` is **immutable**. Its numbers are
hand-verifiable and every branch must keep them exactly green before merge. Add
tests for your own behaviour; never edit the fixture to make a test pass.
