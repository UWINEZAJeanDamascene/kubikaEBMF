import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PharmacyOperationalReport } from "@/services/posAuthService";
import PharmacyReportsPage from "./PharmacyReportsPage";

const { mockAuth, appAuth, mockGetPharmacyReports, mockExportPharmacyReports, mockGetControlledLedger, mockRecordControlledMovement } = vi.hoisted(() => ({
  mockAuth: {
    binding: { companyId: "company-1", register: { id: "register-1", systemTillType: "pharmacy" } } as { companyId: string; register: { id: string; systemTillType: string } } | null,
    sessionToken: "session-token" as string | null,
    session: { status: "active" } as { status: string } | null,
  },
  appAuth: {
    accessToken: "app-token" as string | null,
    companyId: "company-1" as string | null,
    hasPermission: vi.fn(() => true),
  },
  mockGetPharmacyReports: vi.fn(),
  mockExportPharmacyReports: vi.fn(),
  mockGetControlledLedger: vi.fn(),
  mockRecordControlledMovement: vi.fn(),
}));

vi.mock("@/app/pos-auth/PosAuthProvider", () => ({
  usePosAuth: () => mockAuth,
}));

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => appAuth,
}));

vi.mock("@/services/posAuthService", () => ({
  getPharmacyReports: mockGetPharmacyReports,
  exportPharmacyReports: mockExportPharmacyReports,
  getPharmacyControlledLedger: mockGetControlledLedger,
  recordPharmacyControlledStockMovement: mockRecordControlledMovement,
}));

function CurrentPath() {
  const location = useLocation();
  return <output data-testid="current-path">{`${location.pathname}${location.search}`}</output>;
}

