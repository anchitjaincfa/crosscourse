/**
 * Crosscourse — ledger. FROZEN in Wave 0.
 *
 * Rules that agents may not renegotiate:
 *  - IMPORTED AMOUNTS ARE AUTHORITATIVE. Quotes validate them; they never
 *    replace them. A missing rule yields `unvalidated`, never a rejected import.
 *  - EVERY IMPORTED LINE CARRIES ITS OWN TransactionKey. A per-transaction key
 *    is not sufficient for idempotency.
 *  - Journals balance PER JOURNAL AND PER CURRENCY. Summing across currencies
 *    is meaningless.
 *  - A refund REVERSES THE STORED ORIGINAL LINES. It never recomputes them
 *    under current rules.
 *  - A reserve RECLASSIFIES available cash to restricted cash. It is not an
 *    expense and does not change contribution.
 *  - Payouts have states only. Crosscourse never transmits funds.
 */
import type { EditionId, PartyId, TenantId } from "./domain";
import type { Id, ISOInstant, Money } from "./primitives";
import type { SettlementLine } from "./rules";

/** Idempotency key. All six components are required; transactionId alone is not enough. */
export interface TransactionKey {
  readonly platformAccount: string;
  readonly eventType: string;
  readonly transactionId: string;
  readonly transactionVersion: string;
  readonly currency: string;
  readonly lineId: string;
}

export function transactionKeyString(k: TransactionKey): string {
  return [
    k.platformAccount,
    k.eventType,
    k.transactionId,
    k.transactionVersion,
    k.currency,
    k.lineId,
  ].join("|");
}

export type LedgerEventId = Id<"LedgerEvent">;

export type LedgerEventKind =
  | "sale_reported"
  | "refund_reported"
  | "chargeback_reported"
  | "reserve_held"
  | "reserve_released"
  | "payout_marked"
  | "withholding_declared";

interface LedgerEventBase {
  readonly id: LedgerEventId;
  readonly tenantId: TenantId;
  readonly editionId: EditionId;
  readonly occurredAt: ISOInstant;
  readonly importedAt: ISOInstant;
}

export type LedgerEvent =
  | (LedgerEventBase & {
      readonly kind: "sale_reported";
      readonly keys: readonly TransactionKey[];
      readonly gross: Money;
      readonly lines: readonly SettlementLine[];
    })
  | (LedgerEventBase & {
      readonly kind: "refund_reported" | "chargeback_reported";
      readonly keys: readonly TransactionKey[];
      /** The sale event whose stored lines this reverses. */
      readonly reversesEventId: LedgerEventId;
      readonly lines: readonly SettlementLine[];
      readonly disputeFee?: Money;
    })
  | (LedgerEventBase & {
      readonly kind: "reserve_held" | "reserve_released";
      readonly keys: readonly TransactionKey[];
      readonly amount: Money;
      readonly releaseDueAt?: ISOInstant;
    })
  | (LedgerEventBase & {
      readonly kind: "payout_marked";
      readonly keys: readonly TransactionKey[];
      readonly partyId: PartyId;
      readonly amount: Money;
      readonly state: PayoutState;
    })
  | (LedgerEventBase & {
      readonly kind: "withholding_declared";
      readonly keys: readonly TransactionKey[];
      readonly partyId: PartyId;
      readonly amount: Money;
      /** Operator-declared. Crosscourse makes no tax determination. */
      readonly declaredRatePpm: number;
      readonly declaredBasis: string;
    });

/** Crosscourse never moves money. These are record-keeping states only. */
export type PayoutState = "draft" | "approved" | "marked_paid";
export const PAYOUT_STATES: readonly PayoutState[] = ["draft", "approved", "marked_paid"];

/* --------------------------------------------------------- double entry */

export type AccountCode =
  | "cash"
  | "restricted_cash"
  | "receivable"
  | "refund_liability"
  | "rights_holder_payable"
  | "partner_payable"
  | "withholding_payable"
  | "revenue"
  | "platform_fee_expense"
  | "affiliate_expense"
  | "dispute_fee_expense"
  | "production_cost"
  | "marketing_cost"
  | "support_cost";

export const ACCOUNT_CODES: readonly AccountCode[] = [
  "cash",
  "restricted_cash",
  "receivable",
  "refund_liability",
  "rights_holder_payable",
  "partner_payable",
  "withholding_payable",
  "revenue",
  "platform_fee_expense",
  "affiliate_expense",
  "dispute_fee_expense",
  "production_cost",
  "marketing_cost",
  "support_cost",
];

export const ACCOUNT_LABEL: Readonly<Record<AccountCode, string>> = {
  cash: "Cash",
  restricted_cash: "Restricted cash (reserve)",
  receivable: "Receivable from platform",
  refund_liability: "Refund liability",
  rights_holder_payable: "Rights holder payable",
  partner_payable: "Partner payable",
  withholding_payable: "Withholding payable",
  revenue: "Revenue",
  platform_fee_expense: "Platform fees",
  affiliate_expense: "Affiliate commission",
  dispute_fee_expense: "Dispute fees",
  production_cost: "Production cost",
  marketing_cost: "Marketing cost",
  support_cost: "Support cost",
};

/** Positive = debit, negative = credit. A journal must sum to zero per currency. */
export interface JournalPosting {
  readonly account: AccountCode;
  readonly amount: Money;
  readonly partyId?: PartyId;
  readonly memo?: string;
}

export interface JournalEntry {
  readonly id: Id<"Journal">;
  readonly tenantId: TenantId;
  readonly editionId: EditionId;
  readonly sourceEventId: LedgerEventId;
  readonly occurredAt: ISOInstant;
  readonly narrative: string;
  readonly postings: readonly JournalPosting[];
}

/* ------------------------------------------------------- reconciliation */

/**
 * `unvalidated` is a first-class outcome, not an error. It is what a missing
 * platform rule produces, and it must never block an authoritative import.
 */
export type ReconciliationStatus = "matched" | "variance" | "unvalidated";

export interface ReconciliationResult {
  readonly eventId: LedgerEventId;
  readonly status: ReconciliationStatus;
  readonly reasonCode: string;
  readonly reportedNet: Money;
  readonly quotedNet?: Money;
  readonly variance?: Money;
  readonly ageDays: number;
  readonly note?: string;
}

/* ------------------------------------------------------------ statements */

export interface StatementLine {
  readonly label: string;
  readonly account: AccountCode;
  readonly amount: Money;
  readonly eventCount: number;
}

export interface Statement {
  readonly id: Id<"Statement">;
  readonly tenantId: TenantId;
  readonly partyId: PartyId;
  readonly partyName: string;
  readonly periodFrom: ISOInstant;
  readonly periodTo: ISOInstant;
  readonly lines: readonly StatementLine[];
  readonly grossEarned: Money;
  readonly refundsReversed: Money;
  readonly withholdingDeclared: Money;
  readonly netPayable: Money;
  readonly payoutState: PayoutState;
  /** Statements are generated ONLY from reconciled transactions. */
  readonly excludedUnreconciledCount: number;
}
