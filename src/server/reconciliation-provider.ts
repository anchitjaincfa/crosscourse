/**
 * THE SETTLEMENT-VALIDATION SEAM.
 *
 * Reconciliation compares a reported settlement against a quote, and quoting
 * lives in `src/engine/rules` — a different agent, a different branch. The
 * storage layer must not import it, and must not guess at the arithmetic.
 *
 * So import classifies through this injected validator. The DEFAULT validator
 * returns `unvalidated` / `UNVALIDATED_NO_RULE` for every event, which is the
 * contractually correct behaviour when no rule is on file:
 *
 *   IMPORTED AMOUNTS ARE AUTHORITATIVE. A missing rule yields `unvalidated`.
 *   It must NEVER reject or block an import.
 *
 * A validator that throws is treated as a missing rule, not as an import
 * failure — the same reason. An engine bug must not be able to reject an
 * authoritative transaction.
 */
import type { LedgerEvent, Money, ReconciliationResult } from "@/contracts";
import { REPORTING_CURRENCY, money } from "@/contracts";

export interface SettlementValidator {
  validate(event: LedgerEvent): ReconciliationResult;
}

/** Sums the reported settlement lines, in bigint minor units. Never a float. */
export function reportedNetOf(event: LedgerEvent): Money {
  switch (event.kind) {
    case "sale_reported":
    case "refund_reported":
    case "chargeback_reported": {
      let total = 0n;
      let currency: string = REPORTING_CURRENCY;
      for (const line of event.lines) {
        currency = line.amount.currency;
        total += BigInt(line.amount.minor);
      }
      return money(total, currency);
    }
    default:
      // reserve_held, reserve_released, payout_marked, withholding_declared
      return event.amount;
  }
}

export const UNVALIDATED_VALIDATOR: SettlementValidator = {
  validate(event) {
    return {
      eventId: event.id,
      status: "unvalidated",
      reasonCode: "UNVALIDATED_NO_RULE",
      reportedNet: reportedNetOf(event),
      ageDays: 0,
      note: "No settlement rule provider is wired in; the import was accepted and recorded, not validated.",
    };
  },
};

/** Wraps a validator so a throwing engine degrades to `unvalidated`, never to a rejected import. */
export function failSoft(validator: SettlementValidator): SettlementValidator {
  return {
    validate(event) {
      try {
        return validator.validate(event);
      } catch {
        return UNVALIDATED_VALIDATOR.validate(event);
      }
    },
  };
}

let injected: SettlementValidator = UNVALIDATED_VALIDATOR;

export function setSettlementValidator(validator: SettlementValidator): void {
  injected = failSoft(validator);
}
export function getSettlementValidator(): SettlementValidator {
  return injected;
}
export function resetSettlementValidator(): void {
  injected = UNVALIDATED_VALIDATOR;
}
