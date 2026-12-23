import { Router } from "express";
import { genieChatSchema } from "@twiggy/shared";
import { requireAuth } from "../../middleware/auth.js";
import { chatLimiter } from "../../middleware/rate-limit.js";
import { asyncHandler } from "../../utils/async-handler.js";
import {
  getSessionMessages,
  listUserSessions,
  runGenieChatTurn,
} from "./genie.service.js";

export const genieRouter = Router();

genieRouter.use("/genie", requireAuth());

genieRouter.get(
  "/genie/sessions",
  asyncHandler(async (req, res) => {
    const data = await listUserSessions(req.user!.id);
    res.json(data);
  })
);

genieRouter.get(
  "/genie/sessions/:id/messages",
  asyncHandler(async (req, res) => {
    const data = await getSessionMessages(req.user!.id, req.params.id);
    res.json(data);
  })
);

genieRouter.post(
  "/genie/chat",
  chatLimiter,
  asyncHandler(async (req, res) => {
    const parsed = genieChatSchema.parse(req.body);

    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders?.();

    const emitter = {
      send: (event: string, data: unknown) => {
        if (!res.writableEnded) {
          res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
        }
      },
    };

    try {
      await runGenieChatTurn({
        user: req.user!,
        bearerToken: req.bearerToken!,
        sessionId: parsed.session_id,
        message: parsed.message,
        highValueConfirmed: parsed.high_value_confirmed,
        emitter,
      });
    } finally {
      if (!res.writableEnded) {
        res.end();
      }
    }
  })
);
