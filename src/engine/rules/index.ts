/**
 * Crosscourse — rules engine entry point.
 *
 * Consumers should import from `@/engine/rules`, not from the individual
 * modules, so the seam stays one named surface.
 */
export * from "./snapshot";
export * from "./settlement";
export * from "./fixtures";
