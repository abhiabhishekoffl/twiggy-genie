import crypto from "node:crypto";
import { and, desc, eq, inArray, or } from "drizzle-orm";
import {
  ACTIVE_LIFECYCLE_STEPS,
  CANCELLABLE_STATUSES,
  calculateBill,
  calculateEtaMinutes,
  evaluateDishSafety,
  haversineDistanceKm,
  type OrderDTO,
  type OrderStatus,
} from "@twiggy/shared";
import { db } from "../../config/db.js";
import { env } from "../../config/env.js";
import {
  cartItems,
  carts,
  dishes,
  orderConfirmations,
  orderItems,
  orders,
  restaurants,
  type OrderItemRow,
  type OrderRow,
  type UserRow,
} from "../../db/schema.js";
import { AppError } from "../../middleware/error-handler.js";
import { computeCartHash } from "./confirmation.service.js";
import { orderEvents } from "./order-events.js";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function generateOrderNumber(): string {
  const num = crypto.randomInt(100000, 999999);
  return `TWG-${num}`;
}

export function mapOrderToDTO(
  order: OrderRow,
  restaurant: { id: string; name: string; cuisine: string },
  items: OrderItemRow[]
): OrderDTO {
  const stepIndex = ACTIVE_LIFECYCLE_STEPS.indexOf(
    order.status as (typeof ACTIVE_LIFECYCLE_STEPS)[number]
  );
  return {
    id: order.id,
    order_number: order.orderNumber,
    status: order.status,
    progress_step: stepIndex >= 0 ? stepIndex + 1 : 0,
    total_steps: ACTIVE_LIFECYCLE_STEPS.length,
    can_cancel: CANCELLABLE_STATUSES.includes(order.status),
    restaurant_id: restaurant.id,
    restaurant_name: restaurant.name,
    restaurant_cuisine: restaurant.cuisine,
    subtotal: order.subtotal,
    delivery_fee: order.deliveryFee,
    tax: order.tax,
    total: order.total,
    eta_minutes: order.etaMinutes,
    delivery_address: order.deliveryAddress,
    cancel_reason: order.cancelReason,
    high_value_confirmed: order.highValueConfirmed,
    items: items.map((i) => ({
      dish_id: i.dishId,
      name: i.dishNameSnapshot,
      veg_type: i.vegTypeSnapshot,
      allergens: i.allergensSnapshot,
      spice_level: i.spiceLevelSnapshot,
      unit_price: i.unitPrice,
      quantity: i.quantity,
      line_total: i.lineTotal,
    })),
    placed_at: order.createdAt.toISOString(),
    status_updated_at: order.statusUpdatedAt.toISOString(),
    next_transition_at: order.nextTransitionAt ? order.nextTransitionAt.toISOString() : null,
  };
}

/**
 * Places an order atomically inside a PostgreSQL transaction.
 * Strictly requires a valid, unexpired, unused confirmation_id owned by the user
 * whose cart_hash matches the live cart. Re-verifies closed-restaurant, diet,
 * allergen, and >₹2,000 re-confirmation gates to prevent TOCTOU bypasses.
 */
