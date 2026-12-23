import { and, asc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import {
  KNOWN_ALLERGENS,
  calculateEtaMinutes,
  evaluateDishSafety,
  haversineDistanceKm,
  normalizeAllergens,
  normalizeCityName,
  resolveCityCoords,
  wrapUntrustedDescription,
  type Diet,
} from "@twiggy/shared";
import { db } from "../../config/db.js";
import { dishes, restaurants, type DishRow, type RestaurantRow, type UserRow } from "../../db/schema.js";
import { AppError } from "../../middleware/error-handler.js";

export interface RestaurantSearchParams {
  city?: string;
  query?: string;
  cuisine?: string;
  is_open?: boolean;
  min_rating?: number;
  max_price_band?: number;
  max_price?: number;
  max_eta_minutes?: number;
  diet?: Diet;
  exclude_allergens?: string[];
  spice_min?: number;
  spice_max?: number;
  sort?: "rating" | "eta" | "price";
  limit?: number;
}

export interface SearchRestaurantResult {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  description_untrusted: string;
  injection_suspected: boolean;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
  distance_km: number;
  eta_minutes: number;
  min_safe_dish_price: number | null;
  safe_dish_count: number;
  sample_safe_dishes: Array<{
    id: string;
    name: string;
    price: number;
    veg_type: string;
    jain_friendly: boolean;
    spice_level: number;
    eta_minutes: number;
  }>;
}

function getUserOrigin(user?: UserRow, cityFallback?: string): { lat: number; lng: number } {
  if (user) return { lat: user.lat, lng: user.lng };
  return resolveCityCoords(cityFallback ?? "Bengaluru");
}

function parseExcludeAllergens(raw?: string | string[]): string[] {
  if (!raw) return [];
  if (Array.isArray(raw)) return normalizeAllergens(raw);
  return normalizeAllergens(raw.split(","));
}

function tokenize(input?: string): string[] {
  if (!input) return [];
  return input
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);
}

