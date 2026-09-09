import { createHmac, timingSafeEqual } from "node:crypto";
import type { Request, Response, NextFunction } from "express";

const COOKIE_NAME = "tb_admin";
const SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const attempts = new Map<string, { count: number; resetAt: number }>();

function secret(): string {
  return process.env.SESSION_SECRET ?? "travel-black-development-session";
}

function sign(payload: string): string {
  return createHmac("sha256", secret()).update(payload).digest("base64url");
}

function readCookie(req: Request): string | undefined {
  const cookies = req.headers.cookie?.split(";").map((part) => part.trim()) ?? [];
  const match = cookies.find((part) => part.startsWith(`${COOKIE_NAME}=`));
  return match?.slice(COOKIE_NAME.length + 1);
}

export function isAdminSession(req: Request): boolean {
  const raw = readCookie(req);
  if (!raw) return false;
  const [payload, signature] = raw.split(".");
  if (!payload || !signature) return false;
  const expected = sign(payload);
  const left = Buffer.from(signature);
  const right = Buffer.from(expected);
  if (left.length !== right.length || !timingSafeEqual(left, right)) return false;
  const expiry = Number(payload);
  return Number.isFinite(expiry) && expiry > Date.now();
}

export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  if (!isAdminSession(req)) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }
  next();
}

export function loginAdmin(req: Request, res: Response): boolean {
  const ip = req.ip || req.socket.remoteAddress || "unknown";
  const now = Date.now();
  const current = attempts.get(ip);
  if (current && current.resetAt > now && current.count >= 5) {
    res.status(429).json({ error: "Too many attempts. Try again later." });
    return false;
  }
  if (!process.env.ADMIN_PASSWORD) {
    res.status(500).json({ error: "Admin password is not configured" });
    return false;
  }
  const supplied = String(req.body?.password ?? "");
  const suppliedBuffer = Buffer.from(supplied);
  const expectedBuffer = Buffer.from(process.env.ADMIN_PASSWORD);
  const valid =
    suppliedBuffer.length === expectedBuffer.length &&
    timingSafeEqual(suppliedBuffer, expectedBuffer);
  if (!valid) {
    attempts.set(ip, {
      count: (current?.resetAt && current.resetAt > now ? current.count : 0) + 1,
      resetAt: current?.resetAt && current.resetAt > now ? current.resetAt : now + 15 * 60 * 1000,
    });
    res.status(401).json({ error: "That password is not recognised." });
    return false;
  }
  attempts.delete(ip);
  const payload = String(now + SESSION_TTL_MS);
  res.cookie(COOKIE_NAME, `${payload}.${sign(payload)}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: SESSION_TTL_MS,
    path: "/",
  });
  return true;
}

export function logoutAdmin(_req: Request, res: Response): void {
  res.clearCookie(COOKIE_NAME, { httpOnly: true, sameSite: "lax", path: "/" });
  res.sendStatus(204);
}