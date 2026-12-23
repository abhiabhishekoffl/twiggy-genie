import type { ErrorRequestHandler } from "express";
import { ZodError } from "zod";
import { logger } from "../config/logger.js";

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: Record<string, unknown>;

  constructor(
    statusCode: number,
    code: string,
    message: string,
    details?: Record<string, unknown>
  ) {
    super(message);
    this.name = "AppError";
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

function extractPgCode(err: unknown): string | null {
  if (!err || typeof err !== "object") return null;
  if ("code" in err && typeof err.code === "string") return err.code;
  if ("cause" in err && err.cause && typeof err.cause === "object" && "code" in err.cause) {
    const c = (err.cause as { code?: unknown }).code;
    return typeof c === "string" ? c : null;
  }
  return null;
}

export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  const requestId = req.requestId;

  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
        ...(err.details ? { details: err.details } : {}),
        ...(requestId ? { request_id: requestId } : {}),
      },
    });
    return;
  }

  if (err instanceof ZodError) {
    res.status(400).json({
      error: {
        code: "VALIDATION_ERROR",
        message: "Invalid request payload or query parameters.",
        details: {
          issues: err.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
        },
        ...(requestId ? { request_id: requestId } : {}),
      },
    });
    return;
  }

  // Handle malformed JSON bodies from express.json()
  if (err && typeof err === "object" && "type" in err && err.type === "entity.parse.failed") {
    res.status(400).json({
      error: {
        code: "VALIDATION_ERROR",
        message: "Malformed JSON request body.",
        ...(requestId ? { request_id: requestId } : {}),
      },
    });
    return;
  }

  // Handle oversized request bodies cleanly
  if (err && typeof err === "object" && "type" in err && err.type === "entity.too.large") {
    res.status(413).json({
      error: {
        code: "PAYLOAD_TOO_LARGE",
        message: "Request body exceeds maximum allowed size.",
        ...(requestId ? { request_id: requestId } : {}),
      },
    });
    return;
  }

  // Map PostgreSQL / connection errors cleanly without leaking SQL internals
  const pgCode = extractPgCode(err);
  if (pgCode === "23505") {
    res.status(409).json({
      error: {
        code: "CONFLICT",
        message: "A record with the same unique identifier already exists.",
        ...(requestId ? { request_id: requestId } : {}),
      },
    });
    return;
  }
  if (pgCode === "22P02") {
    res.status(400).json({
      error: {
        code: "VALIDATION_ERROR",
        message: "Invalid identifier format provided.",
        ...(requestId ? { request_id: requestId } : {}),
      },
    });
    return;
  }
  if (pgCode === "ECONNREFUSED" || pgCode === "57P01" || pgCode === "ETIMEDOUT") {
    logger.error({ err, requestId }, "Database connectivity error");
    res.status(503).json({
      error: {
        code: "SERVICE_UNAVAILABLE",
        message: "Database is temporarily unavailable. Please retry shortly.",
        ...(requestId ? { request_id: requestId } : {}),
      },
    });
    return;
  }

  logger.error({ err, requestId, method: req.method, path: req.path }, "Unhandled API error");
  res.status(500).json({
    error: {
      code: "INTERNAL_ERROR",
      message: "An unexpected internal error occurred.",
      ...(requestId ? { request_id: requestId } : {}),
    },
  });
};
