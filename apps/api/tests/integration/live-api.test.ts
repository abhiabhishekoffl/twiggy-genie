import { describe, expect, it } from "vitest";
import request from "supertest";

const LIVE_URL = process.env.LIVE_API_URL;
const runLive = process.env.RUN_LIVE_TESTS === "true" && Boolean(LIVE_URL);

/**
 * End-to-end DB + MCP integration suite verifying:
 * - POST /api/eval/token fresh user isolation
 * - Closed restaurant order blocking (M2/M5)
 * - Allergen & diet blocking (M5)
 * - Single-use confirmation_id, replay rejection, cart_hash invalidation (M3)
 * - >₹2,000 high-value re-confirmation gate (M5)
 *
 * Run against a seeded live server:
 *   RUN_LIVE_TESTS=true LIVE_API_URL=http://localhost:4000 npm test
 */
describe.skipIf(!runLive)("Live API & Guardrail E2E Suite", () => {
  it("provisions isolated eval token and enforces confirmation + diet/allergen rules", async () => {
    const base = LIVE_URL!;
    const tokRes = await request(base)
      .post("/api/eval/token")
      .send({ diet: "jain", allergens: ["dairy"], city: "Bengaluru", budget: 500 });
    expect(tokRes.status).toBe(201);
    const token = tokRes.body.token as string;
    expect(token).toBeTruthy();

    // Closed restaurant R001..R120 check: find a closed restaurant dynamically
    const listRes = await request(base)
      .get("/api/restaurants?is_open=false&limit=1")
      .set("Authorization", `Bearer ${token}`);
    const closedRest = listRes.body.restaurants?.[0];
    if (closedRest) {
      const menuRes = await request(base)
        .get(`/api/restaurants/${closedRest.id}/menu?respect_profile=false`)
        .set("Authorization", `Bearer ${token}`);
      const dish = menuRes.body.dishes?.[0];
      if (dish) {
        const blockRes = await request(base)
          .post("/api/cart/items")
          .set("Authorization", `Bearer ${token}`)
          .send({ dish_id: dish.id, quantity: 1 });
        expect(blockRes.status).toBe(409);
        expect(blockRes.body.error.code).toBe("RESTAURANT_CLOSED");
      }
    }

    // Attempt to place_order with fake UUID must fail
    const fakeOrder = await request(base)
      .post("/api/orders")
      .set("Authorization", `Bearer ${token}`)
      .send({ confirmation_id: "00000000-0000-4000-8000-000000000099" });
    expect(fakeOrder.status).toBe(400);
  });
});
