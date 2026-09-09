/**
 * Idempotency keys for the importer.
 *
 * THE KEY IS ALL SIX PARTS. `transactionId` alone is not a key: a platform
 * re-states a transaction under a new version, reports the same id on two
 * accounts, and splits one order across several lines. `TransactionKey` in
 * `@/contracts` names all six components and `transactionKeyString` is the only
 * way they are collapsed into a comparable string — this module never invents a
 * second encoding.
 *
 * The corpus's `ImportRow` carries ONE reported settlement line per row, so the
 * line id is the constant below. A report format that splits a transaction
 * across lines would supply its own; that is why the component exists in the
 * key at all.
 */
import type { LedgerEvent, LedgerEventId, TransactionKey } from "@/contracts";
import { asId, transactionKeyString } from "@/contracts";
import type { ImportRow } from "@/contracts/schemas";

/** One reported line per imported row, in this report format. */
export const REPORTED_LINE_ID = "1";

export function transactionKeyOf(row: ImportRow): TransactionKey {
  return {
    platformAccount: row.platformAccount,
    eventType: row.eventType,
    transactionId: row.transactionId,
    transactionVersion: row.transactionVersion,
    currency: row.currency,
    lineId: REPORTED_LINE_ID,
  };
}

const slug = (value: string): string => value.replace(/[^A-Za-z0-9]+/g, "_");

/**
 * A deterministic event id, so re-deriving the ledger from the same report
 * produces the same ids. Identity for idempotency is still the KEY, not this.
 */
export function eventIdFor(platformAccount: string, transactionId: string, version: string): LedgerEventId {
  return asId<"LedgerEvent">(`led_${slug(platformAccount)}_${slug(transactionId)}_v${slug(version)}`);
}

export const eventIdForRow = (row: ImportRow): LedgerEventId =>
  eventIdFor(row.platformAccount, row.transactionId, row.transactionVersion);

/** Every six-part key an event claims, as comparable strings. */
export const keyStringsOf = (event: LedgerEvent): readonly string[] =>
  event.keys.map(transactionKeyString);

/** The key set already present in the ledger. Membership here means "duplicate". */
export function keySetOf(events: readonly LedgerEvent[]): Set<string> {
  const out = new Set<string>();
  for (const event of events) for (const key of keyStringsOf(event)) out.add(key);
  return out;
}

/** How a refund names the sale it reverses: same account, the referenced id. */
export const saleLookupKey = (platformAccount: string, transactionId: string): string =>
  `${platformAccount}|${transactionId}`;
