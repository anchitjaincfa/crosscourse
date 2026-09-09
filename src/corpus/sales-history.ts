/**
 * Crosscourse corpus — simulated transaction history.
 *
 * Fourteen months of rows for the two LAUNCHED editions, shaped as `ImportRow`
 * so the ledger importer can ingest them exactly as it would a real platform
 * report. NOTHING HERE WAS OBSERVED: these are generated from a fixed
 * arithmetic schedule and a seeded integer LCG, so the file is byte-identical
 * on every run and every environment.
 *
 * The amounts are internally coherent with the settlement arithmetic the
 * canonical fixture pins:
 *
 *   platform rate fee = floor((gross * 99_000 + 500_000) / 1e6)
 *   platform fixed fee = 100
 *   net        = gross - rate - fixed
 *   affiliate  = floor((net * 400_000 + 500_000) / 1e6)      [when attributed]
 *   remainder  = net - affiliate
 *   operator   = floor((remainder * 600_000 + 500_000) / 1e6)
 *
 * At gross = 10000 with an affiliate this yields operator = 3208, which is the
 * canonical operator receipt. The arithmetic is reimplemented here in `bigint`
 * rather than imported: `src/corpus` may not depend on `src/engine`, and a
 * fixture that silently reuses the implementation it is meant to check is
 * worthless. Floating point never touches these numbers.
 *
 * Three things are in here on purpose:
 *   1. An UNVALIDATED case — `acct_direct_owned` / `crypto_stablecoin` / EG,
 *      dimensions no platform rule covers. A missing rule must yield
 *      `unvalidated` and must NEVER block the import.
 *   2. A DUPLICATE SET — `DUPLICATE_ROWS` are byte-identical repeats of rows
 *      already present, so idempotency can be demonstrated rather than asserted.
 *   3. Refunds inside the guarantee window, chargebacks, and reserve holds with
 *      their matching releases.
 */
import type { ImportRow } from "@/contracts/schemas";

const PPM = 1_000_000n;

/** Half-up division by 1e6, in integer arithmetic only. */
const applyPpm = (base: bigint, rate: bigint): bigint => (base * rate + 500_000n) / PPM;

const HOTMART_RATE_PPM = 99_000n;
const AFFILIATE_PPM = 400_000n;
const CO_PRODUCER_PPM = 600_000n;

/**
 * Hotmart's fixed per-transaction fee rose from 0.50 to 1.00 USD on 2026-09-21,
 * when the Player fee merged into it. The rule fixtures in `src/engine/rules`
 * are effective-dated accordingly.
 *
 * This generator previously charged 1.00 on EVERY row regardless of date, so
 * every pre-change sale reported a receipt 18-30 minor units away from what the
 * rule in force would have produced, and reconciliation showed 45 spurious
 * variances. A real platform report reflects the platform's own fee schedule on
 * the day of the sale, so the corpus must too.
 *
 * Keep these in step with `src/engine/rules/fixtures.ts`. A cross-check test
 * asserts the two agree.
 */
export const HOTMART_FEE_CHANGE_DATE = "2026-09-21";
const HOTMART_FIXED_BEFORE_MINOR = 50n;
const HOTMART_FIXED_FROM_MINOR = 100n;

/** The fixed fee in force on the day of a sale. */
export const hotmartFixedFeeOn = (occurredAt: string): bigint =>
  occurredAt.slice(0, 10) < HOTMART_FEE_CHANGE_DATE
    ? HOTMART_FIXED_BEFORE_MINOR
    : HOTMART_FIXED_FROM_MINOR;

/**
 * What the operator (as co-producer) receives from one sale of `gross`.
 *
 * `occurredAt` is required: the fee schedule is effective-dated, and a receipt
 * computed without a date is wrong for half the corpus.
 */
export function operatorReceipt(
  gross: bigint,
  hasAffiliate: boolean,
  occurredAt: string,
): bigint {
  const rate = applyPpm(gross, HOTMART_RATE_PPM);
  const net = gross - rate - hotmartFixedFeeOn(occurredAt);
  const affiliate = hasAffiliate ? applyPpm(net, AFFILIATE_PPM) : 0n;
  const remainder = net - affiliate;
  return applyPpm(remainder, CO_PRODUCER_PPM);
}

/** Deterministic 32-bit LCG. Same seed, same corpus, forever. */
function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1_664_525) + 1_013_904_223) >>> 0;
    return s / 0x1_0000_0000;
  };
}

const pad = (n: number, w = 2): string => String(n).padStart(w, "0");

interface MonthRef {
  readonly year: number;
  readonly month: number;
}

