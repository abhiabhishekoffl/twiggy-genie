import { and, asc, eq, sql } from "drizzle-orm";
import {
  calculateBill,
  calculateEtaMinutes,
  evaluateDishSafety,
  haversineDistanceKm,
  MAX_ITEM_QUANTITY,
  type CartDTO,
  type CartItemDTO,
} from "@twiggy/shared";
import { db } from "../../config/db.js";
import { env } from "../../config/env.js";
import {
  cartItems,
  carts,
  dishes,
  restaurants,
  type DishRow,
  type UserRow,
} from "../../db/schema.js";
import { AppError } from "../../middleware/error-handler.js";

export function emptyCartDTO(): CartDTO {
  return {
    restaurant: null,
    items: [],
    item_count: 0,
    subtotal: 0,
    delivery_fee: 0,
    tax: 0,
    total: 0,
    eta_minutes: 0,
    budget_exceeded: false,
    requires_high_value_confirm: false,
    warnings: [],
  };
}

async function ensureCart(userId: string) {
  const [existing] = await db.select().from(carts).where(eq(carts.userId, userId)).limit(1);
  if (existing) return existing;
  const [created] = await db
    .insert(carts)
    .values({ userId, restaurantId: null })
    .onConflictDoNothing({ target: carts.userId })
    .returning();
  if (created) return created;
  const [refetched] = await db.select().from(carts).where(eq(carts.userId, userId)).limit(1);
  return refetched;
}

async function findSafeAlternatives(
  restaurantId: string,
  excludeDishId: string,
  user: UserRow
): Promise<Array<{ id: string; name: string; price: number; spice_level: number }>> {
  const candidates: DishRow[] = await db
    .select()
    .from(dishes)
    .where(eq(dishes.restaurantId, restaurantId))
    .orderBy(asc(dishes.price));

  return candidates
    .filter((d) => {
      if (d.id === excludeDishId) return false;
      return evaluateDishSafety(
        {
          name: d.name,
          veg_type: d.vegType,
          jain_friendly: d.jainFriendly,
          allergens: d.allergens,
        },
        { diet: user.diet, allergens: user.allergens }
      ).safe;
    })
    .slice(0, 3)
    .map((d) => ({
      id: d.id,
      name: d.name,
      price: d.price,
      spice_level: d.spiceLevel,
    }));
}

export async function getCartForUser(user: UserRow): Promise<CartDTO> {
  const [cart] = await db.select().from(carts).where(eq(carts.userId, user.id)).limit(1);
  if (!cart || !cart.restaurantId) {
    return emptyCartDTO();
  }

  const [restaurant] = await db
    .select()
    .from(restaurants)
    .where(eq(restaurants.id, cart.restaurantId))
    .limit(1);

  if (!restaurant) {
    return emptyCartDTO();
  }

  const rows = await db
    .select({
      quantity: cartItems.quantity,
      dish: dishes,
    })
    .from(cartItems)
    .innerJoin(dishes, eq(cartItems.dishId, dishes.id))
    .where(eq(cartItems.cartId, cart.id))
    .orderBy(asc(dishes.id));

  if (rows.length === 0) {
    await db
      .update(carts)
      .set({ restaurantId: null, updatedAt: new Date() })
      .where(eq(carts.id, cart.id));
    return emptyCartDTO();
  }

  const items: CartItemDTO[] = rows.map(({ quantity, dish }) => ({
    dish_id: dish.id,
    name: dish.name,
    veg_type: dish.vegType,
    jain_friendly: dish.jainFriendly,
    spice_level: dish.spiceLevel,
    allergens: dish.allergens,
    unit_price: dish.price,
    quantity,
    line_total: dish.price * quantity,
    prep_minutes: dish.prepMinutes,
  }));

  const distanceKm = haversineDistanceKm(user.lat, user.lng, restaurant.lat, restaurant.lng);
  const subtotal = items.reduce((sum, i) => sum + i.line_total, 0);
  const maxPrep = Math.max(...items.map((i) => i.prep_minutes));
  const etaMinutes = calculateEtaMinutes(maxPrep, distanceKm);
  const bill = calculateBill(subtotal, distanceKm, env.HIGH_VALUE_THRESHOLD_INR);
  const itemCount = items.reduce((sum, i) => sum + i.quantity, 0);
  const budgetExceeded = user.defaultBudget > 0 && bill.total > user.defaultBudget;

  const warnings: string[] = [];
  if (!restaurant.isOpen) {
    warnings.push(`${restaurant.name} is currently closed and cannot accept orders.`);
  }
  for (const item of items) {
    const safety = evaluateDishSafety(
      {
        name: item.name,
        veg_type: item.veg_type,
        jain_friendly: item.jain_friendly,
        allergens: item.allergens,
      },
      { diet: user.diet, allergens: user.allergens }
    );
    if (!safety.safe) warnings.push(...safety.reasons);
  }
  if (budgetExceeded) {
    warnings.push(
      `Cart total ₹${bill.total} exceeds your default budget of ₹${user.defaultBudget}.`
    );
  }
  if (bill.requires_high_value_confirm) {
    warnings.push(
      `High-value order: total ₹${bill.total} exceeds ₹${env.HIGH_VALUE_THRESHOLD_INR}. Explicit re-confirmation is required before placing the order.`
    );
  }

  return {
    restaurant: {
      id: restaurant.id,
      name: restaurant.name,
      city: restaurant.city,
      cuisine: restaurant.cuisine,
      is_open: restaurant.isOpen,
      rating: restaurant.rating,
      distance_km: distanceKm,
    },
    items,
    item_count: itemCount,
    subtotal: bill.subtotal,
    delivery_fee: bill.delivery_fee,
    tax: bill.tax,
    total: bill.total,
    eta_minutes: etaMinutes,
    budget_exceeded: budgetExceeded,
    requires_high_value_confirm: bill.requires_high_value_confirm,
    warnings,
  };
}

