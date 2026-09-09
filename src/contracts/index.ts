/**
 * @crosscourse/contracts — the ONLY source of domain vocabulary.
 *
 * Agents: import types, enums, roles and reason codes from here. Never redefine
 * them locally. Divergent enums across parallel workstreams is the single most
 * predictable way this build fails.
 */
export * from "./primitives";
export * from "./domain";
export * from "./rules";
export * from "./ledger";
export * from "./forecast";
export * from "./gates";
export * from "./auth";
export * from "./reason-codes";
export * from "./repositories";
export * as schemas from "./schemas";
export * as canonical from "./fixtures/canonical-lifecycle";

/** Bumped whenever engine arithmetic changes. Stamped into every snapshot. */
export const ENGINE_VERSION = "0.1.0";
/** Bumped whenever the corpus changes. Stamped into every snapshot. */
export const CORPUS_VERSION = "2026-09-08.1";