function addMonths(start: MonthRef, i: number): MonthRef {
  const zero = start.year * 12 + (start.month - 1) + i;
  return { year: Math.floor(zero / 12), month: (zero % 12) + 1 };
}

const instant = (m: MonthRef, day: number, hour: number): string =>
  `${m.year}-${pad(m.month)}-${pad(Math.min(day, 28))}T${pad(hour)}:00:00.000Z`;

interface EditionPlan {
  readonly editionId: string;
  readonly platformAccount: string;
  readonly buyerCountry: string;
  readonly affiliatePartyId: string;
  readonly paymentMethods: readonly string[];
  readonly start: MonthRef;
  readonly months: number;
  /** Orders in month 0; later months follow the ramp below. */
  readonly baseOrders: number;
  readonly pricePoints: readonly number[];
  readonly seed: number;
  readonly idPrefix: string;
}

const PLANS: readonly EditionPlan[] = [
  {
    editionId: "edn_negotiation_pt_br_v1",
    platformAccount: "acct_hotmart_br",
    buyerCountry: "BR",
    affiliatePartyId: "pty_seller_br",
    paymentMethods: ["card", "pix", "boleto", "card_installments"],
    start: { year: 2025, month: 8 },
    months: 14,
    baseOrders: 9,
    pricePoints: [4900, 6900, 8900, 10000, 12900],
    seed: 20260908,
    idPrefix: "htm_negbr",
  },
  {
    editionId: "edn_b2b_sales_es_es_v1",
    platformAccount: "acct_hotmart_es",
    buyerCountry: "ES",
    affiliatePartyId: "pty_seller_es",
    paymentMethods: ["card", "sepa_debit", "bizum"],
    start: { year: 2025, month: 9 },
    months: 13,
    baseOrders: 6,
    pricePoints: [5900, 7900, 9900, 11900],
    seed: 77001,
    idPrefix: "htm_b2bes",
  },
];

/** Launch bump, then a slow climb. Deterministic, not sampled. */
const rampFactor = (i: number): number => (i === 0 ? 1.4 : i === 1 ? 1.25 : 1 + i * 0.06);

function buildRows(): readonly ImportRow[] {
  const rows: ImportRow[] = [];

  for (const plan of PLANS) {
    const rnd = lcg(plan.seed);

    for (let i = 0; i < plan.months; i += 1) {
      const m = addMonths(plan.start, i);
      const orders = Math.max(3, Math.round(plan.baseOrders * rampFactor(i)));
      let monthReceipts = 0n;

      for (let k = 0; k < orders; k += 1) {
        const price = plan.pricePoints[Math.floor(rnd() * plan.pricePoints.length)] ?? 8900;
        const method = plan.paymentMethods[Math.floor(rnd() * plan.paymentMethods.length)] ?? "card";
        const hasAffiliate = rnd() < 0.62;
        const gross = BigInt(price);
        const day = 2 + ((k * 3) % 26);
        const soldAt = instant(m, day, 9 + (k % 10));
        const receipt = operatorReceipt(gross, hasAffiliate, soldAt);
        monthReceipts += receipt;
        const txId = `${plan.idPrefix}_${m.year}${pad(m.month)}_${pad(k, 3)}`;

        rows.push({
          platformAccount: plan.platformAccount,
          transactionId: txId,
          transactionVersion: "1",
          eventType: "sale",
          occurredAt: soldAt,
          editionId: plan.editionId,
          currency: "USD",
          grossMinor: gross.toString(),
          operatorReceiptMinor: receipt.toString(),
          paymentMethod: method,
          buyerCountry: plan.buyerCountry,
          ...(hasAffiliate ? { affiliatePartyId: plan.affiliatePartyId } : {}),
        });

        /* Refund inside the 30-day guarantee window: reverses the STORED sale. */
        if (rnd() < 0.075) {
          rows.push({
            platformAccount: plan.platformAccount,
            transactionId: `${txId}_rfd`,
            transactionVersion: "1",
            eventType: "refund",
            occurredAt: instant(m, Math.min(day + 11, 28), 14),
            editionId: plan.editionId,
            currency: "USD",
            grossMinor: (-gross).toString(),
            operatorReceiptMinor: (-receipt).toString(),
            paymentMethod: method,
            buyerCountry: plan.buyerCountry,
            ...(hasAffiliate ? { affiliatePartyId: plan.affiliatePartyId } : {}),
            reversesTransactionId: txId,
          });
          monthReceipts -= receipt;
        } else if (rnd() < 0.012) {
          /* Chargeback: later than a refund, and it carries a dispute fee upstream. */
          const cbMonth = addMonths(plan.start, Math.min(i + 1, plan.months - 1));
          rows.push({
            platformAccount: plan.platformAccount,
            transactionId: `${txId}_cbk`,
            transactionVersion: "1",
            eventType: "chargeback",
            occurredAt: instant(cbMonth, 6, 11),
            editionId: plan.editionId,
            currency: "USD",
            grossMinor: (-gross).toString(),
            operatorReceiptMinor: (-receipt).toString(),
            paymentMethod: method,
            buyerCountry: plan.buyerCountry,
            ...(hasAffiliate ? { affiliatePartyId: plan.affiliatePartyId } : {}),
            reversesTransactionId: txId,
          });
          monthReceipts -= receipt;
        }
      }

      /* Reserve: 10% of the month's net operator receipts, held then released
         after 90 days. A reserve RECLASSIFIES cash. It is not an expense. */
      const reserve = monthReceipts > 0n ? applyPpm(monthReceipts, 100_000n) : 0n;
      if (reserve > 0n) {
        const holdId = `${plan.idPrefix}_${m.year}${pad(m.month)}_rsv`;
        rows.push({
          platformAccount: plan.platformAccount,
          transactionId: holdId,
          transactionVersion: "1",
          eventType: "reserve_hold",
          occurredAt: instant(m, 28, 23),
          editionId: plan.editionId,
          currency: "USD",
          grossMinor: "0",
          operatorReceiptMinor: reserve.toString(),
          paymentMethod: "platform_internal",
          buyerCountry: plan.buyerCountry,
        });
        if (i + 3 < plan.months) {
          rows.push({
            platformAccount: plan.platformAccount,
            transactionId: `${holdId}_rel`,
            transactionVersion: "1",
            eventType: "reserve_release",
            occurredAt: instant(addMonths(plan.start, i + 3), 28, 23),
            editionId: plan.editionId,
            currency: "USD",
            grossMinor: "0",
            operatorReceiptMinor: (-reserve).toString(),
            paymentMethod: "platform_internal",
            buyerCountry: plan.buyerCountry,
            reversesTransactionId: holdId,
          });
        }
      }
    }
  }

  return rows;
}

