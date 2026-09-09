/**
 * The session cookie, and why it is signed.
 *
 * The specific failure being prevented: a portal that rendered the operator
 * projection because the server believed a field the client sent. Here the
 * client's only influence is a signed user id; forge it and you get the default
 * identity, not the role you asked for.
 */
import { describe, expect, it } from "vitest";
import { ROLE_CAPABILITIES, can } from "@/contracts";
import {
  DEV_SESSION_SECRET, authContextFromCookie, decodeSession, encodeSession,
  sessionCookieFor, sessionSecret, usingDevSessionSecret,
} from "./session";
import { DEMO_IDENTITIES, DEFAULT_IDENTITY, findIdentityByRole, toAuthContext } from "./identities";
import { NotAuthorizedError, checkCapability, requireCapability } from "./capabilities";

const env = { CROSSCOURSE_SESSION_SECRET: "test-secret" };

describe("session cookie", () => {
  it("round-trips a payload", () => {
    const cookie = encodeSession({ userId: "usr_operator", issuedAt: 1 }, env);
    expect(decodeSession(cookie, env)).toEqual({ userId: "usr_operator", issuedAt: 1 });
  });

  it("rejects a tampered payload", () => {
    const cookie = sessionCookieFor("usr_rights_holder", env);
    const forged = encodeSession({ userId: "usr_operator", issuedAt: 1 }, { CROSSCOURSE_SESSION_SECRET: "wrong" });
    expect(decodeSession(forged, env)).toBeNull();
    expect(decodeSession(cookie, env)).not.toBeNull();
  });

  it("a client that edits the cookie is DEMOTED to the default identity, not promoted", () => {
    const body = Buffer.from(JSON.stringify({ userId: "usr_operator", issuedAt: 1 })).toString("base64url");
    const unsigned = `${body}.not-a-signature`;
    const ctx = authContextFromCookie(unsigned, env);
    expect(ctx.userId).toBe(DEFAULT_IDENTITY.userId);
  });

  it("rejects garbage without throwing", () => {
    for (const bad of [undefined, null, "", "x", "a.b", "...."]) {
      expect(decodeSession(bad, env)).toBeNull();
      expect(() => authContextFromCookie(bad, env)).not.toThrow();
    }
  });

  it("an unknown but correctly signed user id falls back to the default identity", () => {
    const cookie = sessionCookieFor("usr_does_not_exist", env);
    expect(authContextFromCookie(cookie, env).userId).toBe(DEFAULT_IDENTITY.userId);
  });

  it("the dev fallback secret is used only when the env var is absent, and says so", () => {
    expect(sessionSecret({})).toBe(DEV_SESSION_SECRET);
    expect(usingDevSessionSecret({})).toBe(true);
    expect(usingDevSessionSecret(env)).toBe(false);
  });
});

describe("the three demo identities", () => {
  it("are exactly operator, rights holder pty_rights_holder, and partner pty_seller_br", () => {
    expect(DEMO_IDENTITIES.map((i) => [i.role, i.partyId ?? null])).toEqual([
      ["operator", null],
      ["rights_holder", "pty_rights_holder"],
      ["partner", "pty_seller_br"],
    ]);
  });

  it("every party-scoped identity carries a partyId — an unscoped one is impossible", () => {
    for (const identity of DEMO_IDENTITIES) {
      if (identity.role !== "operator") expect(identity.partyId).toBeTruthy();
    }
  });

  it("each identity round-trips through a signed cookie to the right role", () => {
    for (const identity of DEMO_IDENTITIES) {
      const ctx = authContextFromCookie(sessionCookieFor(identity.userId, env), env);
      expect(ctx.role).toBe(identity.role);
      expect(ctx.partyId).toBe(identity.partyId);
      expect(ctx.tenantId).toBe(identity.tenantId);
    }
  });
});

describe("capabilities", () => {
  it("a rights holder has neither ledger.import nor payout.approve", () => {
    const ctx = toAuthContext(findIdentityByRole("rights_holder")!);
    expect(can(ctx, "ledger.import")).toBe(false);
    expect(can(ctx, "payout.approve")).toBe(false);
    expect(can(ctx, "ledger.read")).toBe(false);
    expect(can(ctx, "statement.read.all")).toBe(false);
    expect(can(ctx, "statement.read.own")).toBe(true);
  });

  it("a partner sees production and its own statement, nothing else", () => {
    const ctx = toAuthContext(findIdentityByRole("partner")!);
    expect([...ROLE_CAPABILITIES.partner].sort()).toEqual(["production.read", "statement.read.own"]);
    expect(can(ctx, "rights.read")).toBe(false);
  });

  it("checkCapability returns a NOT_AUTHORIZED refusal; requireCapability throws one", () => {
    const ctx = toAuthContext(findIdentityByRole("partner")!);
    const refusal = checkCapability(ctx, "payout.approve");
    expect(refusal).not.toBeNull();
    expect(refusal?.ok).toBe(false);
    if (refusal && !refusal.ok) expect(refusal.refusedBecause).toBe("NOT_AUTHORIZED");

    expect(() => requireCapability(ctx, "payout.approve")).toThrow(NotAuthorizedError);
    expect(checkCapability(ctx, "production.read")).toBeNull();
    expect(() => requireCapability(ctx, "production.read")).not.toThrow();
  });
});
