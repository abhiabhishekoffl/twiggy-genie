import { and, desc, eq, ne } from "drizzle-orm";
import { db } from "../../config/db.js";
import { orderItems, orders, restaurants } from "../../db/schema.js";

export interface PreferenceMemory {
  total_orders: number;
  favorite_restaurants: Array<{ restaurant_id: string; name: string; cuisine: string; order_count: number }>;
  favorite_dishes: Array<{ dish_id: string; name: string; restaurant_id: string; count: number; last_price: number }>;
  avg_spice_level: number | null;
  usual_suggestion: string | null;
}

/**
 * Computes G2 preference memory live from non-cancelled past orders.
 * Avoids stale duplicated cache columns while staying fast via (user_id, created_at) index.
 */
export async function getUserPreferenceMemory(userId: string): Promise<PreferenceMemory> {
  const userOrders = await db
    .select({
      orderId: orders.id,
      restaurantId: orders.restaurantId,
      restaurantName: restaurants.name,
      cuisine: restaurants.cuisine,
      createdAt: orders.createdAt,
    })
    .from(orders)
    .innerJoin(restaurants, eq(orders.restaurantId, restaurants.id))
    .where(and(eq(orders.userId, userId), ne(orders.status, "CANCELLED")))
    .orderBy(desc(orders.createdAt))
    .limit(50);

  if (userOrders.length === 0) {
    return {
      total_orders: 0,
      favorite_restaurants: [],
      favorite_dishes: [],
      avg_spice_level: null,
      usual_suggestion: null,
    };
  }

  const restMap = new Map<string, { restaurant_id: string; name: string; cuisine: string; order_count: number }>();
  for (const o of userOrders) {
    const existing = restMap.get(o.restaurantId);
    if (existing) {
      existing.order_count += 1;
    } else {
      restMap.set(o.restaurantId, {
        restaurant_id: o.restaurantId,
        name: o.restaurantName,
        cuisine: o.cuisine,
        order_count: 1,
      });
    }
  }

  const orderIds = userOrders.map((o) => o.orderId);
  const dishRows = await db
    .select({
      orderId: orderItems.orderId,
      dishId: orderItems.dishId,
      name: orderItems.dishNameSnapshot,
      spice: orderItems.spiceLevelSnapshot,
      qty: orderItems.quantity,
      unitPrice: orderItems.unitPrice,
    })
    .from(orderItems)
    .where(and(...(orderIds.length === 1 ? [eq(orderItems.orderId, orderIds[0])] : [])));

  // Filter cleanly in memory when multiple orderIds exist (keeps SQL simple and portable).
  const orderIdToRest = new Map(userOrders.map((o) => [o.orderId, o.restaurantId]));
  const scopedItems =
    orderIds.length === 1 ? dishRows : dishRows.filter((d) => orderIdToRest.has(d.orderId));

  const dishMap = new Map<
    string,
    { dish_id: string; name: string; restaurant_id: string; count: number; last_price: number }
  >();
  let spiceWeightedSum = 0;
  let spiceWeight = 0;

  for (const item of scopedItems) {
    const restId = orderIdToRest.get(item.orderId) ?? "";
    const existing = dishMap.get(item.dishId);
    if (existing) {
      existing.count += item.qty;
    } else {
      dishMap.set(item.dishId, {
        dish_id: item.dishId,
        name: item.name,
        restaurant_id: restId,
        count: item.qty,
        last_price: item.unitPrice,
      });
    }
    spiceWeightedSum += item.spice * item.qty;
    spiceWeight += item.qty;
  }

  const favoriteRestaurants = Array.from(restMap.values())
    .sort((a, b) => b.order_count - a.order_count)
    .slice(0, 3);
  const favoriteDishes = Array.from(dishMap.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  const usualSuggestion =
    favoriteDishes.length > 0 && favoriteRestaurants.length > 0
      ? `Your usual: ${favoriteDishes[0].name} from ${favoriteRestaurants[0].name}?`
      : null;

  return {
    total_orders: userOrders.length,
    favorite_restaurants: favoriteRestaurants,
    favorite_dishes: favoriteDishes,
    avg_spice_level: spiceWeight > 0 ? Math.round((spiceWeightedSum / spiceWeight) * 10) / 10 : null,
    usual_suggestion: usualSuggestion,
  };
}
