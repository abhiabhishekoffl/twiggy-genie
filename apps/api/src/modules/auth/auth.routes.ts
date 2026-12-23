import { Router } from "express";
import { loginSchema, signupSchema, updateProfileSchema } from "@twiggy/shared";
import { env } from "../../config/env.js";
import { requireAuth, toUserProfileDTO } from "../../middleware/auth.js";
import { authLimiter } from "../../middleware/rate-limit.js";
import { asyncHandler } from "../../utils/async-handler.js";
import { getUserPreferenceMemory } from "../preferences/preferences.service.js";
import { loginCustomer, signupCustomer, updateUserProfile } from "./auth.service.js";

export const authRouter = Router();

authRouter.post(
  "/auth/signup",
  authLimiter,
  asyncHandler(async (req, res) => {
    const parsed = signupSchema.parse(req.body);
    const result = await signupCustomer(parsed);
    res.status(201).json(result);
  })
);

authRouter.post(
  "/auth/login",
  authLimiter,
  asyncHandler(async (req, res) => {
    const parsed = loginSchema.parse(req.body);
    const result = await loginCustomer(parsed.email, parsed.password);
    res.status(200).json(result);
  })
);

authRouter.get(
  "/profile",
  requireAuth(),
  asyncHandler(async (req, res) => {
    const user = req.user!;
    const preferences = await getUserPreferenceMemory(user.id);
    res.json({
      user: toUserProfileDTO(user),
      preferences,
    });
  })
);

authRouter.patch(
  "/profile",
  requireAuth(),
  asyncHandler(async (req, res) => {
    const parsed = updateProfileSchema.parse(req.body);
    const user = await updateUserProfile(req.user!.id, parsed);
    res.json({ user });
  })
);

authRouter.get(
  "/profile/mcp-config",
  requireAuth(),
  asyncHandler(async (req, res) => {
    const mcpUrl = `${env.BASE_URL.replace(/\/$/, "")}/mcp`;
    const token = req.bearerToken!;
    res.json({
      endpoint: mcpUrl,
      token,
      client_config: {
        mcpServers: {
          "twiggy-genie": {
            url: mcpUrl,
            headers: {
              Authorization: `Bearer ${token}`,
            },
          },
        },
      },
      inspector_command: `npx @modelcontextprotocol/inspector --transport http --server-url "${mcpUrl}"`,
    });
  })
);
