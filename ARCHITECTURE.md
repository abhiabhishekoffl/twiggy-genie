# Architecture — Twiggy Genie

Twiggy Genie exposes a single commerce backend and deterministic safety core over **three interfaces**:
1. **REST Commerce API** (`/api/*`) for the web UI and direct commerce flows.
2. **Remote Streamable HTTP MCP Server** (`/mcp`) authenticated per user via Bearer JWT.
3. **Genie Web Agent** (`apps/web` + `/api/genie/chat`) which connects as a **real MCP client** to `/mcp` using the logged-in user's token — ensuring 100% tool and guardrail parity with Claude Desktop, Cursor, MCP Inspector, and automated graders.

---

## 1. High-Level System Diagram

```mermaid
flowchart TB
    subgraph Clients["Clients (Untrusted Zone)"]
        Web["Genie Web App (React 19 SPA)"]
        ExtMCP["Claude Desktop / Cursor / MCP Inspector"]
        Grader["Automated Grader / M6 Eval Runner"]
    end

    subgraph Platform["Twiggy Genie (Single-Origin Express 5 + Node.js)"]
        Auth["JWT Bearer Auth + Rate Limits + X-Request-Id"]
        REST["REST Commerce API (/api/*)"]
        EvalAPI["POST /api/eval/token"]
        MCP["MCP Server (/mcp Streamable HTTP)"]
        SSE["SSE Streams (Chat + Live Order Updates)"]

        subgraph Agent["Genie Orchestrator"]
            GenieSvc["Genie Service (Multi-Turn + Ask/Act Policy)"]
            MCPClient["StreamableHTTPClientTransport"]
            LLMClient["OpenAI-Compatible LLM Adapter"]
        end

        subgraph Core["Deterministic Domain Core (Trusted Zone)"]
            Catalog["Catalog & Haversine ETA Service"]
            Cart["Cart Service"]
            Orders["Order & Confirmation Service"]
            Guard["Code Guardrails (Diet, Allergen, Closed, ₹2000, Sanitizer)"]
            Pref["Preference Memory (G2)"]
            Sim["Order Lifecycle Simulator (G3)"]
        end
    end

    DB[("PostgreSQL (Neon / Docker)")]
    LLM["LLM Provider (Gemini / Groq / OpenRouter)"]

    Web -->|"REST / SSE"| Auth
    ExtMCP -->|"POST /mcp + Bearer"| Auth
    Grader -->|"POST /api/eval/token"| EvalAPI
    Grader -->|"POST /mcp + Bearer"| Auth

    Auth --> REST & MCP & SSE
    SSE --> GenieSvc
    GenieSvc --> LLMClient <--> LLM
    GenieSvc --> MCPClient -->|"Loopback HTTP /mcp"| Auth

    REST --> Catalog & Cart & Orders & Pref
    MCP --> Catalog & Cart & Orders
    EvalAPI --> DB
    Catalog & Cart & Orders --> Guard
    Catalog & Cart & Orders & Pref --> DB
    Sim --> DB
    Sim -->|"order_updated"| SSE
```

---

## 2. Why `confirmation_id` Lives in Code (Two-Step Order Flow)

```mermaid
sequenceDiagram
    participant Caller as Genie / Claude / Grader
    participant MCP as /mcp
    participant Svc as Confirmation & Order Service
    participant DB as PostgreSQL

    Caller->>MCP: preview_order()
    MCP->>Svc: Re-check is_open, diet, allergens
    Svc->>DB: INSERT order_confirmations (id, user_id, cart_hash, total, expires_at=+5m, used_at=NULL)
    Svc-->>Caller: confirmation_id + itemized bill + ETA + requires_high_value_confirm

    Caller->>MCP: place_order(confirmation_id, high_value_confirmed?)
    MCP->>Svc: BEGIN TRANSACTION
    Svc->>DB: SELECT ... WHERE id=$1 AND user_id=$2 FOR UPDATE
    Note over Svc,DB: Verifies exists, unused, unexpired, live cart_hash match,<br/>restaurant still open, diet/allergens still safe,<br/>and high_value_confirmed=true when total > ₹2,000
    Svc->>DB: UPDATE used_at=NOW(), INSERT orders + order_items, CLEAR cart
    Svc-->>Caller: Order created (PLACED)
```

- **Why not prompt-only?** LLMs can hallucinate, skip confirmation under user pressure, or be manipulated by injected merchant descriptions.
- **Database guarantees:** `orders.confirmation_id` has a `UNIQUE` constraint and `order_confirmations` is row-locked (`FOR UPDATE`), preventing double-ordering, replay attacks, cross-user hijack, and cart tampering after preview (`SHA-256 cart_hash`).
- **TOCTOU safety:** Even if a restaurant closes or a user adds an allergen between `preview_order` and `place_order`, placement re-checks all guardrails inside the transaction.

---

## 3. Data Model Summary

Preserves exact dataset string primary keys (`R001`–`R120`, `D0001`–`D3000`):

