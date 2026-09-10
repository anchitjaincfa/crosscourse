/**
 * A minimal `CorpusProvider`, built entirely from `@/contracts` vocabulary.
 *
 * Two reasons it exists:
 *   1. CI runs with no database and no `src/corpus` on this branch. The
 *      authorization matrix has to be exercised against real repository objects
 *      holding real rows, or it proves nothing.
 *   2. Until the corpus lands, read-only demo mode has something honest to
 *      render instead of an empty page.
 *
 * It deliberately contains TWO parties with a statement each, so "a rights
 * holder cannot read the partner's statement" is a test with something to fail
 * on. The numbers are the canonical fixture's: the rights holder takes the
 * producer residual (2138) and the local seller the affiliate commission
 * (3564). It is NOT a substitute for `src/corpus`; integration replaces it.
 */
import type {
  AuditEntry, Course, Edition, JournalEntry, LedgerEvent, LedgerEventId,
  LocaleMarket, OfferOwnership, Opportunity, Partner, Provenance,
  ReconciliationResult, Reviewer, RightsDeclaration, SourceAsset, Statement,
} from "@/contracts";
import type { PipelineStage } from "@/contracts";
import { asId, canonical, isoDate, isoInstant, money } from "@/contracts";
import type { CorpusProvider } from "./corpus-provider";
import { PARTY_RIGHTS_HOLDER, PARTY_SELLER_BR } from "./auth/identities";

const TENANT = canonical.CANONICAL_TENANT_ID;
const COURSE_ID = asId<"Course">(canonical.CANONICAL_COURSE_ID);
const OPPORTUNITY_ID = asId<"Opportunity">(canonical.CANONICAL_OPPORTUNITY_ID);
const EDITION_ID = asId<"Edition">(canonical.CANONICAL_EDITION_ID);
const TENANT_ID = asId<"Tenant">(TENANT);
const SALE_EVENT_ID = asId<"LedgerEvent">("led_sale_0001") as LedgerEventId;

const declared: Provenance = { kind: "declared", sourceAsOf: isoDate("2026-09-08") };

const course: Course = {
  id: COURSE_ID,
  title: "Negotiation Essentials",
  instructor: "Priya Raman",
  sourcePlatform: "udemy",
  sourceVersion: "2026.08",
  category: "business",
  decayClass: "slow",
  runtimeMinutes: 384,
  lectureCount: 62,
  reviewCount: 18_402,
  rating: 4.6,
  listPrice: money(10_000),
  existingLocales: ["en"],
  thinLocales: ["pt-BR"],
  regulatedClaims: false,
  provenance: declared,
};

const sourceAssets: readonly SourceAsset[] = [
  {
    id: "sas_stock_photos",
    courseId: COURSE_ID,
    kind: "stock_image",
    description: "Stock photography in the slide deck",
    sublicensable: "unknown",
  },
];

const market: LocaleMarket = {
  locale: "pt-BR",
  displayName: "Brazil (Portuguese)",
  language: "pt",
  country: "BR",
  currency: "USD",
  expansionFactor: 1.19,
  learnerPopulation: 24_000_000,
  ppIndex: 0.42,
  searchDemandIndex: 61,
  demandTrendPpm: 40_000,
  nativeCompetitorCount: 7,
  paymentMethods: ["card", "pix", "boleto"],
  provenance: declared,
};

const opportunity: Opportunity = {
  id: OPPORTUNITY_ID,
  tenantId: TENANT_ID,
  courseId: COURSE_ID,
  locale: "pt-BR",
  stage: "committed",
  assumptionSetId: asId<"AssumptionSet">("asm_baseline"),
  title: "Negotiation Essentials — pt-BR",
  createdAt: isoInstant("2026-09-01T09:00:00.000Z"),
  committedAt: isoInstant("2026-09-05T09:00:00.000Z"),
};

const edition: Edition = {
  id: EDITION_ID,
  tenantId: TENANT_ID,
  opportunityId: OPPORTUNITY_ID,
  tier: "ai_dub",
  channel: "hotmart_marketplace",
  sourceVersion: "2026.08",
  status: "launched",
  launchedOn: isoDate("2026-10-01"),
};

const pipelineStage: PipelineStage = {
  id: "stg_translation",
  tenantId: TENANT,
  editionId: EDITION_ID,
  kind: "translation",
  status: "done",
  ownerName: "Ana Ribeiro",
  studioHours: 18,
  cost: money(120_000),
  slaDays: 5,
};

const rightsDeclaration: RightsDeclaration = {
  id: asId<"RightsDeclaration">("rgt_translate_br"),
  tenantId: TENANT_ID,
  editionId: EDITION_ID,
  right: "translate",
  territory: "BR",
  termFrom: isoDate("2026-09-01"),
  termTo: isoDate("2029-09-01"),
  exclusive: false,
  state: "granted",
  provenance: declared,
};

const ownership: OfferOwnership = {
  editionId: EDITION_ID,
  producerOfRecord: "Crosscourse Operator",
  checkoutOwner: "Hotmart",
  attributionOwner: "Crosscourse Operator",
  couponOwner: "Crosscourse Operator",
  pixelOwner: "Crosscourse Operator",
  learnerSupportOwner: "Ana Ribeiro",
  instructorQaOwner: "Priya Raman",
  refundHandler: "Hotmart",
};

const partner: Partner = {
  id: asId<"Partner">("prt_ribeiro"),
  tenantId: TENANT_ID,
  name: "Ana Ribeiro",
  locale: "pt-BR",
  roles: ["seller", "affiliate"],
  contactable: true,
  declaredAudience: 42_000,
  categoryCredibility: ["business"],
  paymentRails: ["pix"],
  evidence: [declared],
};

