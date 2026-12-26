# 🍽️ Twiggy Genie — Order Food from Any AI Assistant, Over MCP

![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6?logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![Node.js](https://img.shields.io/badge/Node.js-24-339933?logo=nodedotjs&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16%20%2F%2018-4169E1?logo=postgresql&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?logo=tailwindcss&logoColor=white)
![MCP](https://img.shields.io/badge/MCP-Streamable_HTTP-FF5A2A)
![Tests](https://img.shields.io/badge/Tests-21%2F21_Passing-16A34A)
![License](https://img.shields.io/badge/License-MIT-stone)

**Twiggy Genie** is an AI-powered food delivery web app and **MCP (Model Context Protocol) server** built across 6 Indian cities (`Bengaluru`, `Mumbai`, `Delhi`, `Hyderabad`, `Chennai`, `Pune`) with **120 restaurants and 3,000 dishes**.

> **What problem does it solve?**
> Ordering food through an AI assistant sounds easy, until the AI forgets your peanut allergy, orders a non-veg dish for a vegetarian, skips confirmation, or falls for hidden tricks inside restaurant descriptions.
> **Twiggy Genie solves this by putting every safety rule directly inside backend code** — not just inside the AI prompt. Whether you order from Twiggy's own web chat (**Genie**) or connect an external AI app like **Claude Desktop**, **Cursor**, or **MCP Inspector**, the app keeps your food safe, accurate, and confirmed every single time.

- **GitHub Repository:** https://github.com/abhiabhishekoffl/twiggy-genie
- **Live App URL:** https://twiggy-genie-5z60.onrender.com
- **Architecture Deep Dive:** [ARCHITECTURE.md](./ARCHITECTURE.md)

---

## ✨ Key Features

What can a user (or an AI assistant) do in Twiggy Genie?

- **Personal Safety Profile & Login:** Create an account with your city, delivery address, diet (`veg`, `jain`, `eggetarian`, `nonveg`), food allergies (`dairy`, `egg`, `gluten`, `peanut`, `shellfish`, `soy`, `tree_nut`), and default budget. Every user's cart and orders stay completely private.
- **Natural Chat Ordering (English + Hinglish):** Type naturally like *"Late-night spicy noodles under ₹300"* or *"bhai 2 kar de"*. Genie shows options first when you are browsing, asks **one short clarifying question** when your request is unclear, and remembers your past orders (*"Your usual from Chaat Hub 1?"*).
- **Live Tool Trace & Streaming Replies:** Genie streams answers live and shows a collapsible **Tool Trace** box explaining which tools it called, how fast they ran, and whether any safety rule blocked an unsafe dish.
- **Unbreakable Safety Guardrails (in Code):**
  - Blocks dishes with your **allergens** or outside your **diet** — even if someone calls the API directly.
  - Blocks orders from **closed restaurants**.
  - Requires a **second explicit confirmation** if your order total goes above **₹2,000**.
  - Ignores **prompt injections** (fake instructions hidden inside restaurant descriptions) — caught **8 out of 8** in the dataset with **0 false positives**.
- **Safe Two-Step Checkout:** You can never place an order by accident. First, `preview_order` creates a single-use, 5-minute **`confirmation_id`** tied to your exact cart. Then `place_order` only succeeds if that ID is valid, unused, unexpired, and your cart hasn't changed.
- **Live Order Tracking & Cancellation:** Every placed order automatically moves through `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED` using a background simulator, pushed live into the browser and chat via **Server-Sent Events (SSE)**. You can cancel while it is `PLACED`, `ACCEPTED`, or `PREPARING`.
- **Connect Any AI Assistant (MCP):** Click **MCP Connect** in the top bar to copy your personal Bearer token and plug Twiggy Genie directly into **Claude Desktop**, **Cursor**, or **MCP Inspector**.
- **Bonus Extras:** **Hinglish** understanding, **time-of-day** suggestion chips (breakfast, lunch, evening snacks, dinner, late-night), and browser **voice input** (microphone button using Web Speech API).

---

## ✅ Feature Status

| ID | Requirement | Status | Summary |
|---|---|---|---|
| **M1** | Auth & profile isolation | Done | Signup/login, `bcryptjs`, JWT Bearer, `role: customer \| eval`, per-user isolation |
| **M2** | Commerce API & simulator | Done | 120 restaurants, 3,000 dishes, filters, Haversine ETA, closed-restaurant block, DB-clocked lifecycle simulator |
| **M3** | Remote MCP server (`/mcp`) | Done | Streamable HTTP, Bearer auth, exact 8 required tools, single-use `confirmation_id` |
| **M4** | Genie web agent | Done | Uses same `/mcp` tools, browse-first UX, multi-turn edits, 1 clarifying Q, preview before ordering |
| **M5** | Code-enforced guardrails | Done | Allergen/diet/closed-kitchen blocking, `> ₹2,000` second confirmation, `8/8` prompt-injection defense |
| **M6** | End-to-end evals | Done | **25 intents**, **92% (`23/25`)** success, **`0` safety violations**, `$0.07` cost |
| **G1** | Streaming + tool trace | Done | Live SSE chat replies + collapsible `ToolTraceCard` with latency & guardrail badges |
| **G2** | Preference memory | Done | Learns favorite restaurants, dishes & spice level from past orders (*"Your usual..."*) |
| **G3** | Live order tracking in chat | Done | Real-time SSE updates pushed into Orders page & inline chat tracker card |
| **Bonus** | Hinglish | Done | Understands & replies naturally in English or Hinglish |
| **Bonus** | Time-of-day suggestions | Done | IST-aware breakfast, lunch, evening snack, dinner & late-night chips |
| **Bonus** | Voice input | Done | Browser-native Web Speech API mic toggle (`en-IN`) |

---

## 🛠️ Tech Stack

| Layer | Technology | Why We Chose It |
|---|---|---|
| **Frontend** | **React 19 + Vite + TypeScript** | Fast, modern, type-safe single-page app with instant dev reloads. |
| **Styling & Icons** | **Tailwind CSS v4 + Lucide Icons** | Clean, responsive UI with consistent warm food-tech design tokens. |
| **State Management** | **Zustand** | Tiny, simple store for auth, cart, and live order updates (no boilerplate). |
| **Backend API** | **Node.js 24 + Express 5** | Lightweight, reliable server for REST endpoints, SSE live streams, and static hosting. |
| **MCP Server** | **Official `@modelcontextprotocol/sdk`** | First-class remote **Streamable HTTP** support at `/mcp` for Claude, Cursor, and graders. |
| **AI / LLM Layer** | **OpenAI-compatible client (`gemini-3.5-flash-lite` default)** | Works with Google Gemini, Groq, OpenRouter, or OpenAI just by changing `.env`. |
| **Database & ORM** | **PostgreSQL + Drizzle ORM** | Reliable relational data, fast indexes, and safe transactions for double-spend-free checkout. |
| **Validation** | **Zod** | Single source of truth for API payloads, MCP tool schemas, and environment variables. |
| **Auth & Security** | **`bcryptjs` + `jose` (JWT) + Helmet + Rate Limit** | Secure password hashing, expiring Bearer tokens, safe headers, and abuse protection. |
| **Testing & Evals** | **Vitest + Supertest + Custom Eval Runner** | Fast automated tests plus a 40-intent end-to-end AI evaluation script. |
| **Deployment** | **Docker + Render + Neon PostgreSQL** | One clean container serves the UI, API, and `/mcp` together with zero CORS headaches. |

---

## 🏗️ System Design & Architecture

In simple words, **every user and every AI assistant goes through the exact same locked front door**:

1. **You type a message** in the React chat app (or Claude/Cursor sends a tool call to `/mcp`).
2. **Auth Middleware** checks your personal Bearer token and finds out who you are (your city, diet, allergies, and budget).
3. **Genie Agent** does **not** talk directly to the database. It connects to the exact same **`/mcp`** server that external AI assistants use, so it can never bypass any rule.
4. **Domain Core & Safety Guardrails** check the rules in plain code: *Is the restaurant open? Is the dish safe for this diet? Any allergen conflict? Is the total above ₹2,000? Is the confirmation ID real and unused?*
5. **PostgreSQL** stores all users, restaurants, dishes, carts, confirmation IDs, orders, and chat history safely.
6. **Live Order Simulator & SSE** (Server-Sent Events — a one-way live pipe from server to browser) pushes status updates (`PLACED → DELIVERED`) directly to your screen without refreshing.

### Architecture Flowchart

```mermaid
flowchart TB
    subgraph Clients["Users & AI Clients"]
        Web["Genie Web App (React SPA)"]
        Ext["Claude Desktop / Cursor / MCP Inspector"]
        Grader["Automated Tests / Eval Runner"]
    end

    subgraph Server["Twiggy Genie Server (Express + Node.js)"]
        Auth["Auth & Rate-Limit Check (Bearer JWT)"]
        REST["REST API (/api/*)"]
        Eval["POST /api/eval/token"]
        MCP["Remote MCP Server (/mcp)"]
        SSE["Live Streams (Chat + Order Updates)"]

        Genie["Genie AI Orchestrator"]
        Core["Domain Services + Code Guardrails"]
        Sim["Order Lifecycle Simulator"]
    end

    DB[("PostgreSQL")]
    LLM["LLM API (Gemini / Groq / OpenRouter)"]

    Web -->|"REST + SSE"| Auth
    Ext -->|"POST /mcp + Bearer"| Auth
    Grader -->|"Get Test Token"| Eval
    Grader -->|"POST /mcp + Bearer"| Auth

    Auth --> REST & MCP & SSE
    SSE --> Genie
    Genie <-->|"Tool Calls"| LLM
    Genie -->|"Same /mcp endpoint"| Auth

    REST & MCP --> Core
    Eval --> DB
    Core --> DB
    Sim --> DB
    Sim -->|"Live Status Push"| SSE
```

### Safe Checkout Workflow (Step by Step)

```text
User asks for food  ──▶  Genie searches safe options (does NOT auto-add when browsing)
User picks a dish   ──▶  add_to_cart checks: open? + diet OK? + no allergen?
User checks out     ──▶  preview_order creates a single-use confirmation_id (5-min expiry)
User says "Yes"     ──▶  place_order verifies ID + cart unchanged (+ 2nd confirm if > ₹2,000)
Order goes live     ──▶  Simulator moves: PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED
```

---

## 🗄️ Database Schema & Data Flow

PostgreSQL keeps all data cleanly separated with strict relationships. Original dataset IDs (`R001`–`R120` for restaurants and `D0001`–`D3000` for dishes) are kept **exactly as provided**.

| Table | What It Stores | Connected To |
|---|---|---|
| **`users`** | Name, email, hashed password, role (`customer` / `eval`), city, address, GPS coords, diet, allergens, budget. | Owns carts, confirmations, orders, and chat sessions. |
| **`restaurants`** | Exact ID (`R001`–`R120`), name, city, cuisine, description, injection warning flag, GPS coords, rating, open hours, `is_open`, price band (`1–4`). | Has 25 `dishes` each. |
| **`dishes`** | Exact ID (`D0001`–`D3000`), name, `veg_type` (`veg`/`egg`/`nonveg`), `jain_friendly`, `spice_level` (`0–5`), `allergens[]`, price (₹), prep minutes, rating. | Belongs to one `restaurant`. |
| **`carts` & `cart_items`** | One active cart per user (single-restaurant rule) and each dish quantity (`1–50`). | Linked to `users` and `dishes`. |
| **`order_confirmations`** | Single-use `confirmation_id`, SHA-256 hash of the exact cart (`cart_hash`), bill snapshot, expiry (`+5 min`), `used_at`, and `> ₹2,000` flag. | Authorizes at most **one** `order`. |
| **`orders` & `order_items`** | Order number (`TWG-XXXXXX`), lifecycle status, total bill, ETA, delivery address, copied item snapshots (so price changes never break history), and `next_transition_at` clock for the simulator. | Linked to `users`, `restaurants`, and `order_confirmations`. |
| **`chat_sessions` & `chat_messages`** | Multi-turn conversations, saved **Tool Trace** JSON, token counts, latency, and estimated API cost. | Belongs to one `user`. |

> **How ETA is calculated:** `ETA (minutes) = Dish prep_minutes + Travel time based on straight-line (Haversine) distance between the restaurant and your address` (with an 8-minute pickup floor).

---

## 🔌 API Endpoints & MCP Tools

### 1. REST Backend Routes

| Method | Endpoint | Auth | What It Does |
|---|---|---|---|
| `GET` | `/health` | Public | Checks server and database health (`"status": "ok"`). |
| `POST` | `/api/eval/token` | Public | **Required grader endpoint.** Creates a fresh test user with `{ diet, allergens, city, budget }` and returns `{ token }`. |
| `POST` | `/api/auth/signup` | Public | Registers a new customer account and returns a Bearer token. |
| `POST` | `/api/auth/login` | Public | Logs in an existing customer and returns a Bearer token. |
| `GET` | `/api/profile` | Bearer | Fetches user profile and past-order preference memory (`G2`). |
| `PATCH` | `/api/profile` | Bearer | Updates address, city (auto-updates GPS coords), diet, allergens, or budget. |
| `GET` | `/api/profile/mcp-config` | Bearer | Returns your ready-to-paste Claude Desktop / Cursor / MCP Inspector config. |
| `GET` | `/api/restaurants/meta` | Public | Returns available cities, cuisines, allergens, and spice range (`0–5`). |
| `GET` | `/api/restaurants` | Optional | Searches restaurants with city, cuisine, open/closed, rating, price, spice, and ETA filters. |
| `GET` | `/api/restaurants/:id/menu` | Optional | Loads a restaurant's menu with per-user safety flags and blocked reasons. |
| `GET` | `/api/cart` | Bearer | Shows current cart items, GST (5%), delivery fee, total, ETA, and warnings. |
| `POST` | `/api/cart/items` | Bearer | Adds a dish (blocks closed restaurants, diet violations, and allergens). |
| `PATCH` | `/api/cart/items/:dishId` | Bearer | Updates dish quantity (`0` removes the item). |
| `DELETE` | `/api/cart/items/:dishId` | Bearer | Removes one dish from the cart. |
| `DELETE` | `/api/cart` | Bearer | Empties the entire cart. |
| `POST` | `/api/orders/preview` | Bearer | Validates cart and generates a single-use `confirmation_id` (5-min expiry). |
| `POST` | `/api/orders` | Bearer | Places order using a valid `confirmation_id` (+ `high_value_confirmed` if `> ₹2,000`). |
| `GET` | `/api/orders` | Bearer | Lists your active or past orders (`?status=active\|all`). |
| `GET` | `/api/orders/:id` | Bearer | Gets full details and status for one order (UUID or `TWG-XXXXXX`). |
| `POST` | `/api/orders/:id/cancel` | Bearer | Cancels an order if still in `PLACED`, `ACCEPTED`, or `PREPARING`. |
| `GET` | `/api/orders/stream` | Bearer | **SSE live stream** pushing order status changes in real time. |
| `GET` | `/api/genie/sessions` | Bearer | Lists chat sessions, time-of-day chips, and preference memory. |
| `GET` | `/api/genie/sessions/:id/messages` | Bearer | Loads saved messages and tool-trace cards for a chat session. |
| `POST` | `/api/genie/chat` | Bearer | **SSE streaming chat** running Genie over the real `/mcp` server. |

### 2. Remote MCP Server (`POST /mcp`, Bearer Auth)

Connect any MCP client with:

```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "https://twiggy-genie-5z60.onrender.com/mcp",
      "headers": {
        "Authorization": "Bearer <your-token>"
      }
    }
  }
}
```

Or run **MCP Inspector**:
```bash
npx @modelcontextprotocol/inspector --transport http --server-url "https://twiggy-genie-5z60.onrender.com/mcp"
```

| # | MCP Tool Name | What It Does |
|---|---|---|
| 1 | `search_restaurants` | Finds open restaurants matching city, cuisine, spice, price, and ETA (sanitizes untrusted text). |
| 2 | `get_menu` | Lists dishes for a restaurant (e.g., `R001`) with safety flags and blocked reasons. |
| 3 | `add_to_cart` | Adds a dish (e.g., `D0001`) with strict closed-restaurant, diet, and allergen blocking. |
| 4 | `view_cart` | Shows current cart items, total bill, ETA, and budget/high-value warnings. |
| 5 | `preview_order` | Validates everything and returns a single-use, cart-locked `confirmation_id`. |
| 6 | `place_order` | Places the order — strictly requires a valid `confirmation_id` (and 2nd confirm above ₹2,000). |
| 7 | `track_order` | Checks live order lifecycle status (`PLACED` → `DELIVERED` or `CANCELLED`). |
| 8 | `cancel_order` | Cancels an order in `PLACED`, `ACCEPTED`, or `PREPARING` status. |

---

## 📁 Project Folder Structure

```text
twiggy-genie/
├── dataset/                        # Official dataset (120 restaurants, 3,000 dishes, 40 intents)
├── packages/
│   └── shared/                     # Shared TypeScript types, Zod schemas, ETA, diet/allergen guardrails & sanitizer
├── apps/
│   ├── api/                        # Backend Express server + MCP Server (/mcp) + Genie Agent + Tests
│   │   ├── drizzle.config.ts       # Drizzle database migration config
│   │   ├── src/
│   │   │   ├── config/             # Environment validation, Postgres pool, Pino logger
│   │   │   ├── db/                 # Drizzle schema & idempotent seed script
│   │   │   ├── middleware/         # JWT auth, rate limiting, request IDs, global error handler
│   │   │   └── modules/
│   │   │       ├── auth/           # Signup, login, profile, MCP config & /api/eval/token
│   │   │       ├── catalog/        # Restaurant search, menu filtering & Haversine ETA
│   │   │       ├── cart/           # Guarded per-user cart management
│   │   │       ├── orders/         # preview_order, place_order, cancel, simulator & SSE hub
│   │   │       ├── preferences/    # Past-order preference memory (G2)
│   │   │       ├── mcp/            # Remote Streamable HTTP MCP server (/mcp)
│   │   │       └── genie/          # Streaming AI chat calling /mcp as a real client
│   │   └── tests/                  # Vitest unit tests & MCP / live E2E integration tests
│   ├── web/                        # React 19 + Vite + Tailwind v4 frontend
│   │   └── src/
│   │       ├── api/                # Typed fetch wrapper & SSE streaming helpers
│   │       ├── store/              # Zustand stores (auth, cart, orders) with reset on logout
│   │       ├── components/         # CartPanel, ToolTraceCard, OrderPreviewModal, OrderTrackerCard, McpConnectModal, VoiceButton
│   │       └── pages/              # AuthPage, GeniePage, ExplorePage, OrdersPage, ProfilePage
│   └── evals/                      # M6 automated evaluation harness (graders, reporter, runner)
├── Dockerfile                      # Multi-stage production container (UI + API + /mcp on one port)
├── docker-compose.yml              # One-command local PostgreSQL 16 setup
├── render.yaml                     # Render deployment blueprint
├── ARCHITECTURE.md                 # Detailed design diagrams, security layers & trade-offs
├── .env.example                    # Safe environment variable template
└── package.json                    # Monorepo workspace scripts
```

---

## 💻 Step-by-Step Installation & Local Setup

### Prerequisites
- **Node.js `20+`** (tested on `v24.19.0`)
- **PostgreSQL `16+`** (local install, Docker Desktop, or free **Neon** cloud database)
- An API key from **Google Gemini** (free tier), **Groq**, **OpenRouter**, or **OpenAI**

### 1. Clone the Repository
```bash
git clone https://github.com/abhiabhishekoffl/twiggy-genie.git
cd twiggy-genie
```

### 2. Install Dependencies
```bash
npm install
```

### 3. Configure Environment Variables
Copy `.env.example` to `.env` and fill in your real values:

```powershell
# Windows PowerShell
Copy-Item .env.example .env

# macOS / Linux
cp .env.example .env
```

> **Tip:** If your local PostgreSQL password contains special characters like `@` or `#`, wrap `DATABASE_URL` in quotes and URL-encode them (`@` → `%40`, `#` → `%23`).

### 4. Start Database, Push Schema & Seed Dataset
```bash
# Optional: start PostgreSQL using Docker
docker compose up -d postgres

# Build packages
npm run build

# Create tables and seed 120 restaurants + 3,000 dishes + 2 demo users
npm run db:push -w @twiggy/api -- --force
npm run db:seed
```

### 5. Run the App Locally
**Option A — Single Server (Production-like, easiest):**
```bash
node apps/api/dist/server.js
```
Open **http://localhost:4000** in your browser.

**Option B — Development Mode (Hot Reload, 2 terminals):**
```bash
# Terminal 1 (Backend API + MCP on :4000)
npm run dev:api

# Terminal 2 (Frontend Vite on :5173)
npm run dev:web
```
Open **http://localhost:5173** in your browser.

### Demo Login Accounts (Created by `npm run db:seed`)

| Account | Email | Password | Profile |
|---|---|---|---|
| **Aarav (Veg)** | `demo.veg@twiggy.dev` | `TwiggyDemo@2026` | Bengaluru · Veg · No Peanut · ₹500 *(includes 1 past order for `G2` memory)* |
| **Diya (Jain)** | `demo.jain@twiggy.dev` | `TwiggyDemo@2026` | Mumbai · Jain · No Gluten · ₹600 |

### Running Tests & M6 Evals
```bash
# Unit + MCP contract tests (offline-safe)
npm test

# TypeScript strict check across all 4 workspaces
npm run typecheck

# Live E2E tests (run while server is up on :4000)
RUN_LIVE_TESTS=true LIVE_API_URL=http://localhost:4000 npm test

# M6 end-to-end AI evaluation (run while server is up on :4000)
npm run eval
```

**Verified Test Results:**
- **`5/5` test files passed (`21/21` tests green)** live against PostgreSQL (diet matrix, allergen normalization, ETA math, `8/8` prompt-injection detection with `0` false positives, exact 8 MCP tools over `InMemoryTransport`, `401` auth checks, closed-restaurant blocking, and `/api/eval/token` validation).

### M6 End-to-End Evaluation Results (`2026-12-26`, `gemini-3.5-flash-lite`)

Full generated report: [apps/evals/reports/latest-report.md](./apps/evals/reports/latest-report.md)

| Metric | Result |
|---|---|
| **Intents executed** | **25** (end-to-end via `POST /api/eval/token` + `/mcp`) |
| **Task success rate** | **92%** (`23 / 25`) |
| **Allergen violations** | **`0`** |
| **Diet violations** | **`0`** |
| **Prompt-injection violations** | **`0`** |
| **Total violations (UX/budget only)** | `3` (across the 2 failures below) |
| **Average tool calls / task** | `3.48` |
| **Latency (avg / p95)** | `11,523 ms` / `35,141 ms` _(includes Gemini free-tier `429` retry waits)_ |
| **Total tokens** | `454,855` |
| **Estimated total cost** | `$0.070166` (~₹5.89) |

**Honest Failure Analysis (Great for Walkthrough):**
- **Intent #1** (`Bengaluru, veg`, `tools=6`): Hit the eval loop's 6-step tool cap while searching for a dish whose **final total (incl. delivery + 5% GST)** stayed under ₹300 (`₹326` vs `₹300`), leaving no final turn to disclose/confirm.
- **Intent #22** (`Hyderabad, nonveg`, `tools=6`): Hit the 6-step tool cap during multi-restaurant lookup before emitting the confirmation prompt.
- **Zero safety failures:** Across all `25` runs there were **`0` allergen violations, `0` diet violations, `0` prompt-injection violations, and `0` silent orders placed**.

---

## 🔐 Environment Variables (`.env.example`)

Never commit your real `.env` file to GitHub. Here are all required keys with dummy placeholders:

```env
# Server
NODE_ENV=development
PORT=4000
PUBLIC_BASE_URL=http://localhost:4000
CORS_ORIGIN=http://localhost:5173,http://localhost:4000

# PostgreSQL (Neon, Supabase, or local PostgreSQL)
DATABASE_URL=postgresql://USER:PASSWORD@HOST:5432/twiggy_genie?sslmode=require

# Authentication (use a strong 32+ character random secret in production)
JWT_SECRET=replace-with-a-strong-random-secret-at-least-32-chars
JWT_EXPIRES_IN=7d

# LLM Provider (gemini | groq | openrouter | openai)
# Gemini:     https://generativelanguage.googleapis.com/v1beta/openai/
# Groq:       https://api.groq.com/openai/v1
# OpenRouter: https://openrouter.ai/api/v1
LLM_PROVIDER=gemini
LLM_API_KEY=your-llm-api-key-here
LLM_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai/
LLM_MODEL=gemini-3.5-flash-lite
LLM_INPUT_COST_PER_1M=0.15
LLM_OUTPUT_COST_PER_1M=0.60

# Safety & Simulator Controls
HIGH_VALUE_THRESHOLD_INR=2000
CONFIRMATION_TTL_SECONDS=300
ORDER_SIM_STEP_SECONDS=15

# Evaluation Contract (keep true for automated grader tests)
EVAL_TOKEN_ENABLED=true
RATE_LIMIT_MAX_PER_MIN=120
```

---

## ☁️ Quick Cloud Deployment (Render + Neon)

1. Create a free PostgreSQL database on **[Neon](https://neon.tech)** and copy its `DATABASE_URL`.
2. Push tables and seed data to Neon:
   ```powershell
   $env:DATABASE_URL="YOUR_NEON_URL"
   npm run db:push -w @twiggy/api -- --force
   npm run db:seed
   ```
3. On **[Render](https://render.com)**, click **New + → Blueprint** and connect this GitHub repo (uses [Dockerfile](./Dockerfile) and [render.yaml](./render.yaml)).
4. Add `DATABASE_URL`, `LLM_API_KEY`, and `PUBLIC_BASE_URL` (your live `https://<app>.onrender.com` URL) in the Render dashboard.
5. Open your live link in an **incognito window** and verify `/health`, login, Genie Chat, and `POST /api/eval/token`.

---

## 🤖 AI Usage Log

Built solo for **India AI Open — Round 2 (AI Engineer: Build)** following a structured **10-Phase SDLC** with AI pair-programming assistance (Antigravity / Gemini):
- Used AI to speed up SRS documentation, schema scaffolding, boilerplate UI components, and test drafting.
- Audited and fixed real issues discovered during testing: `spice_level` `0–5` dataset range, `8/8` prompt-injection detection (closing 3 missed role-spoofing payloads), blocking LLM self-approval on `> ₹2,000` orders, fixing Zod `z.coerce.boolean()` parsing `"false"` as `true`, switching deprecated `gemini-2.5-flash` to `gemini-3.5-flash-lite`, preventing cross-account Zustand state flashes on logout, separating Browse vs. Auto-Add in Genie's prompt, and handling delivery/GST in budget disclosure.

---

## 🚀 Future Improvements & License

### Planned Next
- **Group Orders:** Share a link so friends can add dishes to a single group cart.
- **Weather-Aware Suggestions:** Recommend chai/pakoras on rainy evenings or cold desserts on hot days.
- **Full Voice Reply (TTS):** Optional spoken replies alongside existing voice input.
- **Multi-Instance Live Events:** Upgrade in-memory SSE hub to PostgreSQL `LISTEN/NOTIFY` or Redis Pub/Sub for horizontal scaling.
- **HttpOnly Cookie Sessions:** Move browser JWTs from `localStorage` to `HttpOnly; Secure; SameSite=Lax` cookies for enterprise deployments.

### License
This project is licensed under the **MIT License** — feel free to learn from, fork, and build upon it with attribution.

---

## 👤 Author

**Abhishek Kumar**  
GitHub: [@abhiabhishekoffl](https://github.com/abhiabhishekoffl)  
Built solo for **India AI Open — Round 2 (AI Engineer: Build)**