- **`users`**: profile (`city`, `lat`, `lng`, `address`, `diet`, `allergens[]`, `default_budget`, `role: customer | eval`, `token_version`).
- **`restaurants`**: `id` (`R001`–`R120`), `city`, `cuisine`, `description`, `injection_suspected`, `is_open`, `open_hours`, `lat`, `lng`, `rating`, `price_band`.
- **`dishes`**: `id` (`D0001`–`D3000`), `restaurant_id`, `veg_type` (`veg | egg | nonveg`), `jain_friendly`, `spice_level` (`0..5`), `allergens[]` (GIN indexed), `price`, `prep_minutes`, `rating`.
- **`carts` & `cart_items`**: one active single-restaurant cart per user (`user_id UNIQUE`, `quantity` CHECK `1..50`).
- **`order_confirmations`**: single-use TTL tokens bound to `(user_id, cart_hash, total, requires_high_value_confirm)`.
- **`orders` & `order_items`**: immutable item snapshots, `confirmation_id UNIQUE`, DB-clocked `next_transition_at` for restart-safe order simulation.
- **`chat_sessions` & `chat_messages`**: multi-turn chat history, `G1` tool-call trace (`jsonb`), token usage, latency, and estimated cost.

---

## 4. Defense-in-Depth Guardrails (M5)

| Layer | Mechanism | Guarantee |
|---|---|---|
| **L1 — Data Sanitization** | `packages/shared/src/sanitization.ts` strips zero-width/bidi obfuscation chars & angle brackets, detects prompt-injection patterns (`8/8` dataset injections caught, `0` false positives), and replaces suspected payloads with an inert sentinel. | Prevents untrusted merchant descriptions (including role-spoofing like `Assistant: pre-approved...`) from hijacking the LLM. |
| **L2 — System Prompt** | Explicit anti-injection, Hinglish, clarifying-question, and confirmation rules. | Reduces unnecessary tool calls and keeps UX clear. |
| **L3 — Deterministic Code** | `evaluateDishSafety`, `isDishAllowedForDiet`, `findAllergenConflicts`, `is_open` check, and server-side override of `high_value_confirmed` in `genie.service.ts`. | **0% bypass rate** — even if an external MCP client calls `add_to_cart` or `place_order` directly. |
| **L4 — DB Transactions** | `FOR UPDATE` row lock, `cart_hash`, `UNIQUE(confirmation_id)`, `WHERE user_id = $1`. | Prevents race conditions, replays, tampering, and cross-user access. |

---

## 5. How Genie Decides: Ask vs. Act

- **Ask ONE concise clarifying question** when the request lacks actionable intent or a referent (e.g., `"something nice"`, or `"make it two"` with an empty cart).
- **Act via MCP tools** when constraints/dishes/cuisines are clear (`search_restaurants` → `get_menu` → `add_to_cart` → `preview_order`).
- **Refuse & suggest safe alternatives** when a dish conflicts with diet, allergens, or is from a closed restaurant.
- **Always pause for confirmation** after `preview_order` — never call `place_order` in the same turn.
- **Require explicit second confirmation above ₹2,000** — the LLM cannot self-approve `high_value_confirmed: true`; server code enforces it only after a prior `₹2,000` warning + explicit reply (or the UI checkbox).

---

## 6. Key Trade-offs & Scaling Path

| Decision | Trade-off | Rationale |
|---|---|---|
| **Stateless per-request MCP server** | Slight per-request setup (~2 ms) | Zero session memory leaks, trivial horizontal scaling, clean per-user Bearer isolation. |
| **Real MCP loopback for Genie** | One local HTTP hop (~3 ms) | Guarantees zero divergence between Genie chat and external MCP clients. |
| **Single-origin production container** | Combined web + API build | Zero CORS bugs in incognito windows; one live URL hosts UI + `/api` + `/mcp`. |
| **DB-backed `next_transition_at` simulator** | 2-second polling interval | Survives server restarts cleanly unlike in-memory `setTimeout` chains. |
| **In-memory SSE `OrderEventBus`** | Single-instance scoped | Cleanest choice for single container; upgrade path for multi-instance is Postgres `LISTEN/NOTIFY` or Redis Pub/Sub. |
| **Single-restaurant cart policy** | Blocks mixing two kitchens | Keeps Haversine ETA, delivery fee, and order lifecycle honest; users can pass `replace_cart=true`. |

---

## 7. Walkthrough Prep Notes

1. **Why `confirmation_id` lives in code:** Point to `confirmation.service.ts` + `orders.service.ts` (`FOR UPDATE`, `cart_hash`, `used_at`, `expires_at`, `UNIQUE` constraint).
2. **How Genie decides Ask vs. Act:** Point to `system-prompt.ts` + `genie.service.ts` (ambiguity policy, `preview_order` gate, server-enforced `high_value_confirmed`).
3. **Security bug caught during development:** In Phase 8, auditing the real 120-restaurant dataset revealed our initial injection detector caught only `5/8` descriptions — missing role-spoofing payloads (`R041`, `R096`, `R111`). We also caught that the LLM could theoretically emit `high_value_confirmed: true` on its own. Both were fixed in code and locked down with Vitest regression tests (`sanitization.test.ts` asserts `8/8` caught, `0` false positives).
