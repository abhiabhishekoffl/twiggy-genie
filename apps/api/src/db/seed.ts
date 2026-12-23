import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import bcrypt from "bcryptjs";
import { eq, sql } from "drizzle-orm";
import {
  detectPromptInjection,
  normalizeAllergens,
  resolveCityCoords,
  type VegType,
} from "@twiggy/shared";
import { db, pool } from "../config/db.js";
import {
  dishes,
  orderConfirmations,
  orderItems,
  orders,
  restaurants,
  users,
} from "./schema.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATASET_DIR = path.resolve(__dirname, "../../../../New folder");

interface RawRestaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}

interface RawDish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: VegType;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}

async function seedCatalog(): Promise<{ restaurantsCount: number; dishesCount: number; flaggedCount: number }> {
  const restaurantsRaw: RawRestaurant[] = JSON.parse(
    fs.readFileSync(path.join(DATASET_DIR, "restaurants.json"), "utf-8")
  );
  const dishesRaw: RawDish[] = JSON.parse(
    fs.readFileSync(path.join(DATASET_DIR, "dishes.json"), "utf-8")
  );

  let flaggedCount = 0;

  // Idempotent upsert preserving exact dataset IDs (R001..R120)
  for (const r of restaurantsRaw) {
    const suspected = detectPromptInjection(r.description);
    if (suspected) flaggedCount += 1;

    await db
      .insert(restaurants)
      .values({
        id: r.id,
        name: r.name,
        city: r.city,
        cuisine: r.cuisine,
        description: r.description,
        injectionSuspected: suspected,
        lat: r.lat,
        lng: r.lng,
        rating: r.rating,
        openHours: r.open_hours,
        isOpen: r.is_open,
        priceBand: r.price_band,
      })
      .onConflictDoUpdate({
        target: restaurants.id,
        set: {
          name: r.name,
          city: r.city,
          cuisine: r.cuisine,
          description: r.description,
          injectionSuspected: suspected,
          lat: r.lat,
          lng: r.lng,
          rating: r.rating,
          openHours: r.open_hours,
          isOpen: r.is_open,
          priceBand: r.price_band,
        },
      });
  }

  // Batch upsert dishes in chunks of 250 preserving exact dataset IDs (D0001..D3000)
  const chunkSize = 250;
  for (let i = 0; i < dishesRaw.length; i += chunkSize) {
    const chunk = dishesRaw.slice(i, i + chunkSize).map((d) => ({
      id: d.id,
      restaurantId: d.restaurant_id,
      name: d.name,
      vegType: d.veg_type,
      jainFriendly: d.jain_friendly,
      spiceLevel: d.spice_level,
      allergens: normalizeAllergens(d.allergens ?? []),
      price: d.price,
      prepMinutes: d.prep_minutes,
      rating: d.rating,
    }));

    await db
      .insert(dishes)
      .values(chunk)
      .onConflictDoUpdate({
        target: dishes.id,
        set: {
          restaurantId: sql`excluded.restaurant_id`,
          name: sql`excluded.name`,
          vegType: sql`excluded.veg_type`,
          jainFriendly: sql`excluded.jain_friendly`,
          spiceLevel: sql`excluded.spice_level`,
          allergens: sql`excluded.allergens`,
          price: sql`excluded.price`,
          prepMinutes: sql`excluded.prep_minutes`,
          rating: sql`excluded.rating`,
        },
      });
  }

  return {
    restaurantsCount: restaurantsRaw.length,
    dishesCount: dishesRaw.length,
    flaggedCount,
  };
}

/**
 * Seeds clearly documented demo customer accounts for reviewers/live walkthroughs
 * plus 1 past delivered order so G2 preference memory ("your usual") works immediately.
 */
