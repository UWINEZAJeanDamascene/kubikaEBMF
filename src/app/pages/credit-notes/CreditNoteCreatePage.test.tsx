import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import CreditNoteCreatePage from "./CreditNoteCreatePage";

const originalScrollIntoView = Element.prototype.scrollIntoView;

const { mockInvoicesApi, mockWarehousesApi } = vi.hoisted(() => ({
  mockInvoicesApi: {
    getAll: vi.fn(),
    getById: vi.fn(),
  },
  mockWarehousesApi: {
    getAll: vi.fn(),
  },
}));

vi.mock("@/lib/api", () => ({
  creditNotesApi: {},
  invoicesApi: mockInvoicesApi,
  warehousesApi: mockWarehousesApi,
  serialNumberApi: {},
  deliveryNotesApi: {},
}));

vi.mock("@/hooks/useCompany", () => ({
  useCompany: () => ({ currency: "RWF" }),
}));

vi.mock("../../layout/Layout", () => ({
  Layout: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

describe("CreditNoteCreatePage", () => {
  beforeEach(() => {
    Object.defineProperty(Element.prototype, "scrollIntoView", {
      configurable: true,
      value: vi.fn(),
    });
    mockInvoicesApi.getAll.mockResolvedValue({
      success: true,
      data: [{
        _id: "invoice-1",
        referenceNo: "INV-001",
        client: { _id: "client-1", name: "Customer One" },
        lines: [],
        currencyCode: "RWF",
      }],
    });
    mockWarehousesApi.getAll.mockResolvedValue({ success: true, data: [] });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    if (originalScrollIntoView) {
      Object.defineProperty(Element.prototype, "scrollIntoView", {
        configurable: true,
        value: originalScrollIntoView,
      });
    } else {
      Reflect.deleteProperty(Element.prototype, "scrollIntoView");
    }
  });

  it("loads invoice choices within the server limit when opened directly", async () => {
    render(
      <MemoryRouter initialEntries={["/credit-notes/new"]}>
        <Routes>
          <Route path="/credit-notes/new" element={<CreditNoteCreatePage />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(mockInvoicesApi.getAll).toHaveBeenCalledWith({
        status: "confirmed,partially_paid,fully_paid,posted",
        page: 1,
        limit: 100,
      });
    });

    fireEvent.click(screen.getAllByRole("combobox")[0]);
    expect(await screen.findByText("INV-001 - Customer One")).toBeTruthy();
  });

  it("shows a retry action when eligible invoices cannot be loaded", async () => {
    mockInvoicesApi.getAll.mockRejectedValue(new Error("Invoice service unavailable"));
    render(
      <MemoryRouter initialEntries={["/credit-notes/new"]}>
        <Routes>
          <Route path="/credit-notes/new" element={<CreditNoteCreatePage />} />
        </Routes>
      </MemoryRouter>,
    );

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Invoice service unavailable");
    fireEvent.click(screen.getByRole("button", { name: /retry/i }));
    await waitFor(() => expect(mockInvoicesApi.getAll).toHaveBeenCalledTimes(2));
  });
});
