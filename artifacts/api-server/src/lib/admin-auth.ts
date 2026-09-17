import { createHmac, timingSafeEqual } from "node:crypto";
import { eq, gte, lt, and } from "drizzle-orm";
import type { Request, Response, NextFunction } from "express";
import { db, loginAttemptsTable } from "@workspace/db";
import {
  adminPassword,
  csrfTokenFor,
  isProduction,
  rateLimitMax,
  rateLimitWindowMs,
  sessionSecret,
} from "./config";

const COOKIE_NAME = "tb_admin";
const SESSION_TTL_MS = 8 * 60 * 60 * 1000;

// ---------------------------------------------------------------------------
// Session crypto helpers
// ---------------------------------------------------------------------------

function sign(payload: string): string {
  return createHmac("sha256", sessionSecret())
    .update(payload)
    .digest("base64url");
}

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

function readSessionCookie(req: Request): string | undefined {
  const cookies =
    req.headers.cookie?.split(";").map((part) => part.trim()) ?? [];
  const match = cookies.find((part) => part.startsWith(`${COOKIE_NAME}=`));
  return match?.slice(COOKIE_NAME.length + 1);
}

export function readSessionPayload(req: Request): string | null {
  const raw = readSessionCookie(req);
  if (!raw) return null;
  const [payload, signature] = raw.split(".");
  if (!payload || !signature) return null;
  const expected = sign(payload);
  if (!safeEqual(signature, expected)) return null;
  const expiry = Number(payload);
  return Number.isFinite(expiry) && expiry > Date.now() ? payload : null;
}

export function isAdminSession(req: Request): boolean {
  return readSessionPayload(req) !== null;
}

/** Return a CSRF token bound to the current valid session, or null. */
export function csrfTokenFromSession(req: Request): string | null {
  const payload = readSessionPayload(req);
  return payload ? csrfTokenFor(payload) : null;
}

// ---------------------------------------------------------------------------
// Route middleware
// ---------------------------------------------------------------------------

export function requireAdmin(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (!isAdminSession(req)) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }
  next();
}

export function requireCsrf(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const payload = readSessionPayload(req);
  if (!payload) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }
  const supplied = req.get("x-csrf-token") ?? "";
  const expected = csrfTokenFor(payload);
  if (!safeEqual(supplied, expected)) {
    res.status(403).json({ error: "Invalid or missing CSRF token." });
    return;
  }
  next();
}

/** Use on admin mutations that require both a session and a valid CSRF token. */
export function requireAdminCsrf(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  requireAdmin(req, res, () => requireCsrf(req, res, next));
}

// ---------------------------------------------------------------------------
// DB-backed login rate limiting
// ---------------------------------------------------------------------------

function clientIp(req: Request): string {
  return req.ip || req.socket.remoteAddress || "unknown";
}

async function isLoginRateLimited(ip: string): Promise<boolean> {
  const cutoff = new Date(Date.now() - rateLimitWindowMs());
  await db
    .delete(loginAttemptsTable)
    .where(lt(loginAttemptsTable.failedAt, cutoff));
  const rows = await db
    .select({ id: loginAttemptsTable.id })
    .from(loginAttemptsTable)
    .where(
      and(
        eq(loginAttemptsTable.ip, ip),
        gte(loginAttemptsTable.failedAt, cutoff),
      ),
    );
  return rows.length >= rateLimitMax();
}

async function recordFailedLogin(ip: string): Promise<void> {
  await db.insert(loginAttemptsTable).values({ ip });
}

async function clearLoginAttempts(ip: string): Promise<void> {
  await db.delete(loginAttemptsTable).where(eq(loginAttemptsTable.ip, ip));
}

// ---------------------------------------------------------------------------
// Login / logout
// ---------------------------------------------------------------------------

/**
 * Verify the password against the single shared ADMIN_PASSWORD.
 * Returns the signed session cookie payload on success, or null on failure
 * (having already written the error response).
 */
export async function loginAdmin(
  req: Request,
  res: Response,
): Promise<string | null> {
  const ip = clientIp(req);

  if (await isLoginRateLimited(ip)) {
    res.status(429).json({ error: "Too many attempts. Try again later." });
    return null;
  }

  const password = adminPassword();
  if (!password) {
    res.status(500).json({ error: "Admin password is not configured" });
    return null;
  }

  const supplied = String(req.body?.password ?? "");
  const valid = safeEqual(supplied, password);

  if (!valid) {
    await recordFailedLogin(ip);
    res.status(401).json({ error: "That password is not recognised." });
    return null;
  }

  await clearLoginAttempts(ip);

  const payload = String(Date.now() + SESSION_TTL_MS);
  res.cookie(COOKIE_NAME, `${payload}.${sign(payload)}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: isProduction(),
    maxAge: SESSION_TTL_MS,
    path: "/",
  });
  return payload;
}

export function logoutAdmin(_req: Request, res: Response): void {
  res.clearCookie(COOKIE_NAME, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: isProduction(),
  });
  res.sendStatus(204);
}
