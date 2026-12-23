import type { CartDTO, OrderDTO, UserProfileDTO } from "@twiggy/shared";

export interface ApiErrorPayload {
  code: string;
  message: string;
  details?: Record<string, unknown>;
}

export class ApiError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: Record<string, unknown>;

  constructor(status: number, payload: ApiErrorPayload) {
    super(payload.message);
    this.status = status;
    this.code = payload.code;
    this.details = payload.details;
  }
}

export const TOKEN_STORAGE_KEY = "twiggy_genie_token";

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null): void {
  try {
    if (token) {
      localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors (e.g., restricted private mode)
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(options.headers);
  if (options.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const res = await fetch(path, { ...options, headers });
  const text = await res.text();
  let json: unknown = {};
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = {};
  }

  if (!res.ok) {
    const errObj =
      json && typeof json === "object" && "error" in json
        ? (json as { error: ApiErrorPayload }).error
        : { code: "HTTP_ERROR", message: `Request failed (${res.status})` };
    throw new ApiError(res.status, errObj);
  }

  return json as T;
}

export interface PreferenceMemoryDTO {
  total_orders: number;
  favorite_restaurants: Array<{
    restaurant_id: string;
    name: string;
    cuisine: string;
    order_count: number;
  }>;
  favorite_dishes: Array<{
    dish_id: string;
    name: string;
    restaurant_id: string;
    count: number;
    last_price: number;
  }>;
  avg_spice_level: number | null;
  usual_suggestion: string | null;
}

export interface OrderPreviewDTO {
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

export interface RestaurantDTO {
  id: string;
  name: string;
  city: string;
  cuisine: string;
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

export interface MenuDishDTO {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: "veg" | "egg" | "nonveg";
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  eta_minutes: number;
  rating: number;
  safe_for_user: boolean;
  blocked_reasons: string[];
}

export interface McpConfigDTO {
  endpoint: string;
  token: string;
  client_config: Record<string, unknown>;
  inspector_command: string;
}

export interface AuthResponseDTO {
  token: string;
  user: UserProfileDTO;
}

export type { CartDTO, OrderDTO, UserProfileDTO };
