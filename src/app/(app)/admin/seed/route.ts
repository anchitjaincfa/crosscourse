/**
 * POST /admin/seed — run the corpus seed once against the configured database.
 *
 * The admin page's Reseed button is the operator-facing door; this is the same
 * call with a machine-readable answer, so an operator can seed a fresh
 * deployment without a browser session and read exactly what landed.
 *
 * It is POST only. A GET that writes is a write that a link preview, a crawler
 * or a back button can trigger.
 *
 * The refusal order is the repository layer's, unchanged: not writable first
 * (`READ_ONLY_DEMO`, HTTP 409 — the request was understood and refused, not
 * malformed), then the `admin.settings` capability (`NOT_AUTHORIZED`, 403). A
 * refusal is always a body with a reason code, never an empty 200.
 */
import { REFUSAL_REASONS, can } from "@/contracts";
import { bindCorpus, corpusRowCounts, repositories, seedDatabase } from "@/server";
import { getAuthContext } from "@/server/auth/context";
import { recordReseed } from "../seed-state";

export const dynamic = "force-dynamic";
/** Seeding walks the whole simulated history; the default 15s is not enough. */
export const maxDuration = 60;

export async function POST(): Promise<Response> {
  const ctx = await getAuthContext();
  const at = new Date().toISOString();

  if (!can(ctx, "admin.settings")) {
    return Response.json(
      {
        ok: false,
        refusedBecause: "NOT_AUTHORIZED",
        detail: REFUSAL_REASONS.NOT_AUTHORIZED,
        role: ctx.role,
      },
      { status: 403 },
    );
  }

  const repos = repositories(ctx);
  if (!repos.writable) {
    return Response.json(
      { ok: false, refusedBecause: "READ_ONLY_DEMO", detail: REFUSAL_REASONS.READ_ONLY_DEMO },
      { status: 409 },
    );
  }

  const corpus = bindCorpus();
  try {
    const report = await seedDatabase({ corpus });
    recordReseed({ at, actor: ctx.displayName, outcome: { ok: true, value: report } });
    return Response.json({
      ok: report.ok,
      corpusVersion: report.corpusVersion,
      written: report.written,
      transactionKeysInserted: report.transactionKeysInserted,
      transactionKeysAlreadyPresent: report.transactionKeysAlreadyPresent,
      snapshotsInserted: report.snapshotsInserted,
      snapshotsAlreadyFrozen: report.snapshotsAlreadyFrozen,
      bound: corpusRowCounts(corpus),
    });
  } catch (error) {
    // The seed failed against the real schema. Say so with the message, rather
    // than a 500 with nothing in it: a schema/row mismatch is exactly what this
    // route is for finding.
    return Response.json(
      {
        ok: false,
        refusedBecause: "READ_ONLY_DEMO",
        detail: error instanceof Error ? error.message : String(error),
      },
      { status: 500 },
    );
  }
}
