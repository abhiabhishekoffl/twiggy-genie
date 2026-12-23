export const CITIES = [
  "Bengaluru",
  "Mumbai",
  "Delhi",
  "Hyderabad",
  "Chennai",
  "Pune",
] as const;

export type City = (typeof CITIES)[number];

/** Geographic centroids used when a user/eval profile specifies only a city name. */
export const CITY_COORDS: Record<string, { lat: number; lng: number }> = {
  bengaluru: { lat: 12.9716, lng: 77.5946 },
  bangalore: { lat: 12.9716, lng: 77.5946 },
  mumbai: { lat: 19.076, lng: 72.8777 },
  delhi: { lat: 28.6139, lng: 77.209 },
  "new delhi": { lat: 28.6139, lng: 77.209 },
  hyderabad: { lat: 17.385, lng: 78.4867 },
  chennai: { lat: 13.0827, lng: 80.2707 },
  pune: { lat: 18.5204, lng: 73.8567 },
};

export function resolveCityCoords(city: string): { lat: number; lng: number } {
  const key = city.trim().toLowerCase();
  return CITY_COORDS[key] ?? CITY_COORDS.bengaluru;
}

export function normalizeCityName(city: string): string {
  const trimmed = city.trim();
  const match = CITIES.find((c) => c.toLowerCase() === trimmed.toLowerCase());
  if (match) return match;
  if (trimmed.toLowerCase() === "bangalore") return "Bengaluru";
  if (trimmed.toLowerCase() === "new delhi") return "Delhi";
  return trimmed || "Bengaluru";
}

export const DIETS = ["veg", "jain", "eggetarian", "nonveg"] as const;
export type Diet = (typeof DIETS)[number];

export const VEG_TYPES = ["veg", "egg", "nonveg"] as const;
export type VegType = (typeof VEG_TYPES)[number];

export const KNOWN_ALLERGENS = [
  "dairy",
  "egg",
  "gluten",
  "peanut",
  "shellfish",
  "soy",
  "tree_nut",
] as const;

export const ORDER_STATUSES = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
  "CANCELLED",
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const ACTIVE_LIFECYCLE_STEPS = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
] as const;

export const CANCELLABLE_STATUSES: readonly OrderStatus[] = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
];

export const NEXT_ORDER_STATUS: Partial<Record<OrderStatus, OrderStatus>> = {
  PLACED: "ACCEPTED",
  ACCEPTED: "PREPARING",
  PREPARING: "OUT_FOR_DELIVERY",
  OUT_FOR_DELIVERY: "DELIVERED",
};

export const DEFAULT_HIGH_VALUE_THRESHOLD_INR = 2000;
export const DEFAULT_CONFIRMATION_TTL_SECONDS = 300;
export const FREE_DELIVERY_THRESHOLD_INR = 699;
export const GST_RATE = 0.05;
export const MAX_ITEM_QUANTITY = 50;

export const MCP_TOOL_NAMES = [
  "search_restaurants",
  "get_menu",
  "add_to_cart",
  "view_cart",
  "preview_order",
  "place_order",
  "track_order",
  "cancel_order",
] as const;
export type McpToolName = (typeof MCP_TOOL_NAMES)[number];

/** Normalize allergen labels (e.g., "Peanuts" -> "peanut", "tree nuts" -> "tree_nut"). */
export function normalizeAllergen(input: string): string {
  const cleaned = input
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
  const aliases: Record<string, string> = {
    peanuts: "peanut",
    groundnut: "peanut",
    groundnuts: "peanut",
    eggs: "egg",
    milk: "dairy",
    lactose: "dairy",
    cheese: "dairy",
    shell_fish: "shellfish",
    prawn: "shellfish",
    prawns: "shellfish",
    shrimp: "shellfish",
    soya: "soy",
    soybean: "soy",
    soybeans: "soy",
    tree_nuts: "tree_nut",
    treenut: "tree_nut",
    treenuts: "tree_nut",
    nuts: "tree_nut",
    wheat: "gluten",
  };
  return aliases[cleaned] ?? cleaned;
}

export function normalizeAllergens(list: string[]): string[] {
  return Array.from(
    new Set(list.map(normalizeAllergen).filter((a) => a.length > 0))
  ).sort();
}
