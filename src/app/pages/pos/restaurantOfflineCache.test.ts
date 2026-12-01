import "fake-indexeddb/auto";
import { webcrypto } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import {
  getRestaurantDeviceOfflineValue,
  getRestaurantOfflineValue,
  saveRestaurantDeviceOfflineValue,
  saveRestaurantOfflineValue,
} from "./restaurantOfflineCache";
import type { PosDeviceBinding } from "@/services/posAuthService";

Object.defineProperty(globalThis, "crypto", { configurable: true, value: webcrypto });

const binding: PosDeviceBinding = {
  companyId: "company-1",
  deviceId: "device-1",
  deviceToken: "device-token",
  register: { id: "register-1", code: "R1", name: "Register 1" },
};

describe("Restaurant encrypted offline cache", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("round-trips saved Restaurant data through secure device storage", async () => {
    const data = { orders: [{ id: "order-1", version: 3 }], tickets: [] };
    await saveRestaurantOfflineValue(binding, "orders-overview", data);

    const saved = await getRestaurantOfflineValue<typeof data>(binding, "orders-overview");

    expect(saved?.value).toEqual(data);
    expect(saved?.savedAt).toMatch(/^\d{4}-\d\d-\d\dT/);
  });

  it("isolates cached data by register on a shared device", async () => {
    await saveRestaurantOfflineValue(binding, "orders-overview", { orders: ["R1"] });
    const otherRegister = {
      ...binding,
      register: { ...binding.register, id: "register-2", code: "R2" },
    };

    expect(await getRestaurantOfflineValue(otherRegister, "orders-overview")).toBeNull();
  });

  it("supports secure device-scoped caches for Restaurant admin data", async () => {
    const setup = { categories: [{ id: "category-1", name: "Food" }] };
    await saveRestaurantDeviceOfflineValue("company-1", "device-1", "admin", "setup-search", setup);

    const saved = await getRestaurantDeviceOfflineValue<typeof setup>(
      "company-1",
      "device-1",
      "admin",
      "setup-search",
    );

    expect(saved?.value).toEqual(setup);
  });

  it("rejects invalid cache keys rather than silently falling back", async () => {
    await expect(saveRestaurantOfflineValue(binding, "../orders", { secret: true }))
      .rejects.toThrow("The Restaurant offline cache key is invalid.");
  });
});
