/**
 * The counterparty portal projection.
 *
 * THIS IS A SECURITY BOUNDARY, NOT A VIEW TOGGLE.
 *
 * A build in this codebase's lineage leaked the full operator projection into a
 * partner portal because the server read a different field than the client
 * sent. The defence in this codebase is structural and lives one layer down:
 * `ScopedTransport` adds a party predicate to every query and DENIES BY DEFAULT
 * when a table declares no party dimension. This module's whole job is to
 * consume that correctly and never to widen it.
 *
 * Two rules govern everything below, and both are enforceable by reading it:
 *
 *   1. EVERY read uses the caller's own `AuthContext`. This module never
 *      constructs one, never accepts an operator context "for convenience",
 *      and never takes a partyId as an argument — a party id that arrives as an
 *      argument is a party id an attacker can choose.
 *
 *   2. NOTHING is filtered here. If a row reached this module, the repository
 *      already decided the caller may see it. Filtering in the view layer would
 *      mean the wrong rows had already crossed the boundary, and the next
 *      person to add a field would ship them.
 *
 * `assertOwnParty` below is a TRIPWIRE, not the authorization. It exists so
 * that if the repository projection ever regresses, this surface throws instead
 * of rendering another counterparty's money.
 */
import {
  ROLE_CAPABILITIES,
  ROLE_LABEL,
  type AuthContext,
  type Capability,
  type Edition,
  type PartyId,
  type Repositories,
  type Statement,
} from "@/contracts";

export interface PortalView {
  readonly role: AuthContext["role"];
  readonly roleLabel: string;
  readonly displayName: string;
  /** Null for an operator, who is not a counterparty. */
  readonly partyId: PartyId | null;
  readonly isCounterparty: boolean;
  readonly capabilities: readonly Capability[];
  readonly statements: readonly Statement[];
  /** Empty for any role without `production.read` — see `editionsNote`. */
  readonly editions: readonly Edition[];
  /** Why the editions list is empty, when it is. Never a silent blank. */
  readonly editionsNote: string | null;
}

const CAN_SEE_EDITIONS: readonly Capability[] = ["production.read", "opportunity.read"];

/**
 * The whole portal, read with the caller's own context.
 *
 * Note what is NOT here: no partner list, no ledger, no journals, no
 * reconciliation, no opportunity pipeline, no other party's figures, no
 * portfolio total. A counterparty needs their editions, their statements and
 * their payout states. Anything else on this page is operator economics that
 * happens to be rendered in front of the wrong person.
 */
export async function loadPortalView(ctx: AuthContext, repos: Repositories): Promise<PortalView> {
  const capabilities = ROLE_CAPABILITIES[ctx.role];
  const canSeeEditions = CAN_SEE_EDITIONS.some((c) => capabilities.includes(c));

  const [statements, editions] = await Promise.all([
    repos.ledger.listStatements(ctx),
    canSeeEditions ? repos.editions.list(ctx) : Promise.resolve([] as readonly Edition[]),
  ]);

  assertOwnParty(ctx, statements);

  return {
    role: ctx.role,
    roleLabel: ROLE_LABEL[ctx.role],
    displayName: ctx.displayName,
    partyId: ctx.partyId ?? null,
    isCounterparty: ctx.role !== "operator",
    capabilities,
    statements,
    editions,
    editionsNote: canSeeEditions
      ? null
      : `Your role (${ROLE_LABEL[ctx.role]}) holds ${capabilities.join(", ")}. ` +
        "Listing editions requires production.read or opportunity.read, so no edition list is " +
        "fetched for you at all — it is not fetched and hidden.",
  };
}

/**
 * One statement, read with the caller's own context.
 *
 * The repository returns null for a statement belonging to another party
 * because the query carries a `party_id` predicate. The second check is
 * defence in depth: if that predicate ever went missing, this returns null
 * rather than rendering somebody else's payable.
 */
export async function loadPortalStatement(
  ctx: AuthContext,
  repos: Repositories,
  statementId: string,
): Promise<Statement | null> {
  const statement = await repos.ledger.getStatement(ctx, statementId);
  if (statement === null) return null;
  if (ctx.role !== "operator" && statement.partyId !== ctx.partyId) return null;
  return statement;
}

/**
 * Tripwire. A party-scoped role that can see a row belonging to another party
 * is a leak, and a leak must fail loudly at the seam rather than render.
 */
export function assertOwnParty(ctx: AuthContext, statements: readonly Statement[]): void {
  if (ctx.role === "operator") return;
  const own = ctx.partyId;
  const foreign = statements.filter((s) => s.partyId !== own);
  if (foreign.length === 0) return;
  throw new Error(
    `invariant violated: portal projection for role ${ctx.role} (party ${String(own)}) returned ` +
      `${foreign.length} statement(s) belonging to another party: ` +
      foreign.map((s) => `${s.id}/${s.partyId}`).join(", "),
  );
}