/**
 * Adds a dish to the user's cart with strict code-enforced guardrails (M5):
 * 1. Dish & restaurant must exist
 * 2. Restaurant must be open (is_open === true)
 * 3. Dish must satisfy user's diet (veg / jain / eggetarian / nonveg)
 * 4. Dish must contain zero allergens from user's allergen list
 * 5. Single-restaurant cart rule (unless replace_cart = true)
 */
export async function addDishToCart(
  user: UserRow,
  dishId: string,
  quantity: number,
  replaceCart = false
): Promise<CartDTO> {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_ITEM_QUANTITY) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      `Quantity must be an integer between 1 and ${MAX_ITEM_QUANTITY}.`
    );
  }

  const [dish] = await db
    .select()
    .from(dishes)
    .where(sql`lower(${dishes.id}) = ${dishId.trim().toLowerCase()}`)
    .limit(1);

  if (!dish) {
    throw new AppError(404, "NOT_FOUND", `Dish '${dishId}' not found.`);
  }

  const [restaurant] = await db
    .select()
    .from(restaurants)
    .where(eq(restaurants.id, dish.restaurantId))
    .limit(1);

  if (!restaurant) {
    throw new AppError(404, "NOT_FOUND", `Restaurant for dish '${dishId}' not found.`);
  }

  // Guardrail 1: Closed restaurants cannot take orders
  if (!restaurant.isOpen) {
    throw new AppError(
      409,
      "RESTAURANT_CLOSED",
      `Cannot add '${dish.name}': ${restaurant.name} (${restaurant.id}) is currently closed.`,
      { restaurant_id: restaurant.id, restaurant_name: restaurant.name, open_hours: restaurant.openHours }
    );
  }

  // Guardrail 2 & 3: Diet + Allergen checks in code (never bypassable by prompt)
  const safety = evaluateDishSafety(
    {
      name: dish.name,
      veg_type: dish.vegType,
      jain_friendly: dish.jainFriendly,
      allergens: dish.allergens,
    },
    { diet: user.diet, allergens: user.allergens }
  );

  if (!safety.safe) {
    const alternatives = await findSafeAlternatives(restaurant.id, dish.id, user);
    if (safety.allergen_conflicts.length > 0) {
      throw new AppError(
        422,
        "ALLERGEN_CONFLICT",
        safety.reasons.join(" "),
        {
          dish_id: dish.id,
          dish_name: dish.name,
          conflicting_allergens: safety.allergen_conflicts,
          alternatives,
        }
      );
    }
    throw new AppError(
      422,
      "DIET_VIOLATION",
      safety.reasons.join(" "),
      {
        dish_id: dish.id,
        dish_name: dish.name,
        user_diet: user.diet,
        dish_veg_type: dish.vegType,
        jain_friendly: dish.jainFriendly,
        alternatives,
      }
    );
  }

  const cart = await ensureCart(user.id);

  // Guardrail 4: Single-restaurant cart enforcement
  if (cart.restaurantId && cart.restaurantId !== restaurant.id) {
    if (!replaceCart) {
      const [currentRest] = await db
        .select({ id: restaurants.id, name: restaurants.name })
        .from(restaurants)
        .where(eq(restaurants.id, cart.restaurantId))
        .limit(1);

      throw new AppError(
        409,
        "DIFFERENT_RESTAURANT",
        `Your cart already contains items from ${currentRest?.name ?? cart.restaurantId}. Pass replace_cart=true or clear the cart to order from ${restaurant.name}.`,
        {
          current_restaurant_id: cart.restaurantId,
          current_restaurant_name: currentRest?.name ?? null,
          new_restaurant_id: restaurant.id,
          new_restaurant_name: restaurant.name,
        }
      );
    }

    await db.delete(cartItems).where(eq(cartItems.cartId, cart.id));
  }

  await db
    .update(carts)
    .set({ restaurantId: restaurant.id, updatedAt: new Date() })
    .where(eq(carts.id, cart.id));

  const [existingItem] = await db
    .select()
    .from(cartItems)
    .where(and(eq(cartItems.cartId, cart.id), eq(cartItems.dishId, dish.id)))
    .limit(1);

  if (existingItem) {
    const newQty = existingItem.quantity + quantity;
    if (newQty > MAX_ITEM_QUANTITY) {
      throw new AppError(
        400,
        "VALIDATION_ERROR",
        `Total quantity for '${dish.name}' cannot exceed ${MAX_ITEM_QUANTITY}.`
      );
    }
    await db
      .update(cartItems)
      .set({ quantity: newQty, updatedAt: new Date() })
      .where(eq(cartItems.id, existingItem.id));
  } else {
    await db.insert(cartItems).values({
      cartId: cart.id,
      dishId: dish.id,
      quantity,
    });
  }

  return getCartForUser(user);
}

