import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import RestaurantReportsPage from "./RestaurantReportsPage";

const mocks = vi.hoisted(() => ({
  getRestaurantReport: vi.fn(),
  getRestaurantReportRegisters: vi.fn(),
  saveAs: vi.fn(),
  translate: (key: string) => key,
}));

const reportDates = {
  from: "2026-11-01T00:00:00.000Z",
  to: "2026-11-30T23:59:59.999Z",
};

function withReportDates<T extends Record<string, unknown>>(report: T) {
  return { ...reportDates, ...report };
}

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ accessToken: "app-token", companyId: "company-id" }),
}));

vi.mock("@/app/pos-auth/PosAuthProvider", () => ({
  usePosAuth: () => ({ binding: null, session: null, sessionToken: null }),
}));

vi.mock("@/services/posAuthService", () => ({
  getRestaurantReport: mocks.getRestaurantReport,
  getRestaurantReportRegisters: mocks.getRestaurantReportRegisters,
  PosAuthError: class PosAuthError extends Error {},
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: mocks.translate }),
}));

vi.mock("file-saver", () => ({
  saveAs: mocks.saveAs,
}));

vi.mock("exceljs", () => {
  class Worksheet {
    addRows() {}
    addRow() {}
    getRow() {
      return { font: {} };
    }
    getColumn() {
      return { width: 0 };
    }
  }
  class Workbook {
    xlsx = { writeBuffer: async () => new ArrayBuffer(8) };
    addWorksheet() {
      return new Worksheet();
    }
  }
  return { Workbook };
});