const reviewer: Reviewer = {
  id: asId<"Reviewer">("rev_costa"),
  tenantId: TENANT_ID,
  name: "Marina Costa",
  locale: "pt-BR",
  specialisms: ["business"],
  hourlyRate: money(9_000),
  slaDays: 4,
};

/** The canonical sale: gross 10000, affiliate 3564, co-producer 3208, residual 2138. */
const saleEvent: LedgerEvent = {
  id: SALE_EVENT_ID,
  tenantId: TENANT_ID,
  editionId: EDITION_ID,
  kind: "sale_reported",
  occurredAt: isoInstant("2026-10-01T12:00:00.000Z"),
  importedAt: isoInstant("2026-10-02T02:00:00.000Z"),
  keys: [
    {
      platformAccount: "hotmart_main",
      eventType: "sale",
      transactionId: "HP-000001",
      transactionVersion: "1",
      currency: "USD",
      lineId: "1",
    },
  ],
  gross: money(10_000),
  lines: [
    { kind: "platform_fee", code: "hotmart_rate", amount: money(990) },
    { kind: "platform_fee", code: "hotmart_fixed", amount: money(100) },
    { kind: "affiliate", code: "affiliate_commission", partyId: PARTY_SELLER_BR, amount: money(3_564) },
    { kind: "co_producer", code: "co_producer_share", partyId: "pty_operator", amount: money(3_208) },
    { kind: "producer", code: "producer_residual", partyId: PARTY_RIGHTS_HOLDER, amount: money(2_138) },
  ],
};

/** The operator's own books. Debits positive, credits negative, sums to zero. */
const saleJournal: JournalEntry = {
  id: asId<"Journal">("jrn_sale_0001"),
  tenantId: TENANT_ID,
  editionId: EDITION_ID,
  sourceEventId: SALE_EVENT_ID,
  occurredAt: isoInstant("2026-10-01T12:00:00.000Z"),
  narrative: "Reported sale, operator co-producer share",
  postings: [
    { account: "receivable", amount: money(3_208) },
    { account: "revenue", amount: money(-3_208) },
  ],
};

const reconciliation: ReconciliationResult = {
  eventId: SALE_EVENT_ID,
  status: "unvalidated",
  reasonCode: "UNVALIDATED_NO_RULE",
  reportedNet: money(10_000),
  ageDays: 0,
  note: "No settlement rule provider wired in; recorded, not validated.",
};

function statementFor(partyId: string, partyName: string, netMinor: number): Statement {
  return {
    id: asId<"Statement">(`stm_${partyId}`),
    tenantId: TENANT_ID,
    partyId: asId<"Party">(partyId),
    partyName,
    periodFrom: isoInstant("2026-10-01T00:00:00.000Z"),
    periodTo: isoInstant("2026-10-31T23:59:59.000Z"),
    lines: [
      { label: "Earned on reported sales", account: "revenue", amount: money(netMinor), eventCount: 1 },
    ],
    grossEarned: money(netMinor),
    refundsReversed: money(0),
    withholdingDeclared: money(0),
    netPayable: money(netMinor),
    payoutState: "draft",
    excludedUnreconciledCount: 0,
  };
}

const auditEntry: AuditEntry = {
  id: "aud_seed_0001",
  tenantId: TENANT,
  at: "2026-10-02T02:00:00.000Z",
  actor: "seed",
  area: "money",
  action: "import",
  subjectId: SALE_EVENT_ID,
  detail: "Seeded the canonical sale event.",
};

export const FIXTURE_CORPUS: CorpusProvider = {
  corpusVersion: "fixture-2026-09-08",
  tenants: [{ id: TENANT, name: "Crosscourse Demo" }],
  users: [
    { id: "usr_operator", tenantId: TENANT, role: "operator", displayName: "Dani Alvarez" },
    { id: "usr_rights_holder", tenantId: TENANT, role: "rights_holder", partyId: PARTY_RIGHTS_HOLDER, displayName: "Priya Raman (rights holder)" },
    { id: "usr_seller_br", tenantId: TENANT, role: "partner", partyId: PARTY_SELLER_BR, displayName: "Ana Ribeiro (local partner, pt-BR)" },
  ],
  courses: [course],
  sourceAssets,
  markets: [market],
  opportunities: [opportunity],
  editions: [edition],
  editionParties: [
    { tenantId: TENANT, editionId: EDITION_ID, partyId: PARTY_RIGHTS_HOLDER, partyRole: "rights_holder" },
    { tenantId: TENANT, editionId: EDITION_ID, partyId: PARTY_SELLER_BR, partyRole: "seller" },
  ],
  pipelineStages: [pipelineStage],
  rightsDeclarations: [rightsDeclaration],
  assetClearances: [],
  voiceConsents: [],
  // The fixture records no regulated-claims sign-off: its course is unregulated.
  complianceSignoffs: [],
  offerOwnership: [ownership],
  partners: [partner],
  reviewers: [reviewer],
  assumptionSets: [],
  forecastSnapshots: [],
  experiments: [],
  ledgerEvents: [saleEvent],
  journals: [saleJournal],
  reconciliation: [reconciliation],
  statements: [
    statementFor(PARTY_RIGHTS_HOLDER, "Priya Raman", 2_138),
    statementFor(PARTY_SELLER_BR, "Ana Ribeiro", 3_564),
  ],
  auditEntries: [auditEntry],
};

export const FIXTURE_IDS = {
  tenantId: TENANT_ID,
  editionId: EDITION_ID,
  opportunityId: OPPORTUNITY_ID,
  saleEventId: SALE_EVENT_ID,
  rightsHolderStatementId: `stm_${PARTY_RIGHTS_HOLDER}`,
  sellerStatementId: `stm_${PARTY_SELLER_BR}`,
  saleEvent,
  saleJournal,
} as const;
