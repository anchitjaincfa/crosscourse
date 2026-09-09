/**
 * Crosscourse — runtime validation for boundary types.
 *
 * Types vanish at runtime; these do not. Anything crossing a boundary
 * (CSV import, form post, JSON corpus load) is parsed here first.
 */
import { z } from "zod";
import { ACCOUNT_CODES } from "./ledger";
import { GATE_KINDS, PIPELINE_STAGES } from "./gates";
import { PRODUCTION_TIERS, RIGHT_KINDS } from "./domain";
import { ROLES } from "./auth";

export const zIsoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "expected YYYY-MM-DD");
export const zIsoInstant = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/, "expected RFC3339 UTC instant");

/** Money is a decimal string of minor units at every boundary. Never a number. */
export const zMoney = z.object({
  currency: z.string().length(3),
  minor: z.string().regex(/^-?\d+$/, "money.minor must be a decimal integer string"),
});

/**
 * Parts-per-million. SIGNED: `Ppm` is a signed integer and a genuinely negative
 * rate (a declining trend, a credit) must be able to cross a boundary. The
 * previous `min(0)` forced callers into ratio encodings to express decline.
 */
export const zPpm = z.number().int().min(-10_000_000).max(10_000_000);
/** Non-negative ppm, for rates that cannot meaningfully go below zero. */
export const zRatePpm = z.number().int().min(0).max(10_000_000);

export const zProvenance = z.object({
  kind: z.enum(["observed", "declared", "default"]),
  sourceUrl: z.string().url().optional(),
  sourceAsOf: zIsoDate,
  sampleSize: z.number().int().positive().optional(),
  note: z.string().optional(),
});

export const zEvidenceGrade = z.enum(["A", "B", "C", "D"]);
export const zRole = z.enum(ROLES as unknown as [string, ...string[]]);
export const zGateKind = z.enum(GATE_KINDS as unknown as [string, ...string[]]);
export const zStageKind = z.enum(PIPELINE_STAGES as unknown as [string, ...string[]]);
export const zProductionTier = z.enum(PRODUCTION_TIERS as unknown as [string, ...string[]]);
export const zRightKind = z.enum(RIGHT_KINDS as unknown as [string, ...string[]]);
export const zAccountCode = z.enum(ACCOUNT_CODES as unknown as [string, ...string[]]);

export const zTransactionKey = z.object({
  platformAccount: z.string().min(1),
  eventType: z.string().min(1),
  transactionId: z.string().min(1),
  transactionVersion: z.string().min(1),
  currency: z.string().length(3),
  lineId: z.string().min(1),
});

export const zSettlementLine = z.object({
  kind: z.enum(["platform_fee", "affiliate", "co_producer", "producer", "tax"]),
  code: z.string().min(1),
  partyId: z.string().optional(),
  amount: zMoney,
});

/**
 * One row of an imported platform report. Amounts here are AUTHORITATIVE:
 * the settlement quote validates them, it never replaces them.
 */
export const zImportRow = z.object({
  platformAccount: z.string().min(1),
  transactionId: z.string().min(1),
  transactionVersion: z.string().default("1"),
  eventType: z.enum(["sale", "refund", "chargeback", "reserve_hold", "reserve_release"]),
  occurredAt: zIsoInstant,
  editionId: z.string().min(1),
  currency: z.string().length(3),
  grossMinor: z.string().regex(/^-?\d+$/),
  operatorReceiptMinor: z.string().regex(/^-?\d+$/),
  paymentMethod: z.string().min(1),
  buyerCountry: z.string().length(2),
  affiliatePartyId: z.string().optional(),
  reversesTransactionId: z.string().optional(),
});

export type ImportRow = z.infer<typeof zImportRow>;

export const zJournalPosting = z.object({
  account: zAccountCode,
  amount: zMoney,
  partyId: z.string().optional(),
  memo: z.string().optional(),
});

export const zRightsDeclarationInput = z.object({
  editionId: z.string().min(1),
  right: zRightKind,
  territory: z.string().min(2),
  termFrom: zIsoDate,
  termTo: zIsoDate,
  exclusive: z.boolean().default(false),
  state: z.enum(["not_requested", "requested", "granted", "refused", "expired"]),
  provenance: zProvenance,
  attachment: z
    .object({
      label: z.string().min(1),
      externalUrl: z.string().url(),
      sha256: z.string().regex(/^[0-9a-f]{64}$/).optional(),
      recordedAt: zIsoInstant,
    })
    .optional(),
});

export const zUncertainInput = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("rate"), id: z.string(), label: z.string(), mean: z.number().min(0).max(1), grade: zEvidenceGrade, provenance: zProvenance }),
  z.object({ kind: z.literal("pert"), id: z.string(), label: z.string(), low: z.number(), mode: z.number(), high: z.number(), grade: zEvidenceGrade, provenance: zProvenance, domain: z.tuple([z.number(), z.number()]).optional() }),
  z.object({ kind: z.literal("lognormal"), id: z.string(), label: z.string(), p50: z.number().positive(), p90: z.number().positive(), grade: zEvidenceGrade, provenance: zProvenance }),
  z.object({ kind: z.literal("categorical"), id: z.string(), label: z.string(), options: z.array(z.object({ value: z.number(), weight: z.number().positive() })).min(1), grade: zEvidenceGrade, provenance: zProvenance }),
  z.object({ kind: z.literal("fixed"), id: z.string(), label: z.string(), value: z.number(), grade: zEvidenceGrade, provenance: zProvenance }),
]);
