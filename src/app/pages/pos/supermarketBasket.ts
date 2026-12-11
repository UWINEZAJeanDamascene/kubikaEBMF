import type { SupermarketTillProduct } from "@/services/posAuthService";

export const SUPERMARKET_QUANTITY_SCALE = 10_000;

export interface SupermarketBasketItem {
  product: SupermarketTillProduct;
  quantityUnits: number;
  serialNumbers?: string[];
}

export interface SupermarketBasketTotals {
  subtotal: number;
  tax: number;
  total: number;
}

export function getSupermarketUnitPrice(product: SupermarketTillProduct, quantityUnits: number): number {
  const quantity = quantityUnits / SUPERMARKET_QUANTITY_SCALE;
  const tier = [...(product.wholesale?.tiers || [])]
    .sort((left, right) => left.minBaseQuantity - right.minBaseQuantity)
    .reverse()
    .find((candidate) => quantity >= candidate.minBaseQuantity);
  return tier?.unitPrice ?? product.sellingPrice;
}

function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function parseSupermarketQuantity(input: string): number | null {
  const normalized = input.trim().replace(",", ".");
  const match = normalized.match(/^(?:(\d+)(?:\.(\d{0,4})?)?|\.(\d{1,4}))$/);
  if (!match) return null;

  const whole = match[1] || "0";
  const fraction = (match[2] ?? match[3] ?? "").padEnd(4, "0");
  const scaled = BigInt(whole) * BigInt(SUPERMARKET_QUANTITY_SCALE) + BigInt(fraction || "0");
  if (scaled === 0n || scaled > BigInt(Number.MAX_SAFE_INTEGER)) return null;
  return Number(scaled);
}

export function formatSupermarketQuantity(quantityUnits: number): string {
  const whole = Math.floor(quantityUnits / SUPERMARKET_QUANTITY_SCALE);
  const fraction = String(quantityUnits % SUPERMARKET_QUANTITY_SCALE).padStart(4, "0").replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}` : String(whole);
}

export function calculateSupermarketLine(
  product: SupermarketTillProduct,
  quantityUnits: number,
): SupermarketBasketTotals {
  const quantity = quantityUnits / SUPERMARKET_QUANTITY_SCALE;
  const subtotal = roundMoney(quantity * getSupermarketUnitPrice(product, quantityUnits));
  const configuredTaxRate = Number(product.taxRate);
  const taxRate = Number.isFinite(configuredTaxRate) && configuredTaxRate > 0
    ? configuredTaxRate
    : product.taxCode?.toUpperCase() === "B" ? 18 : 0;
  const tax = roundMoney(subtotal * (taxRate / 100));
  return { subtotal, tax, total: roundMoney(subtotal + tax) };
}

export function calculateSupermarketBasketTotals(items: SupermarketBasketItem[]): SupermarketBasketTotals {
  return items.reduce<SupermarketBasketTotals>((totals, item) => {
    const line = calculateSupermarketLine(item.product, item.quantityUnits);
    return {
      subtotal: roundMoney(totals.subtotal + line.subtotal),
      tax: roundMoney(totals.tax + line.tax),
      total: roundMoney(totals.total + line.total),
    };
  }, { subtotal: 0, tax: 0, total: 0 });
}

export function sameSupermarketBasketPrice(
  first: SupermarketTillProduct,
  second: SupermarketTillProduct,
): boolean {
  const firstTiers = first.wholesale?.tiers || [];
  const secondTiers = second.wholesale?.tiers || [];
  return first.sellingPrice === second.sellingPrice
    && first.taxRate === second.taxRate
    && first.taxCode === second.taxCode
    && first.unit === second.unit
    && JSON.stringify(firstTiers) === JSON.stringify(secondTiers);
}

export function formatSupermarketMoney(amount: number): string {
  return amount.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}
