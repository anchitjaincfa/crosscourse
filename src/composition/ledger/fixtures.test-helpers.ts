/**
 * Shared row builders for the ledger composition tests.
 *
 * The default row IS the canonical sale: gross 10000, operator receipt 3208, a
 * Brazilian card buyer on 2026-10-01, which resolves to the post-2026-09-21
 * Hotmart rule row. Every test that wants a different shape overrides a field,
 * so a test's intent is the diff from the canonical case.
 */
import { canonical } from "@/contracts";
import type { ImportRow } from "@/contracts/schemas";

export const canonicalSaleRow = (overrides: Partial<ImportRow> = {}): ImportRow => ({
  platformAccount: "acct_hotmart_br",
  transactionId: "HP-000001",
  transactionVersion: "1",
  eventType: "sale",
  occurredAt: "2026-10-01T12:00:00.000Z",
  editionId: canonical.CANONICAL_EDITION_ID,
  currency: "USD",
  grossMinor: "10000",
  operatorReceiptMinor: "3208",
  paymentMethod: "card",
  buyerCountry: "BR",
  affiliatePartyId: "pty_seller_br",
  ...overrides,
});
