/**
 * THE PURE HALF OF THE ONE `GateInput` CONSTRUCTION.
 *
 * Split out of `./gate-input` for one reason: this module imports NOTHING that
 * touches storage — no repositories, no Supabase client, no `node:crypto` — so
 * a composition module that only needs the territory rule or the construction
 * itself can import it without dragging a database driver into a client bundle.
 * `./gate-input` re-exports every symbol here, so callers may use either path.
 *
 * The full argument for why one construction exists at all is in `./gate-input`.
 */
import type {
  ComplianceSignoff,
  Course,
  Edition,
  ISOInstant,
  LocaleMarket,
  Opportunity,
  Partner,
  RightsDeclaration,
  SourceAsset,
  AssetClearance,
  VoiceConsent,
} from "@/contracts";
import { isoDate } from "@/contracts";
import {
  territoryMatches,
  type ChannelEligibilityPort,
  type GateInput,
} from "@/engine/gates/evaluate";
import { DEFAULT_RULE_SNAPSHOT, isEffectiveOn } from "@/engine/rules";
export { territoryMatches };

/* ---------------------------------------------------------------- pinned inputs */

/**
 * Months of trading the plan is allowed before it recovers its production
 * outlay. See decision 2 above: DECLARED, not computed.
 */
export const DEFAULT_REQUIRED_PAYBACK_MONTHS = 12;

export const PAYBACK_SOURCE_NOTE =
  `Shelf life is checked against a DECLARED ${DEFAULT_REQUIRED_PAYBACK_MONTHS}-month payback ` +
  "window: the product's own twelve-month contribution horizon. No forecast snapshot is on file " +
  "for these editions and no repository method exposes a per-edition payback figure, so this is " +
  "a stated assumption rather than a computed one. It is the single source for every surface.";

/**
 * The territory an edition's rights must cover, and the territory its claims
 * must be signed off for. See decision 1 above.
 */
export function territoryForLocale(locale: string, market?: LocaleMarket): string {
  if (market !== undefined) return market.country.toUpperCase();
  const parts = locale.split("-");
  const tail = parts[parts.length - 1] ?? "";
  return tail.length === 2 ? tail.toUpperCase() : locale.toUpperCase();
}

/**
 * The channel-eligibility port every surface resolves through. Pure, never
 * throws, and returns `undefined` when the snapshot holds no single effective
 * rule — which makes the channel gate fail CLOSED, as it must at commit.
 */
export const defaultChannelPort: ChannelEligibilityPort = ({ channel, on }) => {
  const matches = DEFAULT_RULE_SNAPSHOT.channelEligibility.filter(
    (r) => r.channel === channel && isEffectiveOn(r, on),
  );
  return matches.length === 1 ? matches[0] : undefined;
};

/** The calendar date a rule's effective window is tested against. */
export const evaluationDateOf = (at: ISOInstant) => isoDate(at.slice(0, 10));

/* --------------------------------------------------------------- construction */

/** Everything `composeGateInput` needs, and nothing it does not. */
export interface GateInputParts {
  readonly edition: Edition;
  readonly opportunity: Opportunity;
  readonly course: Course;
  readonly market?: LocaleMarket;
  readonly evaluatedAt: ISOInstant;
  readonly rights: readonly RightsDeclaration[];
  readonly voiceConsents: readonly VoiceConsent[];
  readonly sourceAssets: readonly SourceAsset[];
  readonly clearances: readonly AssetClearance[];
  readonly partners: readonly Partner[];
  readonly signoffs: readonly ComplianceSignoff[];
  /** Overrides the declared default. Supply one only from a real forecast. */
  readonly requiredPaybackMonths?: number;
  /** Overrides the shared port. Supply one only in a test. */
  readonly channelPort?: ChannelEligibilityPort;
}

/**
 * THE canonical construction. Pure: no I/O, no repository, no clock. Both the
 * repository-backed query below and the composition layers' own loaders go
 * through this function, so there is exactly one mapping from rows to
 * `GateInput` in the product.
 */
export function composeGateInput(parts: GateInputParts): GateInput {
  return {
    stage: parts.opportunity.stage,
    edition: {
      id: parts.edition.id,
      tier: parts.edition.tier,
      channel: parts.edition.channel,
    },
    course: {
      id: parts.course.id,
      decayClass: parts.course.decayClass,
      regulatedClaims: parts.course.regulatedClaims,
    },
    territory: territoryForLocale(parts.opportunity.locale, parts.market),
    locale: parts.opportunity.locale,
    evaluatedAt: parts.evaluatedAt,
    rights: parts.rights,
    voiceConsents: parts.voiceConsents,
    sourceAssets: parts.sourceAssets,
    clearances: parts.clearances,
    partners: parts.partners,
    signoffs: parts.signoffs,
    requiredPaybackMonths: parts.requiredPaybackMonths ?? DEFAULT_REQUIRED_PAYBACK_MONTHS,
    channelPort: parts.channelPort ?? defaultChannelPort,
  };
}