const GENERATED: readonly ImportRow[] = buildRows();

/**
 * Dimensions no settlement rule in this corpus covers: an owned checkout, a
 * stablecoin rail, and an Egyptian buyer. Quoting fails closed on this row, so
 * reconciliation must report `unvalidated` — and the import must still succeed.
 * The imported amount is AUTHORITATIVE; the quote validates, it never replaces.
 */
export const UNVALIDATED_ROWS: readonly ImportRow[] = Object.freeze<ImportRow[]>([
  {
    platformAccount: "acct_direct_owned",
    transactionId: "dir_negbr_202608_ux1",
    transactionVersion: "1",
    eventType: "sale",
    occurredAt: "2026-08-14T16:00:00.000Z",
    editionId: "edn_negotiation_pt_br_v1",
    currency: "USD",
    grossMinor: "12900",
    operatorReceiptMinor: "12480",
    paymentMethod: "crypto_stablecoin",
    buyerCountry: "EG",
  },
  {
    platformAccount: "acct_direct_owned",
    transactionId: "dir_b2bes_202609_ux2",
    transactionVersion: "1",
    eventType: "sale",
    occurredAt: "2026-09-02T10:30:00.000Z",
    editionId: "edn_b2b_sales_es_es_v1",
    currency: "USD",
    grossMinor: "9900",
    operatorReceiptMinor: "9580",
    paymentMethod: "crypto_stablecoin",
    buyerCountry: "EG",
  },
]);

/**
 * A byte-identical repeat of three rows that already appear above. Importing
 * `SALES_HISTORY.concat(DUPLICATE_ROWS)` must produce exactly the same ledger
 * as importing `SALES_HISTORY`: every component of the six-part transaction key
 * matches, so the second pass is a no-op.
 */
export const DUPLICATE_ROWS: readonly ImportRow[] = Object.freeze(
  [GENERATED[0], GENERATED[1], GENERATED[2]].filter((r): r is ImportRow => r !== undefined),
);

/** The full simulated history, in occurrence order within each edition. */
export const SALES_HISTORY: readonly ImportRow[] = Object.freeze([
  ...GENERATED,
  ...UNVALIDATED_ROWS,
]);

/** Convenience: history plus the deliberate duplicate set, for idempotency tests. */
export const SALES_HISTORY_WITH_DUPLICATES: readonly ImportRow[] = Object.freeze([
  ...SALES_HISTORY,
  ...DUPLICATE_ROWS,
]);

export const rowsForEdition = (editionId: string): readonly ImportRow[] =>
  SALES_HISTORY.filter((r) => r.editionId === editionId);
