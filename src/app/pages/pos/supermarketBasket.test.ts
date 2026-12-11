import { describe, expect, it } from "vitest";
import type { SupermarketTillProduct } from "@/services/posAuthService";
import {
  calculateSupermarketBasketTotals,
  calculateSupermarketLine,
  formatSupermarketQuantity,
  getSupermarketUnitPrice,
  parseSupermarketQuantity,
  sameSupermarketBasketPrice,
  SUPERMARKET_QUANTITY_SCALE,
} from "./supermarketBasket";

const product: SupermarketTillProduct = {
  _id: "product-1",
  name: "Apples",
  sku: "APPLE-01",
  sellingPrice: 1200,
  unit: "kg",
  taxRate: 18,
  taxCode: "B",
  currentStock: 10,
  averageCost: 700,
  isAvailable: true,
  supermarketFavorites: { store: false, personal: false },
};

describe("Supermarket basket quantity and pricing", () => {
  it.each([
    ["1", SUPERMARKET_QUANTITY_SCALE],
    ["0.125", 1250],
    ["0.0001", 1],
    ["1,25", 12500],
    ["1000000.0000", 10_000_000_000],
  ])("parses valid measured quantity %s exactly", (input, expected) => {
    expect(parseSupermarketQuantity(input)).toBe(expected);
  });

  it.each(["", "0", "-1", "1.00001", "1,2.3", "1e-4", "900719925474.0992"])(
    "rejects invalid measured quantity %s",
    (input) => {
      expect(parseSupermarketQuantity(input)).toBeNull();
    },
  );

  it("adds fractional quantities without binary floating-point drift", () => {
    const tenth = parseSupermarketQuantity("0.1");
    const twoTenths = parseSupermarketQuantity("0.2");

    expect(tenth).not.toBeNull();
    expect(twoTenths).not.toBeNull();
    expect(formatSupermarketQuantity(tenth! + twoTenths!)).toBe("0.3");
  });

  it("calculates configured tax and basket totals using checkout line rounding", () => {
    const quantity = parseSupermarketQuantity("0.75");
    expect(quantity).not.toBeNull();
    expect(calculateSupermarketLine(product, quantity!)).toEqual({
      subtotal: 900,
      tax: 162,
      total: 1062,
    });
    expect(calculateSupermarketBasketTotals([
      { product, quantityUnits: quantity! },
      { product, quantityUnits: SUPERMARKET_QUANTITY_SCALE },
    ])).toEqual({ subtotal: 2100, tax: 378, total: 2478 });
  });

  it("uses the applicable configured quantity price tier", () => {
    const tieredProduct = {
      ...product,
      wholesale: {
        tiers: [{ minBaseQuantity: 0.5, unitPrice: 1000 }],
        units: [],
      },
    };

    expect(getSupermarketUnitPrice(tieredProduct, SUPERMARKET_QUANTITY_SCALE)).toBe(1000);
    expect(calculateSupermarketLine(tieredProduct, parseSupermarketQuantity("0.75")!))
      .toEqual({ subtotal: 750, tax: 135, total: 885 });
  });

  it("detects catalog pricing changes before an existing line is reused", () => {
    expect(sameSupermarketBasketPrice(product, { ...product, sellingPrice: 1250 })).toBe(false);
    expect(sameSupermarketBasketPrice(product, {
      ...product,
      wholesale: { tiers: [{ minBaseQuantity: 5, unitPrice: 1000 }], units: [] },
    })).toBe(false);
  });
});
