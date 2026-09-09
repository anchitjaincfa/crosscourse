/**
 * Crosscourse — the platform rule fixtures.
 *
 * Round-4 scope is TWO policies, not a rules database:
 *
 *   1. Hotmart settlement arithmetic for a US producer selling to a Brazilian
 *      buyer in USD by card, effective-dated across the 2026-09-21 fee change.
 *   2. Udemy Subscriptions Program channel eligibility, which rejects a
 *      translation produced only by captions or dubbing.
 *
 * VERIFICATION DISCIPLINE. Every row carries a `RuleSource` with a URL, an
 * `asOf` date and a `verificationStatus`. `verified` means the number was read
 * off the platform's own published policy page. `unverified` means the number
 * comes from a published announcement that has not been confirmed against
 * post-change behaviour. `inferred` means it is a modelling assumption for the
 * simulated corpus and is not published policy at all. Marking a guess
 * `verified` would defeat the entire point of the field, so where a value could
 * not be confirmed the row says so in its note instead of inventing precision.
 *
 * Note what is NOT published policy and is therefore an explicit simulation
 * assumption on both settlement rows: `reserveRatePpm`, `reserveHoldDays`,
 * `settlementLagDays` and `refundWindowDays`. Hotmart's warranty period is
 * producer-configurable and its security-reserve terms are account-specific;
 * these are demo parameters chosen to match the canonical fixture, not a
 * statement about anyone's account.
 */
import { CORPUS_VERSION, PRODUCTION_TIERS, asId, isoDate, money } from "@/contracts";
import type {
  ChannelEligibilityRule,
  PlatformRuleSnapshot,
  RuleSnapshotId,
  SettlementRule,
} from "@/contracts";

/**
 * Hotmart's published schedule: 9.9% of the transaction plus a fixed fee per
 * transaction. 99_000 ppm is 9.9%; the fixed fee is expressed in minor units of
 * the transaction currency.
 */
const HOTMART_RATE_PPM = 99_000;

/**
 * The fixed fee applies above a minimum transaction value. Hotmart's help
 * centre states a threshold for the reduced-fee band but the exact figure is
 * reported inconsistently ($5 in one place, $15 in another), so this is set to
 * the lower, more conservative $5.00 and flagged in the row's note.
 */
const HOTMART_FIXED_FEE_MIN_GROSS = money(500);

/** The day Hotmart's Player fee merged into the fixed per-transaction fee. */
export const HOTMART_FEE_CHANGE_DATE = isoDate("2026-09-21");

/**
 * ROW 1 — the schedule in force before 2026-09-21: 9.9% + 0.50 USD.
 *
 * `effectiveTo` is the change date and the window is half-open, so a sale ON
 * 2026-09-21 falls to row 2, which is what "effective from" means.
 */
export const HOTMART_US_BR_USD_CARD_PRE_20260921: SettlementRule = {
  id: asId<"RuleSnapshot">("rul_hotmart_us_br_usd_card_2024"),
  platform: "hotmart",
  productType: "digital_course",
  producerCountry: "US",
  buyerCountry: "BR",
  currency: "USD",
  paymentMethod: "card",
  effectiveFrom: isoDate("2024-01-01"),
  effectiveTo: HOTMART_FEE_CHANGE_DATE,
  rounding: "half_up",
  preCommissionFees: [
    {
      code: "hotmart_rate",
      label: "Hotmart platform fee (9.9%)",
      ratePpm: HOTMART_RATE_PPM,
      fixed: money(0),
      paymentMethods: [],
    },
    {
      code: "hotmart_fixed",
      label: "Hotmart fixed fee per transaction (USD 0.50)",
      ratePpm: 0,
      fixed: money(50),
      paymentMethods: [],
      minGross: HOTMART_FIXED_FEE_MIN_GROSS,
    },
  ],
  affiliateRatePpm: 400_000,
  refundWindowDays: 30,
  reserveRatePpm: 100_000,
  reserveHoldDays: 30,
  settlementLagDays: 30,
  source: {
    url: "https://help.hotmart.com/en/article/208298448/what-are-the-fees-charged-by-hotmart-",
    asOf: isoDate("2026-09-08"),
    status: "verified",
    note:
      "Hotmart help centre, 'What are the fees charged by Hotmart?': 9.9% + 0.50 USD per " +
      "transaction. The fixed fee applies above a minimum transaction value whose exact " +
      "figure the help centre states inconsistently (5 USD in one passage, 15 USD in " +
      "another); the lower 5.00 USD threshold is modelled here. The 40% affiliate rate, " +
      "10% reserve, 30-day reserve hold, 30-day settlement lag and 30-day refund window on " +
      "this row are SIMULATION ASSUMPTIONS matched to the canonical fixture — they are " +
      "offer- and account-level settings, not published platform policy.",
  },
};

/**
 * ROW 2 — the schedule from 2026-09-21: 9.9% + 1.00 USD.
 *
 * Hotmart announced that from this date the Player fee is no longer charged
 * separately and is folded into the fixed per-transaction fee, taking it from
 * 0.50 to 1.00 EUR/USD (BRL 1.00 to BRL 2.49). This row is marked `unverified`
 * rather than `verified`: the change was read from the announcement text on the
 * help centre, and has not been confirmed against a settled post-change
 * transaction. It is flagged rather than guessed at.
 *
 * This is the row the canonical sale (2026-10-01) resolves to, which is why the
 * canonical fixed fee is 100 minor units.
 */
