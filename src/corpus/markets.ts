/**
 * Crosscourse corpus — locale markets.
 *
 * TEN target locales. Every number below is a DECLARED ASSUMPTION. Nothing here
 * was measured, sampled or benchmarked, which is why each row carries
 * `declared`/`default` provenance and a note saying what the assumption rests
 * on. Do not render any of these as a finding.
 *
 * expansionFactor — the length of a translated script relative to the English
 * source. The basis is the ordinary translation-industry rule of thumb that
 * Romance languages run roughly a fifth longer than English, German runs
 * moderately longer, and Japanese is shorter in characters but not
 * proportionally shorter when spoken. It is stated here as a per-locale
 * declared assumption because it drives dub timing fit, and a dub script that
 * overruns its video is the single most common AI-dub production failure.
 * These are HOUSE ASSUMPTIONS, not measurements of any corpus.
 *
 * ppIndex — purchasing power relative to the United States at 1.0. A pricing
 * input, not a forecast.
 *
 * searchDemandIndex — a relative, unitless demand index across THIS ten-locale
 * set only, normalised so the largest is 100. It is comparable within the
 * corpus and meaningless outside it.
 *
 * demandTrendPpm — A RATIO, NOT A DELTA. Twelve-month demand trend expressed as
 * ppm OF THE PRIOR PERIOD: 1_000_000 ppm is FLAT, 1_080_000 is +8%, 995_000 is
 * -0.5%. Read as a delta it renders "995,000 ppm growth" for a decline, which is
 * why this note sits at the definition rather than in a commit message.
 *
 * `zPpm` is now SIGNED, so a delta encoding (-5_000 for -0.5%) has become
 * expressible — but every reader in this repo assumes the ratio, so the encoding
 * stays until they are all changed together. Changing it here alone would silently
 * flip the sign of every trend in the product.
 */
import type { LocaleMarket } from "@/contracts";
import { ppm } from "@/contracts";
import { declared, defaulted } from "./provenance";

