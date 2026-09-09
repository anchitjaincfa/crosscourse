/**
 * The composition layer behind the public site and the export surfaces.
 *
 * Pages stay thin: every string, every CSV shape, every memo assembly and every
 * rule projection lives here, where it can be unit-tested without a renderer.
 */
export * from "./content";
export * from "./csv";
export * from "./exports";
export * from "./memo";
export * from "./rules-view";
export * from "./repositories";