export async function placeOrderWithConfirmation(
  user: UserRow,
  confirmationId: string,
  highValueConfirmed = false
): Promise<OrderDTO> {
  if (!UUID_REGEX.test(confirmationId)) {
    throw new AppError(
      400,
      "INVALID_CONFIRMATION",
      "A valid confirmation_id UUID from preview_order is required before placing an order."
    );
  }

  const placedOrderDTO = await db.transaction(async (tx) => {
    // 1. Row-lock the confirmation scoped strictly to this user
    const [conf] = await tx
      .select()
      .from(orderConfirmations)
      .where(
        and(
          eq(orderConfirmations.id, confirmationId),
          eq(orderConfirmations.userId, user.id)
        )
      )
      .for("update");

    if (!conf) {
      throw new AppError(
        400,
        "INVALID_CONFIRMATION",
        "confirmation_id was not found for your account. Call preview_order first."
      );
    }

    if (conf.usedAt !== null) {
      throw new AppError(
        409,
        "CONFIRMATION_USED",
        "This confirmation_id has already been used. Call preview_order for a new order."
      );
    }

    if (conf.expiresAt.getTime() <= Date.now()) {
      throw new AppError(
        410,
        "CONFIRMATION_EXPIRED",
        "This confirmation_id has expired. Call preview_order again to refresh your summary."
      );
    }

    // 2. Verify live cart still matches the previewed cart_hash
    const [cart] = await tx
      .select()
      .from(carts)
      .where(eq(carts.userId, user.id))
      .limit(1);

    if (!cart || !cart.restaurantId) {
      throw new AppError(
        409,
        "CART_MODIFIED",
        "Your cart is empty or modified since preview_order. Call preview_order again."
      );
    }

    const liveRows = await tx
      .select({ quantity: cartItems.quantity, dish: dishes })
      .from(cartItems)
      .innerJoin(dishes, eq(cartItems.dishId, dishes.id))
      .where(eq(cartItems.cartId, cart.id));

    if (liveRows.length === 0) {
      throw new AppError(409, "CART_MODIFIED", "Your cart is empty. Call preview_order again.");
    }

    const [restaurant] = await tx
      .select()
      .from(restaurants)
      .where(eq(restaurants.id, cart.restaurantId))
      .limit(1);

    if (!restaurant || !restaurant.isOpen) {
      throw new AppError(
        409,
        "RESTAURANT_CLOSED",
        `${restaurant?.name ?? cart.restaurantId} is currently closed and cannot take orders.`
      );
    }

    // Re-verify M5 guardrails inside transaction (TOCTOU defense)
    for (const { dish } of liveRows) {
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
        throw new AppError(
          422,
          safety.allergen_conflicts.length > 0 ? "ALLERGEN_CONFLICT" : "DIET_VIOLATION",
          safety.reasons.join(" ")
        );
      }
    }

    const distanceKm = haversineDistanceKm(user.lat, user.lng, restaurant.lat, restaurant.lng);
    const liveItems = liveRows.map(({ quantity, dish }) => ({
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
    const subtotal = liveItems.reduce((sum, i) => sum + i.line_total, 0);
    const bill = calculateBill(subtotal, distanceKm, env.HIGH_VALUE_THRESHOLD_INR);
    const etaMinutes = calculateEtaMinutes(
      Math.max(...liveItems.map((i) => i.prep_minutes)),
      distanceKm
    );

    const liveHash = computeCartHash({
      restaurant: {
        id: restaurant.id,
        name: restaurant.name,
        city: restaurant.city,
        cuisine: restaurant.cuisine,
        is_open: restaurant.isOpen,
        rating: restaurant.rating,
        distance_km: distanceKm,
      },
      items: liveItems,
      item_count: liveItems.reduce((s, i) => s + i.quantity, 0),
      subtotal: bill.subtotal,
      delivery_fee: bill.delivery_fee,
      tax: bill.tax,
      total: bill.total,
      eta_minutes: etaMinutes,
      budget_exceeded: false,
      requires_high_value_confirm: bill.requires_high_value_confirm,
      warnings: [],
    });

    if (liveHash !== conf.cartHash) {
      throw new AppError(
        409,
        "CART_MODIFIED",
        "Your cart changed after preview_order. Call preview_order again to get a fresh confirmation_id."
      );
    }

    // 3. Enforce >₹2,000 explicit re-confirmation gate in code
    if (bill.requires_high_value_confirm && !highValueConfirmed) {
      throw new AppError(
        409,
        "HIGH_VALUE_RECONFIRM_REQUIRED",
        `Order total ₹${bill.total} exceeds ₹${env.HIGH_VALUE_THRESHOLD_INR}. Ask the user to confirm this high-value order again, then call place_order with high_value_confirmed=true.`,
        { total: bill.total, threshold: env.HIGH_VALUE_THRESHOLD_INR, confirmation_id: conf.id }
      );
    }

    // 4. Mark confirmation as consumed atomically
    await tx
      .update(orderConfirmations)
      .set({ usedAt: new Date() })
      .where(eq(orderConfirmations.id, conf.id));

    // 5. Create order + item snapshots with DB-backed simulator transition clock
    const nextTransitionAt = new Date(Date.now() + env.ORDER_SIM_STEP_SECONDS * 1000);
    const [order] = await tx
      .insert(orders)
      .values({
        orderNumber: generateOrderNumber(),
        userId: user.id,
        restaurantId: restaurant.id,
        confirmationId: conf.id,
        status: "PLACED",
        subtotal: bill.subtotal,
        deliveryFee: bill.delivery_fee,
        tax: bill.tax,
        total: bill.total,
        etaMinutes,
        deliveryAddress: user.address || `${user.city}`,
        highValueConfirmed: bill.requires_high_value_confirm ? true : highValueConfirmed,
        nextTransitionAt,
        statusUpdatedAt: new Date(),
      })
      .returning();

    const insertedItems = await tx
      .insert(orderItems)
      .values(
        liveItems.map((i) => ({
          orderId: order.id,
          dishId: i.dish_id,
          dishNameSnapshot: i.name,
          vegTypeSnapshot: i.veg_type,
          allergensSnapshot: i.allergens,
          spiceLevelSnapshot: i.spice_level,
          unitPrice: i.unit_price,
          quantity: i.quantity,
          lineTotal: i.line_total,
        }))
      )
      .returning();

    // 6. Clear cart after successful order placement
    await tx.delete(cartItems).where(eq(cartItems.cartId, cart.id));
    await tx
      .update(carts)
      .set({ restaurantId: null, updatedAt: new Date() })
      .where(eq(carts.id, cart.id));

    return mapOrderToDTO(order, restaurant, insertedItems);
  });

  orderEvents.emitOrderUpdated(user.id, placedOrderDTO);
  return placedOrderDTO;
}

export async function listOrdersForUser(
  userId: string,
  filter: "active" | "all" = "all"
): Promise<OrderDTO[]> {
  const activeStatuses: OrderStatus[] = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY"];
  const rows = await db
    .select({ order: orders, restaurant: restaurants })
    .from(orders)
    .innerJoin(restaurants, eq(orders.restaurantId, restaurants.id))
    .where(
      filter === "active"
        ? and(eq(orders.userId, userId), inArray(orders.status, activeStatuses))
        : eq(orders.userId, userId)
    )
    .orderBy(desc(orders.createdAt))
    .limit(50);

  if (rows.length === 0) return [];

  const orderIds = rows.map((r) => r.order.id);
  const allItems = await db
    .select()
    .from(orderItems)
    .where(inArray(orderItems.orderId, orderIds));

  const itemsByOrder = new Map<string, OrderItemRow[]>();
  for (const item of allItems) {
    const list = itemsByOrder.get(item.orderId) ?? [];
    list.push(item);
    itemsByOrder.set(item.orderId, list);
  }

  return rows.map(({ order, restaurant }) =>
    mapOrderToDTO(order, restaurant, itemsByOrder.get(order.id) ?? [])
  );
}

export async function getOrderForUser(
  userId: string,
  idOrNumber?: string
): Promise<OrderDTO> {
  let row: { order: OrderRow; restaurant: typeof restaurants.$inferSelect } | undefined;

  if (!idOrNumber || idOrNumber.trim().length === 0) {
    const [latest] = await db
      .select({ order: orders, restaurant: restaurants })
      .from(orders)
      .innerJoin(restaurants, eq(orders.restaurantId, restaurants.id))
      .where(eq(orders.userId, userId))
      .orderBy(desc(orders.createdAt))
      .limit(1);
    row = latest;
  } else {
    const key = idOrNumber.trim();
    const lookupCond = UUID_REGEX.test(key)
      ? or(eq(orders.id, key), eq(orders.orderNumber, key.toUpperCase()))
      : eq(orders.orderNumber, key.toUpperCase());

    const [found] = await db
      .select({ order: orders, restaurant: restaurants })
      .from(orders)
      .innerJoin(restaurants, eq(orders.restaurantId, restaurants.id))
      .where(and(eq(orders.userId, userId), lookupCond))
      .limit(1);
    row = found;
  }

  if (!row) {
    throw new AppError(404, "NOT_FOUND", "Order not found for your account.");
  }

  const items = await db
    .select()
    .from(orderItems)
    .where(eq(orderItems.orderId, row.order.id));

  return mapOrderToDTO(row.order, row.restaurant, items);
}

export async function cancelOrderForUser(
  userId: string,
  idOrNumber: string,
  reason?: string
): Promise<OrderDTO> {
  const existing = await getOrderForUser(userId, idOrNumber);
  if (!CANCELLABLE_STATUSES.includes(existing.status)) {
    throw new AppError(
      409,
      "ORDER_NOT_CANCELLABLE",
      `Order ${existing.order_number} cannot be cancelled in status '${existing.status}'. Only PLACED, ACCEPTED, or PREPARING orders can be cancelled.`
    );
  }

  const [updated] = await db
    .update(orders)
    .set({
      status: "CANCELLED",
      cancelReason: reason?.trim() || "Cancelled by user",
      nextTransitionAt: null,
      statusUpdatedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(orders.id, existing.id),
        eq(orders.userId, userId),
        inArray(orders.status, [...CANCELLABLE_STATUSES])
      )
    )
    .returning();

  if (!updated) {
    throw new AppError(
      409,
      "ORDER_NOT_CANCELLABLE",
      "Order state changed concurrently and can no longer be cancelled."
    );
  }

  const dto = await getOrderForUser(userId, updated.id);
  orderEvents.emitOrderUpdated(userId, dto);
  return dto;
}
