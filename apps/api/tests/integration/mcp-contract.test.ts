import request from "supertest";
import { describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { MCP_TOOL_NAMES } from "@twiggy/shared";
import { createApp } from "../../src/app.js";
import { createTwiggyMcpServer } from "../../src/modules/mcp/mcp.server.js";
import type { UserRow } from "../../src/db/schema.js";

const MOCK_USER: UserRow = {
  id: "00000000-0000-4000-8000-000000000001",
  email: "test@twiggy.local",
  passwordHash: "not-used",
  name: "Contract Test User",
  role: "eval",
  city: "Bengaluru",
  address: "Indiranagar",
  lat: 12.9716,
  lng: 77.5946,
  diet: "veg",
  allergens: ["peanut"],
  defaultBudget: 500,
  tokenVersion: 1,
  createdAt: new Date(),
  updatedAt: new Date(),
};

describe("MCP Server contract & tool registration (M3)", () => {
  it("registers the EXACT 8 required MCP tools with typed input schemas", async () => {
    const server = createTwiggyMcpServer(MOCK_USER);
    const client = new Client({ name: "contract-test", version: "1.0.0" });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

    await Promise.all([
      server.connect(serverTransport),
      client.connect(clientTransport),
    ]);

    const { tools } = await client.listTools();
    const names = tools.map((t) => t.name).sort();
    expect(names).toEqual([...MCP_TOOL_NAMES].sort());

    const placeOrder = tools.find((t) => t.name === "place_order");
    expect(placeOrder).toBeDefined();
    expect(placeOrder?.inputSchema.required).toContain("confirmation_id");

    const addToCart = tools.find((t) => t.name === "add_to_cart");
    expect(addToCart?.inputSchema.required).toContain("dish_id");

    // Calling place_order with a non-UUID fake confirmation_id MUST fail
    const badCall = await client.callTool({
      name: "place_order",
      arguments: { confirmation_id: "fake-not-a-uuid" },
    });
    expect(badCall.isError).toBe(true);

    await Promise.all([client.close(), server.close()]);
  });
});

describe("HTTP Security & Eval contract guards", () => {
  const app = createApp();

  it("rejects unauthenticated requests to /mcp with 401", async () => {
    const res = await request(app).post("/mcp").send({});
    expect(res.status).toBe(401);
    expect(res.headers["x-request-id"]).toBeTruthy();
  });

  it("rejects invalid Bearer tokens on /api/cart with 401", async () => {
    const res = await request(app)
      .get("/api/cart")
      .set("Authorization", "Bearer not-a-real-jwt");
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("UNAUTHORIZED");
  });

  it("validates POST /api/eval/token payload schema (invalid diet -> 400)", async () => {
    const res = await request(app)
      .post("/api/eval/token")
      .send({ diet: "carnivore", allergens: [], city: "Bengaluru" });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });
});