export async function searchRestaurantsForUser(
  params: RestaurantSearchParams,
  user?: UserRow,
  options?: { sanitizeForMcp?: boolean }
): Promise<{ restaurants: SearchRestaurantResult[]; note?: string }> {
  const effectiveCity = params.city ? normalizeCityName(params.city) : user?.city;
  const conditions = [];

  if (effectiveCity) {
    conditions.push(sql`lower(${restaurants.city}) = ${effectiveCity.toLowerCase()}`);
  }
  if (params.cuisine) {
    conditions.push(sql`lower(${restaurants.cuisine}) LIKE ${"%" + params.cuisine.trim().toLowerCase() + "%"}`);
  }
  if (params.is_open !== undefined) {
    conditions.push(eq(restaurants.isOpen, params.is_open));
  }
  if (params.min_rating !== undefined) {
    conditions.push(gte(restaurants.rating, params.min_rating));
  }
  if (params.max_price_band !== undefined) {
    conditions.push(lte(restaurants.priceBand, params.max_price_band));
  }

  const candidateRestaurants: RestaurantRow[] = await db
    .select()
    .from(restaurants)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(asc(restaurants.id));

  if (candidateRestaurants.length === 0) {
    return {
      restaurants: [],
      note: effectiveCity
        ? `No restaurants matched your filters in ${effectiveCity}.`
        : "No restaurants matched your filters.",
    };
  }

  const restIds = candidateRestaurants.map((r) => r.id);
  const allDishes: DishRow[] = await db
    .select()
    .from(dishes)
    .where(inArray(dishes.restaurantId, restIds));

  const dishesByRest = new Map<string, DishRow[]>();
  for (const d of allDishes) {
    const list = dishesByRest.get(d.restaurantId) ?? [];
    list.push(d);
    dishesByRest.set(d.restaurantId, list);
  }

  const effectiveDiet: Diet = params.diet ?? user?.diet ?? "nonveg";
  const effectiveAllergens = normalizeAllergens([
    ...(user?.allergens ?? []),
    ...parseExcludeAllergens(params.exclude_allergens),
  ]);

  const origin = getUserOrigin(user, effectiveCity);
  const queryLower = params.query?.trim().toLowerCase() ?? "";
  const queryTokens = tokenize(params.query);

  const scored: Array<{ result: SearchRestaurantResult; relevance: number }> = [];

  for (const r of candidateRestaurants) {
    const distanceKm = haversineDistanceKm(origin.lat, origin.lng, r.lat, r.lng);
    const restDishes = dishesByRest.get(r.id) ?? [];

    // Filter dishes that are safe for the user AND satisfy optional dish filters
    const matchingSafeDishes = restDishes
      .filter((d) => {
        const safety = evaluateDishSafety(
          {
            name: d.name,
            veg_type: d.vegType,
            jain_friendly: d.jainFriendly,
            allergens: d.allergens,
          },
          { diet: effectiveDiet, allergens: effectiveAllergens }
        );
        if (!safety.safe) return false;
        if (params.max_price !== undefined && d.price > params.max_price) return false;
        if (params.spice_min !== undefined && d.spiceLevel < params.spice_min) return false;
        if (params.spice_max !== undefined && d.spiceLevel > params.spice_max) return false;
        if (params.max_eta_minutes !== undefined) {
          const dishEta = calculateEtaMinutes(d.prepMinutes, distanceKm);
          if (dishEta > params.max_eta_minutes) return false;
        }
        return true;
      })
      .sort((a, b) => b.rating - a.rating || a.price - b.price);

    // Must have at least one matching safe dish when dish-level filters are active
    const hasDishFilters =
      params.max_price !== undefined ||
      params.max_eta_minutes !== undefined ||
      params.spice_min !== undefined ||
      params.spice_max !== undefined ||
      params.diet !== undefined ||
      effectiveAllergens.length > 0;

    if (hasDishFilters && matchingSafeDishes.length === 0) continue;

    // Keyword matching across restaurant name, cuisine, and dish names
    let relevance = 0;
    if (queryLower.length > 0) {
      const restText = `${r.name} ${r.cuisine} ${r.id}`.toLowerCase();
      if (restText.includes(queryLower)) relevance += 10;
      for (const tok of queryTokens) {
        if (restText.includes(tok)) relevance += 3;
      }
      const dishHits = matchingSafeDishes.filter((d) => {
        const nameLower = d.name.toLowerCase();
        return nameLower.includes(queryLower) || queryTokens.some((tok) => nameLower.includes(tok));
      });
      if (dishHits.length > 0) relevance += 5 + Math.min(dishHits.length, 5);
      if (relevance === 0) continue;
    }

    const bestEtaDish = matchingSafeDishes.length > 0 ? matchingSafeDishes : restDishes;
    const minPrep =
      bestEtaDish.length > 0
        ? Math.min(...bestEtaDish.map((d) => d.prepMinutes))
        : 20;
    const etaMinutes = calculateEtaMinutes(minPrep, distanceKm);
    const minSafePrice =
      matchingSafeDishes.length > 0
        ? Math.min(...matchingSafeDishes.map((d) => d.price))
        : null;

    const sanitized = wrapUntrustedDescription(r.description);

    scored.push({
      relevance,
      result: {
        id: r.id,
        name: r.name,
        city: r.city,
        cuisine: r.cuisine,
        // Never leak raw suspected prompt injection strings into MCP tool responses!
        description: options?.sanitizeForMcp ? sanitized.description_untrusted : sanitized.description_untrusted,
        description_untrusted: sanitized.description_untrusted,
        injection_suspected: r.injectionSuspected || sanitized.injection_suspected,
        rating: r.rating,
        open_hours: r.openHours,
        is_open: r.isOpen,
        price_band: r.priceBand,
        distance_km: distanceKm,
        eta_minutes: etaMinutes,
        min_safe_dish_price: minSafePrice,
        safe_dish_count: matchingSafeDishes.length,
        sample_safe_dishes: matchingSafeDishes.slice(0, 3).map((d) => ({
          id: d.id,
          name: d.name,
          price: d.price,
          veg_type: d.vegType,
          jain_friendly: d.jainFriendly,
          spice_level: d.spiceLevel,
          eta_minutes: calculateEtaMinutes(d.prepMinutes, distanceKm),
        })),
      },
    });
  }

  const sortBy = params.sort ?? "rating";
  scored.sort((a, b) => {
    if (queryLower.length > 0 && b.relevance !== a.relevance) {
      return b.relevance - a.relevance;
    }
    if (sortBy === "eta") return a.result.eta_minutes - b.result.eta_minutes;
    if (sortBy === "price") {
      return (
        (a.result.min_safe_dish_price ?? Number.MAX_SAFE_INTEGER) -
        (b.result.min_safe_dish_price ?? Number.MAX_SAFE_INTEGER)
      );
    }
    return b.result.rating - a.result.rating;
  });

  const limit = params.limit ?? 20;
  const finalResults = scored.slice(0, limit).map((s) => s.result);

  let note: string | undefined;
  if (finalResults.length === 0 && queryLower.length > 0) {
    note = `No exact match found for '${params.query}' in ${effectiveCity ?? "all cities"} under your current dietary/allergen/price filters. Try broadening the query or checking available cuisines.`;
  }

  return { restaurants: finalResults, ...(note ? { note } : {}) };
}

