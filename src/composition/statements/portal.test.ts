/**
 * The portal is a security boundary. This file is the test that says so.
 *
 * It runs the REAL repository implementation over the real in-memory transport
 * with the fixture corpus, which holds two parties with a statement each. If the
 * projection ever regresses — a forgotten party predicate, a widened scope spec,
 * a composition helper that "just fetches everything and filters" — a rights
 * holder reaches the local partner's payable and these assertions fail.
 */
import { describe, expect, it } from "vitest";
import type { AuthContext } from "@/contracts";
import {
  DEMO_IDENTITIES,
  FIXTURE_CORPUS,
  FIXTURE_IDS,
  PARTY_RIGHTS_HOLDER,
  PARTY_SELLER_BR,
  toAuthContext,
} from "@/server";
import { createReadOnlyRepositories } from "@/server/repositories";
import { assertOwnParty, loadPortalStatement, loadPortalView } from "./portal";

const identity = (role: AuthContext["role"]): AuthContext => {
  const found = DEMO_IDENTITIES.find((i) => i.role === role);
  if (!found) throw new Error(`no demo identity for role ${role}`);
  return toAuthContext(found);
};

const reposFor = (ctx: AuthContext) => createReadOnlyRepositories(ctx, FIXTURE_CORPUS);

describe("counterparty portal projection", () => {
  it("shows a rights holder only their own statement", async () => {
    const ctx = identity("rights_holder");
    const view = await loadPortalView(ctx, reposFor(ctx));
    expect(view.statements).toHaveLength(1);
    expect(view.statements.map((s) => String(s.partyId))).toEqual([String(PARTY_RIGHTS_HOLDER)]);
    expect(view.isCounterparty).toBe(true);
  });

  it("CANNOT reach another party's statement through the composition layer", async () => {
    const ctx = identity("rights_holder");
    const repos = reposFor(ctx);

    // The seller's statement exists and the id is guessable. It must still not resolve.
    const foreign = await loadPortalStatement(ctx, repos, FIXTURE_IDS.sellerStatementId);
    expect(foreign).toBeNull();

    // Their own resolves, so the null above is a refusal and not a broken read.
    const own = await loadPortalStatement(ctx, repos, FIXTURE_IDS.rightsHolderStatementId);
    expect(own).not.toBeNull();
    expect(String(own?.partyId)).toBe(String(PARTY_RIGHTS_HOLDER));
  });

  it("does not let the partner reach the rights holder either", async () => {
    const ctx = identity("partner");
    const repos = reposFor(ctx);
    expect(await loadPortalStatement(ctx, repos, FIXTURE_IDS.rightsHolderStatementId)).toBeNull();
    const view = await loadPortalView(ctx, repos);
    expect(view.statements.map((s) => String(s.partyId))).toEqual([String(PARTY_SELLER_BR)]);
  });

  it("never fetches editions for a role that cannot list them", async () => {
    const rightsHolder = identity("rights_holder");
    const rhView = await loadPortalView(rightsHolder, reposFor(rightsHolder));
    expect(rhView.editions).toHaveLength(0);
    expect(rhView.editionsNote).not.toBeNull();

    const partner = identity("partner");
    const pView = await loadPortalView(partner, reposFor(partner));
    expect(pView.editionsNote).toBeNull();
    expect(pView.editions.length).toBeGreaterThan(0);
  });

  it("shows an operator every party, because that is the operator projection", async () => {
    const ctx = identity("operator");
    const view = await loadPortalView(ctx, reposFor(ctx));
    expect(view.isCounterparty).toBe(false);
    expect(view.statements.length).toBe(FIXTURE_CORPUS.statements.length);
  });

  it("throws rather than renders if a foreign row ever crosses the boundary", () => {
    const ctx = identity("rights_holder");
    const foreign = FIXTURE_CORPUS.statements.filter((s) => String(s.partyId) !== String(PARTY_RIGHTS_HOLDER));
    expect(foreign.length).toBeGreaterThan(0);
    expect(() => assertOwnParty(ctx, foreign)).toThrow(/invariant violated/);
  });
});
