import { describe, expect, it } from "vitest";
import { asId, isoInstant, money, type AuthContext, type Statement } from "@/contracts";
import { statementTotals, statementView, withholdingPreview } from "./statement-view";

const TENANT = asId<"Tenant">("tnt_demo");

const operator: AuthContext = {
  userId: asId<"User">("usr_operator"),
  tenantId: TENANT,
  role: "operator",
  displayName: "Dani Alvarez",
};

const statement = (over: Partial<Statement> = {}): Statement => ({
  id: asId<"Statement">("stm_rh"),
  tenantId: TENANT,
  partyId: asId<"Party">("pty_rights_holder"),
  partyName: "Priya Raman",
  periodFrom: isoInstant("2026-10-01T00:00:00.000Z"),
  periodTo: isoInstant("2026-10-31T23:59:59.000Z"),
  lines: [
    { label: "Earned on reconciled sales", account: "rights_holder_payable", amount: money(2_138), eventCount: 1 },
    { label: "Withholding declared by the operator", account: "withholding_payable", amount: money(-320), eventCount: 1 },
  ],
  grossEarned: money(2_138),
  refundsReversed: money(0),
  withholdingDeclared: money(320),
  netPayable: money(1_818),
  payoutState: "draft",
  excludedUnreconciledCount: 0,
  ...over,
});

describe("statementView", () => {
  it("recomputes the basis, the net and the line total instead of trusting them", () => {
    const view = statementView(operator, statement());
    expect(view.basis.minor).toBe("2138");
    expect(view.recomputedNetPayable.minor).toBe("1818");
    expect(view.netPayableTiesOut).toBe(true);
    expect(view.lineTotal.minor).toBe("1818");
    expect(view.linesTieOut).toBe(true);
    expect(view.impliedRatePpm).toBe(149_672);
  });

  it("says so on its face when a stored statement does not tie out", () => {
    const view = statementView(operator, statement({ netPayable: money(2_000) }));
    expect(view.netPayableTiesOut).toBe(false);
    expect(view.linesTieOut).toBe(false);
  });

  it("previews a declared rate without touching the stored figure", () => {
    const view = statementView(operator, statement());
    const preview = withholdingPreview(view, 300_000);
    expect(preview.amount.minor).toBe("641");
    expect(view.statement.withholdingDeclared.minor).toBe("320");
  });

  it("totals only the statements this role was given", () => {
    const totals = statementTotals([
      statementView(operator, statement()),
      statementView(operator, statement({ id: asId<"Statement">("stm_p"), excludedUnreconciledCount: 2 })),
    ]);
    expect(totals.count).toBe(2);
    expect(totals.netPayable.minor).toBe("3636");
    expect(totals.excludedUnreconciledCount).toBe(2);
    expect(totals.untiedCount).toBe(0);
  });
});
