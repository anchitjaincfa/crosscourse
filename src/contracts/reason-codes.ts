/**
 * Crosscourse — the ONE reason-code registry.
 *
 * Every gate failure, reconciliation outcome and refusal in this product uses a
 * code from here. Agents must not invent codes: divergent reason strings across
 * eight parallel workstreams is the single most predictable source of drift.
 */
export const GATE_REASONS = {
  RIGHTS_OK: "Declared licence covers every right this tier requires.",
  RIGHTS_MISSING: "One or more required rights are not granted for this territory and term.",
  RIGHTS_EXPIRED: "A required right has expired for this term.",
  RIGHTS_REFUSED: "A required right was refused.",
  RIGHTS_NO_VOICE_CONSENT: "Synthetic voice is required by this tier but consent is not granted.",
  CLEARANCE_OK: "Every third-party asset is cleared or has a replacement plan.",
  CLEARANCE_MISSING: "One or more third-party assets have no clearance decision.",
  CLEARANCE_UNRESOLVED: "An asset is marked for replacement with no replacement plan.",
  CHANNEL_OK: "The channel accepts this production tier.",
  CHANNEL_TIER_REJECTED: "The channel does not accept editions produced at this tier.",
  CHANNEL_NO_RULE: "No channel eligibility rule on file for this channel and date.",
  COMPLIANCE_OK: "No regulated claims, or a named reviewer has signed off.",
  COMPLIANCE_UNSIGNED: "Regulated-claims category requires a named reviewer sign-off for this territory.",
  PARTNER_OK: "At least one declared, contactable partner covers this locale.",
  PARTNER_NONE: "No declared, contactable partner in this locale.",
  SHELF_LIFE_OK: "Content outlives the payback window.",
  SHELF_LIFE_SHORT: "Content decays faster than the forecast payback window.",
} as const;

export type GateReasonCode = keyof typeof GATE_REASONS;

export const RECONCILIATION_REASONS = {
  MATCHED: "Reported settlement matches the quote to the minor unit.",
  VARIANCE_AMOUNT: "Reported net differs from the quoted net.",
  VARIANCE_LINES: "Reported line structure differs from the quoted lines.",
  UNVALIDATED_NO_RULE: "No settlement rule on file for these dimensions and date; import accepted, not validated.",
  UNVALIDATED_MISSING_FACTS: "Imported row lacks the facts needed to quote; import accepted, not validated.",
} as const;

export type ReconciliationReasonCode = keyof typeof RECONCILIATION_REASONS;

export const REFUSAL_REASONS = {
  READ_ONLY_DEMO: "No database is configured, so this deployment is in read-only demo mode. The write was refused, not dropped.",
  NOT_AUTHORIZED: "Your role cannot perform this action.",
  TENANT_MISMATCH: "That record belongs to a different workspace.",
  FROZEN_SNAPSHOT: "A frozen forecast snapshot cannot be edited. Create a new forecast instead.",
  GATE_BLOCKED: "This edition cannot launch while a feasibility gate is blocked.",
  UNRECONCILED: "A statement can only be generated from reconciled transactions.",
  NO_RULE: "No platform rule is on file for these dimensions; quoting fails closed.",
} as const;

export type RefusalReasonCode = keyof typeof REFUSAL_REASONS;
