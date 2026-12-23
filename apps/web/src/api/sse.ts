import type { CartDTO, OrderDTO, ToolTraceDTO } from "@twiggy/shared";
import { getStoredToken, type OrderPreviewDTO } from "./client";

export interface GenieSseHandlers {
  onSession?: (sessionId: string) => void;
  onToken?: (delta: string) => void;
  onToolStart?: (data: { id: string; name: string; args: Record<string, unknown> }) => void;
  onToolResult?: (trace: ToolTraceDTO) => void;
  onCartUpdated?: (cart: CartDTO) => void;
  onPreviewReady?: (preview: OrderPreviewDTO) => void;
  onOrderPlaced?: (order: OrderDTO) => void;
  onDone?: (data: {
    message_id: string;
    session_id: string;
    usage: {
      prompt_tokens: number;
      completion_tokens: number;
      estimated_cost_usd: number;
      latency_ms: number;
      tool_call_count: number;
    };
  }) => void;
  onError?: (data: { code: string; message: string }) => void;
}

/**
 * Streams a Genie chat turn over SSE using fetch() so Authorization Bearer
 * headers work reliably without leaking tokens into query strings.
 */
export async function streamGenieChat(
  body: { session_id?: string; message: string; high_value_confirmed?: boolean },
  handlers: GenieSseHandlers,
  signal?: AbortSignal
): Promise<void> {
  const token = getStoredToken();
  const res = await fetch("/api/genie/chat", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
    signal,
  });

  if (!res.ok || !res.body) {
    let msg = `Chat request failed (${res.status})`;
    try {
      const errJson = (await res.json()) as { error?: { message?: string } };
      if (errJson.error?.message) msg = errJson.error.message;
    } catch {
      // keep default message
    }
    handlers.onError?.({ code: "HTTP_ERROR", message: msg });
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  const dispatch = (eventName: string, dataRaw: string) => {
    try {
      const parsed = JSON.parse(dataRaw);
      switch (eventName) {
        case "session":
          handlers.onSession?.(parsed.session_id);
          break;
        case "token":
          handlers.onToken?.(parsed.delta ?? "");
          break;
        case "tool_start":
          handlers.onToolStart?.(parsed);
          break;
        case "tool_result":
          handlers.onToolResult?.(parsed);
          break;
        case "cart_updated":
          handlers.onCartUpdated?.(parsed);
          break;
        case "preview_ready":
          handlers.onPreviewReady?.(parsed);
          break;
        case "order_placed":
          handlers.onOrderPlaced?.(parsed);
          break;
        case "done":
          handlers.onDone?.(parsed);
          break;
        case "error":
          handlers.onError?.(parsed);
          break;
      }
    } catch {
      // Ignore malformed chunks
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const blocks = buffer.split("\n\n");
    buffer = blocks.pop() ?? "";

    for (const block of blocks) {
      const lines = block.split("\n");
      let eventName = "message";
      const dataLines: string[] = [];
      for (const line of lines) {
        if (line.startsWith("event:")) {
          eventName = line.slice(6).trim();
        } else if (line.startsWith("data:")) {
          dataLines.push(line.slice(5).trim());
        }
      }
      if (dataLines.length > 0) {
        dispatch(eventName, dataLines.join("\n"));
      }
    }
  }
}

/**
 * G3: Subscribes to live order status transitions pushed by the server simulator.
 */
export function subscribeOrderEvents(onOrderUpdated: (order: OrderDTO) => void): () => void {
  const token = getStoredToken();
  if (!token) return () => undefined;

  const es = new EventSource(`/api/orders/stream?token=${encodeURIComponent(token)}`);
  es.addEventListener("order_updated", (ev) => {
    try {
      const order = JSON.parse((ev as MessageEvent<string>).data) as OrderDTO;
      onOrderUpdated(order);
    } catch {
      // Ignore malformed event
    }
  });

  return () => {
    es.close();
  };
}
