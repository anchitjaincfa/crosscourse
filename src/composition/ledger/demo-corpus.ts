/**
 * The ledger's demo dataset — derived, not hand-written.
 *
 * WHY THIS EXISTS. `src/server/corpus-provider.ts` is a seam: the storage layer
 * never imports `@/corpus`, and integration is expected to inject the real
 * provider once. On this branch nothing has injected one, so a ledger page
 * composed straight off `repositories(ctx)` would render an honest but empty
 * console. Rather than mutate the global provider (eight parallel agents each
 * setting a module singleton is a race, not a wiring strategy), this module
 * builds a provider VALUE and `data.ts` composes a read-only repository set
 * over it — but only when integration has not wired one and no database is
 * configured. The moment either happens, this file stops being consulted.
 *
 * Nothing here is fabricated data. The events, journals and reconciliation
 * results are what `planImport` produces from the corpus's own `SALES_HISTORY`
 * rows — the same code path the import surface runs — so what you read on
 * /ledger is exactly what importing the shipped report produces.
 */
import {
  ASSET_CLEARANCES, ASSUMPTION_SETS, COMPLIANCE_SIGNOFFS, COURSES, CORPUS_VERSION, EDITIONS, MARKETS,
  OFFER_OWNERSHIP, OPPORTUNITIES, PARTNERS, PIPELINE_STAGE_ROWS, REVIEWERS,
  RIGHTS_DECLARATIONS, SALES_HISTORY, SOURCE_ASSETS, VOICE_CONSENTS,
} from "@/corpus";
import type { ImportRow } from "@/contracts/schemas";
import type { LedgerEvent, TenantId } from "@/contracts";
import { asId, canonical, isoInstant } from "@/contracts";
import type { CorpusEditionParty, CorpusProvider, CorpusUser } from "@/server/corpus-provider";
import { DEMO_IDENTITIES, PARTY_RIGHTS_HOLDER } from "@/server/auth/identities";
import { planImport, type ImportPlan } from "./import-model";

export const DEMO_TENANT: TenantId = asId<"Tenant">(canonical.CANONICAL_TENANT_ID);

/**
 * The instant the shipped report is treated as having been imported. Fixed, so
 * ageing and every derived id are byte-identical on every render.
 */
export const DEMO_IMPORTED_AT = isoInstant("2026-10-01T06:00:00.000Z");

const users: readonly CorpusUser[] = DEMO_IDENTITIES.map((identity) => ({
  id: identity.userId,
  tenantId: identity.tenantId,
  role: identity.role,
  ...(identity.partyId === undefined ? {} : { partyId: identity.partyId }),
  displayName: identity.displayName,
}));

/**
 * The audience projection, materialised. The rights holder reaches every
 * edition; a local seller reaches only the editions whose reported sales name
 * them as the affiliate.
 */
function editionParties(): readonly CorpusEditionParty[] {
  const out: CorpusEditionParty[] = [];
  for (const edition of EDITIONS) {
    out.push({
      tenantId: DEMO_TENANT,
      editionId: edition.id,
      partyId: PARTY_RIGHTS_HOLDER,
      partyRole: "rights_holder",
    });
  }
  const seen = new Set<string>();
  for (const row of SALES_HISTORY) {
    const partyId = row.affiliatePartyId;
    if (partyId === undefined) continue;
    const key = `${row.editionId}|${partyId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      tenantId: DEMO_TENANT,
      editionId: asId<"Edition">(row.editionId),
      partyId: asId<"Party">(partyId),
      partyRole: "affiliate",
    });
  }
  return out;
}

let planned: ImportPlan | null = null;

/** The shipped report, imported once per process. */
export function demoImportPlan(): ImportPlan {
  if (planned === null) {
    planned = planImport(SALES_HISTORY, {
      tenantId: DEMO_TENANT,
      importedAt: DEMO_IMPORTED_AT,
      existingEvents: [],
    });
  }
  return planned;
}

let provider: CorpusProvider | null = null;

export function demoLedgerCorpus(): CorpusProvider {
  if (provider !== null) return provider;
  const plan = demoImportPlan();
  provider = {
    corpusVersion: CORPUS_VERSION,
    tenants: [{ id: DEMO_TENANT, name: "Crosscourse Demo" }],
    users,
    courses: COURSES,
    sourceAssets: SOURCE_ASSETS,
    markets: MARKETS,
    opportunities: OPPORTUNITIES,
    editions: EDITIONS,
    editionParties: editionParties(),
    pipelineStages: PIPELINE_STAGE_ROWS,
    rightsDeclarations: RIGHTS_DECLARATIONS,
    assetClearances: ASSET_CLEARANCES,
    voiceConsents: VOICE_CONSENTS,
    // Added with the `CorpusProvider.complianceSignoffs` field. The ledger demo
    // reads no sign-off, so the honest value is the corpus's own rows.
    complianceSignoffs: COMPLIANCE_SIGNOFFS,
    offerOwnership: OFFER_OWNERSHIP,
    partners: PARTNERS,
    reviewers: REVIEWERS,
    assumptionSets: ASSUMPTION_SETS,
    forecastSnapshots: [],
    experiments: [],
    ledgerEvents: plan.events,
    journals: plan.journals,
    reconciliation: plan.reconciliation,
    statements: [],
    auditEntries: [],
  };
  return provider;
}

/**
 * The reported row behind an event.
 *
 * `LedgerEvent` carries no payment method, buyer country or platform, so a
 * stored event cannot be re-quoted from storage alone. Reconciliation is
 * therefore computed at import time (which is what the repository does) and the
 * settlement inspector needs the source row to redraw the quote. In demo mode
 * we have it; against a live database this returns null and the inspector says
 * so rather than guessing.
 */
let rowIndex: Map<string, ImportRow> | null = null;

export function demoSourceRow(eventId: string): ImportRow | null {
  if (rowIndex === null) {
    rowIndex = new Map<string, ImportRow>();
    for (const row of demoImportPlan().rows) {
      if (row.event !== undefined) rowIndex.set(row.event.id, row.row);
    }
  }
  return rowIndex.get(eventId) ?? null;
}

export const demoEvents = (): readonly LedgerEvent[] => demoImportPlan().events;
