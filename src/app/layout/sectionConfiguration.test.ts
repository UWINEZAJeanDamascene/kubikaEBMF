import { describe, expect, it } from "vitest";
import { isPosSectionConfigured } from "./sectionConfiguration";

describe("POS section configuration visibility", () => {
  it("hides Pharmacy navigation until an active Pharmacy register is configured", () => {
    expect(isPosSectionConfigured("pharmacy-till", {
      restaurantConfigured: false,
      pharmacyConfigured: false,
    })).toBe(false);
    expect(isPosSectionConfigured("pharmacy-till", {
      restaurantConfigured: false,
      pharmacyConfigured: true,
    })).toBe(true);
  });

  it("keeps non-specialty sections independent of Pharmacy setup", () => {
    expect(isPosSectionConfigured("inventory", {
      restaurantConfigured: false,
      pharmacyConfigured: false,
    })).toBe(true);
  });
});
