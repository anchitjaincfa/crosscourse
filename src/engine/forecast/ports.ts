/**
 * Injected ports.
 *
 * The forecast engine needs settlement arithmetic but MUST NOT own it: the
 * money/rules workstream owns `src/engine/money/**` and `src/engine/rules/**`.
 * So settlement arrives as a narrow function parameter typed entirely against
 * `@/contracts`. Neither side has to edit the other's files to compose, and the
 * forecast never re-implements the waterfall (which is exactly how the
 * "affiliate on gross" bug reappears).
 *
 * INTEGRATION: build a `SettlementPort` by binding the rules engine's quote
 * function to one resolved `SettlementRule`. The forecast calls `quote` once
 * per simulation draw (not once per order), so it is cheap.
 */
import type { ISOInstant, Money, SettlementQuote, SettlementRule } from "@/contracts";

export interface SettlementPort {
  /**
   * The single effective settlement rule this forecast is frozen against.
   * Supplies refundWindowDays, reserveRatePpm, reserveHoldDays and
   * settlementLagDays. Resolving it is the caller's job: quoting FAILS CLOSED,
   * so if no rule matches the dimensions the caller throws before we are called.
   */
  readonly rule: SettlementRule;
  /**
   * Quote one sale at this gross. Must be pure and deterministic: the same
   * arguments must always produce the same lines, or the snapshot digest lies.
   */
  readonly quote: (gross: Money, occurredAt: ISOInstant) => SettlementQuote;
  /**
   * Which party the operator is. The operator's receipt for a sale is the sum
   * of the quote lines carrying this party id — we do not guess from `kind`,
   * because the operator is a CO-PRODUCER here, not the producer.
   */
  readonly operatorPartyId: string;
}

/**
 * Chargeback economics are not on the `SettlementRule` contract, so they are
 * declared policy, injected here with documented defaults rather than invented
 * inside the simulation.
 */
export interface ChargebackPolicy {
  /** Flat fee the acquirer charges per dispute, in reporting-currency minor units. */
  readonly disputeFee: Money;
  /** Chargebacks are sampled with a lag in [1, chargebackWindowDays]. */
  readonly chargebackWindowDays: number;
}

export interface ForecastPorts {
  readonly settlement: SettlementPort;
  /** Optional; `DEFAULT_CHARGEBACK_POLICY` is used when omitted. */
  readonly chargeback?: ChargebackPolicy;
}

/**
 * Card-scheme dispute windows are commonly 120 days from the transaction date,
 * and a $15 dispute fee is a conventional demo figure. Both are DECLARED
 * assumptions of the simulated corpus, not a claim about any real acquirer.
 */
export const DEFAULT_CHARGEBACK_WINDOW_DAYS = 120;
export const DEFAULT_DISPUTE_FEE_MINOR = 1500n;
