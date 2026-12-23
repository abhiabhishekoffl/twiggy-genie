import { and, asc, desc, eq } from "drizzle-orm";
import type OpenAI from "openai";
import type { CartDTO, OrderDTO, ToolTraceDTO } from "@twiggy/shared";
import { db } from "../../config/db.js";
import { env } from "../../config/env.js";
import { logger } from "../../config/logger.js";
import { chatMessages, chatSessions, type UserRow } from "../../db/schema.js";
import { AppError } from "../../middleware/error-handler.js";
import { getCartForUser } from "../cart/cart.service.js";
import type { PreviewOrderResponse } from "../orders/confirmation.service.js";
import { getUserPreferenceMemory } from "../preferences/preferences.service.js";
import { estimateLlmCostUsd, getLlmClient } from "./llm.client.js";
import { connectUserMcpClient } from "./mcp.client.js";
import { buildGenieSystemPrompt, getTimeOfDayContext } from "./system-prompt.js";

const MAX_TOOL_ITERATIONS = 8;

export interface GenieStreamEmitter {
  send: (event: string, data: unknown) => void;
}

function summarizeToolResult(
  name: string,
  parsed: Record<string, unknown>,
  isError: boolean
): string {
  if (isError) {
    const errObj = parsed.error as { code?: string; message?: string } | undefined;
    return errObj?.message ?? `Blocked (${errObj?.code ?? "ERROR"})`;
  }
  switch (name) {
    case "search_restaurants": {
      const list = Array.isArray(parsed.restaurants) ? parsed.restaurants : [];
      return `Found ${list.length} open restaurant(s)`;
    }
    case "get_menu": {
      const dishes = Array.isArray(parsed.dishes) ? parsed.dishes : [];
      const rest = parsed.restaurant as { name?: string } | undefined;
      return `${rest?.name ?? "Restaurant"}: ${dishes.length} safe dish(es)`;
    }
    case "add_to_cart": {
      const cart = parsed.cart as CartDTO | undefined;
      return `Cart updated (${cart?.item_count ?? 0} item(s), ₹${cart?.total ?? 0})`;
    }
    case "view_cart": {
      const cart = parsed.cart as CartDTO | undefined;
      return cart && cart.item_count > 0
        ? `${cart.item_count} item(s) · ₹${cart.total}`
        : "Cart is empty";
    }
    case "preview_order": {
      return `Preview ready · ₹${parsed.total ?? 0} · ETA ${parsed.eta_minutes ?? "?"}m`;
    }
    case "place_order": {
      const order = parsed.order as OrderDTO | undefined;
      return `Placed ${order?.order_number ?? ""} · ${order?.status ?? "PLACED"}`;
    }
    case "track_order": {
      const order = parsed.order as OrderDTO | undefined;
      return `${order?.order_number ?? "Order"} · ${order?.status ?? ""}`;
    }
    case "cancel_order": {
      const order = parsed.order as OrderDTO | undefined;
      return `Cancelled ${order?.order_number ?? ""}`;
    }
    default:
      return "Done";
  }
}

function isGuardrailError(parsed: Record<string, unknown>): boolean {
  const errObj = parsed.error as { code?: string } | undefined;
  const code = errObj?.code ?? "";
  return [
    "ALLERGEN_CONFLICT",
    "DIET_VIOLATION",
    "RESTAURANT_CLOSED",
    "HIGH_VALUE_RECONFIRM_REQUIRED",
    "INVALID_CONFIRMATION",
    "CONFIRMATION_EXPIRED",
    "CONFIRMATION_USED",
    "CART_MODIFIED",
  ].includes(code);
}

export async function listUserSessions(userId: string) {
  const sessions = await db
    .select()
    .from(chatSessions)
    .where(eq(chatSessions.userId, userId))
    .orderBy(desc(chatSessions.updatedAt))
    .limit(20);

  const preferences = await getUserPreferenceMemory(userId);
  const timeContext = getTimeOfDayContext();
  const quickSuggestions = [
    ...(preferences.usual_suggestion ? [preferences.usual_suggestion] : []),
    ...timeContext.suggestions,
  ].slice(0, 4);

  return {
    sessions,
    time_context: timeContext,
    quick_suggestions: quickSuggestions,
    preferences,
  };
}