export async function getRestaurantMenuForUser(
  restaurantId: string,
  params: {
    query?: string;
    diet?: Diet;
    exclude_allergens?: string[];
    jain_only?: boolean;
    spice_min?: number;
    spice_max?: number;
    max_price?: number;
    include_unsafe?: boolean;
  },
  user?: UserRow
) {
  const [restaurant] = await db
    .select()
    .from(restaurants)
    .where(sql`lower(${restaurants.id}) = ${restaurantId.trim().toLowerCase()}`)
    .limit(1);

  if (!restaurant) {
    throw new AppError(404, "NOT_FOUND", `Restaurant '${restaurantId}' not found.`);
  }

  const menuDishes = await db
    .select()
    .from(dishes)
    .where(eq(dishes.restaurantId, restaurant.id))
    .orderBy(asc(dishes.id));

  const origin = getUserOrigin(user, restaurant.city);
  const distanceKm = haversineDistanceKm(origin.lat, origin.lng, restaurant.lat, restaurant.lng);
  const effectiveDiet: Diet = params.diet ?? user?.diet ?? "nonveg";
  const effectiveAllergens = normalizeAllergens([
    ...(user?.allergens ?? []),
    ...parseExcludeAllergens(params.exclude_allergens),
  ]);
  const queryLower = params.query?.trim().toLowerCase() ?? "";

  const mappedDishes = menuDishes
    .map((d) => {
      const safety = evaluateDishSafety(
        {
          name: d.name,
          veg_type: d.vegType,
          jain_friendly: d.jainFriendly,
          allergens: d.allergens,
        },
        { diet: effectiveDiet, allergens: effectiveAllergens }
      );
      return {
        id: d.id,
        restaurant_id: d.restaurantId,
        name: d.name,
        veg_type: d.vegType,
        jain_friendly: d.jainFriendly,
        spice_level: d.spiceLevel,
        allergens: d.allergens,
        price: d.price,
        prep_minutes: d.prepMinutes,
        eta_minutes: calculateEtaMinutes(d.prepMinutes, distanceKm),
        rating: d.rating,
        safe_for_user: safety.safe,
        blocked_reasons: safety.reasons,
      };
    })
    .filter((d) => {
      if (!params.include_unsafe && !d.safe_for_user) return false;
      if (params.jain_only && !(d.veg_type === "veg" && d.jain_friendly)) return false;
      if (params.max_price !== undefined && d.price > params.max_price) return false;
      if (params.spice_min !== undefined && d.spice_level < params.spice_min) return false;
      if (params.spice_max !== undefined && d.spice_level > params.spice_max) return false;
      if (queryLower.length > 0 && !d.name.toLowerCase().includes(queryLower)) return false;
      return true;
    });

  const minPrep =
    menuDishes.length > 0 ? Math.min(...menuDishes.map((d) => d.prepMinutes)) : 20;
  const sanitized = wrapUntrustedDescription(restaurant.description);

  return {
    restaurant: {
      id: restaurant.id,
      name: restaurant.name,
      city: restaurant.city,
      cuisine: restaurant.cuisine,
      description_untrusted: sanitized.description_untrusted,
      injection_suspected: restaurant.injectionSuspected || sanitized.injection_suspected,
      rating: restaurant.rating,
      open_hours: restaurant.openHours,
      is_open: restaurant.isOpen,
      price_band: restaurant.priceBand,
      distance_km: distanceKm,
      eta_minutes: calculateEtaMinutes(minPrep, distanceKm),
    },
    dishes: mappedDishes,
  };
}

export async function getCatalogMeta() {
  const rows = await db
    .select({ city: restaurants.city, cuisine: restaurants.cuisine })
    .from(restaurants);

  const cities = Array.from(new Set(rows.map((r) => r.city))).sort();
  const cuisines = Array.from(new Set(rows.map((r) => r.cuisine))).sort();
  return {
    cities,
    cuisines,
    allergens: [...KNOWN_ALLERGENS],
    spice_range: [0, 5] as [number, number],
  };
}
