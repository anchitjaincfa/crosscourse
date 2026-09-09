/**
 * The studio composition layer.
 *
 * Everything the `/studio` surfaces need — view models, rollups, the tier ×
 * channel eligibility matrix, quality assessment and launch readiness — is
 * built here. The pages import from this barrel and render; they hold no
 * derivation of their own, and they never reach `src/engine` directly.
 */
export * from "./board";
export * from "./corpus";
export * from "./eligibility";
export * from "./load";
export * from "./quality";
export * from "./readiness";
