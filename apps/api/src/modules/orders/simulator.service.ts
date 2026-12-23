import { and, eq, inArray, lte } from "drizzle-orm";
import { NEXT_ORDER_STATUS, type OrderStatus } from "@twiggy/shared";
import { db } from "../../config/db.js";
import { env } from "../../config/env.js";
import { logger } from "../../config/logger.js";
import { orderItems, orders, restaurants } from "../../db/schema.js";
import { orderEvents } from "./order-events.js";
import { mapOrderToDTO } from "./orders.service.js";

const SIMULATABLE_STATUSES: OrderStatus[] = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
];

let timer: NodeJS.Timeout | null = null;
let ticking = false;

/**
 * Advances every due active order by one lifecycle step using PostgreSQL
 * timestamps (survives container restarts cleanly).
 */
export async function runSimulatorTick(): Promise<number> {
  if (ticking) return 0;
  ticking = true;
  let advanced = 0;

  try {
    const dueRows = await db
      .select({ order: orders, restaurant: restaurants })
      .from(orders)
      .innerJoin(restaurants, eq(orders.restaurantId, restaurants.id))
      .where(
        and(
          inArray(orders.status, SIMULATABLE_STATUSES),
          lte(orders.nextTransitionAt, new Date())
        )
      )
      .limit(100);

    for (const { order, restaurant } of dueRows) {
      const nextStatus = NEXT_ORDER_STATUS[order.status];
      if (!nextStatus) continue;

      const nextTransitionAt =
        nextStatus === "DELIVERED"
          ? null
          : new Date(Date.now() + env.ORDER_SIM_STEP_SECONDS * 1000);
      const nextEta =
        nextStatus === "DELIVERED" ? 0 : Math.max(2, order.etaMinutes - 5);

      const [updated] = await db
        .update(orders)
        .set({
          status: nextStatus,
          etaMinutes: nextEta,
          nextTransitionAt,
          statusUpdatedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(and(eq(orders.id, order.id), eq(orders.status, order.status)))
        .returning();

      if (!updated) continue;

      const items = await db
        .select()
        .from(orderItems)
        .where(eq(orderItems.orderId, updated.id));

      orderEvents.emitOrderUpdated(
        updated.userId,
        mapOrderToDTO(updated, restaurant, items)
      );
      advanced += 1;
    }
  } catch (err) {
    logger.error({ err }, "Order simulator tick error");
  } finally {
    ticking = false;
  }

  return advanced;
}

export function startOrderSimulator(): void {
  if (timer) return;
  timer = setInterval(() => {
    void runSimulatorTick();
  }, 2000);
  timer.unref();
  logger.info(
    { stepSeconds: env.ORDER_SIM_STEP_SECONDS },
    "Order lifecycle simulator started"
  );
}

export function stopOrderSimulator(): void {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}