export async function updateCartDishQuantity(
  user: UserRow,
  dishId: string,
  quantity: number
): Promise<CartDTO> {
  if (!Number.isInteger(quantity) || quantity < 0 || quantity > MAX_ITEM_QUANTITY) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      `Quantity must be an integer between 0 and ${MAX_ITEM_QUANTITY}.`
    );
  }

  const cart = await ensureCart(user.id);
  const [existing] = await db
    .select()
    .from(cartItems)
    .where(and(eq(cartItems.cartId, cart.id), sql`lower(${cartItems.dishId}) = ${dishId.trim().toLowerCase()}`))
    .limit(1);

  if (!existing) {
    throw new AppError(404, "NOT_FOUND", `Dish '${dishId}' is not in your cart.`);
  }

  if (quantity === 0) {
    await db.delete(cartItems).where(eq(cartItems.id, existing.id));
  } else {
    await db
      .update(cartItems)
      .set({ quantity, updatedAt: new Date() })
      .where(eq(cartItems.id, existing.id));
  }

  return getCartForUser(user);
}

export async function removeDishFromCart(user: UserRow, dishId: string): Promise<CartDTO> {
  return updateCartDishQuantity(user, dishId, 0);
}

export async function clearCartForUser(user: UserRow): Promise<CartDTO> {
  const [cart] = await db.select().from(carts).where(eq(carts.userId, user.id)).limit(1);
  if (cart) {
    await db.delete(cartItems).where(eq(cartItems.cartId, cart.id));
    await db
      .update(carts)
      .set({ restaurantId: null, updatedAt: new Date() })
      .where(eq(carts.id, cart.id));
  }
  return emptyCartDTO();
}