describe("PharmacyReportsPage", () => {
  beforeEach(() => {
    mockGetControlledLedger.mockResolvedValue({ entries: [], stockOptions: [] });
    mockRecordControlledMovement.mockResolvedValue({});
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    mockGetControlledLedger.mockResolvedValue({ entries: [], stockOptions: [] });
    mockAuth.binding = { companyId: "company-1", register: { id: "register-1", systemTillType: "pharmacy" } };
    mockAuth.sessionToken = "session-token";
    mockAuth.session = { status: "active" };
    appAuth.accessToken = "app-token";
    appAuth.companyId = "company-1";
    appAuth.hasPermission.mockImplementation(() => true);
  });

  it("shows a clear error and keeps refresh available when report loading fails", async () => {
    mockGetPharmacyReports.mockRejectedValue(new Error("Report temporarily unavailable"));
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <MemoryRouter initialEntries={["/pos/pharmacy/reports"]}>
        <QueryClientProvider client={queryClient}>
          <PharmacyReportsPage />
        </QueryClientProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(mockGetPharmacyReports).toHaveBeenCalledWith(
        expect.any(String),
        expect.any(String),
        "app-token",
        "company-1",
      );
    });
    expect(await screen.findByText(/Could not load Pharmacy reports: Report temporarily unavailable/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Refresh" }).hasAttribute("disabled")).toBe(false);
  });

  it("requests a new report when either selected date changes", async () => {
    mockGetPharmacyReports.mockRejectedValue(new Error("Report temporarily unavailable"));
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <MemoryRouter initialEntries={["/pos/pharmacy/reports"]}>
        <QueryClientProvider client={queryClient}>
          <PharmacyReportsPage />
        </QueryClientProvider>
      </MemoryRouter>,
    );

    await waitFor(() => expect(mockGetPharmacyReports).toHaveBeenCalledTimes(1));
    const now = new Date();
    const to = now.toISOString().slice(0, 10);
    const from = new Date(now.getTime() - 5 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const selectedTo = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    fireEvent.change(screen.getByLabelText("Report start date"), { target: { value: from } });

    await waitFor(() => expect(mockGetPharmacyReports).toHaveBeenCalledTimes(2));
    expect(mockGetPharmacyReports).toHaveBeenLastCalledWith(
      from,
      to,
      "app-token",
      "company-1",
    );

    fireEvent.change(screen.getByLabelText("Report end date"), { target: { value: selectedTo } });
    await waitFor(() => expect(mockGetPharmacyReports).toHaveBeenCalledTimes(3));
    expect(mockGetPharmacyReports).toHaveBeenLastCalledWith(
      from,
      selectedTo,
      "app-token",
      "company-1",
    );
  });

  it("shows an explicit error when the server response omits report data", async () => {
    mockGetPharmacyReports.mockResolvedValue({ latestDailySnapshot: null });
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <MemoryRouter initialEntries={["/pos/pharmacy/reports"]}>
        <QueryClientProvider client={queryClient}>
          <PharmacyReportsPage />
        </QueryClientProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByText(/response did not contain report data/)).toBeTruthy();
  });

  it("renders pharmacist status counts and shift tenders as readable values instead of JSON", async () => {
    appAuth.hasPermission.mockImplementation((permission: string) => permission !== "pharmacy.till.sell");
    const report: PharmacyOperationalReport = {
      period: { from: "2026-11-01", to: "2026-11-27" },
      summary: { sales: 0, invoices: 0, grossMargin: 0, prescriptionFills: 2, expiringBatches: 0, reorderItems: 0 },
      salesAndMargin: { netSales: 0, costOfGoods: 0, grossMargin: 0, marginPercent: 0, tax: 0, invoiceTotal: 0 },
      prescriptionPerformance: { statuses: [], fillsByStatus: [], reviewedFills: 2, dispenses: 0 },
      expiryForecast: {
        windowDays: 90,
        expired: 0,
        dueWithin30Days: 1,
        dueWithin60Days: 3,
        dueWithin90Days: 6,
        dueWithinWindow: 6,
        buckets: [
          { label: "0–30 days", count: 1 },
          { label: "31–60 days", count: 2 },
          { label: "61–90 days", count: 3 },
        ],
        batches: [],
      },
      reorder: { total: 0, items: [] },
      stockTurn: { costOfGoods: 0, currentInventoryValue: 0, ratio: null, basis: "test" },
      batchReport: { onHandBatchCount: 0, onHandQuantity: 0, dispositions: [] },
      insuranceAgeing: { statuses: [], buckets: [] },
      controlledMedicines: [],
      fiscalReconciliation: {
        invoices: [],
        ebmSubmissions: [],
        journal: { debit: 0, credit: 0 },
        invoiceTotal: 0,
        costOfGoods: 0,
        expectedJournalTotal: 0,
        debitDifference: 0,
        creditDifference: 0,
        matched: true,
      },
      stockLedgerReconciliation: { productQuantity: 0, stockLevelQuantity: 0, difference: 0, matched: true },
      zReports: { count: 0, recent: [] },
      pharmacistWorkload: [{ userId: "user-1", name: "INEZA Jesca", reviewedFills: 2, statuses: { approved: 2 } }],
      salesBreakdown: { products: [], categories: [], users: [], paymentMethods: [] },
      shiftReconciliation: {
        count: 1,
        shifts: [{
          shiftId: "shift-1",
          shiftNumber: 12,
          status: "closed",
          registerId: "register-1",
          registerName: "Main Pharmacy",
          branchId: "branch-1",
          cashierName: "INEZA Jesca",
          openedAt: "2026-11-27T08:00:00.000Z",
          closedAt: "2026-11-27T16:00:00.000Z",
          openingFloat: 0,
          expectedCash: 90156,
          countedCash: 90156,
          variance: 0,
          paymentBreakdown: { cash: 90156, mtn_momo: 103500 },
        }],
      },
      shrinkageAndLoss: [],
      branchComparison: [],
      alerts: [],
      sourceData: { includesPatientIdentifiers: false },
    };
    mockGetControlledLedger.mockResolvedValue({
      entries: [{
        id: "ledger-1",
        movementType: "DISPENSE",
        quantity: "-2.0000",
        balanceAfter: "8.0000",
        occurredAt: "2026-11-27T10:00:00.000Z",
        batchNo: "LOT-1",
        prescriptionNumber: "RX-1",
        patientName: "Patient Example",
        patientCode: "PAT-1",
        prescriberName: "Dr Example",
        prescriberLicense: "LIC-1",
        controlledReference: "CTRL-1",
        reason: "Dispensed against prescription RX-1",
        product: { name: "Morphine", unit: "tablet" },
      }],
      stockOptions: [],
    });
    mockGetPharmacyReports.mockResolvedValue({ report, latestDailySnapshot: null });
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <MemoryRouter initialEntries={["/pos/pharmacy/reports"]}>
        <QueryClientProvider client={queryClient}>
          <PharmacyReportsPage />
        </QueryClientProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByText("Approved: 2")).toBeTruthy();
    expect(screen.getByText(/Cash:.*90,156.*MTN MoMo:.*103,500/)).toBeTruthy();
    expect((screen.getByRole("button", { name: "Export CSV" }) as HTMLButtonElement).disabled).toBe(false);
    expect((screen.getByRole("button", { name: "Export Excel" }) as HTMLButtonElement).disabled).toBe(false);
    expect((screen.getByRole("button", { name: "Export PDF" }) as HTMLButtonElement).disabled).toBe(false);
    expect(screen.getByText("Expires in 0–30 days")).toBeTruthy();
    expect(screen.getByText("Expires in 31–60 days")).toBeTruthy();
    expect(screen.getByText("Expires in 61–90 days")).toBeTruthy();
    expect(screen.getByText("1 batches")).toBeTruthy();
    expect(screen.getByText("Patient Example (PAT-1)")).toBeTruthy();
    expect(screen.getByText("Dr Example · LIC-1")).toBeTruthy();
    expect(screen.getByText("RX-1 · CTRL-1")).toBeTruthy();
    expect(screen.queryByText('{"approved":2}')).toBeNull();
    expect(screen.queryByText('{"cash":90156,"mtn_momo":103500}')).toBeNull();
  });

  it("loads company Pharmacy reports without an active till session", async () => {
    mockAuth.binding = null;
    mockAuth.sessionToken = null;
    mockAuth.session = null;
    mockGetPharmacyReports.mockRejectedValue(new Error("Report temporarily unavailable"));
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <MemoryRouter initialEntries={["/pos/pharmacy/reports"]}>
        <QueryClientProvider client={queryClient}>
          <Routes>
            <Route path="/pos/pharmacy/reports" element={<PharmacyReportsPage />} />
            <Route path="/pos/auth" element={<CurrentPath />} />
          </Routes>
        </QueryClientProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByText(/Could not load Pharmacy reports: Report temporarily unavailable/)).toBeTruthy();
    expect(screen.getByLabelText("Report start date").hasAttribute("disabled")).toBe(false);
    expect(screen.queryByText(/Sign in to an active Pharmacy POS session/)).toBeNull();
    expect(mockGetPharmacyReports).toHaveBeenCalledWith(expect.any(String), expect.any(String), "app-token", "company-1");
  });
});
