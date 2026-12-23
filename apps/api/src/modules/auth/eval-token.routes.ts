import { Router } from "express";
import { evalTokenRequestSchema } from "@twiggy/shared";
import { env } from "../../config/env.js";
import { toUserProfileDTO } from "../../middleware/auth.js";
import { AppError } from "../../middleware/error-handler.js";
import { evalTokenLimiter } from "../../middleware/rate-limit.js";
import { asyncHandler } from "../../utils/async-handler.js";
import { createEvalUserAndToken } from "./auth.service.js";

export const evalTokenRouter = Router();

/**
 * Required automated evaluation contract:
 * POST /api/eval/token
 * Body: { diet, allergens, city, budget }
 * Returns: { token: "...", user: {...} }
 */
evalTokenRouter.post(
  "/eval/token",
  evalTokenLimiter,
  asyncHandler(async (req, res) => {
    if (!env.EVAL_TOKEN_ENABLED) {
      throw new AppError(403, "FORBIDDEN", "Eval token endpoint is disabled.");
    }
    const parsed = evalTokenRequestSchema.parse(req.body ?? {});
    const { token, user } = await createEvalUserAndToken(parsed);
    res.status(201).json({
      token,
      user: toUserProfileDTO(user),
    });
  })
);
