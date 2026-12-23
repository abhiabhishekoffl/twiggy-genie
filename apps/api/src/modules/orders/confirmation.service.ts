import crypto from "node:crypto";
import type { CartDTO } from "@twiggy/shared";
import { evaluateDishSafety } from "@twiggy/shared";
import { db } from "../../config/db.js";
import { env } from "../../config/env.js";
import { orderConfirmations, type UserRow } from "../../db/schema.js";
import { AppError } from "../../middleware/error-handler.js";
import { getCartForUser } from "../cart/cart.service.js";

/**
 * Computes a canonical SHA-256 hash of the cart's restaurant, items, quantities,
 * and unit prices. Any edit to the cart invalidates previously issued confirmation IDs.
 */
export function computeCartHash(cart: CartDTO): string {
  const canonical = JSON.stringify({
    restaurant_id: cart.restaurant?.id ?? "",
    items: [...cart.items]
      .sort((a, b) => a.dish_id.localeCompare(b.dish_id))
      .map((i) => `${i.dish_id}:${i.quantity}:${i.unit_price}`),
  });
  return crypto.createHash("sha256").update(canonical).digest("hex");
}

export interface PreviewOrderResponse {
  confirmation_id: string;
  expires_at: string;
  ttl_seconds: number;
  restaurant: NonNullable<CartDTO["restaurant"]>;
  items: CartDTO["items"];
  subtotal: number;
  delivery_fee: number;
  tax: number;
  total: number;
  eta_minutes: number;
  budget_exceeded: boolean;
  requires_high_value_confirm: boolean;
  warnings: string[];
  next_step: string;
}

/**
 * Validates the user's cart against all M5 guardrails and persists a single-use,
 * time-limited, cart-hash-bound confirmation_id in PostgreSQL.
 */
export async function createOrderPreview(user: UserRow): Promise<PreviewOrderResponse> {
  const cart = await getCartForUser(user);

  if (!cart.restaurant || cart.items.length === 0) {
    throw new AppError(400, "EMPTY_CART", "Your cart is empty. Add at least one item before previewing an order.");
  }

  if (!cart.restaurant.is_open) {
    throw new AppError(
      409,
      "RESTAURANT_CLOSED",
      `${cart.restaurant.name} is currently closed and cannot accept orders.`
    );
  }

  // Re-verify diet & allergen guardrails in case user profile changed after adding items.
  for (const item of cart.items) {
    const safety = evaluateDishSafety(
      {
        name: item.name,
        veg_type: item.veg_type,
        jain_friendly: item.jain_friendly,
        allergens: item.allergens,
      },
      { diet: user.diet, allergens: user.allergens }
    );
    if (!safety.safe) {
      throw new AppError(
        422,
        safety.allergen_conflicts.length > 0 ? "ALLERGEN_CONFLICT" : "DIET_VIOLATION",
        `Cannot preview order: ${safety.reasons.join(" ")}`,
        { dish_id: item.dish_id, reasons: safety.reasons }
      );
    }
  }

  const cartHash = computeCartHash(cart);
  const expiresAt = new Date(Date.now() + env.CONFIRMATION_TTL_SECONDS * 1000);

  const [created] = await db
    .insert(orderConfirmations)
    .values({
      userId: user.id,
      restaurantId: cart.restaurant.id,
      cartHash,
      itemsSnapshot: cart.items,
      subtotal: cart.subtotal,
      deliveryFee: cart.delivery_fee,
      tax: cart.tax,
      total: cart.total,
      etaMinutes: cart.eta_minutes,
      requiresHighValueConfirm: cart.requires_high_value_confirm,
      expiresAt,
      usedAt: null,
    })
    .returning();

  const nextStep = cart.requires_high_value_confirm
    ? `Order total ₹${cart.total} exceeds ₹${env.HIGH_VALUE_THRESHOLD_INR}. Show this summary and ask the user to explicitly re-confirm the high-value amount before calling place_order(confirmation_id="${created.id}", high_value_confirmed=true).`
    : `Show this summary to the user and wait for explicit 'yes' confirmation before calling place_order(confirmation_id="${created.id}").`;

  return {
    confirmation_id: created.id,
    expires_at: expiresAt.toISOString(),
    ttl_seconds: env.CONFIRMATION_TTL_SECONDS,
    restaurant: cart.restaurant,
    items: cart.items,
    subtotal: cart.subtotal,
    delivery_fee: cart.delivery_fee,
    tax: cart.tax,
    total: cart.total,
    eta_minutes: cart.eta_minutes,
    budget_exceeded: cart.budget_exceeded,
    requires_high_value_confirm: cart.requires_high_value_confirm,
    warnings: cart.warnings,
    next_step: nextStep,
  };
}
