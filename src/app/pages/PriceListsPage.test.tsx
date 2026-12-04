import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PriceListsPage from "./PriceListsPage";

const api = vi.hoisted(() => ({
  getPriceListsForManagement: vi.fn(),
  createPriceList: vi.fn(),
  updatePriceList: vi.fn(),
  savePriceListPrices: vi.fn(),
  assignWarehousePriceList: vi.fn(),
}));

vi.mock("@/lib/api", () => ({ salesLegacyApi: api }));
vi.mock("@/app/layout/Layout", () => ({ Layout: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, options?: Record<string, unknown>) => {
      const translations: Record<string, string> = {
        "pages.priceLists.title": "Store price lists",
        "pages.priceLists.assignmentsHeading": "Warehouse assignments",
        "pages.priceLists.productPricesHeading": "Product prices",
        "pages.priceLists.saveProductPrices": "Save product prices",
        "pages.priceLists.priceListFor": `Price list for ${String(options?.name || "")}`,
        "pages.priceLists.listPriceFor": `List price for ${String(options?.name || "")}`,
      };
      return translations[key] || key;
    },
  }),
}));

const data = {
  priceLists: [{ _id: "list-1", name: "Main pharmacy", description: "OTC prices", isActive: true }],
  warehouses: [{ _id: "warehouse-1", name: "Main warehouse", code: "WH-001", priceListId: null }],
  products: [
    { _id: "product-1", name: "Amoxicillin 500mg", sku: "MED-001", unit: "box", sellingPrice: 12000 },
    { _id: "product-2", name: "Paracetamol 500mg", sku: "MED-002", unit: "box", sellingPrice: 4000 },
  ],
  prices: [],
};

describe("PriceListsPage", () => {
  beforeEach(() => {
    api.getPriceListsForManagement.mockResolvedValue({ success: true, data });
    api.createPriceList.mockResolvedValue({ success: true, data: { _id: "list-2" } });
    api.updatePriceList.mockResolvedValue({ success: true });
    api.savePriceListPrices.mockResolvedValue({ success: true });
    api.assignWarehousePriceList.mockResolvedValue({ success: true });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("shows responsive product editors and saves a custom price", async () => {
    const { container } = render(<PriceListsPage />);

    expect(await screen.findByRole("heading", { name: "Store price lists" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Warehouse assignments" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Product prices" })).toBeTruthy();
    expect(container.querySelector('[class~="lg:hidden"]')).toBeTruthy();
    expect(container.querySelector('[class~="hidden"][class~="lg:block"]')).toBeTruthy();

    const priceInputs = screen.getAllByLabelText("List price for Amoxicillin 500mg");
    fireEvent.change(priceInputs[0], { target: { value: "11000" } });
    fireEvent.input(priceInputs[0], { target: { value: "11000" } });
    await waitFor(() => expect((priceInputs[0] as HTMLInputElement).value).toBe("11000"));
    fireEvent.click(screen.getByRole("button", { name: "Save product prices" }));

    await waitFor(() => expect(api.savePriceListPrices).toHaveBeenCalledWith("list-1", [
      { productId: "product-1", price: 11000 },
    ]));
  });

  it("assigns a selected price list to a warehouse", async () => {
    render(<PriceListsPage />);

    const assignment = await screen.findByLabelText("Price list for Main warehouse");
    fireEvent.change(assignment, { target: { value: "list-1" } });

    await waitFor(() => expect(api.assignWarehousePriceList).toHaveBeenCalledWith("warehouse-1", "list-1"));
  });
});
