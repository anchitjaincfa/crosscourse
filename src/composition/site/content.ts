/**
 * The public site's copy, held as data so the pages stay thin and so the claims
 * can be asserted in a test.
 *
 * Every sentence here is subject to the same scope discipline as the console:
 * nothing claims a measurement, an accuracy, a legal conclusion, or a purchase.
 * `content.test.ts` enforces the parts of that which a string check can reach —
 * notably that the phrase "risk-adjusted P50" never appears except to deny it.
 */

export const PRODUCT_NAME = "Crosscourse";
export const TAGLINE = "The rights-and-royalty operating system for localized course editions.";

export const HERO_LEDE =
  "Proven English-language course IP is unmonetized inventory in non-English markets, and AI " +
  "dubbing has collapsed the cost of producing a localized edition. The naive version of that " +
  "trade — find a course, message a seller, split 60/40 — is a to-do list, not a business.";

export const HERO_SUPPORT =
  "Crosscourse decides what can legally be made, what is worth making, tracks production of it, " +
  "and pays everyone correctly and verifiably. Four things decide whether the trade works, and " +
  "all four are quantitative.";

export interface HardPart {
  readonly id: string;
  readonly headline: string;
  readonly claim: string;
  readonly body: string;
  /** What the product actually does about it. */
  readonly mechanism: string;
}

export const HARD_PARTS: readonly HardPart[] = [
  {
    id: "rights",
    headline: "Reviews are not rights",
    claim: "A five-star course is evidence of demand. It is not permission.",
    body:
      "A localized edition needs an explicit grant to translate, adapt, dub, use a synthetic " +
      "voice and the instructor's likeness, and sublicense to a local co-producer — per " +
      "territory and per term. Those are eight separate rights, not one deal. Worse, the " +
      "third-party assets inside a course — stock photography, licensed music, a guest " +
      "appearance, a font — may not be sublicensable at all, and the seller frequently does " +
      "not know which.",
    mechanism:
      "Crosscourse holds each right as a dated, territorial declaration with its own provenance, " +
      "and the production tier you chose determines which of them are required. It records what " +
      "you declare; it does not adjudicate chain of title or tell you that you may publish.",
  },
  {
    id: "instrument",
    headline: "An affiliate is not a licensee",
    claim: "The operator is a co-producer, which is a different instrument entirely.",
    body:
      "An affiliate promotes someone else's offer and is paid a commission on it. A co-producer " +
      "makes a new edition and takes a share of what that edition earns. The two sit at " +
      "different points in the settlement order, carry different obligations for refunds and " +
      "support, and imply completely different answers to who owns checkout, the coupon, the " +
      "pixel and the learner relationship.",
    mechanism:
      "Every edition records who is producer of record, who owns checkout, attribution, coupons, " +
      "the pixel, learner support, instructor QA and refund handling — before launch, not after " +
      "the first dispute.",
  },
  {
    id: "channel",
    headline: "The channel constrains the product",
    claim: "Production tier and distribution channel are one decision, not two.",
    body:
      "A subscription programme that requires content fully localized into the target language — " +
      "one consistent language across audio, slides and downloadable resources, an instructor " +
      "fluent in it, localized examples and exercises — will reject a captions-or-dubbing " +
      "edition outright. Pick the tier first and you can produce something the channel you were " +
      "counting on will not take.",
    mechanism:
      "Channel eligibility is an effective-dated rule row with a source URL and a verification " +
      "status, evaluated as a blocking gate at commit. Where no rule is on file the gate says " +
      "so by name rather than borrowing a neighbouring channel's answer.",
  },
  {
    id: "waterfall",
    headline: "The money is a waterfall, not a percentage",
    claim: "\"60/40\" is not a settlement. It is a rounding error waiting to happen.",
    body:
      "Platform fees come off the gross first. The affiliate is paid on the net, not on the " +
      "gross. Co-producers take their share of the post-affiliate remainder. The producer takes " +
      "the residual and absorbs the rounding. Then refunds claw back against the stored original " +
      "lines, chargebacks add a dispute fee, and a reserve restricts cash you have already " +
      "counted. Get the order wrong and every split in the business is quietly misstated.",
    mechanism:
      "Money is minor units end to end, rates are integer parts-per-million, and no floating " +
      "point touches a money path. Journals balance per journal and per currency, refunds " +
      "reverse the stored lines rather than recomputing them under today's rules, and every " +
      "counterparty gets a statement built only from reconciled transactions.",
  },
];

