/**
 * Cookie-backed demo session.
 *
 * The cookie is `<base64url(payload)>.<base64url(hmac-sha256(payload))>`. The
 * signature is the whole point: the role is server-authoritative. A client that
 * edits the payload invalidates the MAC and is handed the default identity
 * instead of the role it asked for. UI hiding is not authorization, and neither
 * is an unsigned cookie.
 *
 * This module is pure (node:crypto only) so it is unit-testable with no Next
 * runtime and no database.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import type { AuthContext } from "@/contracts";
import { DEFAULT_IDENTITY, findIdentity, toAuthContext } from "./identities";

export const SESSION_COOKIE = "crosscourse_session";
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 12;

/**
 * DEV FALLBACK SECRET — documented, not hidden.
 *
 * When `CROSSCOURSE_SESSION_SECRET` is unset the demo signs with this constant.
 * It is public, so in that configuration the cookie is tamper-evident but not
 * tamper-proof. That is acceptable for a demo whose data is simulated and whose
 * every write is refused; it is NOT acceptable for anything real. Set the env
 * var and this constant is never reached.
 */
export const DEV_SESSION_SECRET = "crosscourse-dev-session-secret-not-for-production";

type Env = Record<string, string | undefined>;
const processEnv = (): Env => (typeof process === "undefined" ? {} : process.env) as Env;

export function sessionSecret(env: Env = processEnv()): string {
  return env.CROSSCOURSE_SESSION_SECRET?.trim() || DEV_SESSION_SECRET;
}

/** True when the deployment is relying on the documented dev constant. */
export function usingDevSessionSecret(env: Env = processEnv()): boolean {
  return sessionSecret(env) === DEV_SESSION_SECRET;
}

export interface SessionPayload {
  readonly userId: string;
  readonly issuedAt: number;
}

const b64url = (buf: Buffer): string => buf.toString("base64url");

function sign(body: string, secret: string): string {
  return b64url(createHmac("sha256", secret).update(body).digest());
}

export function encodeSession(payload: SessionPayload, env: Env = processEnv()): string {
  const body = b64url(Buffer.from(JSON.stringify(payload), "utf8"));
  return `${body}.${sign(body, sessionSecret(env))}`;
}

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a, "utf8");
  const y = Buffer.from(b, "utf8");
  if (x.length !== y.length) return false;
  return timingSafeEqual(x, y);
}

/** Returns null for anything that is absent, malformed, or not correctly signed. */
export function decodeSession(cookie: string | undefined | null, env: Env = processEnv()): SessionPayload | null {
  if (!cookie) return null;
  const dot = cookie.lastIndexOf(".");
  if (dot <= 0) return null;
  const body = cookie.slice(0, dot);
  const mac = cookie.slice(dot + 1);
  if (!safeEqual(mac, sign(body, sessionSecret(env)))) return null;
  try {
    const parsed: unknown = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    if (typeof parsed !== "object" || parsed === null) return null;
    const record = parsed as Record<string, unknown>;
    const userId = record.userId;
    const issuedAt = record.issuedAt;
    if (typeof userId !== "string" || typeof issuedAt !== "number") return null;
    return { userId, issuedAt };
  } catch {
    return null;
  }
}

/**
 * Cookie -> AuthContext. An unknown or unsigned identity falls back to the
 * default identity; it NEVER falls back to "whatever the cookie claimed".
 */
export function authContextFromCookie(cookie: string | undefined | null, env: Env = processEnv()): AuthContext {
  const payload = decodeSession(cookie, env);
  const identity = payload ? findIdentity(payload.userId) : null;
  return toAuthContext(identity ?? DEFAULT_IDENTITY);
}

export function sessionCookieFor(userId: string, env: Env = processEnv()): string {
  return encodeSession({ userId, issuedAt: Date.now() }, env);
}

export const SESSION_COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: "lax",
  path: "/",
  maxAge: SESSION_MAX_AGE_SECONDS,
} as const;
