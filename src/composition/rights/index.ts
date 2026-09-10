/**
 * The rights composition layer.
 *
 * `src/app/(app)/rights/**` imports from here and nowhere else. Pages stay thin:
 * no repository call, no gate call and no readiness arithmetic lives in a page.
 */
export * from "./readiness";
export * from "./view-models";
export {
  corpusProviderIsEmpty,
  rightsCorpusProvider,
  rightsRepositories,
  rightsComplianceSignoffs,
  rightsCorpus,
} from "./data-source";