export interface HowItWorksStep {
  readonly id: string;
  readonly step: string;
  readonly title: string;
  readonly body: string;
}

export const HOW_IT_WORKS: readonly HowItWorksStep[] = [
  {
    id: "gates",
    step: "01",
    title: "Gates",
    body:
      "Six boolean, blocking checks — rights, asset clearance, channel eligibility, regulated " +
      "claims, local partner, shelf life — evaluated at commit. A gate never contributes to a " +
      "score: mixing a blocker into a ranking number double-counts it. Prospects are never " +
      "blocked, because blocking the top of the funnel would destroy the screening tool.",
  },
  {
    id: "forecast",
    step: "02",
    title: "Forecast",
    body:
      "A seeded Monte Carlo over declared assumptions returns three numbers that are never " +
      "blended: twelve-month contribution, probability of loss, and P90 peak working capital. " +
      "Each input's own evidence grade sets its own interval width, so weak evidence widens the " +
      "picture mechanically rather than earning a badge.",
  },
  {
    id: "production",
    step: "03",
    title: "Production",
    body:
      "A thirteen-stage pipeline from source ingest to launch, with only the quality checks that " +
      "are actually computable from metadata. Cultural adequacy is not one of them: the bar for " +
      "that is a named native reviewer's sign-off, and the product says so rather than scoring it.",
  },
  {
    id: "money",
    step: "04",
    title: "Money",
    body:
      "Imported transactions are authoritative. A settlement quote validates them and never " +
      "replaces them; where no rule is on file the row comes back unvalidated and the import is " +
      "still accepted. Statements are generated only from reconciled transactions, and every " +
      "one names how many transactions it excluded.",
  },
];

export interface HonestClaim {
  readonly headline: string;
  readonly body: string;
}

export const WHAT_THIS_BUILD_IS: readonly HonestClaim[] = [
  {
    headline: "The corpus is simulated",
    body:
      "Ten locales, a few dozen courses, partners, rights declarations and a sales history — all " +
      "synthetic and versioned. No catalogue was scraped and no platform account is connected. " +
      "Nothing in the corpus carries observed provenance, because a fixture has observed nothing.",
  },
  {
    headline: "There is no model to trust yet",
    body:
      "Synthetic history cannot validate a model. Nothing in this build is a calibration or an " +
      "accuracy claim; the forecast is arithmetic over assumptions you can read, change and " +
      "disagree with.",
  },
  {
    headline: "It makes no determinations",
    body:
      "No legal, tax or accounting conclusion is reached anywhere. Rights are declarations with " +
      "provenance. Withholding is a rate you declare. Payouts have states; Crosscourse never " +
      "transmits funds.",
  },
  {
    headline: "Two platform policies, sourced",
    body:
      "This is not a rules database. Two policies are on file — settlement arithmetic and a " +
      "subscription programme's eligibility — each an effective-dated row with a source URL, an " +
      "as-of date and a verification status that says plainly when a number is unverified or " +
      "inferred.",
  },
  {
    headline: "There is no LLM on the critical path",
    body:
      "Every number on every screen comes from arithmetic in a pure engine with a hand-verified " +
      "canonical fixture behind it. Nothing here is generated at request time.",
  },
];

/* ---------------------------------------------------------- methodology */

export interface MethodPoint {
  readonly id: string;
  readonly title: string;
  readonly rule: string;
  readonly why: string;
}

