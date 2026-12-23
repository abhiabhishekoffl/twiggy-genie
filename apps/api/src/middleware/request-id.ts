import crypto from "node:crypto";
import type { Request, Response, NextFunction } from "express";

declare global {
  namespace Express {
    interface Request {
      requestId?: string;
    }
  }
}

const SAFE_REQ_ID = /^[a-zA-Z0-9_-]{8,64}$/;

/** Assigns a safe correlation ID to every request for audit logging & error tracing. */
export function requestIdMiddleware(req: Request, res: Response, next: NextFunction): void {
  const incoming = req.headers["x-request-id"];
  const candidate = typeof incoming === "string" && SAFE_REQ_ID.test(incoming) ? incoming : null;
  const id = candidate ?? crypto.randomUUID();
  req.requestId = id;
  res.setHeader("X-Request-Id", id);
  next();
}