export async function getSessionMessages(userId: string, sessionId: string) {
  const [session] = await db
    .select()
    .from(chatSessions)
    .where(and(eq(chatSessions.id, sessionId), eq(chatSessions.userId, userId)))
    .limit(1);

  if (!session) {
    throw new AppError(404, "NOT_FOUND", "Chat session not found.");
  }

  const messages = await db
    .select()
    .from(chatMessages)
    .where(eq(chatMessages.sessionId, session.id))
    .orderBy(asc(chatMessages.createdAt));

  return { session, messages };
}

/**
 * Runs one multi-turn streaming Genie turn connected to the real `/mcp` endpoint
 * over Streamable HTTP using the authenticated user's Bearer token.
 */
export async function runGenieChatTurn(params: {
  user: UserRow;
  bearerToken: string;
  sessionId?: string;
  message: string;
  highValueConfirmed?: boolean;
  emitter: GenieStreamEmitter;
}): Promise<void> {
  const { user, bearerToken, message, emitter } = params;
  const startedAt = Date.now();

  // Resolve or create chat session scoped strictly to user
  let sessionId = params.sessionId;
  if (sessionId) {
    const [existing] = await db
      .select({ id: chatSessions.id })
      .from(chatSessions)
      .where(and(eq(chatSessions.id, sessionId), eq(chatSessions.userId, user.id)))
      .limit(1);
    if (!existing) {
      throw new AppError(404, "NOT_FOUND", "Chat session not found.");
    }
  } else {
    const title = message.length > 48 ? `${message.slice(0, 45)}...` : message;
    const [created] = await db
      .insert(chatSessions)
      .values({ userId: user.id, title })
      .returning();
    sessionId = created.id;
  }

  emitter.send("session", { session_id: sessionId });

  // Persist user message
  await db.insert(chatMessages).values({
    sessionId,
    role: "user",
    content: message,
  });

  // Load recent history + preference memory + current cart summary
  const [historyRows, preferences, currentCart] = await Promise.all([
    db
      .select()
      .from(chatMessages)
      .where(eq(chatMessages.sessionId, sessionId))
      .orderBy(asc(chatMessages.createdAt)),
    getUserPreferenceMemory(user.id),
    getCartForUser(user),
  ]);

  const systemPrompt = buildGenieSystemPrompt(user, preferences);
  const cartContextHint =
    currentCart.item_count > 0
      ? `\n\n[Live Cart State: ${currentCart.item_count} item(s) from ${currentCart.restaurant?.name} (${currentCart.restaurant?.id}), total ₹${currentCart.total}, ETA ${currentCart.eta_minutes}m. Items: ${currentCart.items
          .map((i) => `${i.quantity}x ${i.name} (${i.dish_id})`)
          .join(", ")}]`
      : "\n\n[Live Cart State: Empty]";

  const messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
    { role: "system", content: systemPrompt + cartContextHint },
    ...historyRows.slice(-14).map((m) => ({
      role: m.role as "user" | "assistant",
      content: m.content,
    })),
  ];

  // Connect to our real /mcp server using user's Bearer token
  let mcpSession: Awaited<ReturnType<typeof connectUserMcpClient>> | null = null;
  const toolTraces: ToolTraceDTO[] = [];
  let promptTokens = 0;
  let completionTokens = 0;
  let finalReply = "";

  try {
    mcpSession = await connectUserMcpClient(bearerToken);
    const llm = getLlmClient();

    for (let step = 0; step < MAX_TOOL_ITERATIONS; step++) {
      const response = await llm.chat.completions.create({
        model: env.LLM_MODEL,
        messages,
        tools: mcpSession.tools,
        tool_choice: "auto",
        temperature: 0.2,
      });

      promptTokens += response.usage?.prompt_tokens ?? 0;
      completionTokens += response.usage?.completion_tokens ?? 0;

      const choice = response.choices[0];
      const assistantMsg = choice?.message;
      if (!assistantMsg) break;

      const toolCalls = assistantMsg.tool_calls ?? [];

      if (toolCalls.length === 0) {
        finalReply = assistantMsg.content ?? "I'm ready to help you order — what are you craving today?";
        break;
      }

      messages.push({
        role: "assistant",
        content: assistantMsg.content ?? null,
        tool_calls: toolCalls,
      });

      for (const tc of toolCalls) {
        const fnName = tc.function.name;
        let args: Record<string, unknown> = {};
        try {
          args = JSON.parse(tc.function.arguments || "{}") as Record<string, unknown>;
        } catch {
          args = {};
        }

        // Prevent the LLM from self-approving >₹2,000 high-value orders in the same turn.
        // Allow high_value_confirmed=true only when explicitly supplied by the UI OR when
        // the prior assistant turn already warned about ₹2,000 AND the user explicitly replied yes/confirm.
        if (fnName === "place_order") {
          const priorAssistantText = historyRows
            .filter((m) => m.role === "assistant")
            .slice(-1)[0]?.content ?? "";
          const userExplicitlyReconfirmed =
            params.highValueConfirmed === true ||
            (/2,?000|high[-\s]?value/i.test(priorAssistantText) &&
              /\b(yes|confirm|proceed|place\s+it|ok|okay|haan|ha|kar\s+do)\b/i.test(message));
          args.high_value_confirmed = userExplicitlyReconfirmed;
        }

        emitter.send("tool_start", { id: tc.id, name: fnName, args });
        const toolStart = Date.now();
        const result = await mcpSession.callTool(fnName, args);
        const latencyMs = Date.now() - toolStart;
        const guardrailBlocked = result.isError && isGuardrailError(result.parsed);
        const summary = summarizeToolResult(fnName, result.parsed, result.isError);

        const trace: ToolTraceDTO = {
          id: tc.id,
          name: fnName,
          args,
          latency_ms: latencyMs,
          ok: !result.isError,
          guardrail_blocked: guardrailBlocked,
          summary,
        };
        toolTraces.push(trace);
        emitter.send("tool_result", trace);

        // Emit reactive UI state events synced with MCP tool outcomes
        if (!result.isError && fnName === "add_to_cart" && result.parsed.cart) {
          emitter.send("cart_updated", result.parsed.cart);
        }
        if (!result.isError && fnName === "preview_order") {
          emitter.send("preview_ready", result.parsed as unknown as PreviewOrderResponse);
        }
        if (!result.isError && fnName === "place_order" && result.parsed.order) {
          emitter.send("order_placed", result.parsed.order);
          emitter.send("cart_updated", await getCartForUser(user));
        }

        messages.push({
          role: "tool",
          tool_call_id: tc.id,
          content: result.rawText,
        });
      }
    }

    if (!finalReply) {
      finalReply =
        "I checked the options using your profile constraints. Could you tell me a dish or cuisine you'd like me to proceed with?";
    }

    // Stream final reply cleanly in readable chunks (G1 smooth token streaming)
    const chunks = finalReply.match(/.{1,14}|\n/gs) ?? [finalReply];
    for (const delta of chunks) {
      emitter.send("token", { delta });
    }

    const totalLatencyMs = Date.now() - startedAt;
    const costUsd = estimateLlmCostUsd(promptTokens, completionTokens);

    const [saved] = await db
      .insert(chatMessages)
      .values({
        sessionId,
        role: "assistant",
        content: finalReply,
        toolCalls: toolTraces,
        promptTokens,
        completionTokens,
        estimatedCostUsd: costUsd,
        latencyMs: totalLatencyMs,
      })
      .returning();

    await db
      .update(chatSessions)
      .set({ updatedAt: new Date() })
      .where(eq(chatSessions.id, sessionId));

    emitter.send("done", {
      message_id: saved.id,
      session_id: sessionId,
      usage: {
        prompt_tokens: promptTokens,
        completion_tokens: completionTokens,
        estimated_cost_usd: costUsd,
        latency_ms: totalLatencyMs,
        tool_call_count: toolTraces.length,
      },
    });
  } catch (err) {
    logger.error({ err, userId: user.id }, "Genie chat turn failed");
    const msg =
      err instanceof AppError
        ? err.message
        : err instanceof Error
          ? err.message
          : "Unable to complete Genie response right now.";
    emitter.send("error", {
      code: err instanceof AppError ? err.code : "GENIE_ERROR",
      message: msg,
    });
  } finally {
    if (mcpSession) {
      await mcpSession.close().catch(() => undefined);
    }
  }
}
