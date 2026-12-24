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

---

## 8. Clickable Codebase Map (Verified Module Graph)

Every box links directly to its source file on GitHub. _(Adapted and corrected from GitDiagram so Genie→`/mcp`, code-level guardrails on cart/preview/place, `sanitization.ts`, `eval-token.routes.ts`, `simulator.service.ts`, and direct SSE flows are shown accurately.)_

```mermaid
flowchart TD
  subgraph group_web_app["Web App (apps/web)"]
    node_app_shell["App shell<br/>[App.tsx]"]
    node_sign_in["Sign-in<br/>[AuthPage.tsx]"]
    node_restaurant_discovery["Explore & Cart Drawer<br/>[ExplorePage.tsx]"]
    node_genie_chat["Genie chat<br/>[GeniePage.tsx]"]
    node_user_profile_state["Auth store<br/>[useAuthStore.ts]"]
    node_cart_state["Cart store<br/>[useCartStore.ts]"]
    node_api_client["API client<br/>[client.ts]"]
    node_event_stream["SSE streams<br/>[sse.ts]"]
  end

  subgraph group_discovery_chat["Discovery, Genie & MCP"]
    node_catalog_routes["Catalog routes<br/>[catalog.routes.ts]"]
    node_restaurant_search["Catalog & ETA<br/>[catalog.service.ts]"]
    node_chat_turn_handler["Chat SSE handler<br/>[genie.routes.ts]"]
    node_genie_orchestration["Genie orchestrator<br/>[genie.service.ts]"]
    node_mcp_client["MCP HTTP client<br/>[mcp.client.ts]"]
    node_mcp_server["MCP server (/mcp)<br/>[mcp.server.ts]"]
  end

  subgraph group_ordering["Ordering & Simulator"]
    node_cart_routes["Cart routes<br/>[cart.routes.ts]"]
    node_cart_service["Cart service<br/>[cart.service.ts]"]
    node_order_routes["Order routes & SSE<br/>[orders.routes.ts]"]
    node_order_confirmation["Order preview<br/>[confirmation.service.ts]"]
    node_order_service["Order placement<br/>[orders.service.ts]"]
    node_simulator["Lifecycle simulator<br/>[simulator.service.ts]"]
  end

  subgraph group_identity_persistence["Identity & Persistence"]
    node_auth_routes["Auth routes<br/>[auth.routes.ts]"]
    node_eval_token["Eval token contract<br/>[eval-token.routes.ts]"]
    node_auth_service["Auth service<br/>[auth.service.ts]"]
    node_auth_middleware["JWT middleware<br/>[auth.ts]"]
    node_preferences_service["Preference memory<br/>[preferences.service.ts]"]
    node_database_schema[("PostgreSQL schema<br/>[schema.ts]")]
  end

  subgraph group_safety["Shared Safety Layer (packages/shared)"]
    node_dish_safety_guardrails["Diet / Allergen / ETA / Bill<br/>[guardrails.ts]"]
    node_sanitization["Prompt-injection sanitizer<br/>[sanitization.ts]"]
  end

  node_customer(("Customer"))
  node_ai_assistant{{"Claude / Cursor / Grader"}}

  node_customer -->|"opens app"| node_app_shell
  node_ai_assistant -->|"POST /api/eval/token"| node_eval_token
  node_ai_assistant -->|"POST /mcp (Bearer)"| node_auth_middleware

  node_app_shell --> node_sign_in
  node_app_shell --> node_restaurant_discovery
  node_app_shell --> node_genie_chat
  node_user_profile_state --> node_api_client
  node_cart_state --> node_api_client
  node_restaurant_discovery --> node_api_client
  node_genie_chat -->|"POST /api/genie/chat"| node_event_stream
  node_app_shell -->|"GET /api/orders/stream"| node_event_stream

  node_api_client --> node_auth_routes
  node_api_client --> node_catalog_routes
  node_api_client --> node_cart_routes
  node_api_client --> node_order_routes
  node_event_stream -->|"SSE chat"| node_chat_turn_handler
  node_event_stream -->|"SSE order updates"| node_order_routes

  node_auth_routes --> node_auth_service
  node_eval_token --> node_auth_service
  node_auth_service --> node_auth_middleware
  node_auth_service --> node_database_schema
  node_auth_middleware --> node_mcp_server

  node_chat_turn_handler --> node_genie_orchestration
  node_genie_orchestration --> node_mcp_client
  node_mcp_client -->|"Real HTTP /mcp"| node_mcp_server
  node_genie_orchestration --> node_preferences_service

  node_catalog_routes --> node_restaurant_search
  node_mcp_server --> node_restaurant_search
  node_mcp_server --> node_cart_service
  node_mcp_server --> node_order_confirmation
  node_mcp_server --> node_order_service

  node_cart_routes --> node_cart_service
  node_order_routes --> node_order_confirmation
  node_order_routes --> node_order_service

  node_restaurant_search -->|"sanitizes merchant text"| node_sanitization
  node_restaurant_search -->|"ETA & dish safety"| node_dish_safety_guardrails
  node_cart_service -->|"blocks unsafe / closed"| node_dish_safety_guardrails
  node_order_confirmation -->|"re-checks & cart_hash"| node_dish_safety_guardrails
  node_order_service -->|"TOCTOU & ₹2000 gate"| node_dish_safety_guardrails

  node_cart_service --> node_database_schema
  node_order_confirmation --> node_database_schema
  node_order_service --> node_database_schema
  node_preferences_service --> node_database_schema
  node_simulator -->|"advances status"| node_database_schema
  node_simulator -->|"emits SSE events"| node_order_routes

  click node_app_shell "https://github.com/abhiabhishekoffl/twiggy-genie/blob/main/apps/web/src/App.tsx"
  click node_sign_in "https://github.com/abhiabhishekoffl/twiggy-genie/blob/main/apps/web/src/pages/AuthPage.tsx"
  click node_restaurant_discovery "https://github.com/abhiabhishekoffl/twiggy-genie/blob/main/apps/web/src/pages/ExplorePage.tsx"
  click node_genie_chat "https://github.com/abhiabhishekoffl/twiggy-genie/blob/main/apps/web/src/pages/GeniePage.tsx"
  click node_user_profile_state "https://github.com/abhiabhishekoffl/twiggy-genie/blob/main/apps/web/src/store/useAuthStore.ts"
  click node_cart_state "https://github.com/abhiabhishekoffl/twiggy-genie/blob/main/apps/web/src/store/useCartStore.ts"
  click node_api_client "https://github.com/abhiabhishekoffl/twiggy-genie/blob/main/apps/web/src/api/client.ts"
  click node_event_stream "https://github.com/abhiabhishekoffl/twiggy-genie/blob/main/apps/web/src/api/sse.ts"
  click node_catalog_routes "https://github.com/abhiabhishekoffl/twiggy-genie/blob/main/apps/api/src/modules/catalog/catalog.routes.ts"
  click node_restaurant_search "https://github.com/abhiabhishekoffl/twiggy-genie/blob/main/apps/api/src/modules/catalog/catalog.service.ts"
  click node_chat_turn_handler "https://github.com/abhiabhishekoffl/twiggy-genie/blob/main/apps/api/src/modules/genie/genie.routes.ts"
  click node_genie_orchestration "https://github.com/abhiabhishekoffl/twiggy-genie/blob/main/apps/api/src/modules/genie/genie.service.ts"
  click node_mcp_client "https://github.com/abhiabhishekoffl/twiggy-genie/blob/main/apps/api/src/modules/genie/mcp.client.ts"
  click node_mcp_server "https://github.com/abhiabhishekoffl/twiggy-genie/blob/main/apps/api/src/modules/mcp/mcp.server.ts"
  click node_cart_routes "https://github.com/abhiabhishekoffl/twiggy-genie/blob/main/apps/api/src/modules/cart/cart.routes.ts"
  click node_cart_service "https://github.com/abhiabhishekoffl/twiggy-genie/blob/main/apps/api/src/modules/cart/cart.service.ts"
  click node_order_routes "https://github.com/abhiabhishekoffl/twiggy-genie/blob/main/apps/api/src/modules/orders/orders.routes.ts"
  click node_order_confirmation "https://github.com/abhiabhishekoffl/twiggy-genie/blob/main/apps/api/src/modules/orders/confirmation.service.ts"
  click node_order_service "https://github.com/abhiabhishekoffl/twiggy-genie/blob/main/apps/api/src/modules/orders/orders.service.ts"
  click node_simulator "https://github.com/abhiabhishekoffl/twiggy-genie/blob/main/apps/api/src/modules/orders/simulator.service.ts"
  click node_auth_routes "https://github.com/abhiabhishekoffl/twiggy-genie/blob/main/apps/api/src/modules/auth/auth.routes.ts"
  click node_eval_token "https://github.com/abhiabhishekoffl/twiggy-genie/blob/main/apps/api/src/modules/auth/eval-token.routes.ts"
  click node_auth_service "https://github.com/abhiabhishekoffl/twiggy-genie/blob/main/apps/api/src/modules/auth/auth.service.ts"
  click node_auth_middleware "https://github.com/abhiabhishekoffl/twiggy-genie/blob/main/apps/api/src/middleware/auth.ts"
  click node_preferences_service "https://github.com/abhiabhishekoffl/twiggy-genie/blob/main/apps/api/src/modules/preferences/preferences.service.ts"
  click node_database_schema "https://github.com/abhiabhishekoffl/twiggy-genie/blob/main/apps/api/src/db/schema.ts"
  click node_dish_safety_guardrails "https://github.com/abhiabhishekoffl/twiggy-genie/blob/main/packages/shared/src/guardrails.ts"
  click node_sanitization "https://github.com/abhiabhishekoffl/twiggy-genie/blob/main/packages/shared/src/sanitization.ts"

  classDef toneBlue fill:#dbeafe,stroke:#2563eb,stroke-width:1.5px,color:#172554
  classDef toneAmber fill:#fef3c7,stroke:#d97706,stroke-width:1.5px,color:#78350f
  classDef toneMint fill:#dcfce7,stroke:#16a34a,stroke-width:1.5px,color:#14532d
  classDef toneRose fill:#ffe4e6,stroke:#e11d48,stroke-width:1.5px,color:#881337
  classDef toneIndigo fill:#e0e7ff,stroke:#4f46e5,stroke-width:1.5px,color:#312e81
  class node_app_shell,node_sign_in,node_restaurant_discovery,node_genie_chat,node_user_profile_state,node_cart_state,node_api_client,node_event_stream toneBlue
  class node_catalog_routes,node_restaurant_search,node_chat_turn_handler,node_genie_orchestration,node_mcp_client,node_mcp_server toneAmber
  class node_cart_routes,node_cart_service,node_order_routes,node_order_confirmation,node_order_service,node_simulator toneMint
  class node_auth_routes,node_eval_token,node_auth_service,node_auth_middleware,node_preferences_service,node_database_schema toneRose
  class node_dish_safety_guardrails,node_sanitization,node_customer,node_ai_assistant toneIndigo
```