export const HOTMART_US_BR_USD_CARD_FROM_20260921: SettlementRule = {
  id: asId<"RuleSnapshot">("rul_hotmart_us_br_usd_card_20260921"),
  platform: "hotmart",
  productType: "digital_course",
  producerCountry: "US",
  buyerCountry: "BR",
  currency: "USD",
  paymentMethod: "card",
  effectiveFrom: HOTMART_FEE_CHANGE_DATE,
  rounding: "half_up",
  preCommissionFees: [
    {
      code: "hotmart_rate",
      label: "Hotmart platform fee (9.9%)",
      ratePpm: HOTMART_RATE_PPM,
      fixed: money(0),
      paymentMethods: [],
    },
    {
      code: "hotmart_fixed",
      label: "Hotmart fixed fee per transaction (USD 1.00, Player fee merged in)",
      ratePpm: 0,
      fixed: money(100),
      paymentMethods: [],
      minGross: HOTMART_FIXED_FEE_MIN_GROSS,
    },
  ],
  affiliateRatePpm: 400_000,
  refundWindowDays: 30,
  reserveRatePpm: 100_000,
  reserveHoldDays: 30,
  settlementLagDays: 30,
  source: {
    url: "https://help.hotmart.com/en/article/208298448/what-are-the-fees-charged-by-hotmart-",
    asOf: isoDate("2026-09-08"),
    status: "unverified",
    note:
      "From 2026-09-21 Hotmart stops charging the Player fee separately and merges it into " +
      "the fixed fee per transaction, raising it from 0.50 to 1.00 EUR/USD (BRL 1.00 to " +
      "BRL 2.49). Read from the announcement on the fees article; NOT yet confirmed against " +
      "a settled post-change transaction, hence 'unverified'. The 9.9% rate component is " +
      "unchanged by the announcement. The reserve, lag and refund-window fields are the " +
      "same simulation assumptions as the preceding row.",
  },
};

/**
 * Hotmart marketplace accepts every production tier.
 *
 * `inferred`, deliberately: Hotmart publishes no localization-method
 * requirement for marketplace listings, so "accepts all tiers" is the absence
 * of a restriction rather than a published permission. It is recorded as an
 * assumption so nobody later reads it as policy.
 */
export const HOTMART_MARKETPLACE_ELIGIBILITY: ChannelEligibilityRule = {
  id: asId<"ChannelRule">("chn_hotmart_marketplace_2024"),
  channel: "hotmart_marketplace",
  effectiveFrom: isoDate("2024-01-01"),
  acceptedTiers: PRODUCTION_TIERS,
  requirements: [],
  source: {
    url: "https://help.hotmart.com/en/article/208298448/what-are-the-fees-charged-by-hotmart-",
    asOf: isoDate("2026-09-08"),
    status: "inferred",
    note:
      "Hotmart publishes no localization-method requirement for marketplace listings. " +
      "'Accepts all tiers' records the absence of a restriction, not a published permission.",
  },
};

/**
 * Udemy SUBSCRIPTIONS PROGRAM eligibility — the coupling that makes tier and
 * channel one decision rather than two.
 *
 * Udemy's instructor FAQ for the subscriptions programme states that it is
 * prioritizing content fully localized into the target language, and that
 * courses translated via captions and/or dubbing are NOT eligible: the language
 * must be consistent across audio, slides and resources, the instructor must be
 * a fluent or native speaker of it, and examples and exercises must be
 * localized.
 *
 * Mapped onto the production tiers, that accepts `localized_assets` and
 * `native_record` and rejects `subtitles` and `ai_dub`.
 *
 * SCOPE: this row is about the Subscriptions Program (the Personal Plan and
 * Udemy Business subscription collections) ONLY. It says nothing about whether
 * a dubbed course may be PUBLISHED on the Udemy marketplace, which is a
 * different question with a different answer — which is why `udemy_marketplace`
 * has no row here and resolves to CHANNEL_NO_RULE rather than borrowing this one.
 */
export const UDEMY_SUBSCRIPTIONS_ELIGIBILITY: ChannelEligibilityRule = {
  id: asId<"ChannelRule">("chn_udemy_subscriptions_2026"),
  channel: "udemy_subscriptions",
  effectiveFrom: isoDate("2024-01-01"),
  acceptedTiers: ["localized_assets", "native_record"],
  requirements: [
    "One consistent language across audio, slides and downloadable resources.",
    "Taught by an instructor fluent or native in that language.",
    "Localized examples and practical exercises, not translated originals.",
    "Instructor has opted the course in to the subscriptions programme.",
  ],
  source: {
    url: "https://support.udemy.com/hc/en-us/articles/6682709917207-Instructors-Udemy-subscriptions-program-frequently-asked-questions",
    asOf: isoDate("2026-09-08"),
    status: "verified",
    note:
      "Udemy instructor FAQ for the subscriptions programme: only fully localized content " +
      "is being prioritized, and courses translated via captions and/or dubbing are not " +
      "eligible — the language must be consistent across audio, slides and resources, the " +
      "instructor must be a fluent or native speaker, and examples and exercises must be " +
      "localized. Mapping those requirements onto Crosscourse's four production tiers " +
      "(subtitles and ai_dub rejected, localized_assets and native_record accepted) is the " +
      "one interpretive step in this row.",
  },
};

export const DEFAULT_RULE_SNAPSHOT_ID: RuleSnapshotId = asId<"RuleSnapshot">("rsn_default_2026_09_08");

/** The snapshot every engine caller resolves against unless given another. */
export const DEFAULT_RULE_SNAPSHOT: PlatformRuleSnapshot = {
  id: DEFAULT_RULE_SNAPSHOT_ID,
  version: CORPUS_VERSION,
  settlement: [HOTMART_US_BR_USD_CARD_PRE_20260921, HOTMART_US_BR_USD_CARD_FROM_20260921],
  channelEligibility: [HOTMART_MARKETPLACE_ELIGIBILITY, UDEMY_SUBSCRIPTIONS_ELIGIBILITY],
};
