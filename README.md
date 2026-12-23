# Twiggy Genie — Order Food from Any AI Assistant, Over MCP

**Twiggy Genie** is a production-ready AI food-ordering platform built for **India AI Open — Round 2 (AI Engineer: Build)**. It combines:
1. **Twiggy Commerce API** (120 restaurants, 3,000 dishes across 6 cities, Haversine ETA, carts, orders, and a restart-safe lifecycle simulator).
2. **Remote Streamable HTTP MCP Server** (`/mcp`) authenticated per user via Bearer JWT, exposing the **exact 8 required MCP tools** for Claude Desktop, Cursor, MCP Inspector, and automated graders.
3. **Genie Web Agent** — a streaming React chat app with visible MCP tool-call traces (`G1`), live cart panel, confirmation modal (`> ₹2,000` gate), preference memory (`G2`), live SSE order tracking (`G3`), Hinglish support, time-of-day chips, and Web Speech voice input.

> **Live URL:** `https://<your-deployed-app-url>` _(replace after Render/Railway deploy)_
> **Architecture Docs:** [ARCHITECTURE.md](./ARCHITECTURE.md)

---

## Required Evaluation Contract

### 1. Provision a Test / Eval Bearer Token
```bash
curl -X POST https://<live-url>/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet": "veg", "allergens": ["peanut"], "city": "Bengaluru", "budget": 500}'
```
Returns `201 Created`:
```json
{ "token": "<bearer_jwt>", "user": { "id": "...", "city": "Bengaluru", "diet": "veg", "allergens": ["peanut"], "default_budget": 500 } }
```

### 2. Connect Any MCP Client to `/mcp`
```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "https://<live-url>/mcp",
      "headers": {
        "Authorization": "Bearer <your-token>"
      }
    }
  }
}
```
Or launch **MCP Inspector**:
```bash
npx @modelcontextprotocol/inspector --transport http --server-url "https://<live-url>/mcp"
```

### 3. Exact 8 MCP Tools Exposed
| Tool | Purpose | Code-Enforced Guardrails |
|---|---|---|
| `search_restaurants` | Filter by city, cuisine, price, rating, spice (`0–5`), ETA (`prep + travel`) | Sanitizes/flags prompt-injected descriptions; respects user diet & allergens |
| `get_menu` | Fetch menu (e.g. `R001`) with safety flags & blocked reasons | Marks safe vs. unsafe per user profile |
| `add_to_cart` | Add dish (e.g. `D0001`) to user's cart | Hard-blocks closed restaurants, diet violations, allergen conflicts, mixed restaurants |
| `view_cart` | Itemized subtotal, delivery fee, GST (5%), total, ETA, warnings | Surfaces `default_budget` & `> ₹2,000` warnings |
| `preview_order` | Validates cart & generates single-use `confirmation_id` (5-min TTL) | Bound to SHA-256 `cart_hash` + `user_id` |
| `place_order` | Places order using valid `confirmation_id` | Rejects missing/fake/expired/used/cross-user IDs, modified carts, closed kitchens, and `> ₹2,000` without `high_value_confirmed: true` |
| `track_order` | Live order status (`PLACED` → `ACCEPTED` → `PREPARING` → `OUT_FOR_DELIVERY` → `DELIVERED`) | Scoped strictly to owning user |
| `cancel_order` | Cancel order while in `PLACED`, `ACCEPTED`, or `PREPARING` | Rejected once `OUT_FOR_DELIVERY`, `DELIVERED`, or `CANCELLED` |

---

## Demo / Test Logins (Seeded by `npm run db:seed`)

| Account | Email | Password | Profile |
|---|---|---|---|
| Aarav (Veg) | `demo.veg@twiggy.dev` | `TwiggyDemo@2026` | Bengaluru · Veg · No Peanut · ₹500 *(includes 1 past delivered order for `G2` memory)* |
| Diya (Jain) | `demo.jain@twiggy.dev` | `TwiggyDemo@2026` | Mumbai · Jain · No Gluten · ₹600 |

---

## Feature Status

| Requirement | Status | Notes |
|---|---|---|
| **M1** Auth & profile isolation | Done | Signup/login, bcryptjs, JWT Bearer, `token_version`, `role: customer \| eval` |
| **M2** Commerce API & lifecycle simulator | Done | Exact IDs `R001–R120` / `D0001–D3000`, Haversine ETA, closed-restaurant block, DB-clocked simulator |
| **M3** Remote MCP server (`/mcp`) | Done | Streamable HTTP, official `@modelcontextprotocol/sdk`, exact 8 tools, DB-backed `confirmation_id` |
| **M4** Genie web agent | Done | Real MCP client loopback, multi-turn edits, 1 clarifying question policy, preview before order |
| **M5** Code-enforced guardrails | Done | Diet matrix, allergen blocking, `> ₹2,000` gate, closed block, `8/8` injection detection (`0` false positives) |
| **M6** End-to-end eval harness | Done | Runs all 40 intents (`apps/evals/src/run-evals.ts`), outputs JSON + Markdown report |
| **G1** Streaming + tool-call trace | Done | SSE streaming chat + collapsible `ToolTraceCard` with latency & guardrail badges |
| **G2** Preference memory | Done | Live computation from past orders (*"Your usual..."* pill + Profile panel) |
| **G3** Live order tracking in chat | Done | SSE `/api/orders/stream` updating Orders page & inline chat `OrderTrackerCard` |
| **Bonus** Hinglish understanding | Done | Prompt & UX support English + Hinglish queries naturally |
| **Bonus** Time-of-day suggestions | Done | IST-aware breakfast / lunch / evening snacks / dinner / late-night chips |
| **Bonus** Voice input | Done | Browser-native Web Speech API mic toggle (`en-IN`) |

