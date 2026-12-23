import { SignJWT, jwtVerify } from "jose";
import type { Request, Response, NextFunction } from "express";
import { eq } from "drizzle-orm";
import type { UserProfileDTO } from "@twiggy/shared";
import { db } from "../config/db.js";
import { users, type UserRow } from "../db/schema.js";
import { env } from "../config/env.js";
import { AppError } from "./error-handler.js";

const secretKey = new TextEncoder().encode(env.JWT_SECRET);

export interface TokenPayload {
  sub: string;
  tv: number;
  role: "customer" | "eval";
}

export async function signAccessToken(user: Pick<UserRow, "id" | "tokenVersion" | "role">): Promise<string> {
  return new SignJWT({ tv: user.tokenVersion, role: user.role })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.id)
    .setIssuedAt()
    .setExpirationTime(env.JWT_EXPIRES_IN)
    .sign(secretKey);
}

export async function verifyAccessToken(token: string): Promise<TokenPayload> {
  const { payload } = await jwtVerify(token, secretKey, { algorithms: ["HS256"] });
  if (typeof payload.sub !== "string" || typeof payload.tv !== "number") {
    throw new AppError(401, "UNAUTHORIZED", "Invalid authentication token payload.");
  }
  return {
    sub: payload.sub,
    tv: payload.tv,
    role: payload.role === "eval" ? "eval" : "customer",
  };
}

export function toUserProfileDTO(user: UserRow): UserProfileDTO {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    city: user.city,
    address: user.address,
    lat: user.lat,
    lng: user.lng,
    diet: user.diet,
    allergens: user.allergens,
    default_budget: user.defaultBudget,
  };
}

export function extractBearerToken(req: Request, allowQueryToken = false): string | null {
  const header = req.headers.authorization;
  if (header && header.startsWith("Bearer ")) {
    const token = header.slice(7).trim();
    if (token.length > 0) return token;
  }
  if (allowQueryToken && typeof req.query.token === "string" && req.query.token.trim().length > 0) {
    return req.query.token.trim();
  }
  return null;
}

export async function loadAuthenticatedUser(token: string): Promise<UserRow> {
  let payload: TokenPayload;
  try {
    payload = await verifyAccessToken(token);
  } catch {
    throw new AppError(401, "UNAUTHORIZED", "Invalid or expired Bearer token.");
  }

  const [user] = await db.select().from(users).where(eq(users.id, payload.sub)).limit(1);
  if (!user || user.tokenVersion !== payload.tv) {
    throw new AppError(401, "UNAUTHORIZED", "User session is no longer valid.");
  }
  return user;
}

declare global {
  namespace Express {
    interface Request {
      user?: UserRow;
      bearerToken?: string;
    }
  }
}

export function requireAuth(options?: { allowQueryToken?: boolean }) {
  const allowQueryToken = options?.allowQueryToken ?? false;
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      const token = extractBearerToken(req, allowQueryToken);
      if (!token) {
        throw new AppError(401, "UNAUTHORIZED", "Missing Authorization: Bearer <token> header.");
      }
      const user = await loadAuthenticatedUser(token);
      req.user = user;
      req.bearerToken = token;
      next();
    } catch (err) {
      next(err);
    }
  };
}

export async function optionalAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const token = extractBearerToken(req, false);
    if (token) {
      req.user = await loadAuthenticatedUser(token);
      req.bearerToken = token;
    }
  } catch {
    // Public endpoints gracefully ignore invalid optional tokens.
  }
  next();
}
