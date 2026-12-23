import { z } from "zod";
import { DIETS, VEG_TYPES, ORDER_STATUSES } from "./constants.js";

export const dietSchema = z.enum(DIETS);
export const vegTypeSchema = z.enum(VEG_TYPES);
export const orderStatusSchema = z.enum(ORDER_STATUSES);

export const signupSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().max(120),
  password: z.string().min(6).max(128),
  city: z.string().trim().min(2).max(60).default("Bengaluru"),
  address: z.string().trim().max(240).default(""),
  diet: dietSchema.default("veg"),
  allergens: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
  default_budget: z.number().int().min(0).max(50000).default(500),
});

export const loginSchema = z.object({
  email: z.string().trim().email().max(120),
  password: z.string().min(1).max(128),
});

export const updateProfileSchema = z
  .object({
    name: z.string().trim().min(2).max(80).optional(),
    city: z.string().trim().min(2).max(60).optional(),
    address: z.string().trim().max(240).optional(),
    lat: z.number().min(-90).max(90).optional(),
    lng: z.number().min(-180).max(180).optional(),
    diet: dietSchema.optional(),
    allergens: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
    default_budget: z.number().int().min(0).max(50000).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "Provide at least one profile field to update.",
  });

/** Required contract: POST /api/eval/token */
export const evalTokenRequestSchema = z.object({
  diet: dietSchema.default("veg"),
  allergens: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
  city: z.string().trim().min(2).max(60).default("Bengaluru"),
  budget: z.number().finite().min(0).max(100000).optional().default(500),
});

const queryBooleanSchema = z
  .union([z.boolean(), z.enum(["true", "false", "1", "0"])])
  .transform((v) => v === true || v === "true" || v === "1");

export const restaurantSearchQuerySchema = z.object({
  city: z.string().trim().max(60).optional(),
  query: z.string().trim().max(120).optional(),
  cuisine: z.string().trim().max(60).optional(),
  is_open: queryBooleanSchema.optional(),
  min_rating: z.coerce.number().min(0).max(5).optional(),
  max_price_band: z.coerce.number().int().min(1).max(4).optional(),
  max_price: z.coerce.number().int().min(1).max(10000).optional(),
  max_eta_minutes: z.coerce.number().int().min(1).max(180).optional(),
  diet: dietSchema.optional(),
  exclude_allergens: z.string().trim().max(200).optional(),
  spice_min: z.coerce.number().int().min(0).max(5).optional(),
  spice_max: z.coerce.number().int().min(0).max(5).optional(),
  sort: z.enum(["rating", "eta", "price"]).optional().default("rating"),
  limit: z.coerce.number().int().min(1).max(120).optional().default(20),
});

export const menuQuerySchema = z.object({
  query: z.string().trim().max(120).optional(),
  diet: dietSchema.optional(),
  exclude_allergens: z.string().trim().max(200).optional(),
  jain_only: queryBooleanSchema.optional(),
  spice_min: z.coerce.number().int().min(0).max(5).optional(),
  spice_max: z.coerce.number().int().min(0).max(5).optional(),
  max_price: z.coerce.number().int().min(1).max(10000).optional(),
  respect_profile: z
    .union([z.boolean(), z.enum(["true", "false"])])
    .optional()
    .transform((v) => (v === undefined ? true : v === true || v === "true")),
});

export const addCartItemSchema = z.object({
  dish_id: z.string().trim().min(1).max(20),
  quantity: z.number().int().min(1).max(50).default(1),
  replace_cart: z.boolean().optional().default(false),
});

export const updateCartItemSchema = z.object({
  quantity: z.number().int().min(0).max(50),
});

export const placeOrderSchema = z.object({
  confirmation_id: z.string().uuid("confirmation_id must be a valid UUID from preview_order"),
  high_value_confirmed: z.boolean().optional().default(false),
});

export const cancelOrderSchema = z.object({
  reason: z.string().trim().max(240).optional(),
});

export const genieChatSchema = z.object({
  session_id: z.string().uuid().optional(),
  message: z.string().trim().min(1).max(2000),
  high_value_confirmed: z.boolean().optional().default(false),
});

export interface UserProfileDTO {
  id: string;
  email: string;
  name: string;
  role: "customer" | "eval";
  city: string;
  address: string;
  lat: number;
  lng: number;
  diet: z.infer<typeof dietSchema>;
  allergens: string[];
  default_budget: number;
}

export interface CartItemDTO {
  dish_id: string;
  name: string;
  veg_type: z.infer<typeof vegTypeSchema>;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  unit_price: number;
  quantity: number;
  line_total: number;
  prep_minutes: number;
}

export interface CartDTO {
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    is_open: boolean;
    rating: number;
    distance_km: number;
  } | null;
  items: CartItemDTO[];
  item_count: number;
  subtotal: number;
  delivery_fee: number;
  tax: number;
  total: number;
  eta_minutes: number;
  budget_exceeded: boolean;
  requires_high_value_confirm: boolean;
  warnings: string[];
}

export interface OrderItemDTO {
  dish_id: string;
  name: string;
  veg_type: z.infer<typeof vegTypeSchema>;
  allergens: string[];
  spice_level: number;
  unit_price: number;
  quantity: number;
  line_total: number;
}

export interface OrderDTO {
  id: string;
  order_number: string;
  status: z.infer<typeof orderStatusSchema>;
  progress_step: number;
  total_steps: number;
  can_cancel: boolean;
  restaurant_id: string;
  restaurant_name: string;
  restaurant_cuisine: string;
  subtotal: number;
  delivery_fee: number;
  tax: number;
  total: number;
  eta_minutes: number;
  delivery_address: string;
  cancel_reason: string | null;
  high_value_confirmed: boolean;
  items: OrderItemDTO[];
  placed_at: string;
  status_updated_at: string;
  next_transition_at: string | null;
}

export interface ToolTraceDTO {
  id: string;
  name: string;
  args: Record<string, unknown>;
  latency_ms: number;
  ok: boolean;
  guardrail_blocked: boolean;
  summary: string;
}
