"use server";

/**
 * The import server action.
 *
 * Order of business, and it is deliberate:
 *   1. PARSE through `zImportRow`. A row that is not an `ImportRow` never
 *      becomes a ledger event; it is reported back, not guessed at.
 *   2. PLAN the import as a pure function of the rows and the ledger's existing
 *      six-part keys, so the operator sees what will happen before it happens.
 *   3. WRITE through the repository, which is the only thing that decides
 *      whether a write is accepted. When `writable` is false it returns
 *      `READ_ONLY_DEMO` and the surface renders that refusal. A refused import
 *      is never silently dropped, and a missing settlement rule never refuses
 *      anything: it produces `unvalidated`.
 */
import { revalidatePath } from "next/cache";
import { isoInstant } from "@/contracts";
import { getAuthContext } from "@/server/auth/context";
import {
  findReport, ledgerRepositories, parseImportText, planImport,
} from "@/composition/ledger";
import { EMPTY_IMPORT_STATE, type ImportActionState } from "./state";

export async function runImportAction(
  _previous: ImportActionState,
  formData: FormData,
): Promise<ImportActionState> {
  const ctx = await getAuthContext();
  const source = String(formData.get("source") ?? "");
  const pasted = String(formData.get("pasted") ?? "");

  let rows;
  let sourceLabel: string;
  let parseFailures: string[] = [];

  if (source === "paste") {
    const parsed = parseImportText(pasted);
    if (parsed.fatal !== undefined) {
      return { ...EMPTY_IMPORT_STATE, ran: true, sourceLabel: "Pasted report", fatal: parsed.fatal };
    }
    rows = parsed.rows;
    parseFailures = parsed.failures.map((f) => `Row ${f.index + 1}: ${f.message}`);
    sourceLabel = "Pasted report";
  } else {
    const report = findReport(source);
    if (report === null) {
      return {
        ...EMPTY_IMPORT_STATE,
        ran: true,
        sourceLabel: source,
        fatal: `No seeded report named ${source}.`,
      };
    }
    rows = report.rows;
    sourceLabel = report.label;
  }

  const importedAt = isoInstant(new Date().toISOString());
  const repos = ledgerRepositories(ctx);
  const existingEvents = await repos.ledger.listEvents(ctx);
  const plan = planImport(rows, { tenantId: ctx.tenantId, importedAt, existingEvents });

  // Every row is submitted, duplicates included: the repository enforces
  // idempotency on the stored six-part keys and reports the duplicates itself.
  const outcome = await repos.ledger.importEvents(ctx, plan.submission);
  if (outcome.ok) revalidatePath("/ledger");

  return {
    ran: true,
    sourceLabel,
    parseFailures,
    preview: { ...plan.summary },
    unresolvedReversals: plan.unresolvedReversals,
    duplicateKeys: plan.rows.filter((r) => r.duplicate).slice(0, 5).map((r) => r.keyString),
    refused: outcome.ok
      ? null
      : { code: outcome.refusedBecause, ...(outcome.detail === undefined ? {} : { detail: outcome.detail }) },
    written: outcome.ok ? { ...outcome.value } : null,
  };
}
