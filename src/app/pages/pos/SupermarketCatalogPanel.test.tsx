import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getSupermarketTillCatalog,
  getSupermarketTillCategories,
  scanSupermarketTillProduct,
  setSupermarketTillFavorite,
  type SupermarketTillProduct,
} from "@/services/posAuthService";
import SupermarketCatalogPanel from "./SupermarketCatalogPanel";

vi.mock("@/services/posAuthService", () => ({
  getSupermarketTillCatalog: vi.fn(),
  getSupermarketTillCategories: vi.fn(),
  scanSupermarketTillProduct: vi.fn(),
  setSupermarketTillFavorite: vi.fn(),
}));

vi.mock("@/app/components/BarcodeScanner", () => ({
  default: ({ onScan }: { onScan: (code: string) => void }) => (
    <button type="button" onClick={() => onScan("123456789")}>Simulate camera barcode</button>
  ),
}));

const matchMediaDescriptor = Object.getOwnPropertyDescriptor(window, "matchMedia");

const product: SupermarketTillProduct = {
  _id: "product-1",
  name: "Rice",
  sku: "RICE-01",
  barcode: "123456789",
  sellingPrice: 1200,
  unit: "bag",
  taxRate: 0,
  taxCode: "A",
  currentStock: 8,
  averageCost: 700,
  isAvailable: true,
  supermarketFavorites: { store: false, personal: false },
};

function renderPanel(onAddProduct = vi.fn()) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return {
    onAddProduct,
    ...render(
      <QueryClientProvider client={queryClient}>
        <SupermarketCatalogPanel
          binding={{
            companyId: "company-1",
            register: { id: "register-1", code: "SM-1", name: "Till 1", branchId: "store-1" },
            deviceToken: "device-token",
          }}
          sessionToken="session-token"
          warehouseId="store-1"
          canManageStoreFavorites={false}
          isOnline
          offlineProducts={[]}
          focusRequest={0}
          onAddProduct={onAddProduct}
        />
      </QueryClientProvider>,
    ),
  };
}