describe("Restaurant reports page", () => {
  beforeEach(() => {
    mocks.getRestaurantReport.mockReset();
    mocks.getRestaurantReportRegisters.mockReset();
    mocks.saveAs.mockReset();
    mocks.getRestaurantReportRegisters.mockResolvedValue([{
      id: "restaurant-register",
      code: "REST-01",
      name: "Dining room",
      isActive: true,
    }]);
    mocks.getRestaurantReport.mockResolvedValue({
      type: "sales-by-item",
      from: "2026-11-01T00:00:00.000Z",
      to: "2026-11-30T23:59:59.999Z",
      totalSales: 0,
      invoiceCount: 0,
      billsIssued: 1,
      billedTotal: 1200,
      items: [],
    });
  });

  afterEach(cleanup);

  it("loads reports using the signed-in app account without a cashier session", async () => {
    render(<RestaurantReportsPage />);

    expect(screen.getByRole("heading", { name: "restaurantReports.title" })).toBeTruthy();
    await waitFor(() => expect(mocks.getRestaurantReport).toHaveBeenCalledWith(
      "sales-by-item",
      expect.any(String),
      expect.any(String),
      "restaurant-register",
      "app-token",
      "company-id",
    ));
    expect(await screen.findByText("restaurantReports.billsIssued")).toBeTruthy();
    expect(screen.getByText("restaurantReports.billedTotal")).toBeTruthy();
    expect(screen.getByText(/1,200/)).toBeTruthy();
    expect(screen.queryByText("restaurantReports.sessionRequired")).toBeNull();
  });

  it("shows service-charge totals and manager override reasons", async () => {
    mocks.getRestaurantReport
      .mockResolvedValueOnce(withReportDates({ type: "sales-by-item", items: [] }))
      .mockResolvedValueOnce(withReportDates({
        type: "service-charges",
        totalServiceCharge: 100,
        totalServiceChargeTax: 18,
        overrideCount: 1,
        overrides: [{
          id: "override-1",
          orderId: "order-123456",
          checkNumber: 1,
          amount: 0,
          ratePct: 0,
          mode: "income",
          reason: "Guest complaint",
          managerId: "manager-1",
          managerName: "Manager",
          createdAt: "2026-11-12T10:00:00.000Z",
        }],
      }));
    render(<RestaurantReportsPage />);

    fireEvent.click(await screen.findByRole("tab", { name: "restaurantReports.serviceCharges" }));

    expect(await screen.findAllByText("Guest complaint")).toHaveLength(2);
    expect(screen.getAllByText("Manager")).toHaveLength(2);
    expect(mocks.getRestaurantReport).toHaveBeenLastCalledWith(
      "service-charges",
      expect.any(String),
      expect.any(String),
      "restaurant-register",
      "app-token",
      "company-id",
    );
  });

  it("renders sales by menu category from report rows", async () => {
    mocks.getRestaurantReport
      .mockResolvedValueOnce(withReportDates({ type: "sales-by-item", items: [] }))
      .mockResolvedValueOnce(withReportDates({
        type: "sales-by-category",
        invoiceCount: 1,
        totalSales: 1200,
        rows: [{ name: "Drinks", quantity: 2, sales: 1200 }],
      }));
    render(<RestaurantReportsPage />);

    fireEvent.click(await screen.findByRole("tab", { name: "restaurantReports.salesByCategory" }));

    expect(await screen.findByText("Drinks")).toBeTruthy();
    expect(screen.getByText("restaurantReports.quantity")).toBeTruthy();
    expect(screen.getByText("restaurantReports.sales")).toBeTruthy();
    expect(screen.getByText(/1,200/)).toBeTruthy();
  });

  it("renders payment method totals and comp approval details", async () => {
    mocks.getRestaurantReport
      .mockResolvedValueOnce(withReportDates({ type: "sales-by-item", items: [] }))
      .mockResolvedValueOnce(withReportDates({
        type: "sales-by-payment-method",
        rows: [{ name: "CASH", paymentCount: 2, invoiceCount: 1, sales: 500 }],
      }))
      .mockResolvedValueOnce(withReportDates({
        type: "comps",
        count: 1,
        totalQuantity: 2,
        totalValue: 1100,
        rows: [{
          name: "Burger",
          quantity: 2,
          waivedSubtotal: 1100,
          reason: "Service recovery",
          requestedByName: "Waiter",
          approvedByName: "Manager",
        }],
      }));
    render(<RestaurantReportsPage />);

    fireEvent.click(await screen.findByRole("tab", { name: "restaurantReports.salesByPaymentMethod" }));
    expect(await screen.findByText("CASH")).toBeTruthy();

    fireEvent.click(screen.getByRole("tab", { name: "restaurantReports.comps" }));
    expect(await screen.findByText("Burger")).toBeTruthy();
    expect(screen.getByText("Service recovery")).toBeTruthy();
    expect(screen.getByText("Waiter")).toBeTruthy();
    expect(screen.getByText("Manager")).toBeTruthy();
    expect(screen.getByText("restaurantReports.compCount")).toBeTruthy();
  });

  it("exports the selected report as an Excel workbook", async () => {
    render(<RestaurantReportsPage />);

    fireEvent.click(await screen.findByRole("button", { name: "restaurantReports.exportExcel" }));

    await waitFor(() => expect(mocks.saveAs).toHaveBeenCalledTimes(1));
    expect(mocks.saveAs.mock.calls[0][1]).toMatch(/restaurant-sales-by-item-.*\.xlsx/);
  });

  it("uses the browser print flow for PDF output and restores the page title", async () => {
    const previousTitle = document.title;
    const printSpy = vi.spyOn(window, "print").mockImplementation(() => undefined);
    try {
      render(<RestaurantReportsPage />);

      fireEvent.click(await screen.findByRole("button", { name: "restaurantReports.exportPdf" }));

      expect(printSpy).toHaveBeenCalledOnce();
      expect(document.title).toBe(previousTitle);
    } finally {
      printSpy.mockRestore();
    }
  });

  it("shows gross margin scope without presenting register labor or profit figures", async () => {
    mocks.getRestaurantReport
      .mockResolvedValueOnce(withReportDates({ type: "sales-by-item", items: [] }))
      .mockResolvedValueOnce(withReportDates({
        type: "item-margin",
        rows: [{
          name: "Burger",
          quantity: 2,
          netSales: 1800,
          cost: 800,
          margin: 1000,
          marginPct: 55.5,
        }],
      }));
    render(<RestaurantReportsPage />);

    fireEvent.click(await screen.findByRole("tab", { name: "restaurantReports.grossMarginByItem" }));

    expect(await screen.findByText("restaurantReports.grossMarginScope")).toBeTruthy();
    expect(screen.getByText("restaurantReports.laborUnavailable")).toBeTruthy();
    expect(screen.getByText("restaurantReports.profitUnavailable")).toBeTruthy();
    expect(screen.getByText("restaurantReports.grossMargin")).toBeTruthy();
    expect(screen.getByText(/1,000/)).toBeTruthy();
    expect(screen.queryByText("restaurantReports.laborCost")).toBeNull();
    expect(screen.queryByText("restaurantReports.netProfit")).toBeNull();
  });
});
