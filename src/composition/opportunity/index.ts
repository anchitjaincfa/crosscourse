/**
 * The opportunity desk's composition surface.
 *
 * `src/app/(app)/opportunities/**` imports from here and nowhere else. It never
 * reaches `src/engine` (the boundary guard forbids it) and never reaches a
 * repository directly, so there is exactly one place a page's numbers can come
 * from.
 *
 * `./actions` is deliberately NOT re-exported: it is a `"use server"` module and
 * pages import it directly, so a client component that only wants a row type can
 * never drag a server action into its bundle.
 */
export * from "./ranking";
export * from "./assumptions";
export * from "./pricing";
export * from "./forecast";
export * from "./gates";
export * from "./views";
export { ensureCorpusWired, CROSSCOURSE_CORPUS } from "./corpus-adapter";
