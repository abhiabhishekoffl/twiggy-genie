import { useEffect, useRef, useState, type FormEvent } from "react";
import ReactMarkdown from "react-markdown";
import {
  Ban,
  Loader2,
  MapPin,
  Plus,
  Send,
  ShoppingBag,
  Sparkles,
  Wallet,
} from "lucide-react";
import type { ToolTraceDTO } from "@twiggy/shared";
import { apiRequest, type OrderDTO, type OrderPreviewDTO } from "../api/client";
import { streamGenieChat } from "../api/sse";
import { CartPanel } from "../components/CartPanel";
import { OrderPreviewModal } from "../components/OrderPreviewModal";
import { OrderTrackerCard } from "../components/OrderTrackerCard";
import { ToolTraceCard } from "../components/ToolTraceCard";
import { VoiceButton } from "../components/VoiceButton";
import { useAuthStore } from "../store/useAuthStore";
import { useCartStore } from "../store/useCartStore";
import { useOrderStore } from "../store/useOrderStore";

interface ChatMessageVM {
  id: string;
  role: "user" | "assistant";
  content: string;
  toolTraces: ToolTraceDTO[];
  streaming?: boolean;
  metaText?: string;
}

export function GeniePage() {
  const { user, preferences } = useAuthStore();
  const { cart, preview, setCart, setPreview, openPreview } = useCartStore();
  const { orders, upsertOrder, cancelOrder } = useOrderStore();

  const [sessionId, setSessionId] = useState<string | undefined>();
  const [messages, setMessages] = useState<ChatMessageVM[]>([]);
  const [quickSuggestions, setQuickSuggestions] = useState<string[]>([]);
  const [timeLabel, setTimeLabel] = useState("Today");
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [activeToolName, setActiveToolName] = useState<string | null>(null);
  const [mobileTab, setMobileTab] = useState<"chat" | "cart">("chat");
  const [inlineOrderIds, setInlineOrderIds] = useState<string[]>([]);

  const endRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    apiRequest<{
      time_context: { label: string; suggestions: string[] };
      quick_suggestions: string[];
    }>("/api/genie/sessions")
      .then((data) => {
        setTimeLabel(data.time_context.label);
        setQuickSuggestions(data.quick_suggestions);
      })
      .catch(() => {
        setQuickSuggestions([
          "Order something spicy under ₹300 in 30 min",
          "Light Jain lunch options",
          "300 ke andar veg biryani dikhao",
        ]);
      });
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, activeToolName]);

  const startNewChat = () => {
    abortRef.current?.abort();
    setSessionId(undefined);
    setMessages([]);
    setInlineOrderIds([]);
    setActiveToolName(null);
    setSending(false);
  };

  async function sendMessage(text: string) {
    const trimmed = text.trim();
    if (!trimmed || sending) return;

    setInput("");
    setSending(true);
    setActiveToolName(null);

    const userMsgId = `u-${Date.now()}`;
    const assistantMsgId = `a-${Date.now()}`;

    setMessages((prev) => [
      ...prev,
      { id: userMsgId, role: "user", content: trimmed, toolTraces: [] },
      { id: assistantMsgId, role: "assistant", content: "", toolTraces: [], streaming: true },
    ]);

    const controller = new AbortController();
    abortRef.current = controller;

    await streamGenieChat(
      { session_id: sessionId, message: trimmed },
      {
        onSession: (id) => setSessionId(id),
        onToolStart: (data) => setActiveToolName(data.name),
        onToolResult: (trace) => {
          setActiveToolName(null);
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantMsgId ? { ...m, toolTraces: [...m.toolTraces, trace] } : m
            )
          );
        },
        onCartUpdated: (updatedCart) => setCart(updatedCart),
        onPreviewReady: (prev: OrderPreviewDTO) => setPreview(prev),
        onOrderPlaced: (order: OrderDTO) => {
          upsertOrder(order);
          setInlineOrderIds((ids) => (ids.includes(order.id) ? ids : [...ids, order.id]));
        },
        onToken: (delta) => {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantMsgId ? { ...m, content: m.content + delta } : m
            )
          );
        },
        onDone: (data) => {
          setActiveToolName(null);
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantMsgId
                ? {
                    ...m,
                    streaming: false,
                    metaText: `${data.usage.latency_ms} ms · ${data.usage.tool_call_count} tool call${data.usage.tool_call_count === 1 ? "" : "s"} · $${data.usage.estimated_cost_usd.toFixed(5)}`,
                  }
                : m
            )
          );
        },
        onError: (err) => {
          setActiveToolName(null);
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantMsgId
                ? {
                    ...m,
                    streaming: false,
                    content: m.content || `⚠️ ${err.message}`,
                  }
                : m
            )
          );
        },
      },
      controller.signal
    );

    setSending(false);
    setActiveToolName(null);
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void sendMessage(input);
  }

  const inlineOrders = inlineOrderIds
    .map((id) => orders.find((o) => o.id === id))
    .filter((o): o is OrderDTO => Boolean(o));

  return (
    <div className="mx-auto flex h-full max-w-7xl flex-col gap-3 p-3 md:p-4">
      {/* Mobile tab toggle */}
      <div className="flex gap-2 md:hidden">
        <button
          type="button"
          onClick={() => setMobileTab("chat")}
          className={`flex-1 rounded-xl py-2 text-xs font-semibold ${
            mobileTab === "chat" ? "bg-twiggy text-white" : "bg-white text-stone-600 border border-stone-200"
          }`}
        >
          Genie Chat
        </button>
        <button
          type="button"
          onClick={() => setMobileTab("cart")}
          className={`flex-1 rounded-xl py-2 text-xs font-semibold inline-flex items-center justify-center gap-1.5 ${
            mobileTab === "cart" ? "bg-twiggy text-white" : "bg-white text-stone-600 border border-stone-200"
          }`}
        >
          <ShoppingBag className="h-3.5 w-3.5" />
          Cart ({cart.item_count})
        </button>
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 md:grid-cols-12">
        {/* Chat Column */}
        <section
          className={`min-h-0 flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm md:col-span-8 md:flex ${
            mobileTab === "chat" ? "flex" : "hidden"
          }`}
        >
          {/* Active Profile Safety Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 bg-stone-50/70 px-4 py-2.5">
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium">
              <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-stone-700 border border-stone-200">
                <MapPin className="h-3 w-3 text-twiggy" />
                {user?.city}
              </span>
              <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-emerald-800 border border-emerald-200 capitalize">
                {user?.diet}
              </span>
              {user && user.allergens.length > 0 ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2.5 py-1 text-red-700 border border-red-200">
                  <Ban className="h-3 w-3" />
                  {user.allergens.join(", ")}
                </span>
              ) : (
                <span className="rounded-full bg-stone-100 px-2.5 py-1 text-stone-500">
                  No allergens set
                </span>
              )}
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-amber-800 border border-amber-200">
                <Wallet className="h-3 w-3" />₹{user?.default_budget}
              </span>
            </div>

            <button
              type="button"
              onClick={startNewChat}
              className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-xs font-medium text-stone-600 hover:border-twiggy hover:text-twiggy transition"
            >
              <Plus className="h-3.5 w-3.5" />
              New chat
            </button>
          </div>

          {/* Messages Stream */}
          <div className="flex-1 space-y-4 overflow-y-auto p-4">
            {messages.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center py-6 text-center">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-twiggy to-amber-500 text-white shadow-md">
                  <Sparkles className="h-7 w-7" />
                </div>
                <h2 className="mt-4 text-xl font-bold text-stone-900">
                  Hey {user?.name.split(" ")[0] ?? "foodie"}! {timeLabel} cravings?
                </h2>
                <p className="mt-1 max-w-md text-xs text-stone-500">
                  Order in English or Hinglish. Genie uses Twiggy&apos;s live{" "}
                  <strong>MCP tools</strong> with strict diet, allergen, and confirmation guardrails.
                </p>

                {preferences?.usual_suggestion && (
                  <button
                    type="button"
                    onClick={() => void sendMessage(`Order my usual please`)}
                    className="mt-4 rounded-full border border-orange-200 bg-twiggy-soft px-4 py-1.5 text-xs font-semibold text-twiggy-dark hover:bg-orange-100 transition"
                  >
                    ✨ {preferences.usual_suggestion}
                  </button>
                )}

                <div className="mt-5 grid w-full max-w-lg grid-cols-1 gap-2 sm:grid-cols-2">
                  {quickSuggestions.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => void sendMessage(chip)}
                      className="rounded-xl border border-stone-200 bg-stone-50/70 px-3.5 py-2.5 text-left text-xs font-medium text-stone-700 hover:border-twiggy hover:bg-twiggy-soft/50 transition"
                    >
                      {chip}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((m) => (
                <div
                  key={m.id}
                  className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
                >
                  <div className={`max-w-[88%] ${m.role === "user" ? "" : "w-fit"}`}>
                    {m.role === "assistant" && m.toolTraces.length > 0 && (
                      <ToolTraceCard traces={m.toolTraces} />
                    )}
                    <div
                      className={`rounded-2xl px-4 py-2.5 text-[13.5px] leading-relaxed ${
                        m.role === "user"
                          ? "bg-twiggy text-white shadow-xs"
                          : "border border-stone-200 bg-stone-50/70 text-stone-800 genie-prose"
                      }`}
                    >
                      {m.role === "user" ? (
                        m.content
                      ) : m.content ? (
                        <ReactMarkdown>{m.content}</ReactMarkdown>
                      ) : m.streaming ? (
                        <span className="inline-flex items-center gap-2 text-xs text-stone-500">
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-twiggy" />
                          {activeToolName
                            ? `Calling MCP tool: ${activeToolName}...`
                            : "Genie is thinking..."}
                        </span>
                      ) : null}
                    </div>
                    {m.role === "assistant" && m.metaText && (
                      <p className="mt-1 px-1 text-[11px] tabular-nums text-stone-500">{m.metaText}</p>
                    )}
                  </div>
                </div>
              ))
            )}

            {/* G3: Live Order Tracker Cards pushed inline into chat */}
            {inlineOrders.map((order) => (
              <OrderTrackerCard
                key={order.id}
                order={order}
                compact
                onCancel={(id) => void cancelOrder(id)}
              />
            ))}

            <div ref={endRef} />
          </div>

          {/* Composer */}
          <form
            onSubmit={handleSubmit}
            className="flex items-center gap-2 border-t border-stone-100 bg-white p-3"
          >
            <VoiceButton
              disabled={sending}
              onTranscript={(text) => setInput((prev) => (prev ? `${prev} ${text}` : text))}
            />
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={sending}
              placeholder='Try: "spicy veg under ₹300 in 30 min" or "bhai 2 kar de"'
              className="h-10 flex-1 rounded-xl border border-stone-200 bg-stone-50/60 px-3.5 text-sm outline-none focus:border-twiggy focus:bg-white focus:ring-2 focus:ring-orange-100"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-twiggy text-white shadow-xs hover:bg-twiggy-dark disabled:opacity-40 transition"
              aria-label="Send message"
            >
              {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            </button>
          </form>
        </section>

        {/* Live Cart Column */}
        <div className={`min-h-0 md:col-span-4 md:block ${mobileTab === "cart" ? "block" : "hidden"}`}>
          <CartPanel onPreview={() => void openPreview()} />
        </div>
      </div>

      <OrderPreviewModal
        preview={preview}
        onClose={() => setPreview(null)}
        onPlaced={(order) => {
          upsertOrder(order);
          setInlineOrderIds((ids) => (ids.includes(order.id) ? ids : [...ids, order.id]));
        }}
      />
    </div>
  );
}