describe("Supermarket catalog interactions", () => {
  afterEach(() => {
    cleanup();
    vi.resetAllMocks();
    if (matchMediaDescriptor) {
      Object.defineProperty(window, "matchMedia", matchMediaDescriptor);
    } else {
      Reflect.deleteProperty(window, "matchMedia");
    }
  });

  it("adds a uniquely matched, in-stock, priced barcode scan to the basket", async () => {
    vi.mocked(getSupermarketTillCatalog).mockResolvedValue({
      products: [],
      pagination: { limit: 40, hasMore: false, nextCursor: null },
    });
    vi.mocked(getSupermarketTillCategories).mockResolvedValue([]);
    vi.mocked(scanSupermarketTillProduct).mockResolvedValue({
      products: [product],
      pagination: { limit: 50, hasMore: false, nextCursor: null },
    });
    const { onAddProduct } = renderPanel();

    fireEvent.change(screen.getByRole("searchbox", { name: "Scan or search" }), { target: { value: "123456789" } });
    fireEvent.click(screen.getByRole("button", { name: "Search" }));

    expect(await screen.findByText("Product added to the basket.")).toBeTruthy();
    expect(onAddProduct).toHaveBeenCalledWith(product);
    expect(document.activeElement).toBe(screen.getByRole("searchbox", { name: "Scan or search" }));
    expect(scanSupermarketTillProduct).toHaveBeenCalledWith(
      expect.objectContaining({ companyId: "company-1" }),
      "session-token",
      "123456789",
      "store-1",
    );
  });

  it("adds an available product when its tile is clicked without a separate add button", async () => {
    vi.mocked(getSupermarketTillCatalog).mockResolvedValue({
      products: [product],
      pagination: { limit: 40, hasMore: false, nextCursor: null },
    });
    vi.mocked(getSupermarketTillCategories).mockResolvedValue([]);
    const onAddProduct = vi.fn();
    renderPanel(onAddProduct);

    fireEvent.click(await screen.findByRole("button", { name: "Add item: Rice" }));

    expect(onAddProduct).toHaveBeenCalledWith(product);
    expect(screen.queryByText("Add item")).toBeNull();
  });

  it("shows product photos when set and an image shell when missing or unavailable", async () => {
    vi.mocked(getSupermarketTillCatalog).mockResolvedValue({
      products: [
        { ...product, imageUrls: ["/rice-front.webp"] },
        { ...product, _id: "product-2", name: "Beans", imageUrl: null, imageUrls: [] },
      ],
      pagination: { limit: 40, hasMore: false, nextCursor: null },
    });
    vi.mocked(getSupermarketTillCategories).mockResolvedValue([]);

    renderPanel();

    const photo = await screen.findByRole("img", { name: "Rice" });
    expect(photo.getAttribute("src")).toBe("/rice-front.webp");
    expect(await screen.findByLabelText("Beans: no image")).toBeTruthy();

    fireEvent.error(photo);
    expect(await screen.findByLabelText("Rice: no image")).toBeTruthy();
  });

  it("uses the exact-code lookup for a camera-decoded barcode", async () => {
    vi.mocked(getSupermarketTillCatalog).mockResolvedValue({
      products: [],
      pagination: { limit: 40, hasMore: false, nextCursor: null },
    });
    vi.mocked(getSupermarketTillCategories).mockResolvedValue([]);
    vi.mocked(scanSupermarketTillProduct).mockResolvedValue({
      products: [product],
      pagination: { limit: 50, hasMore: false, nextCursor: null },
    });
    const { onAddProduct } = renderPanel();

    fireEvent.click(await screen.findByRole("button", { name: "Scan with camera" }));
    fireEvent.click(await screen.findByRole("button", { name: "Simulate camera barcode" }));

    await waitFor(() => expect(scanSupermarketTillProduct).toHaveBeenCalledWith(
      expect.objectContaining({ companyId: "company-1" }),
      "session-token",
      "123456789",
      "store-1",
    ));
    expect(await screen.findByText("Product added to the basket.")).toBeTruthy();
    expect(onAddProduct).toHaveBeenCalledWith(product);
  });

  it("does not add duplicate exact-code matches", async () => {
    vi.mocked(getSupermarketTillCatalog).mockResolvedValue({
      products: [],
      pagination: { limit: 40, hasMore: false, nextCursor: null },
    });
    vi.mocked(getSupermarketTillCategories).mockResolvedValue([]);
    vi.mocked(scanSupermarketTillProduct).mockResolvedValue({
      products: [product, { ...product, _id: "product-2", sku: "RICE-02" }],
      pagination: { limit: 50, hasMore: false, nextCursor: null },
    });
    const { onAddProduct } = renderPanel();

    fireEvent.change(screen.getByRole("searchbox", { name: "Scan or search" }), { target: { value: "123456789" } });
    fireEvent.click(screen.getByRole("button", { name: "Search" }));

    expect(await screen.findByText("More than one product uses this exact code. Choose the correct product from the results.")).toBeTruthy();
    expect(onAddProduct).not.toHaveBeenCalled();
  });

  it("does not add an exact match that is unavailable at the assigned store", async () => {
    vi.mocked(getSupermarketTillCatalog).mockResolvedValue({
      products: [],
      pagination: { limit: 40, hasMore: false, nextCursor: null },
    });
    vi.mocked(getSupermarketTillCategories).mockResolvedValue([]);
    vi.mocked(scanSupermarketTillProduct).mockResolvedValue({
      products: [{ ...product, isAvailable: false, currentStock: 0 }],
      pagination: { limit: 50, hasMore: false, nextCursor: null },
    });
    const { onAddProduct } = renderPanel();

    fireEvent.change(screen.getByRole("searchbox", { name: "Scan or search" }), { target: { value: "123456789" } });
    fireEvent.submit(screen.getByRole("searchbox", { name: "Scan or search" }).closest("form")!);

    expect(await screen.findByText("This product is out of stock at this store and was not added.")).toBeTruthy();
    expect(onAddProduct).not.toHaveBeenCalled();
  });

  it("shows stock at other stores when the assigned store has none", async () => {
    vi.mocked(getSupermarketTillCatalog).mockResolvedValue({
      products: [{
        ...product,
        isAvailable: false,
        currentStock: 0,
        warehouseAvailability: [
          { warehouseId: "store-1", warehouseName: "Main warehouse", warehouseCode: "MAIN", onHand: 0, reserved: 0, available: 0 },
          { warehouseId: "store-2", warehouseName: "Musanze warehouse", warehouseCode: "MUS", onHand: 8, reserved: 0, available: 8 },
        ],
      }],
      pagination: { limit: 40, hasMore: false, nextCursor: null },
    });
    vi.mocked(getSupermarketTillCategories).mockResolvedValue([]);

    renderPanel();

    expect(await screen.findByText("Stock at other stores: Musanze warehouse: 8 bag")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Add item: Rice" }).hasAttribute("disabled")).toBe(true);
  });

  it("does not add an exact match without a valid selling price", async () => {
    vi.mocked(getSupermarketTillCatalog).mockResolvedValue({
      products: [],
      pagination: { limit: 40, hasMore: false, nextCursor: null },
    });
    vi.mocked(getSupermarketTillCategories).mockResolvedValue([]);
    vi.mocked(scanSupermarketTillProduct).mockResolvedValue({
      products: [{ ...product, sellingPrice: 0 }],
      pagination: { limit: 50, hasMore: false, nextCursor: null },
    });
    const { onAddProduct } = renderPanel();

    fireEvent.change(screen.getByRole("searchbox", { name: "Scan or search" }), { target: { value: "123456789" } });
    fireEvent.click(screen.getByRole("button", { name: "Search" }));

    expect(await screen.findByText("This product has no valid selling price and was not added.")).toBeTruthy();
    expect(onAddProduct).not.toHaveBeenCalled();
  });

  it("falls back to text search after an unknown exact code without adding a product", async () => {
    vi.mocked(getSupermarketTillCatalog).mockResolvedValue({
      products: [],
      pagination: { limit: 40, hasMore: false, nextCursor: null },
    });
    vi.mocked(getSupermarketTillCategories).mockResolvedValue([]);
    vi.mocked(scanSupermarketTillProduct).mockResolvedValue({
      products: [],
      pagination: { limit: 50, hasMore: false, nextCursor: null },
    });
    const { onAddProduct } = renderPanel();

    fireEvent.change(screen.getByRole("searchbox", { name: "Scan or search" }), { target: { value: "unknown-code" } });
    fireEvent.click(screen.getByRole("button", { name: "Search" }));

    expect(await screen.findByText("No exact barcode or SKU match. Showing text search results instead.")).toBeTruthy();
    await waitFor(() => expect(getSupermarketTillCatalog).toHaveBeenCalledWith(
      expect.objectContaining({ register: expect.objectContaining({ id: "register-1" }) }),
      "session-token",
      expect.objectContaining({ search: "unknown-code" }),
    ));
    expect(onAddProduct).not.toHaveBeenCalled();
  });

  it("loads the selected category through the server-backed catalog query", async () => {
    vi.mocked(getSupermarketTillCatalog).mockResolvedValue({
      products: [],
      pagination: { limit: 40, hasMore: false, nextCursor: null },
    });
    vi.mocked(getSupermarketTillCategories).mockResolvedValue([
      { id: "category-1", name: "Dry goods", parentId: null },
    ]);

    renderPanel();
    fireEvent.click(await screen.findByRole("button", { name: "Dry goods" }));

    expect(getSupermarketTillCatalog).toHaveBeenCalledWith(
      expect.objectContaining({ register: expect.objectContaining({ id: "register-1" }) }),
      "session-token",
      expect.objectContaining({ categoryId: "category-1", limit: 40 }),
    );
  });

  it("hides the All products filter chip in the compact catalog", async () => {
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: vi.fn(() => ({
        matches: true,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
      })),
    });
    vi.mocked(getSupermarketTillCatalog).mockResolvedValue({
      products: [product],
      pagination: { limit: 40, hasMore: false, nextCursor: null },
    });
    vi.mocked(getSupermarketTillCategories).mockResolvedValue([]);

    renderPanel();

    expect(await screen.findByRole("button", { name: "Store favorites" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "All products" })).toBeNull();
  });

  it("clears the stale-catalog warning after a manual refresh succeeds", async () => {
    vi.mocked(getSupermarketTillCatalog)
      .mockResolvedValueOnce({
        products: [product],
        pagination: { limit: 40, hasMore: false, nextCursor: null },
      })
      .mockRejectedValueOnce(new Error("Temporary catalog service error"))
      .mockResolvedValueOnce({
        products: [product],
        pagination: { limit: 40, hasMore: false, nextCursor: null },
      });
    vi.mocked(getSupermarketTillCategories).mockResolvedValue([]);

    renderPanel();
    await screen.findByRole("button", { name: "Add item: Rice" });
    fireEvent.click(screen.getByRole("button", { name: "Refresh catalog" }));
    const staleWarning = await screen.findByRole("alert");
    expect(staleWarning.textContent).toContain(
      "Catalog refresh failed. These results may be outdated; refresh successfully before adding products.",
    );
    expect(screen.getByRole("button", { name: "Add item: Rice" }).hasAttribute("disabled")).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Refresh catalog" }));

    await waitFor(() => {
      expect(screen.queryByRole("alert")).toBeNull();
      expect(screen.getByRole("button", { name: "Add item: Rice" }).hasAttribute("disabled")).toBe(false);
    });
  });

  it("requests the next bounded catalog page using the server cursor", async () => {
    vi.mocked(getSupermarketTillCatalog)
      .mockResolvedValueOnce({
        products: [product],
        pagination: { limit: 40, hasMore: true, nextCursor: "next-page" },
      })
      .mockResolvedValueOnce({
        products: [{ ...product, _id: "product-2", sku: "RICE-02" }],
        pagination: { limit: 40, hasMore: false, nextCursor: null },
      });
    vi.mocked(getSupermarketTillCategories).mockResolvedValue([]);

    renderPanel();
    fireEvent.click(await screen.findByRole("button", { name: "Load more products" }));

    await waitFor(() => expect(getSupermarketTillCatalog).toHaveBeenCalledWith(
      expect.objectContaining({ register: expect.objectContaining({ id: "register-1" }) }),
      "session-token",
      expect.objectContaining({ cursor: "next-page", limit: 40 }),
    ));
    expect(await screen.findByText(/RICE-02/)).toBeTruthy();
  });

  it("writes a cashier favorite to the personal scope", async () => {
    vi.mocked(getSupermarketTillCatalog).mockResolvedValue({
      products: [product],
      pagination: { limit: 40, hasMore: false, nextCursor: null },
    });
    vi.mocked(getSupermarketTillCategories).mockResolvedValue([]);
    vi.mocked(setSupermarketTillFavorite).mockResolvedValue({
      productId: product._id,
      scope: "CASHIER",
      favorite: true,
    });

    renderPanel();
    const favoriteButton = await screen.findByRole("button", { name: "Add to my favorites" });
    expect(favoriteButton.hasAttribute("disabled")).toBe(false);
    fireEvent.click(favoriteButton);

    await waitFor(() => expect(setSupermarketTillFavorite).toHaveBeenCalledWith(
      expect.objectContaining({ register: expect.objectContaining({ id: "register-1" }) }),
      "session-token",
      product._id,
      "CASHIER",
      true,
      "store-1",
    ));
  });
});