export const METHOD_POINTS: readonly MethodPoint[] = [
  {
    id: "gates-boolean",
    title: "Gates are boolean, blocking, and never feed a score",
    rule:
      "A gate answers yes or no and stops the edition when the answer is no. It is evaluated at " +
      "commit only, and no gate result is ever an input to a ranking number.",
    why:
      "A blocker that also lowers a score is counted twice: once when it blocks, once when it " +
      "drags the ranking. The first draft of this design made that mistake. Gates are also not " +
      "evaluated for prospects at all — a prospect report is neither a pass nor a block, and the " +
      "product says that in words rather than rendering an unevaluated report as blocked.",
  },
  {
    id: "three-numbers",
    title: "Three separate numbers, never blended",
    rule:
      "P50 twelve-month contribution, probability of loss, and P90 peak working capital are " +
      "reported side by side and equally weighted. There is no risk-adjusted P50 in this " +
      "product, because a median is not risk-adjusted.",
    why:
      "Blending them hides the case this business actually dies of: a healthy median sitting on " +
      "top of a cash trough that is only fundable if nothing goes wrong. Three numbers make that " +
      "visible; one number makes it invisible.",
  },
  {
    id: "evidence",
    title: "Evidence widens intervals mechanically",
    rule:
      "Each uncertain input carries its own A–D grade, and that grade sets that input's own " +
      "distribution width: a Beta concentration for a rate, a spread multiplier on the declared " +
      "low–high band for everything else.",
    why:
      "A grade next to a confident-looking number is decoration. A grade that widens the interval " +
      "changes the decision. There is deliberately no aggregate grade for an opportunity: feeding " +
      "a summary of the inputs back into the inputs' own distributions would be circular.",
  },
  {
    id: "ranking",
    title: "Prospects rank by expected contribution, committed editions by P50",
    rule:
      "The ranking key follows the stage. Prospects use expected contribution, with the median " +
      "reported separately, conditional on the rights closing. Committed editions use P50.",
    why:
      "At the prospect stage the rights-close probability is below 0.5 for most candidates, so " +
      "the unconditional median collapses to minus the diligence cost for every one of them and " +
      "the ranking becomes an ordering of noise.",
  },
  {
    id: "freeze",
    title: "Forecasts freeze at commit",
    rule:
      "Committing an opportunity freezes canonical input JSON plus canonical rule JSON, stamped " +
      "with the engine version, the corpus version, the seed, the draw count and a SHA-256 " +
      "digest of the pair.",
    why:
      "Without the freeze, editing the corpus in March silently reprices a decision made in " +
      "January, and the record of why you committed becomes unreadable. The digest is what makes " +
      "the claim checkable rather than asserted.",
  },
  {
    id: "no-validation",
    title: "Synthetic history cannot validate a model",
    rule:
      "There is no backtest here, no accuracy figure, no calibration claim. The variance screen " +
      "records why a launch missed its frozen forecast using a closed taxonomy of causes, and " +
      "makes no causal-inference claim about any of them.",
    why:
      "A model fitted to a fixture and then evaluated on the same fixture reports the fixture, " +
      "not the world. Publishing an accuracy number off simulated history would be the single " +
      "most misleading thing this build could do.",
  },
];

export interface SimulationDetail {
  readonly label: string;
  readonly value: string;
  readonly note: string;
}

export const SIMULATION_DETAILS: readonly SimulationDetail[] = [
  {
    label: "Generator",
    value: "Seeded linear congruential generator",
    note: "The same seed reproduces the same run exactly. A forecast nobody can reproduce is an opinion.",
  },
  {
    label: "Draws",
    value: "10,000 per forecast",
    note: "Enough for stable P10/P50/P90 on these magnitudes; the draw count is stamped into the snapshot.",
  },
  {
    label: "Funnels",
    value: "Paid and owned, disjoint",
    note:
      "The two funnels partition demand. CAC and conversion are never both sampled for the same " +
      "funnel, because that double-counts the same uncertainty.",
  },
  {
    label: "Refunds",
    value: "Cohort-lagged",
    note:
      "Refunds land against the cohort that generated the sale, inside the platform's guarantee " +
      "window, not as a flat percentage of the current month.",
  },
  {
    label: "Chargebacks",
    value: "Competing risk",
    note:
      "Chargebacks are drawn among orders that were NOT refunded. Treating them as independent " +
      "would count the same lost sale twice.",
  },
  {
    label: "Working capital",
    value: "P90 of the peak trough",
    note:
      "Reported as its own number because production is paid up front and platform settlement " +
      "lags, and a reserve restricts cash that the contribution line already counted.",
  },
];

