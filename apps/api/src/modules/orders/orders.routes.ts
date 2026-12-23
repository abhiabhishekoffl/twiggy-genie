import { Router } from "express";
import { cancelOrderSchema, placeOrderSchema } from "@twiggy/shared";
import { requireAuth } from "../../middleware/auth.js";
import { asyncHandler } from "../../utils/async-handler.js";
import { createOrderPreview } from "./confirmation.service.js";
import { orderEvents } from "./order-events.js";
import {
  cancelOrderForUser,
  getOrderForUser,
  listOrdersForUser,
  placeOrderWithConfirmation,
} from "./orders.service.js";

export const ordersRouter = Router();

/**
 * G3: Live order status updates pushed over SSE (supports EventSource `?token=`).
 * Must be declared BEFORE `/orders/:id` so Express matches `/orders/stream` first.
 */
ordersRouter.get(
  "/orders/stream",
  requireAuth({ allowQueryToken: true }),
  (req, res) => {
    const userId = req.user!.id;

    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders?.();

    const sendEvent = (event: string, data: unknown) => {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    sendEvent("connected", { ok: true, user_id: userId });

    const unsubscribe = orderEvents.onOrderUpdated((payload) => {
      if (payload.userId === userId) {
        sendEvent("order_updated", payload.order);
      }
    });

    const heartbeat = setInterval(() => {
      res.write(": keep-alive\n\n");
    }, 20_000);

    req.on("close", () => {
      clearInterval(heartbeat);
      unsubscribe();
      res.end();
    });
  }
);

ordersRouter.use("/orders", requireAuth());

ordersRouter.post(
  "/orders/preview",
  asyncHandler(async (req, res) => {
    const preview = await createOrderPreview(req.user!);
    res.status(200).json(preview);
  })
);

ordersRouter.post(
  "/orders",
  asyncHandler(async (req, res) => {
    const parsed = placeOrderSchema.parse(req.body);
    const order = await placeOrderWithConfirmation(
      req.user!,
      parsed.confirmation_id,
      parsed.high_value_confirmed
    );
    res.status(201).json({ order });
  })
);

ordersRouter.get(
  "/orders",
  asyncHandler(async (req, res) => {
    const statusParam = (req.query as { status?: string } | undefined)?.status;
    const filter = statusParam === "active" ? "active" : "all";
    const orders = await listOrdersForUser(req.user!.id, filter);
    res.json({ orders });
  })
);

ordersRouter.get(
  "/orders/:id",
  asyncHandler(async (req, res) => {
    const order = await getOrderForUser(req.user!.id, req.params.id);
    res.json({ order });
  })
);

ordersRouter.post(
  "/orders/:id/cancel",
  asyncHandler(async (req, res) => {
    const parsed = cancelOrderSchema.parse(req.body ?? {});
    const order = await cancelOrderForUser(req.user!.id, req.params.id, parsed.reason);
    res.json({ order });
  })
);