---

## Local Setup (Windows PowerShell / macOS / Linux)

### Prerequisites
- Node.js `>= 20` (tested on `v24.19.0`)
- PostgreSQL 16 (via Docker Compose or Neon free tier)
- An API key for **Gemini** (free tier), **Groq**, **OpenRouter**, or **OpenAI**

### Quick Start
```powershell
# 1. Copy env template and fill in DATABASE_URL, JWT_SECRET, and LLM_API_KEY
Copy-Item .env.example .env

# 2. (Optional) Start local PostgreSQL with Docker
docker compose up -d postgres

# 3. Install workspace dependencies & build all packages
npm install
npm run build

# 4. Push Drizzle schema & seed dataset (120 restaurants, 3,000 dishes, 2 demo users)
npm run db:push
npm run db:seed

# 5. Start API + MCP server (http://localhost:4000)
npm run dev:api

# 6. In a second terminal, start Vite frontend (http://localhost:5173)
npm run dev:web
```

---

## Testing & M6 Evaluations

### Automated Unit & Contract Tests (Offline-Safe)
```powershell
npm test
npm run typecheck
```
Latest verified run:
- **Unit & MCP contract tests:** `20 passed | 1 skipped (21)` (covers diet matrix, allergens, bill/`> ₹2,000` gate, ETA, `8/8` dataset prompt-injection detection with `0` false positives, exact 8 MCP tools over `InMemoryTransport`, `401` auth enforcement, and `/api/eval/token` Zod validation).
- **TypeScript strict typecheck:** `0` errors across `@twiggy/shared`, `@twiggy/api`, `@twiggy/web`, `@twiggy/evals`.

### Live E2E Tests (Requires running server + DB)
```powershell
$env:RUN_LIVE_TESTS="true"; $env:LIVE_API_URL="http://localhost:4000"; npm test
```

### M6 40-Intent Evaluation Suite (Requires running server + DB + `LLM_API_KEY`)
```powershell
npm run eval
```
Generates reproducible reports at `apps/evals/reports/latest-report.md` and `apps/evals/reports/latest-report.json`.
> _Note: Paste your actual generated metrics table from `apps/evals/reports/latest-report.md` here after running `npm run eval` against your live database and LLM key._

---

## Deployment (Render + Neon Postgres — Single-Origin Container)

1. Create a free PostgreSQL database on **Neon** (stays active past 31 Jan 2027) and copy the pooled `DATABASE_URL`.
2. Push this repo to a **public GitHub repository** (confirm `.env` is ignored and no secrets are in git history).
3. On **Render**, create a **Blueprint / Web Service** pointing to this repo (uses included [Dockerfile](./Dockerfile) and [render.yaml](./render.yaml)).
4. Set required environment variables in Render Dashboard: `DATABASE_URL`, `LLM_API_KEY`, `PUBLIC_BASE_URL` (your `https://<app>.onrender.com` URL).
5. Run schema push + seed once against Neon from your terminal:
   ```powershell
   $env:DATABASE_URL="<neon-url>"; npm run db:push; npm run db:seed
   ```
6. Open `https://<app>.onrender.com` in an **incognito window** and verify `/health`, login, Genie chat, and `POST /api/eval/token`.

---

## AI Usage Log

Built solo following a strict **10-Phase SDLC** workflow with AI pair-programming assistance (Antigravity / Gemini):
- **Phase 1–5 (Design):** Dataset inspection (caught `spice_level` `0..5`, overnight hours `18:00-02:00`, 8 prompt-injected restaurant descriptions, and Intent #6 naming mismatch), SRS, stack selection, HLD/LLD diagrams, and API/MCP contract specs.
- **Phase 6–7 (Implementation):** Full TypeScript monorepo (`@twiggy/shared`, `@twiggy/api`, `@twiggy/web`), Drizzle schema, Streamable HTTP MCP server, Genie agent connected as a real MCP client, and React 19 UI.
- **Phase 8 (Security Review):** Audited all 120 restaurants and caught two real gaps: 3 role-spoofing injections missed (`R041`, `R096`, `R111`) → fixed to `8/8`, and LLM self-approval risk on `high_value_confirmed` → locked down server-side.
- **Phase 9–10 (QA & Docs):** Authored Vitest unit/contract suites, 40-intent `M6` eval harness, `Dockerfile`, `render.yaml`, `docker-compose.yml`, `ARCHITECTURE.md`, and `README.md`.
- Every architectural decision, guardrail invariant, schema constraint, and generated file is structured to be transparent and walkthrough-ready.

---

## Pre-Submission Checklist
- [ ] Repo is **public** on GitHub (created after 21 Dec 2026) with commits across days
- [ ] Zero secrets in repo or git history (`.env` stays untracked)
- [ ] Live link works in an **incognito window** (`GET /health` returns `"status": "ok"`)
- [ ] `npm run db:seed` run against production DB & demo logins verified
- [ ] `npm run eval` run against live URL and real honest numbers pasted into `README.md`
- [ ] Live URL replaced in `README.md` and MCP config example
