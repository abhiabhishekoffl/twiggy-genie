import { Router } from "express";
import { menuQuerySchema, restaurantSearchQuerySchema } from "@twiggy/shared";
import { optionalAuth } from "../../middleware/auth.js";
import { asyncHandler } from "../../utils/async-handler.js";
import {
  getCatalogMeta,
  getRestaurantMenuForUser,
  searchRestaurantsForUser,
} from "./catalog.service.js";

export const catalogRouter = Router();

catalogRouter.get(
  "/restaurants/meta",
  asyncHandler(async (_req, res) => {
    const meta = await getCatalogMeta();
    res.json(meta);
  })
);

catalogRouter.get(
  "/restaurants",
  optionalAuth,
  asyncHandler(async (req, res) => {
    const q = restaurantSearchQuerySchema.parse(req.query);
    const result = await searchRestaurantsForUser(
      {
        city: q.city,
        query: q.query,
        cuisine: q.cuisine,
        is_open: q.is_open,
        min_rating: q.min_rating,
        max_price_band: q.max_price_band,
        max_price: q.max_price,
        max_eta_minutes: q.max_eta_minutes,
        diet: q.diet,
        exclude_allergens: q.exclude_allergens
          ? q.exclude_allergens.split(",").map((s) => s.trim())
          : undefined,
        spice_min: q.spice_min,
        spice_max: q.spice_max,
        sort: q.sort,
        limit: q.limit,
      },
      req.user
    );
    res.json(result);
  })
);

catalogRouter.get(
  "/restaurants/:id/menu",
  optionalAuth,
  asyncHandler(async (req, res) => {
    const q = menuQuerySchema.parse(req.query);
    const result = await getRestaurantMenuForUser(
      String(req.params.id),
      {
        query: q.query,
        diet: q.diet,
        exclude_allergens: q.exclude_allergens
          ? q.exclude_allergens.split(",").map((s) => s.trim())
          : undefined,
        jain_only: q.jain_only,
        spice_min: q.spice_min,
        spice_max: q.spice_max,
        max_price: q.max_price,
        include_unsafe: !q.respect_profile,
      },
      req.user
    );
    res.json(result);
  })
);
