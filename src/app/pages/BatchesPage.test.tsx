import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router";
import BatchesPage from "./BatchesPage";

const api = vi.hoisted(() => ({
  getAll: vi.fn(),
  getExpiring: vi.fn(),
  getGenealogy: vi.fn(),
  listRegisters: vi.fn(),
  getProducts: vi.fn(),
  getWarehouses: vi.fn(),
}));

vi.mock("@/lib/api", () => ({
  stockBatchApi: { getAll: api.getAll, getExpiring: api.getExpiring, getGenealogy: api.getGenealogy },
  tillApi: { listRegisters: api.listRegisters },
  productsApi: { getAll: api.getProducts },
  warehousesApi: { getAll: api.getWarehouses },
}));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({ invalidateQueries: vi.fn() }) }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, options?: Record<string, unknown> | unknown) => {
      const fallback = typeof options === "string" ? options : undefined;
      const translations: Record<string, string> = {
        "common.batches.recallTrace": "Recall trace",
        "common.batches.recallTraceTitle": "Batch customer recall trace",
        "common.batches.loadingInvoiceTrace": "Loading invoice trace...",
        "common.next": "Next",
        "common.previous": "Previous",
        "common.batches.unreserved": "unreserved",
        "common.batches.reserved": "reserved",
      };
      return translations[key] || fallback || key;
    },
  }),
}));
vi.mock("@/contexts/CurrencyContext", () => ({ useCurrency: () => ({ baseCurrency: "RWF", formatCurrency: (value: number) => String(value) }) }));
vi.mock("../layout/Layout", () => ({ Layout: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock("@/app/components/EmptyState", () => ({ EmptyState: ({ title }: { title: string }) => <div>{title}</div> }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const batch = {
  _id: "batch-1",
  batchNo: "LOT-1",
  qtyOnHand: 20,
  reservedQuantity: 5,
  unitCost: 100,
  expiryDate: "2027-12-31",
  product: { name: "Medicine", sku: "MED-1", customFields: { pharmacy: {} } },
  warehouse: { name: "Main warehouse", code: "WH-001" },
};

function genealogyPage(page: number, customerName: string) {
  return {
    success: true,
    data: {
      batch,
      genealogy: {
        receipt: null,
        openingAndMovements: [],
        soldToCustomers: [{
          invoiceId: `invoice-${page}`,
          invoiceNumber: `INV-${page}`,
          invoiceDate: "2026-11-30",
          invoiceStatus: "paid",
          customerName,
          customerPhone: null,
          productName: "Medicine",
          invoiceLineQuantity: "1",
          batchQuantity: "1",
          batchNo: "LOT-1",
        }],
        soldToCustomersPagination: { page, limit: 100, total: 101, totalPages: 2 },
      },
    },
  };
}

describe("BatchesPage recall trace pagination", () => {
  beforeEach(() => {
    api.getAll.mockResolvedValue({ success: true, data: [batch], pagination: { total: 1 } });
    api.getExpiring.mockResolvedValue({ success: true, data: [] });
    api.listRegisters.mockResolvedValue({ data: [{ systemTillType: "pharmacy" }] });
    api.getProducts.mockResolvedValue({ success: true, data: [] });
    api.getWarehouses.mockResolvedValue({ success: true, data: [] });
    api.getGenealogy
      .mockResolvedValueOnce(genealogyPage(1, "Customer one"))
      .mockResolvedValueOnce(genealogyPage(2, "Customer two"));
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("loads the next customer allocation page from the trace dialog", async () => {
    render(<MemoryRouter initialEntries={["/batches"]}><BatchesPage /></MemoryRouter>);

    const recallTraceButton = await screen.findByRole("button", { name: "Recall trace" });
    const reactPropsKey = Object.keys(recallTraceButton).find((key) => key.startsWith("__reactProps$"));
    expect(reactPropsKey).toBeTruthy();
    act(() => (recallTraceButton as any)[reactPropsKey as string].onClick());
    await waitFor(() => expect(api.getGenealogy).toHaveBeenCalled());
    expect(await screen.findByText("Customer one")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));

    await waitFor(() => expect(api.getGenealogy).toHaveBeenLastCalledWith("batch-1", { page: 2, limit: 100 }));
    expect(await screen.findByText("Customer two")).toBeTruthy();
  });

  it("shows the quantity available after reservations", async () => {
    render(<MemoryRouter initialEntries={["/batches"]}><BatchesPage /></MemoryRouter>);

    expect(await screen.findByText("15 unreserved · 5 reserved")).toBeTruthy();
  });

  it("opens with the medicine and warehouse filters from checkout", async () => {
    render(<MemoryRouter initialEntries={["/batches?product=product-1&warehouse=warehouse-1"]}><BatchesPage /></MemoryRouter>);

    await waitFor(() => expect(api.getAll).toHaveBeenCalledWith(expect.objectContaining({
      product: "product-1",
      warehouse: "warehouse-1",
    })));
  });
});