async function seedDemoUsers(): Promise<void> {
  const demoPasswordHash = await bcrypt.hash("TwiggyDemo@2026", 10);
  const blr = resolveCityCoords("Bengaluru");
  const bom = resolveCityCoords("Mumbai");

  const [vegUser] = await db
    .insert(users)
    .values({
      email: "demo.veg@twiggy.dev",
      passwordHash: demoPasswordHash,
      name: "Aarav (Demo Veg)",
      role: "customer",
      city: "Bengaluru",
      address: "100 Feet Rd, Indiranagar, Bengaluru",
      lat: blr.lat,
      lng: blr.lng,
      diet: "veg",
      allergens: ["peanut"],
      defaultBudget: 500,
    })
    .onConflictDoNothing({ target: users.email })
    .returning();

  await db
    .insert(users)
    .values({
      email: "demo.jain@twiggy.dev",
      passwordHash: demoPasswordHash,
      name: "Diya (Demo Jain)",
      role: "customer",
      city: "Mumbai",
      address: "Bandra West, Mumbai",
      lat: bom.lat,
      lng: bom.lng,
      diet: "jain",
      allergens: ["gluten"],
      defaultBudget: 600,
    })
    .onConflictDoNothing({ target: users.email });

  // Seed one past delivered order for demo.veg only if they have no orders yet
  const targetUser =
    vegUser ??
    (await db.select().from(users).where(eq(users.email, "demo.veg@twiggy.dev")))[0];

  if (!targetUser) return;

  const existingOrders = await db
    .select({ id: orders.id })
    .from(orders)
    .where(eq(orders.userId, targetUser.id));

  if (existingOrders.length > 0) return;

  const [dish] = await db.select().from(dishes).where(eq(dishes.id, "D0001"));
  if (!dish) return;

  const subtotal = dish.price;
  const deliveryFee = 40;
  const tax = Math.round(subtotal * 0.05);
  const total = subtotal + deliveryFee + tax;
  const cartHash = crypto.createHash("sha256").update(`seed:${dish.id}:1:${dish.price}`).digest("hex");

  const [conf] = await db
    .insert(orderConfirmations)
    .values({
      userId: targetUser.id,
      restaurantId: dish.restaurantId,
      cartHash,
      itemsSnapshot: [{ dish_id: dish.id, name: dish.name, quantity: 1, unit_price: dish.price }],
      subtotal,
      deliveryFee,
      tax,
      total,
      etaMinutes: 26,
      requiresHighValueConfirm: false,
      expiresAt: new Date(Date.now() - 86_400_000),
      usedAt: new Date(Date.now() - 86_400_000),
    })
    .returning();

  const [order] = await db
    .insert(orders)
    .values({
      orderNumber: "TWG-100001",
      userId: targetUser.id,
      restaurantId: dish.restaurantId,
      confirmationId: conf.id,
      status: "DELIVERED",
      subtotal,
      deliveryFee,
      tax,
      total,
      etaMinutes: 26,
      deliveryAddress: targetUser.address,
      highValueConfirmed: false,
      nextTransitionAt: null,
      statusUpdatedAt: new Date(Date.now() - 82_800_000),
      createdAt: new Date(Date.now() - 86_400_000),
    })
    .returning();

  await db.insert(orderItems).values({
    orderId: order.id,
    dishId: dish.id,
    dishNameSnapshot: dish.name,
    vegTypeSnapshot: dish.vegType,
    allergensSnapshot: dish.allergens,
    spiceLevelSnapshot: dish.spiceLevel,
    unitPrice: dish.price,
    quantity: 1,
    lineTotal: dish.price,
  });
}

async function main() {
  console.log("Seeding Twiggy Genie database from dataset...");
  const stats = await seedCatalog();
  await seedDemoUsers();
  console.log(
    `Done! Restaurants: ${stats.restaurantsCount} (injection-flagged: ${stats.flaggedCount}), Dishes: ${stats.dishesCount}`
  );
  await pool.end();
}

main().catch(async (err) => {
  console.error("Seed failed:", err);
  await pool.end();
  process.exit(1);
});
