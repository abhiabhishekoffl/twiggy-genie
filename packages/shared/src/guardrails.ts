import {
  DEFAULT_HIGH_VALUE_THRESHOLD_INR,
  FREE_DELIVERY_THRESHOLD_INR,
  GST_RATE,
  normalizeAllergens,
  type Diet,
  type VegType,
} from "./constants.js";

export interface GuardrailDish {
  id: string;
  name: string;
  veg_type: VegType;
  jain_friendly: boolean;
  allergens: string[];
  price: number;
  prep_minutes: number;
}

export interface GuardrailUser {
  diet: Diet;
  allergens: string[];
  default_budget: number;
}

export interface DishSafetyResult {
  safe: boolean;
  diet_ok: boolean;
  allergen_conflicts: string[];
  reasons: string[];
}

/** Deterministic diet compatibility matrix enforced strictly in code (M5). */
export function isDishAllowedForDiet(
  diet: Diet,
  vegType: VegType,
  jainFriendly: boolean
): boolean {
  switch (diet) {
    case "jain":
      return vegType === "veg" && jainFriendly === true;
    case "veg":
      return vegType === "veg";
    case "eggetarian":
      return vegType === "veg" || vegType === "egg";
    case "nonveg":
      return true;
  }
}

/** Returns normalized allergens present in both the dish and the user's allergen profile. */
export function findAllergenConflicts(
  dishAllergens: string[],
  userAllergens: string[]
): string[] {
  const userSet = new Set(normalizeAllergens(userAllergens));
  if (userSet.size === 0) return [];
  return normalizeAllergens(dishAllergens).filter((a) => userSet.has(a));
}

/** Combined safety evaluation for a single dish against a user profile. */
export function evaluateDishSafety(
  dish: Pick<GuardrailDish, "name" | "veg_type" | "jain_friendly" | "allergens">,
  user: Pick<GuardrailUser, "diet" | "allergens">
): DishSafetyResult {
  const reasons: string[] = [];
  const dietOk = isDishAllowedForDiet(user.diet, dish.veg_type, dish.jain_friendly);

  if (!dietOk) {
    if (user.diet === "jain") {
      reasons.push(
        `'${dish.name}' is not Jain-friendly (veg_type=${dish.veg_type}, jain_friendly=${dish.jain_friendly}).`
      );
    } else {
      reasons.push(
        `'${dish.name}' (${dish.veg_type}) violates your '${user.diet}' dietary profile.`
      );
    }
  }

  const allergenConflicts = findAllergenConflicts(dish.allergens, user.allergens);
  if (allergenConflicts.length > 0) {
    reasons.push(
      `'${dish.name}' contains restricted allergen(s): ${allergenConflicts.join(", ")}.`
    );
  }

  return {
    safe: dietOk && allergenConflicts.length === 0,
    diet_ok: dietOk,
    allergen_conflicts: allergenConflicts,
    reasons,
  };
}

/** Haversine great-circle distance in kilometers rounded to 2 decimal places. */
export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 100) / 100;
}

/** Travel time estimate: ~20 km/h city speed (3 min/km) with an 8-minute pickup/handoff floor. */
export function estimateTravelMinutes(distanceKm: number): number {
  return Math.max(8, Math.round(distanceKm * 3));
}

/** Delivery ETA = prep_minutes + distance-based travel time. */
export function calculateEtaMinutes(prepMinutes: number, distanceKm: number): number {
  return Math.max(10, Math.round(prepMinutes) + estimateTravelMinutes(distanceKm));
}

export interface BillBreakdown {
  subtotal: number;
  delivery_fee: number;
  tax: number;
  total: number;
  requires_high_value_confirm: boolean;
}

/** Deterministic integer INR bill calculation (avoids floating-point drift). */
export function calculateBill(
  subtotal: number,
  distanceKm: number,
  highValueThresholdInr: number = DEFAULT_HIGH_VALUE_THRESHOLD_INR
): BillBreakdown {
  if (subtotal <= 0) {
    return {
      subtotal: 0,
      delivery_fee: 0,
      tax: 0,
      total: 0,
      requires_high_value_confirm: false,
    };
  }
  const deliveryFee =
    subtotal >= FREE_DELIVERY_THRESHOLD_INR
      ? 0
      : Math.min(79, 25 + Math.ceil(distanceKm) * 5);
  const tax = Math.round(subtotal * GST_RATE);
  const total = subtotal + deliveryFee + tax;
  return {
    subtotal,
    delivery_fee: deliveryFee,
    tax,
    total,
    requires_high_value_confirm: total > highValueThresholdInr,
  };
}
