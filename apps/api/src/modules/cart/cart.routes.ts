import { Router } from "express";
import { addCartItemSchema, updateCartItemSchema } from "@twiggy/shared";
import { requireAuth } from "../../middleware/auth.js";
import { asyncHandler } from "../../utils/async-handler.js";
import {
  addDishToCart,
  clearCartForUser,
  getCartForUser,
  removeDishFromCart,
  updateCartDishQuantity,
} from "./cart.service.js";

export const cartRouter = Router();

cartRouter.use("/cart", requireAuth());

cartRouter.get(
  "/cart",
  asyncHandler(async (req, res) => {
    const cart = await getCartForUser(req.user!);
    res.json(cart);
  })
);

cartRouter.post(
  "/cart/items",
  asyncHandler(async (req, res) => {
    const parsed = addCartItemSchema.parse(req.body);
    const cart = await addDishToCart(
      req.user!,
      parsed.dish_id,
      parsed.quantity,
      parsed.replace_cart
    );
    res.status(200).json(cart);
  })
);

cartRouter.patch(
  "/cart/items/:dishId",
  asyncHandler(async (req, res) => {
    const parsed = updateCartItemSchema.parse(req.body);
    const cart = await updateCartDishQuantity(req.user!, req.params.dishId, parsed.quantity);
    res.json(cart);
  })
);

cartRouter.delete(
  "/cart/items/:dishId",
  asyncHandler(async (req, res) => {
    const cart = await removeDishFromCart(req.user!, req.params.dishId);
    res.json(cart);
  })
);

cartRouter.delete(
  "/cart",
  asyncHandler(async (req, res) => {
    const cart = await clearCartForUser(req.user!);
    res.json(cart);
  })
);