export const MARKETS: readonly LocaleMarket[] = Object.freeze<LocaleMarket[]>([
  {
    locale: "pt-BR",
    displayName: "Brazilian Portuguese",
    language: "pt",
    country: "BR",
    currency: "BRL",
    expansionFactor: 1.2,
    learnerPopulation: 34_000_000,
    ppIndex: 0.33,
    searchDemandIndex: 100,
    demandTrendPpm: ppm(1_090_000),
    nativeCompetitorCount: 41,
    paymentMethods: ["pix", "boleto", "card", "card_installments"],
    provenance: declared(
      "Expansion 1.20 on the Romance-language rule of thumb. Pix and boleto are " +
        "the load-bearing rails; card installments dominate higher tickets.",
    ),
  },
  {
    locale: "es-MX",
    displayName: "Mexican Spanish",
    language: "es",
    country: "MX",
    currency: "MXN",
    expansionFactor: 1.22,
    learnerPopulation: 27_000_000,
    ppIndex: 0.42,
    searchDemandIndex: 84,
    demandTrendPpm: ppm(1_070_000),
    nativeCompetitorCount: 36,
    paymentMethods: ["card", "oxxo", "spei", "meses_sin_intereses"],
    provenance: declared(
      "Expansion 1.22: Latin-American Spanish is the longest of the Spanish " +
        "variants we plan against. OXXO cash vouchers matter for unbanked buyers.",
    ),
  },
  {
    locale: "es-ES",
    displayName: "European Spanish",
    language: "es",
    country: "ES",
    currency: "EUR",
    expansionFactor: 1.23,
    learnerPopulation: 9_400_000,
    ppIndex: 0.78,
    searchDemandIndex: 47,
    demandTrendPpm: ppm(1_020_000),
    nativeCompetitorCount: 29,
    paymentMethods: ["card", "sepa_debit", "bizum", "paypal"],
    provenance: declared(
      "Expansion 1.23. Held separately from es-MX on purpose: one 'Spanish' " +
        "edition sold into both markets is a known quality complaint.",
    ),
  },
  {
    locale: "hi-IN",
    displayName: "Hindi (India)",
    language: "hi",
    country: "IN",
    currency: "INR",
    expansionFactor: 1.15,
    learnerPopulation: 58_000_000,
    ppIndex: 0.24,
    searchDemandIndex: 91,
    demandTrendPpm: ppm(1_140_000),
    nativeCompetitorCount: 52,
    paymentMethods: ["upi", "card", "netbanking", "wallet"],
    provenance: declared(
      "Expansion 1.15. Largest learner pool and the lowest purchasing-power " +
        "index in the set, so price achieved matters more than conversion here.",
    ),
  },
  {
    locale: "id-ID",
    displayName: "Indonesian",
    language: "id",
    country: "ID",
    currency: "IDR",
    expansionFactor: 1.1,
    learnerPopulation: 21_000_000,
    ppIndex: 0.28,
    searchDemandIndex: 58,
    demandTrendPpm: ppm(1_110_000),
    nativeCompetitorCount: 18,
    paymentMethods: ["gopay", "ovo", "dana", "bank_transfer", "card"],
    provenance: declared(
      "Expansion 1.10: Indonesian is compact relative to English. E-wallets " +
        "carry most consumer volume; card penetration is thin.",
    ),
  },
  {
    locale: "tr-TR",
    displayName: "Turkish",
    language: "tr",
    country: "TR",
    currency: "TRY",
    expansionFactor: 1.05,
    learnerPopulation: 11_000_000,
    ppIndex: 0.31,
    searchDemandIndex: 39,
    demandTrendPpm: ppm(1_030_000),
    nativeCompetitorCount: 14,
    paymentMethods: ["card", "card_installments", "papara", "bank_transfer"],
    provenance: declared(
      "Expansion 1.05: Turkish agglutination shortens word count while keeping " +
        "spoken duration close to English. Installment culture is strong.",
    ),
  },
  {
    locale: "ar-EG",
    displayName: "Arabic (Egypt)",
    language: "ar",
    country: "EG",
    currency: "EGP",
    expansionFactor: 1.25,
    learnerPopulation: 16_000_000,
    ppIndex: 0.22,
    searchDemandIndex: 44,
    demandTrendPpm: ppm(1_120_000),
    nativeCompetitorCount: 11,
    paymentMethods: ["fawry", "card", "vodafone_cash", "bank_transfer"],
    provenance: declared(
      "Expansion 1.25, the widest in the set, plus right-to-left layout rework " +
        "on every slide. Production cost, not just script length.",
    ),
  },
  {
    locale: "fr-FR",
    displayName: "French (France)",
    language: "fr",
    country: "FR",
    currency: "EUR",
    expansionFactor: 1.2,
    learnerPopulation: 8_100_000,
    ppIndex: 0.82,
    searchDemandIndex: 43,
    demandTrendPpm: ppm(1_010_000),
    nativeCompetitorCount: 26,
    paymentMethods: ["card", "sepa_debit", "paypal"],
    provenance: declared("Expansion 1.20 on the Romance-language rule of thumb."),
  },
  {
    locale: "de-DE",
    displayName: "German (Germany)",
    language: "de",
    country: "DE",
    currency: "EUR",
    expansionFactor: 1.1,
    learnerPopulation: 7_600_000,
    ppIndex: 0.88,
    searchDemandIndex: 51,
    demandTrendPpm: ppm(995_000),
    nativeCompetitorCount: 31,
    paymentMethods: ["sepa_debit", "card", "paypal", "sofort"],
    provenance: declared(
      "Expansion 1.10: German compounds run long in print but track English " +
        "closely when spoken. Highest purchasing power, mildly declining demand.",
    ),
  },
  {
    locale: "ja-JP",
    displayName: "Japanese",
    language: "ja",
    country: "JP",
    currency: "JPY",
    expansionFactor: 0.9,
    learnerPopulation: 6_200_000,
    ppIndex: 0.79,
    searchDemandIndex: 33,
    demandTrendPpm: ppm(1_005_000),
    nativeCompetitorCount: 22,
    paymentMethods: ["card", "konbini", "paypay", "bank_transfer"],
    provenance: defaulted(
      "Expansion 0.90 BY CHARACTER COUNT, which is the misleading half of the " +
        "story: spoken Japanese generally runs LONGER than the English source, " +
        "so a 0.90 factor must not be read as an easier dub. Recorded as a house " +
        "default precisely because the two measures disagree.",
    ),
  },
]);

export const MARKET_BY_LOCALE: ReadonlyMap<string, LocaleMarket> = new Map(
  MARKETS.map((m) => [m.locale, m]),
);

export const LOCALES: readonly string[] = Object.freeze(MARKETS.map((m) => m.locale));
