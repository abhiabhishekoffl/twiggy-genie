import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import pinoHttpPkg from "pino-http";
import type { IncomingMessage } from "node:http";
import { env } from "./config/env.js";
import { checkDbConnection } from "./config/db.js";
import { logger } from "./config/logger.js";
import { requestIdMiddleware } from "./middleware/request-id.js";
import { errorHandler } from "./middleware/error-handler.js";
import { apiLimiter } from "./middleware/rate-limit.js";
import { authRouter } from "./modules/auth/auth.routes.js";
import { evalTokenRouter } from "./modules/auth/eval-token.routes.js";
import { catalogRouter } from "./modules/catalog/catalog.routes.js";
import { cartRouter } from "./modules/cart/cart.routes.js";
import { ordersRouter } from "./modules/orders/orders.routes.js";
import { genieRouter } from "./modules/genie/genie.routes.js";
import { mcpRouter } from "./modules/mcp/mcp.routes.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export function createApp() {
  const app = express();

  app.disable("x-powered-by");
  app.set("trust proxy", 1);
  app.use(requestIdMiddleware);

  // Security headers tuned for API + SPA + MCP compatibility
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginResourcePolicy: { policy: "cross-origin" },
      referrerPolicy: { policy: "strict-origin-when-cross-origin" },
      hsts: env.NODE_ENV === "production",
    })
  );

  // Explicit CORS origins supporting comma-separated allowlist
  const allowedOrigins = env.CORS_ORIGIN.split(",").map((s) => s.trim()).filter(Boolean);
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) return callback(null, true); // curl, MCP Inspector, Claude Desktop
        if (allowedOrigins.includes("*") || allowedOrigins.includes(origin)) {
          return callback(null, true);
        }
        return callback(null, false);
      },
      credentials: true,
      allowedHeaders: ["Content-Type", "Authorization", "Accept", "Mcp-Session-Id"],
      exposedHeaders: ["Mcp-Session-Id"],
    })
  );

  app.use(express.json({ limit: "256kb" }));

  if (env.NODE_ENV !== "test") {
    const httpLoggerFactory =
      (typeof pinoHttpPkg === "function"
        ? pinoHttpPkg
        : (pinoHttpPkg as unknown as { default: typeof pinoHttpPkg }).default) as unknown as (opts: {
        logger: typeof logger;
        autoLogging: { ignore: (req: IncomingMessage) => boolean };
      }) => express.RequestHandler;

    app.use(
      httpLoggerFactory({
        logger,
        autoLogging: {
          ignore: (req: IncomingMessage) => req.url === "/health",
        },
      })
    );
  }

  // Health probe
  app.get("/health", async (_req, res) => {
    const dbOk = await checkDbConnection();
    res.status(dbOk ? 200 : 503).json({
      status: dbOk ? "ok" : "degraded",
      db: dbOk ? "connected" : "unreachable",
      uptime_s: Math.round(process.uptime()),
      version: "1.0.0",
    });
  });

  // Remote Streamable HTTP MCP Server (/mcp)
  app.use(mcpRouter);

  // REST Commerce API (/api/*)
  app.use("/api", apiLimiter);
  app.use("/api", evalTokenRouter);
  app.use("/api", authRouter);
  app.use("/api", catalogRouter);
  app.use("/api", cartRouter);
  app.use("/api", ordersRouter);
  app.use("/api", genieRouter);

  // Production single-origin SPA hosting (serves apps/web/dist if built)
  const webDistDir = path.resolve(__dirname, "../../web/dist");
  if (fs.existsSync(webDistDir)) {
    app.use(express.static(webDistDir));
    app.get(/^(?!\/api|\/mcp|\/health).*/, (_req, res) => {
      res.sendFile(path.join(webDistDir, "index.html"));
    });
  }

  // 404 fallback for unmatched API routes
  app.use("/api", (_req, res) => {
    res.status(404).json({
      error: {
        code: "NOT_FOUND",
        message: "API endpoint not found.",
      },
    });
  });

  app.use(errorHandler);
  return app;
}
