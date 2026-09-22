import { createHmac } from "node:crypto";

// ---------------------------------------------------------------------------
// Environment helpers
// ---------------------------------------------------------------------------

export function isProduction(): boolean {
  return process.env.NODE_ENV === "production";
}

// ---------------------------------------------------------------------------
// Fail-fast startup validation (called once from env.ts after dotenv loads)
// ---------------------------------------------------------------------------

const PLACEHOLDERS = new Set([
  "change-me-please",
  "changeme",
  "password",
  "default",
  "secret",
  "12345678",
  "admin",
]);

function warn(msg: string): void {
  console.warn(`[config] WARNING: ${msg}`);
}

export function assertEnvironment(): void {
  if (isProduction()) {
    if (!process.env.ADMIN_PASSWORD) {
      throw new Error(
        "ADMIN_PASSWORD is required in production. Set it through your project secrets.",
      );
    }
    if (
      process.env.ADMIN_PASSWORD.length < 8 ||
      PLACEHOLDERS.has(process.env.ADMIN_PASSWORD.toLowerCase())
    ) {
      throw new Error(
        "ADMIN_PASSWORD must be a strong, non-placeholder value of at least 8 characters.",
      );
    }
    if (!process.env.SESSION_SECRET) {
      throw new Error(
        "SESSION_SECRET is required in production. Set it through your project secrets.",
      );
    }
    if (process.env.SESSION_SECRET.length < 32) {
      throw new Error(
        "SESSION_SECRET must be at least 32 characters in production.",
      );
    }
    if (
      process.env.CORS_ORIGINS &&
      process.env.CORS_ORIGINS.split(/[\s,]+/)
        .map((s) => s.trim())
        .filter(Boolean)
        .includes("*")
    ) {
      throw new Error(
        "CORS_ORIGINS must not contain '*' in production. List explicit origins instead.",
      );
    }
  } else {
    if (!process.env.ADMIN_PASSWORD) {
      warn(
        "ADMIN_PASSWORD is not set; admin login will fail until it is configured.",
      );
    } else if (PLACEHOLDERS.has(process.env.ADMIN_PASSWORD.toLowerCase())) {
      warn(
        "ADMIN_PASSWORD is still set to a known placeholder value. Choose a real secret before going to production.",
      );
    }
    if (!process.env.SESSION_SECRET) {
      warn(
        "SESSION_SECRET is not set; using an insecure development-only fallback. Set a real secret before production.",
      );
    }
  }
}

// ---------------------------------------------------------------------------
// Accessors
// ---------------------------------------------------------------------------

function parseCorsOrigins(raw?: string): string[] {
  return (raw ?? "")
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function sessionSecret(): string {
  if (isProduction()) return process.env.SESSION_SECRET as string;
  return process.env.SESSION_SECRET ?? "travel-black-development-session";
}

export function adminPassword(): string | undefined {
  return process.env.ADMIN_PASSWORD;
}

export function corsOrigins(): string[] {
  const configured = parseCorsOrigins(process.env.CORS_ORIGINS);
  if (configured.length > 0) return configured;

  if (!isProduction()) {
    return [
      "http://localhost:3000",
      "http://127.0.0.1:3000",
      "http://localhost:5173",
      "http://127.0.0.1:5173",
    ];
  }

  return [];
}

// ---------------------------------------------------------------------------
// CSRF (deterministic per-session, no extra storage)
// ---------------------------------------------------------------------------

export function csrfTokenFor(payload: string): string {
  return createHmac("sha256", sessionSecret())
    .update(`csrf:${payload}`)
    .digest("base64url");
}

// ---------------------------------------------------------------------------
// Rate limiting configuration
// ---------------------------------------------------------------------------

export function rateLimitMax(): number {
  const raw = process.env.ADMIN_RATE_LIMIT_MAX;
  const value = raw ? Number(raw) : 5;
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : 5;
}

export function rateLimitWindowMs(): number {
  const raw = process.env.ADMIN_RATE_LIMIT_WINDOW_MS;
  if (raw) {
    const value = Number(raw);
    if (Number.isFinite(value) && value > 0) return value;
  }
  return isProduction() ? 15 * 60 * 1000 : 5 * 1000;
}

// Number of proxy hops to trust in front of the API (e.g. the platform's own
// reverse proxy / load balancer). Used for correct client IPs behind proxies.
export function trustProxyHops(): number {
  const raw = process.env.TRUST_PROXY;
  if (!raw) return isProduction() ? 1 : 0;
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 ? Math.floor(value) : 0;
}
