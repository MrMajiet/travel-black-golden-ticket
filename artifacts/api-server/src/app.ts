import express, { type Express } from "express";
import cors from "cors";
import multer from "multer";
import pinoHttp from "pino-http";
import { existsSync, statSync } from "node:fs";
import path from "node:path";
import router from "./routes";
import { logger } from "./lib/logger";
import { corsOrigins, isProduction, trustProxyHops } from "./lib/config";

const app: Express = express();
app.disable("x-powered-by");

// Trust the proxy hops configured outside the container so that secure cookies
// and client-IP rate limiting work correctly behind a load balancer / proxy.
app.set("trust proxy", trustProxyHops());

// Baseline security headers. A full CSP is intentionally omitted for now; the
// site is a single-origin static app with no third-party assets, so the core
// protections below cover the practical risks.
app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  if (isProduction()) {
    res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }
  next();
});

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);

const allowedOrigins = corsOrigins();
app.use(
  cors({
    origin: allowedOrigins.length > 0 ? allowedOrigins : false,
    credentials: true,
    methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS", "HEAD"],
    allowedHeaders: ["Content-Type", "X-CSRF-Token", "Accept"],
    maxAge: 86400,
  }),
);

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use("/api", router);

app.use("/api", (_req: express.Request, res: express.Response): void => {
  res.status(404).json({ error: "Not found" });
});

// Serve the built single-page application from the same origin. The path is
// resolved relative to the bundled output directory (dist/index.mjs) and can
// be overridden via WEB_DIST_DIR. In development the Vite server owns the
// frontend, so this is skipped when the build directory is absent.
const bundleDir = (globalThis as { __dirname?: string }).__dirname ?? process.cwd();
const webDistDir = process.env.WEB_DIST_DIR ?? path.resolve(bundleDir, "public");
const indexHtml = path.join(webDistDir, "index.html");
const hasWebBuild = existsSync(indexHtml) && statSync(indexHtml).isFile();
if (hasWebBuild) {
  app.use(express.static(webDistDir, { index: false, maxAge: "1h", immutable: true }));
  app.get(/^\/(?!api\/).*/, (_req, res) => {
    res.sendFile(indexHtml);
  });
}

app.use(
  (err: Error, _req: express.Request, res: express.Response, next: express.NextFunction): void => {
    if (err instanceof multer.MulterError) {
      const status = err.code === "LIMIT_FILE_SIZE" ? 413 : 400;
      res.status(status).json({ error: err.message });
      return;
    }
    const clientStatus = (err as { status?: unknown }).status ?? (err as { statusCode?: unknown }).statusCode;
    if (typeof clientStatus === "number" && clientStatus >= 400 && clientStatus < 500) {
      const expose = (err as { expose?: unknown }).expose === true;
      logger.warn({ err, status: clientStatus }, "Request rejected");
      res.status(clientStatus).json({ error: expose ? err.message : "Invalid request" });
      return;
    }
    if (err) {
      logger.error({ err }, "Unhandled request error");
      res.status(500).json({ error: "Internal server error" });
      return;
    }
    next();
  },
);

export default app;
