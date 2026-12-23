import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { eq, sql } from "drizzle-orm";
import {
  normalizeAllergens,
  normalizeCityName,
  resolveCityCoords,
  type Diet,
} from "@twiggy/shared";
import { db } from "../../config/db.js";
import { users, type UserRow } from "../../db/schema.js";
import { signAccessToken, toUserProfileDTO } from "../../middleware/auth.js";
import { AppError } from "../../middleware/error-handler.js";

export async function signupCustomer(input: {
  name: string;
  email: string;
  password: string;
  city: string;
  address: string;
  diet: Diet;
  allergens: string[];
  default_budget: number;
}) {
  const email = input.email.trim().toLowerCase();
  const [existing] = await db
    .select({ id: users.id })
    .from(users)
    .where(sql`lower(${users.email}) = ${email}`)
    .limit(1);

  if (existing) {
    throw new AppError(409, "EMAIL_EXISTS", "An account with this email already exists.");
  }

  const city = normalizeCityName(input.city);
  const coords = resolveCityCoords(city);
  const passwordHash = await bcrypt.hash(input.password, 10);

  const [created] = await db
    .insert(users)
    .values({
      email,
      passwordHash,
      name: input.name.trim(),
      role: "customer",
      city,
      address: input.address.trim() || `${city} City Center`,
      lat: coords.lat,
      lng: coords.lng,
      diet: input.diet,
      allergens: normalizeAllergens(input.allergens),
      defaultBudget: input.default_budget,
    })
    .returning();

  const token = await signAccessToken(created);
  return { token, user: toUserProfileDTO(created) };
}

export async function loginCustomer(emailInput: string, password: string) {
  const email = emailInput.trim().toLowerCase();
  const [user] = await db
    .select()
    .from(users)
    .where(sql`lower(${users.email}) = ${email}`)
    .limit(1);

  if (!user || user.role !== "customer") {
    throw new AppError(401, "INVALID_CREDENTIALS", "Invalid email or password.");
  }

  const valid = await bcrypt.compare(password, user.passwordHash);
  if (!valid) {
    throw new AppError(401, "INVALID_CREDENTIALS", "Invalid email or password.");
  }

  const token = await signAccessToken(user);
  return { token, user: toUserProfileDTO(user) };
}

export async function updateUserProfile(
  userId: string,
  updates: {
    name?: string;
    city?: string;
    address?: string;
    lat?: number;
    lng?: number;
    diet?: Diet;
    allergens?: string[];
    default_budget?: number;
  }
) {
  const [current] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!current) {
    throw new AppError(404, "NOT_FOUND", "User not found.");
  }

  const nextCity = updates.city ? normalizeCityName(updates.city) : current.city;
  let nextLat = updates.lat ?? current.lat;
  let nextLng = updates.lng ?? current.lng;
  if (updates.city && updates.lat === undefined && updates.lng === undefined) {
    const centroid = resolveCityCoords(nextCity);
    nextLat = centroid.lat;
    nextLng = centroid.lng;
  }

  const [updated] = await db
    .update(users)
    .set({
      name: updates.name ?? current.name,
      city: nextCity,
      address: updates.address ?? current.address,
      lat: nextLat,
      lng: nextLng,
      diet: updates.diet ?? current.diet,
      allergens:
        updates.allergens !== undefined
          ? normalizeAllergens(updates.allergens)
          : current.allergens,
      defaultBudget: updates.default_budget ?? current.defaultBudget,
      updatedAt: new Date(),
    })
    .where(eq(users.id, userId))
    .returning();

  return toUserProfileDTO(updated);
}

/**
 * Required automated grader contract:
 * Creates a fresh isolated user with the requested diet/allergens/city/budget
 * and returns a Bearer token immediately usable against /mcp and REST APIs.
 */
export async function createEvalUserAndToken(input: {
  diet: Diet;
  allergens: string[];
  city: string;
  budget: number;
}): Promise<{ token: string; user: UserRow }> {
  const city = normalizeCityName(input.city);
  const coords = resolveCityCoords(city);
  const uniqueSuffix = crypto.randomUUID();
  const unusableHash = await bcrypt.hash(crypto.randomBytes(24).toString("hex"), 8);

  const [user] = await db
    .insert(users)
    .values({
      email: `eval-${uniqueSuffix}@twiggy.local`,
      passwordHash: unusableHash,
      name: `Eval User (${city})`,
      role: "eval",
      city,
      address: `${city} Eval Address`,
      lat: coords.lat,
      lng: coords.lng,
      diet: input.diet,
      allergens: normalizeAllergens(input.allergens),
      defaultBudget: Math.round(input.budget),
    })
    .returning();

  const token = await signAccessToken(user);
  return { token, user };
}
