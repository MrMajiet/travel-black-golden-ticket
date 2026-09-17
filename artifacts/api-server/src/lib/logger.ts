import pino from "pino";

const isProduction = process.env.NODE_ENV === "production";

export const logger = pino({
  level: process.env.LOG_LEVEL ?? "info",
  redact: [
    // Never surface credentials, cookies, CSRF tokens or request bodies.
    "req.headers.authorization",
    "req.headers.cookie",
    "req.headers['x-csrf-token']",
    "req.body",
    "res.headers['set-cookie']",
    "*.password",
    "*.token",
    "*.secret",
    "*.cookie",
    "*.session",
    "*.authorization",
  ],
  ...(isProduction
    ? {}
    : {
        transport: {
          target: "pino-pretty",
          options: { colorize: true },
        },
      }),
});