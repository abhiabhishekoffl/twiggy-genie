import { describe, expect, it } from "vitest";
import {
  calculateEtaMinutes,
  estimateTravelMinutes,
  haversineDistanceKm,
  normalizeCityName,
  resolveCityCoords,
} from "@twiggy/shared";

describe("ETA & distance calculation (M2)", () => {
  it("computes realistic city distances via Haversine", () => {
    const blr = resolveCityCoords("Bengaluru");
    const r001 = { lat: 13.04221, lng: 77.61355 };
    const dist = haversineDistanceKm(blr.lat, blr.lng, r001.lat, r001.lng);
    expect(dist).toBeGreaterThan(5);
    expect(dist).toBeLessThan(15);
  });

  it("enforces an 8-minute pickup/handoff floor on travel time", () => {
    expect(estimateTravelMinutes(0)).toBe(8);
    expect(estimateTravelMinutes(1.2)).toBe(8);
    expect(estimateTravelMinutes(6)).toBe(18);
  });

  it("computes ETA = prep_minutes + travel_minutes", () => {
    expect(calculateEtaMinutes(15, 6)).toBe(33);
    expect(calculateEtaMinutes(10, 0.5)).toBe(18);
  });

  it("normalizes aliases like Bangalore and New Delhi", () => {
    expect(normalizeCityName("bangalore")).toBe("Bengaluru");
    expect(normalizeCityName("New Delhi")).toBe("Delhi");
  });
});