/* -------------------------------------------------------------- pricing */

export interface PricingPlan {
  readonly id: string;
  readonly name: string;
  readonly forWhom: string;
  readonly price: string;
  readonly unit: string;
  readonly editionLine: string;
  readonly includes: readonly string[];
}

/**
 * Illustrative only. The shape is seat + per-active-edition because that is what
 * actually scales with the work: a workspace with one operator and forty live
 * editions costs more to run than four operators with two.
 */
export const PRICING_PLANS: readonly PricingPlan[] = [
  {
    id: "operator",
    name: "Operator",
    forWhom: "A single localization operator running their first editions.",
    price: "$240",
    unit: "per operator seat, per month",
    editionLine: "$40 per active edition, per month",
    includes: [
      "Opportunity pipeline, gates and forecasts",
      "Rights, clearance and consent declarations",
      "Production pipeline and computable quality checks",
      "Transaction import, reconciliation and statements",
      "Free read-only seats for rights holders and partners",
    ],
  },
  {
    id: "studio",
    name: "Studio",
    forWhom: "A team running editions across several locales and channels.",
    price: "$640",
    unit: "per operator seat, per month",
    editionLine: "$28 per active edition, per month",
    includes: [
      "Everything in Operator",
      "Allocation view across the whole portfolio",
      "Frozen-forecast variance tracking",
      "Multiple assumption sets and experiment records",
      "Audit trail export",
    ],
  },
  {
    id: "network",
    name: "Network",
    forWhom: "An operator with co-producers in many territories.",
    price: "Talk to us",
    unit: "annual, by portfolio size",
    editionLine: "Per-edition rate falls with volume",
    includes: [
      "Everything in Studio",
      "Per-territory co-producer statements",
      "Withholding declarations by party",
      "Custom platform rule rows, sourced and dated",
      "Single-tenant deployment",
    ],
  },
];

export const PRICING_PRINCIPLES: readonly HonestClaim[] = [
  {
    headline: "Rights holders and partners never pay",
    body:
      "A counterparty needs to read the statement you send them, and charging for that would " +
      "guarantee they read it somewhere else. Read-only seats for rights holders and local " +
      "partners are free and unlimited on every plan.",
  },
  {
    headline: "Priced on active editions, not on money handled",
    body:
      "Crosscourse never transmits funds and takes no share of a settlement. A percentage of " +
      "gross would make the vendor a silent counterparty in every waterfall it also computes.",
  },
  {
    headline: "An archived edition stops billing",
    body:
      "Active means launched or in production. Killing an edition is supposed to be cheap — a " +
      "product that charges you to stop is a product that discourages the kill decision.",
  },
];

/* ---------------------------------------------------------------- links */

export interface SiteLink {
  readonly href: string;
  readonly label: string;
  readonly hint: string;
}

export const SITE_NAV: readonly SiteLink[] = [
  { href: "/", label: "Overview", hint: "What Crosscourse is and why the naive version fails" },
  { href: "/methodology", label: "Methodology", hint: "How the product decides, stated plainly enough to be checked" },
  { href: "/pricing", label: "Pricing", hint: "Illustrative plans. Nothing here is purchasable." },
];

export const APP_LINKS: readonly SiteLink[] = [
  { href: "/opportunities", label: "Open the console", hint: "The operator surface, on the simulated corpus" },
  { href: "/rules", label: "Platform rules", hint: "Every settlement and eligibility rule row, with its source" },
  { href: "/exports", label: "Exports", hint: "CSV extracts, printable memos and printable statements" },
];
