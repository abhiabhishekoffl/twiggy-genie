import { z } from "zod";

/**
 * Zod input schemas for the 8 mandatory MCP tools.
 * Note: Raw object shapes are exported so `@modelcontextprotocol/sdk`
 * `server.registerTool` accepts them cleanly.
 */

export const searchRestaurantsInputShape = {
  city: z
    .string()
    .trim()
    .max(60)
    .optional()
    .describe("City to search in. Defaults to the user's profile city."),
  query: z
    .string()
    .trim()
    .max(120)
    .optional()
    .describe("Optional keyword matching restaurant name, cuisine, or dish name."),
  cuisine: z
    .string()
    .trim()
    .max(60)
    .optional()
    .describe("Cuisine filter (e.g., South Indian, North Indian, Biryani, Chinese, Healthy, Street Food, Desserts, Seafood)."),
  max_price: z
    .number()
    .int()
    .min(1)
    .max(10000)
    .optional()
    .describe("Maximum dish price in INR to match restaurants with affordable safe dishes."),
  max_eta_minutes: z
    .number()
    .int()
    .min(1)
    .max(180)
    .optional()
    .describe("Maximum delivery ETA in minutes (prep time + travel time)."),
  min_rating: z
    .number()
    .min(0)
    .max(5)
    .optional()
    .describe("Minimum restaurant rating (0 to 5)."),
  spice_min: z
    .number()
    .int()
    .min(0)
    .max(5)
    .optional()
    .describe("Minimum dish spice level (0 to 5). Use 3 or 4 for spicy food."),
  spice_max: z
    .number()
    .int()
    .min(0)
    .max(5)
    .optional()
    .describe("Maximum dish spice level (0 to 5)."),
  only_open: z
    .boolean()
    .optional()
    .default(true)
    .describe("When true (default), exclude closed restaurants."),
  limit: z
    .number()
    .int()
    .min(1)
    .max(20)
    .optional()
    .default(8)
    .describe("Maximum number of restaurants to return (1-20)."),
};

export const getMenuInputShape = {
  restaurant_id: z
    .string()
    .trim()
    .min(1)
    .max(20)
    .describe("Restaurant ID such as 'R001'."),
  query: z
    .string()
    .trim()
    .max(120)
    .optional()
    .describe("Optional dish name keyword filter."),
  max_price: z
    .number()
    .int()
    .min(1)
    .max(10000)
    .optional()
    .describe("Maximum dish price in INR."),
  spice_min: z
    .number()
    .int()
    .min(0)
    .max(5)
    .optional()
    .describe("Minimum spice level (0 to 5)."),
  spice_max: z
    .number()
    .int()
    .min(0)
    .max(5)
    .optional()
    .describe("Maximum spice level (0 to 5)."),
  include_unsafe: z
    .boolean()
    .optional()
    .default(false)
    .describe("When false (default), return only dishes safe for the user's diet and allergen profile."),
};

export const addToCartInputShape = {
  dish_id: z
    .string()
    .trim()
    .min(1)
    .max(20)
    .describe("Exact dish ID such as 'D0001'."),
  quantity: z
    .number()
    .int()
    .min(1)
    .max(50)
    .optional()
    .default(1)
    .describe("Quantity to add (1-50). Defaults to 1."),
  replace_cart: z
    .boolean()
    .optional()
    .default(false)
    .describe("Set true only when explicitly switching the cart to a different restaurant."),
};

export const viewCartInputShape = {};

export const previewOrderInputShape = {};

export const placeOrderInputShape = {
  confirmation_id: z
    .string()
    .trim()
    .min(1)
    .max(128)
    .describe("Required single-use confirmation_id returned by preview_order."),
  high_value_confirmed: z
    .boolean()
    .optional()
    .default(false)
    .describe("Must be true ONLY after the user explicitly re-confirms an order whose total exceeds ₹2,000."),
};

export const trackOrderInputShape = {
  order_id: z
    .string()
    .trim()
    .max(64)
    .optional()
    .describe("Order UUID or order number (e.g., 'TWG-104821'). Omit to track the latest active order."),
};

export const cancelOrderInputShape = {
  order_id: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .describe("Order UUID or order number (e.g., 'TWG-104821')."),
  reason: z
    .string()
    .trim()
    .max(240)
    .optional()
    .describe("Optional cancellation reason."),
};
