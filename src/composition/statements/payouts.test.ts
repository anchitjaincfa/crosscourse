import { describe, expect, it } from "vitest";
import {
  PAYOUT_STATES,
  asId,
  isoInstant,
  money,
  type AuthContext,
  type PayoutState,
  type Statement,
} from "@/contracts";
import { evaluatePayoutTransition, parsePayoutState, payoutActionView } from "./payouts";

const TENANT = asId<"Tenant">("tnt_demo");

const ctxFor = (role: AuthContext["role"]): AuthContext =>
  role === "operator"
    ? {
        userId: asId<"User">("usr_operator"),
        tenantId: TENANT,
        role,
        displayName: "Test operator",
      }
    : {
        userId: asId<"User">(`usr_${role}`),
        tenantId: TENANT,
        role,
        partyId: asId<"Party">("pty_rights_holder"),
        displayName: `Test ${role}`,
      };

const statementIn = (state: PayoutState): Statement => ({
  id: asId<"Statement">("stm_test"),
  tenantId: TENANT,
  partyId: asId<"Party">("pty_rights_holder"),
  partyName: "Priya Raman",
  periodFrom: isoInstant("2026-10-01T00:00:00.000Z"),
  periodTo: isoInstant("2026-10-31T23:59:59.000Z"),
  lines: [],
  grossEarned: money(2_138),
  refundsReversed: money(0),
  withholdingDeclared: money(0),
  netPayable: money(2_138),
  payoutState: state,
  excludedUnreconciledCount: 0,
});

describe("payout state machine", () => {
  it("allows exactly one forward step and nothing else", () => {
    const operator = ctxFor("operator");
    expect(evaluatePayoutTransition(operator, "draft", "approved").ok).toBe(true);
    expect(evaluatePayoutTransition(operator, "approved", "marked_paid").ok).toBe(true);

    const illegal: readonly (readonly [PayoutState, PayoutState])[] = [
      ["draft", "marked_paid"],
      ["draft", "draft"],
      ["approved", "draft"],
      ["approved", "approved"],
      ["marked_paid", "approved"],
      ["marked_paid", "draft"],
      ["marked_paid", "marked_paid"],
    ];
    for (const [from, to] of illegal) {
      const outcome = evaluatePayoutTransition(operator, from, to);
      expect(outcome.ok, `${from} -> ${to} must be refused`).toBe(false);
    }
  });

  it("refuses every transition for a role without payout.approve", () => {
    for (const role of ["rights_holder", "partner"] as const) {
      const ctx = ctxFor(role);
      for (const from of PAYOUT_STATES) {
        for (const to of PAYOUT_STATES) {
          const outcome = evaluatePayoutTransition(ctx, from, to);
          expect(outcome.ok).toBe(false);
          if (!outcome.ok) expect(outcome.refusedBecause).toBe("NOT_AUTHORIZED");
        }
      }
    }
  });

  it("gives an unauthorized role a refusal to render, not a missing control", () => {
    const view = payoutActionView(ctxFor("rights_holder"), statementIn("draft"));
    expect(view.permitted).toBe(false);
    expect(view.next).toBe("approved");
    expect(view.refusal).not.toBeNull();
    if (view.refusal && !view.refusal.ok) {
      expect(view.refusal.refusedBecause).toBe("NOT_AUTHORIZED");
    }
  });

  it("reports a terminal state as terminal rather than offering a step", () => {
    const view = payoutActionView(ctxFor("operator"), statementIn("marked_paid"));
    expect(view.terminal).toBe(true);
    expect(view.next).toBeNull();
  });

  it("rejects an unknown state from a form field", () => {
    expect(parsePayoutState("approved")).toBe("approved");
    expect(parsePayoutState("paid")).toBeNull();
    expect(parsePayoutState(7)).toBeNull();
    expect(parsePayoutState(undefined)).toBeNull();
  });
});
