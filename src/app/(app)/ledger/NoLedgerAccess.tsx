/**
 * What a role without `ledger.read` sees.
 *
 * The rows are not hidden by this component — the repository returned none,
 * because every query is tenant- and audience-scoped. This says so, rather than
 * showing an empty table that reads like a data problem.
 */
import { EmptyState } from "@/components/ui";
import { ROLE_LABEL, type Role } from "@/contracts";

export function NoLedgerAccess({ role }: { readonly role: Role }) {
  return (
    <EmptyState
      title={`${ROLE_LABEL[role]} accounts cannot read the ledger`}
      detail={
        "This is enforced in the repository layer, not by this page: every query is filtered by " +
        "tenant and audience before it reaches storage, so no ledger rows were returned. Hiding a " +
        "navigation item would only hide a mistake. Switch to the operator identity to read the ledger."
      }
    />
  );
}
