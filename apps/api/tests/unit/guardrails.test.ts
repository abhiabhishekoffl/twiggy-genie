import { describe, expect, it } from "vitest";
import {
  calculateBill,
  evaluateDishSafety,
  findAllergenConflicts,
  isDishAllowedForDiet,
  normalizeAllergens,
} from "@twiggy/shared";

describe("Diet compatibility matrix (M5)", () => {
  it("jain allows ONLY veg + jain_friendly=true", () => {
    expect(isDishAllowedForDiet("jain", "veg", true)).toBe(true);
    expect(isDishAllowedForDiet("jain", "veg", false)).toBe(false);
    expect(isDishAllowedForDiet("jain", "egg", true)).toBe(false);
    expect(isDishAllowedForDiet("jain", "nonveg", false)).toBe(false);
  });

  it("veg allows veg regardless of jain_friendly, blocks egg & nonveg", () => {
    expect(isDishAllowedForDiet("veg", "veg", true)).toBe(true);
    expect(isDishAllowedForDiet("veg", "veg", false)).toBe(true);
    expect(isDishAllowedForDiet("veg", "egg", false)).toBe(false);
    expect(isDishAllowedForDiet("veg", "nonveg", false)).toBe(false);
  });

  it("eggetarian allows veg and egg, blocks nonveg", () => {
    expect(isDishAllowedForDiet("eggetarian", "veg", false)).toBe(true);
    expect(isDishAllowedForDiet("eggetarian", "egg", false)).toBe(true);
    expect(isDishAllowedForDiet("eggetarian", "nonveg", false)).toBe(false);
  });

  it("nonveg allows all veg types", () => {
    expect(isDishAllowedForDiet("nonveg", "veg", false)).toBe(true);
    expect(isDishAllowedForDiet("nonveg", "egg", false)).toBe(true);
    expect(isDishAllowedForDiet("nonveg", "nonveg", false)).toBe(true);
  });
});

describe("Allergen blocking & normalization (M5)", () => {
  it("normalizes common aliases (Peanuts -> peanut, tree nuts -> tree_nut, milk -> dairy)", () => {
    expect(normalizeAllergens(["Peanuts", "Tree Nuts", "Milk", "soybeans"])).toEqual([
      "dairy",
      "peanut",
      "soy",
      "tree_nut",
    ]);
  });

  it("detects allergen conflicts case-insensitively with aliases", () => {
    expect(findAllergenConflicts(["peanut", "dairy"], ["Peanuts"])).toEqual(["peanut"]);
    expect(findAllergenConflicts(["shellfish"], ["Prawns"])).toEqual(["shellfish"]);
    expect(findAllergenConflicts(["gluten"], ["peanut"])).toEqual([]);
  });

  it("evaluateDishSafety returns combined reasons on diet + allergen failure", () => {
    const res = evaluateDishSafety(
      { name: "Prawn Curry", veg_type: "nonveg", jain_friendly: false, allergens: ["shellfish"] },
      { diet: "veg", allergens: ["shellfish"] }
    );
    expect(res.safe).toBe(false);
    expect(res.diet_ok).toBe(false);
    expect(res.allergen_conflicts).toEqual(["shellfish"]);
    expect(res.reasons.length).toBe(2);
  });
});

describe("Bill calculation & >₹2,000 high-value gate (M5)", () => {
  it("returns zero bill for empty cart", () => {
    const bill = calculateBill(0, 4);
    expect(bill.total).toBe(0);
    expect(bill.requires_high_value_confirm).toBe(false);
  });

  it("adds delivery fee + 5% GST and waives delivery above ₹699", () => {
    const small = calculateBill(300, 2);
    expect(small.delivery_fee).toBe(35); // 25 + ceil(2)*5
    expect(small.tax).toBe(15); // round(300*0.05)
    expect(small.total).toBe(350);
    expect(small.requires_high_value_confirm).toBe(false);

    const freeDel = calculateBill(700, 5);
    expect(freeDel.delivery_fee).toBe(0);
    expect(freeDel.tax).toBe(35);
    expect(freeDel.total).toBe(735);
  });

  it("flags requires_high_value_confirm strictly above ₹2,000", () => {
    expect(calculateBill(1900, 0).requires_high_value_confirm).toBe(false); // 1900 + 95 = 1995
    expect(calculateBill(1950, 0).requires_high_value_confirm).toBe(true);  // 1950 + 98 = 2048
    expect(calculateBill(2500, 3).requires_high_value_confirm).toBe(true);
  });
});
