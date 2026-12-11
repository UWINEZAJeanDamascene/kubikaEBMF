import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  POS_APP_VERSION,
  pushPosOfflineOperations,
  getSupermarketTillAccess,
  getCurrentShift,
  issueSupermarketOfflineSnapshot,
  getSupermarketTillCatalog,
  getSupermarketTillCategories,
  getSupermarketTillDiscountSettings,
  getSupermarketTillPaymentFlow,
  getSupermarketTillPendingShiftSales,
  getSupermarketTillQuote,
  createSupermarketTillCustomer,
  searchSupermarketTillCustomers,
  applySupermarketTillDiscount,
  completeSupermarketTillPendingSale,
  createSupermarketTillPendingSale,
  createSupermarketTillSale,
  recordSupermarketTillMobileMoneyPayment,
  recordSupermarketTillPayments,
  scanSupermarketTillProduct,
  setSupermarketTillFavorite,
  PosAuthError,
} from "@/services/posAuthService";
import SupermarketTillPage from "./SupermarketTillPage";
import { PosTillHeaderActionsSlotContext, PosTillHeaderWarehouseSlotContext } from "@/app/pos-auth/PosTillLayout";
import type { SupermarketTillProduct, SupermarketTillQuote } from "@/services/posAuthService";
import type { PosSyncOperationEnvelope } from "@/app/pages/sales-legacy/posSyncOperationContract";
import {
  getSecureOfflineValue,
  listOfflinePosOperations,
  listOfflinePosSales,
  queueOfflinePosSale,
  updateOfflinePosSale,
} from "@/app/pages/sales-legacy/posOfflineQueueStore";
import type { OfflinePosSale } from "@/app/pages/sales-legacy/posOfflineQueueStore";
import { getPosDeviceId } from "@/app/pages/sales-legacy/posDeviceBridge";

const { mockAuth } = vi.hoisted(() => ({
  mockAuth: {
    binding: null as {
      companyId: string;
      register: { id: string; code?: string; name: string; systemTillType: string };
    } | null,
    session: null as { status: string } | null,
    sessionToken: null as string | null,
    user: null as { id: string; name: string } | null,
    can: vi.fn(() => false),
    listEligibleApprovalManagers: vi.fn(async () => [] as Array<{ id: string; name: string; role: string }>),
    requestRemoteApproval: vi.fn(async () => "manager-approval-1"),
  },
}));

vi.mock("@/app/pos-auth/PosAuthProvider", () => ({
  usePosAuth: () => mockAuth,
}));

vi.mock("@/services/posAuthService", () => ({
  POS_APP_VERSION: "0.0.1",
  pushPosOfflineOperations: vi.fn(),
  getSupermarketTillAccess: vi.fn(),
  getCurrentShift: vi.fn(),
  issueSupermarketOfflineSnapshot: vi.fn(),
  getSupermarketTillCatalog: vi.fn(),
  getSupermarketTillCategories: vi.fn(),
  getSupermarketTillDiscountSettings: vi.fn(),
  getSupermarketTillPaymentFlow: vi.fn(),
  getSupermarketTillPendingShiftSales: vi.fn(),
  getSupermarketTillQuote: vi.fn(),
  createSupermarketTillCustomer: vi.fn(),
  searchSupermarketTillCustomers: vi.fn(),
  applySupermarketTillDiscount: vi.fn(),
  completeSupermarketTillPendingSale: vi.fn(),
  createSupermarketTillPendingSale: vi.fn(),
  createSupermarketTillSale: vi.fn(),
  recordSupermarketTillMobileMoneyPayment: vi.fn(),
  recordSupermarketTillPayments: vi.fn(),
  scanSupermarketTillProduct: vi.fn(),
  setSupermarketTillFavorite: vi.fn(),
  PosAuthError: class PosAuthError extends Error {
    code: string;
    constructor(message: string, code: string) {
      super(message);
      this.code = code;
    }
  },
}));

vi.mock("@/app/pages/sales-legacy/posOfflineQueueStore", () => ({
  acquirePosTabLease: vi.fn(async () => true),
  buildOfflinePosQueueExport: vi.fn(async () => ({})),
  buildOfflinePosSyncRequestData: vi.fn((sale: OfflinePosSale) => sale.requestData),
  getPosDeviceSigningPrivateKey: vi.fn(async () => ({})),
  getSecureOfflineValue: vi.fn(async () => null),
  listOfflinePosOperations: vi.fn(async () => []),
  listOfflinePosSales: vi.fn(async () => []),
  queueOfflinePosSale: vi.fn(async (sale: OfflinePosSale) => sale),
  releasePosTabLease: vi.fn(async () => undefined),
  registerPosOutboxBackgroundSync: vi.fn(async () => undefined),
  saveSecureOfflineValue: vi.fn(async () => undefined),
  updateOfflinePosSale: vi.fn(async (sale: OfflinePosSale) => sale),
}));

vi.mock("@/app/pages/sales-legacy/posSyncOperationContract", () => ({
  POS_SYNC_SCHEMA_VERSION: 2,
  signPosSyncOperation: vi.fn(async (operation: Record<string, unknown>) => ({
    ...operation,
    signature: "signed-operation",
  })),
}));

function CurrentPath() {
  const location = useLocation();
  return <output data-testid="current-path">{`${location.pathname}${location.search}`}</output>;
}

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return {
    queryClient,
    ...render(
      <MemoryRouter initialEntries={["/pos/supermarket/till"]}>
        <QueryClientProvider client={queryClient}>
          <Routes>
            <Route path="/pos/supermarket/till" element={<SupermarketTillPage />} />
            <Route path="/pos/till/receipt/:invoiceId" element={<CurrentPath />} />
            <Route path="/pos/auth" element={<CurrentPath />} />
            <Route path="/pos/register-settings" element={<CurrentPath />} />
          </Routes>
        </QueryClientProvider>
      </MemoryRouter>,
    ),
  };
}

function setAuthenticated() {
  vi.mocked(getSupermarketTillCatalog).mockResolvedValue({
    products: [],
    pagination: { limit: 40, hasMore: false, nextCursor: null },
  });
  vi.mocked(getSupermarketTillCategories).mockResolvedValue([]);
  vi.mocked(issueSupermarketOfflineSnapshot).mockResolvedValue({
    capability: "test",
    issuedAt: "2025-01-01T00:00:00.000Z",
    expiresAt: "2025-01-02T00:00:00.000Z",
    queueLimit: 10,
    maxHours: 24,
    offlinePolicy: {
      enabled: false,
      requiresFiscalSubmission: false,
      provisionalFiscalReceiptsAllowed: false,
      maxHours: 24,
      maxSales: 10,
      maxSingleSaleRwf: 1_000_000,
      maxTotalValueRwf: 5_000_000,
      actions: {},
    },
    paymentFlow: "PAYMENTS_V2",
    receiptNumbers: [],
    productCount: 0,
    products: [],
    serialNumbersByProduct: {},
    batchesByProduct: {},
  });
  vi.mocked(scanSupermarketTillProduct).mockResolvedValue({
    products: [],
    pagination: { limit: 50, hasMore: false, nextCursor: null },
  });
  vi.mocked(setSupermarketTillFavorite).mockResolvedValue({
    productId: "product-1",
    scope: "CASHIER",
    favorite: true,
  });
  vi.mocked(getSupermarketTillDiscountSettings).mockResolvedValue({
    discountReasons: ["Damaged packaging"],
    features: { manualDiscounts: true },
  });
  vi.mocked(getSupermarketTillPaymentFlow).mockResolvedValue({
    registerId: "register-1",
    paymentFlow: "PAYMENTS_V2",
    effectivePaymentMethods: [{
      id: "cash",
      type: "CASH",
      displayName: "Cash",
      enabled: true,
      requiresReference: false,
      referenceLabel: "Payment reference",
      requiresCustomer: false,
      confirmationMode: "instant",
      providers: [],
    }],
  });
  vi.mocked(getSupermarketTillPendingShiftSales).mockResolvedValue({
    shiftId: "shift-1",
    unpaidSales: [],
    salesWithMoneyReceived: [],
    pendingProviderSales: [],
    manualMobileMoneyMode: "INSTANT",
    manualMobileMoneyReceivers: {},
    enabledMethods: ["CASH"],
  });
  vi.mocked(createSupermarketTillPendingSale).mockResolvedValue({
    id: "sale-1",
    referenceNo: "SM-0001",
    totalAmount: 500,
  });
  vi.mocked(recordSupermarketTillPayments).mockResolvedValue({ amountPaid: 500, balanceDue: 0 });
  vi.mocked(completeSupermarketTillPendingSale).mockResolvedValue({ id: "sale-1", status: "PAID" });
  vi.mocked(createSupermarketTillSale).mockResolvedValue({
    id: "sale-legacy-1",
    referenceNo: "SM-LEG-0001",
    totalAmount: 500,
  });
  vi.mocked(recordSupermarketTillMobileMoneyPayment).mockResolvedValue({
    payment: {
      id: "payment-1",
      saleId: "sale-1",
      method: "MTN_MOMO",
      status: "SUCCESS",
      amount: 500,
      reference: "ref-1",
      normalizedReference: "REF-1",
      reconciliationStatus: "MATCHED",
      createdAt: "2025-01-01T10:00:00.000Z",
    },
    replayed: false,
  });
  vi.mocked(applySupermarketTillDiscount).mockResolvedValue({
    status: "APPLIED",
    approvalContext: {},
    quote: { totals: { grandTotal: 500, totalTax: 76.27, discountAmount: 100 } },
  });
  mockAuth.binding = {
    companyId: "company-1",
    register: { id: "register-1", code: "SM-01", name: "Checkout 1", systemTillType: "supermarket" },
  };
  mockAuth.session = { status: "active" };
  mockAuth.sessionToken = "session-token";
  mockAuth.user = { id: "cashier-1", name: "Aline" };
  mockAuth.can.mockReturnValue(true);
}

function setReadyTill(products: SupermarketTillProduct[]) {
  setAuthenticated();
  vi.mocked(getSupermarketTillCatalog).mockResolvedValue({
    products,
    pagination: { limit: 40, hasMore: false, nextCursor: null },
  });
  vi.mocked(getSupermarketTillAccess).mockResolvedValue({
    register: { id: "register-1", code: "SM-01", name: "Checkout 1" },
    store: { id: "store-1", name: "Kigali Store", assigned: true },
    stores: [{ id: "store-1", name: "Kigali Store", code: "KGL" }],
    cashier: { id: "cashier-1", name: "Aline" },
    shift: { id: "shift-1", shiftNumber: 8, status: "open" },
  });
}

function setOfflineTill(products: SupermarketTillProduct[]) {
  setAuthenticated();
  window.localStorage.setItem("kubika:supermarket-warehouse:company-1:register-1", "store-1");
  Object.defineProperty(window.navigator, "onLine", { configurable: true, value: false });
  const offlineAccess = {
    register: { id: "register-1", code: "SM-01", name: "Checkout 1" },
    store: { id: "store-1", name: "Kigali Store", assigned: true },
    stores: [{ id: "store-1", name: "Kigali Store", code: "KGL" }],
    cashier: { id: "cashier-1", name: "Aline" },
    shift: { id: "shift-1", shiftNumber: 8, status: "open" },
  };
  const offlineSnapshot = {
    capability: "signed-test-capability",
    issuedAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    queueLimit: 10,
    maxHours: 1,
    offlinePolicy: {
      enabled: true,
      requiresFiscalSubmission: false,
      provisionalFiscalReceiptsAllowed: true,
      maxHours: 1,
      maxSales: 10,
      maxSingleSaleRwf: 1_000_000,
      maxTotalValueRwf: 5_000_000,
      actions: { cash_sales: true },
    },
    paymentFlow: "PAYMENTS_V2" as const,
    receiptNumbers: ["SM-2026-00001"],
    productCount: products.length,
    products: products.map((product) => ({ ...product, offlineSellable: true })),
    serialNumbersByProduct: {},
    batchesByProduct: {},
  };
  vi.mocked(getSecureOfflineValue)
    .mockResolvedValueOnce(offlineAccess as never)
    .mockResolvedValueOnce(offlineSnapshot as never);
}

const weighedProduct: SupermarketTillProduct = {
  _id: "apple-1",
  name: "Apples",
  sku: "APPLE-01",
  barcode: "12345",
  sellingPrice: 1200,
  unit: "kg",
  taxRate: 18,
  taxCode: "B",
  currentStock: 2,
  averageCost: 700,
  isAvailable: true,
  supermarketFavorites: { store: false, personal: false },
};

const discreteProduct: SupermarketTillProduct = {
  ...weighedProduct,
  _id: "bread-1",
  name: "Bread",
  sku: "BREAD-01",
  barcode: "98765",
  sellingPrice: 500,
  unit: "loaf",
  taxRate: 0,
  taxCode: "A",
  currentStock: 3,
};

describe("Supermarket Till setup and access states", () => {
  afterEach(() => {
    cleanup();
    Object.defineProperty(window.navigator, "onLine", { configurable: true, value: true });
    window.localStorage.removeItem("supermarket-till-held-baskets:v1:company-1:register-1:store-1");
    window.localStorage.removeItem("supermarket-till-held-baskets:v1:company-1:register-1:store-2");
    window.localStorage.removeItem("kubika:supermarket-warehouse:company-1:register-1");
    mockAuth.binding = null;
    mockAuth.session = null;
    mockAuth.sessionToken = null;
    mockAuth.user = null;
    mockAuth.can.mockReset().mockReturnValue(false);
    vi.mocked(getSupermarketTillAccess).mockReset();
    vi.mocked(getCurrentShift).mockReset();
    vi.mocked(issueSupermarketOfflineSnapshot).mockReset();
    vi.mocked(getSupermarketTillCatalog).mockReset();
    vi.mocked(getSupermarketTillCategories).mockReset();
    vi.mocked(getSupermarketTillDiscountSettings).mockReset();
    vi.mocked(getSupermarketTillPaymentFlow).mockReset();
    vi.mocked(getSupermarketTillPendingShiftSales).mockReset();
    vi.mocked(getSupermarketTillQuote).mockReset();
    vi.mocked(createSupermarketTillCustomer).mockReset();
    vi.mocked(searchSupermarketTillCustomers).mockReset();
    vi.mocked(applySupermarketTillDiscount).mockReset();
    vi.mocked(completeSupermarketTillPendingSale).mockReset();
    vi.mocked(createSupermarketTillPendingSale).mockReset();
    vi.mocked(createSupermarketTillSale).mockReset();
    vi.mocked(recordSupermarketTillMobileMoneyPayment).mockReset();
    vi.mocked(recordSupermarketTillPayments).mockReset();
    vi.mocked(scanSupermarketTillProduct).mockReset();
    vi.mocked(setSupermarketTillFavorite).mockReset();
    vi.mocked(getSecureOfflineValue).mockReset().mockResolvedValue(null);
    vi.mocked(listOfflinePosSales).mockReset().mockResolvedValue([]);
    vi.mocked(listOfflinePosOperations).mockReset().mockResolvedValue([]);
    vi.mocked(queueOfflinePosSale).mockReset();
    vi.mocked(updateOfflinePosSale).mockReset().mockResolvedValue(undefined);
    vi.mocked(pushPosOfflineOperations).mockReset();
    mockAuth.listEligibleApprovalManagers.mockReset().mockResolvedValue([]);
    mockAuth.requestRemoteApproval.mockReset().mockResolvedValue("manager-approval-1");
  });

  it("keeps an unpaired device on the Supermarket Till and preserves its route to pairing", () => {
    renderPage();

    expect(screen.getByRole("heading", { name: "Set up this Supermarket Till" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Pair this register" }));

    expect(screen.getByTestId("current-path").textContent).toBe(
      "/pos/auth?returnTo=%2Fpos%2Fsupermarket%2Ftill&continue=till",
    );
    expect(getSupermarketTillAccess).not.toHaveBeenCalled();
  });

  it("opens cashier selection directly for a paired but signed-out register", async () => {
    mockAuth.binding = {
      companyId: "company-1",
      register: { id: "register-1", name: "Checkout 1", systemTillType: "supermarket" },
    };
    renderPage();

    await waitFor(() => expect(screen.getByTestId("current-path").textContent).toBe(
      "/pos/auth?returnTo=%2Fpos%2Fsupermarket%2Ftill&continue=till",
    ));
    expect(getSupermarketTillAccess).not.toHaveBeenCalled();
  });

  it("requires cashier access before requesting the register context", () => {
    setAuthenticated();
    mockAuth.can.mockReturnValue(false);
    renderPage();

    expect(screen.getByRole("heading", { name: "Supermarket Till access denied" })).toBeTruthy();
    expect(getSupermarketTillAccess).not.toHaveBeenCalled();
  });

  it("explains a wrong register without redirecting into the retail till", async () => {
    setAuthenticated();
    vi.mocked(getSupermarketTillAccess).mockRejectedValue(
      new PosAuthError("Wrong register type", "POS_SYSTEM_TILL_TYPE_INVALID"),
    );
    renderPage();

    expect(await screen.findByRole("heading", { name: "This is not a Supermarket register" })).toBeTruthy();
  });

  it("shows a clear unavailable state when the company package excludes Supermarket Till", async () => {
    setAuthenticated();
    vi.mocked(getSupermarketTillAccess).mockRejectedValue(
      new PosAuthError("Feature unavailable", "MODULE_NOT_FOUND"),
    );
    renderPage();

    expect(await screen.findByRole("heading", { name: "Supermarket Till is not enabled" })).toBeTruthy();
  });

  it("renders a separate Supermarket workspace with manual-weighing guidance after access is verified", async () => {
    setAuthenticated();
    vi.mocked(getSupermarketTillAccess).mockResolvedValue({
      register: { id: "register-1", code: "SM-01", name: "Checkout 1" },
      store: { id: "store-1", name: "Kigali Store", assigned: true },
      stores: [{ id: "store-1", name: "Kigali Store", code: "KGL" }],
      cashier: { id: "cashier-1", name: "Aline" },
      shift: { id: "shift-1", shiftNumber: 8, status: "open" },
    });

    renderPage();

    expect(await screen.findByRole("heading", { name: "Supermarket Till" })).toBeTruthy();
    expect(screen.getByText("Kigali Store · Checkout 1")).toBeTruthy();
    expect(screen.getByText(/Weigh goods on the shop's scale, then enter the measured quantity here/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Take payment" }).hasAttribute("disabled")).toBe(true);
  });

  it("lets the cashier choose an active warehouse and loads that store's catalog", async () => {
    setAuthenticated();
    vi.mocked(getSupermarketTillAccess).mockResolvedValue({
      register: { id: "register-1", code: "SM-01", name: "Checkout 1" },
      store: { id: "store-1", name: "Kigali Store", assigned: true },
      stores: [
        { id: "store-1", name: "Kigali Store", code: "KGL" },
        { id: "store-2", name: "Musanze warehouse", code: "MUS" },
      ],
      cashier: { id: "cashier-1", name: "Aline" },
      shift: { id: "shift-1", shiftNumber: 8, status: "open" },
    });

    renderPage();

    const storeSelector = await screen.findByRole("combobox", { name: "Select store" });
    expect((storeSelector as HTMLButtonElement).textContent).toContain("Kigali Store");
    // Radix Select scrolls its focused option; jsdom has no layout implementation.
    HTMLElement.prototype.scrollIntoView ??= () => undefined;
    fireEvent.click(storeSelector);
    fireEvent.click(await screen.findByRole("option", { name: "Musanze warehouse · MUS" }));

    expect(await screen.findByText("Musanze warehouse · Checkout 1")).toBeTruthy();
    await waitFor(() => expect(getSupermarketTillCatalog).toHaveBeenCalledWith(
      expect.objectContaining({ register: expect.objectContaining({ id: "register-1" }) }),
      "session-token",
      expect.objectContaining({ warehouseId: "store-2" }),
    ));
    expect(window.localStorage.getItem("kubika:supermarket-warehouse:company-1:register-1")).toBe("store-2");
  });

  it("moves the warehouse selector to the POS header and hides the extra toolbar on compact screens", async () => {
    setReadyTill([]);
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
    const headerSlot = document.createElement("div");
    const headerActionsSlot = document.createElement("div");
    render(
      <PosTillHeaderWarehouseSlotContext.Provider value={headerSlot}>
        <PosTillHeaderActionsSlotContext.Provider value={headerActionsSlot}>
          <MemoryRouter initialEntries={["/pos/supermarket/till"]}>
            <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
              <SupermarketTillPage />
            </QueryClientProvider>
          </MemoryRouter>
        </PosTillHeaderActionsSlotContext.Provider>
      </PosTillHeaderWarehouseSlotContext.Provider>,
    );

    await waitFor(() => {
      expect(within(headerSlot).getByRole("combobox", { name: "Select store" })).toBeTruthy();
      expect(document.querySelector(".supermarket-till-toolbar")).toBeNull();
      expect(within(headerActionsSlot).getByRole("button", { name: "Scan with camera" })).toBeTruthy();
      expect(within(headerActionsSlot).getByRole("button", { name: "Refresh catalog" })).toBeTruthy();
    });
    expect(document.querySelector(".supermarket-till-catalog-heading")?.querySelector("button")).toBeNull();
    expect(screen.queryByRole("button", { name: /View basket/ })).toBeNull();
  });

  it("shows a clear setup state when the assigned store is missing and links to register setup", async () => {
    setAuthenticated();
    vi.mocked(getSupermarketTillAccess).mockResolvedValue({
      register: { id: "register-1", code: "SM-01", name: "Checkout 1" },
      store: { id: null, name: null, assigned: false },
      stores: [],
      cashier: { id: "cashier-1", name: "Aline" },
      shift: null,
    });

    renderPage();

    expect(await screen.findByRole("heading", { name: "Store assignment needed" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Open register setup" }));
    await waitFor(() => expect(screen.getByTestId("current-path").textContent).toBe("/pos/register-settings"));
  });

  it("requires an open shift after verifying the store assignment", async () => {
    setAuthenticated();
    vi.mocked(getSupermarketTillAccess).mockResolvedValue({
      register: { id: "register-1", code: "SM-01", name: "Checkout 1" },
      store: { id: "store-1", name: "Kigali Store", assigned: true },
      stores: [{ id: "store-1", name: "Kigali Store", code: "KGL" }],
      cashier: { id: "cashier-1", name: "Aline" },
      shift: null,
    });

    renderPage();

    expect(await screen.findByRole("heading", { name: "Open a shift to begin" })).toBeTruthy();
  });

  it("adds externally weighed quantities and shows tax-inclusive basket totals", async () => {
    setReadyTill([weighedProduct]);
    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: /^Add item/ }));
    expect(await screen.findByRole("heading", { name: "Enter measured quantity" })).toBeTruthy();
    expect(screen.getByText(/Weigh this item using the shop's external scale/)).toBeTruthy();

    fireEvent.change(screen.getByRole("textbox", { name: /Measured quantity/ }), {
      target: { value: "0.75" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add measured item" }));

    expect(await screen.findByText("0.75 × 1,200 RWF / kg")).toBeTruthy();
    expect(screen.getByText("1,062 RWF")).toBeTruthy();
    expect(screen.getByText("162 RWF")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Take payment" }).hasAttribute("disabled")).toBe(true);
  });

  it("rejects a measured quantity beyond available stock without changing the basket", async () => {
    setReadyTill([weighedProduct]);
    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: /^Add item/ }));
    fireEvent.change(screen.getByRole("textbox", { name: /Measured quantity/ }), {
      target: { value: "2.0001" },
    });

    expect(screen.getByRole("alert").textContent).toContain("greater than the available stock");
    fireEvent.click(screen.getByRole("button", { name: "Add measured item" }));
    expect(screen.queryByText("2.0001 × 1,200 RWF / kg")).toBeNull();
    expect(screen.getByRole("heading", { name: "Enter measured quantity" })).toBeTruthy();
  });

  it("edits an existing measured basket line", async () => {
    setReadyTill([weighedProduct]);
    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: /^Add item/ }));
    fireEvent.change(screen.getByRole("textbox", { name: /Measured quantity/ }), {
      target: { value: "0.75" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add measured item" }));
    fireEvent.click(await screen.findByRole("button", { name: "Edit quantity" }));
    fireEvent.change(screen.getByRole("textbox", { name: /Measured quantity/ }), {
      target: { value: "0.5" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save quantity" }));

    expect(await screen.findByText("0.5 × 1,200 RWF / kg")).toBeTruthy();
  });

  it("holds and recalls a basket for the same register, requiring a fresh server quote", async () => {
    setReadyTill([weighedProduct]);
    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: /^Add item/ }));
    fireEvent.change(await screen.findByRole("textbox", { name: /Measured quantity/ }), {
      target: { value: "0.5" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add measured item" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Hold basket" }).hasAttribute("disabled")).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Hold basket" }));

    expect((await screen.findByRole("alert")).textContent).toContain("Basket saved.");
    expect(screen.queryByText("0.5 × 1,200 RWF / kg")).toBeNull();
    expect(screen.getByRole("button", { name: "Recall (1)" }).hasAttribute("disabled")).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Recall (1)" }));
    fireEvent.click(await screen.findByRole("button", { name: "Recall" }));

    expect(await screen.findByText("0.5 × 1,200 RWF / kg")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Check server price and stock" }).hasAttribute("disabled")).toBe(false);
    expect(getSupermarketTillQuote).not.toHaveBeenCalled();
    expect(JSON.parse(window.localStorage.getItem("supermarket-till-held-baskets:v1:company-1:register-1:store-1") || "[]")).toHaveLength(0);
  });

  it("requires confirmation before clearing the current basket", async () => {
    setReadyTill([discreteProduct]);
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /^Add item/ }));

    fireEvent.click(screen.getByRole("button", { name: "Clear basket" }));
    expect(await screen.findByRole("heading", { name: "Clear this basket?" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByText("1 × 500 RWF / loaf")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Clear basket" }));
    const clearButtons = await screen.findAllByRole("button", { name: "Clear basket" });
    fireEvent.click(clearButtons[clearButtons.length - 1]);
    expect((await screen.findByRole("alert")).textContent).toContain("Basket cleared.");
    expect(screen.queryByText("1 × 500 RWF / loaf")).toBeNull();
  });

  it("loads the current live X-report only when requested", async () => {
    setReadyTill([]);
    vi.mocked(getCurrentShift).mockResolvedValue({
      shift: {
        id: "shift-1",
        shiftNumber: 8,
        status: "open",
        openedById: "cashier-1",
        openedAt: "2025-01-01T10:00:00.000Z",
        openingFloat: 0,
      },
      cashMovements: [],
      bankDepositClearingBalance: 0,
      totals: { salesCount: 2, salesTotal: 500, cashIn: 0, cashOut: 0, safeDrops: 0 },
      restaurantOpenOrders: [],
      report: null,
      settings: {
        denominations: [],
        defaultFloat: null,
        cashOutApprovalLimit: 0,
        cashAccountability: "REGISTER",
        drawerWarnAmount: null,
      },
    });
    renderPage();
    await screen.findByRole("heading", { name: "Supermarket Till" });
    expect(getCurrentShift).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "X-report" }));

    await waitFor(() => expect(getCurrentShift).toHaveBeenCalledWith(
      expect.objectContaining({ companyId: "company-1" }),
      "session-token",
    ));
    expect(await screen.findByRole("heading", { name: "X-report" })).toBeTruthy();
  });

  it("clears the basket and notifies the cashier when assigned store context changes", async () => {
    setReadyTill([discreteProduct]);
    const { queryClient } = renderPage();

    fireEvent.click(await screen.findByRole("button", { name: /^Add item/ }));
    expect(await screen.findByText("1 × 500 RWF / loaf")).toBeTruthy();
    queryClient.setQueryData(["supermarketTillAccess", "company-1", "register-1", "cashier-1"], {
      register: { id: "register-1", code: "SM-01", name: "Checkout 1" },
      store: { id: "store-2", name: "Huye Store", assigned: true },
      stores: [{ id: "store-1", name: "Kigali Store", code: "KGL" }, { id: "store-2", name: "Huye Store", code: "HUY" }],
      cashier: { id: "cashier-1", name: "Aline" },
      shift: { id: "shift-2", shiftNumber: 9, status: "open" },
    });
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain(
      "Register, store, or shift changed. The previous basket was cleared; scan items again.",
    ));
    await waitFor(() => expect(screen.queryByText("1 × 500 RWF / loaf")).toBeNull());
  });

  it("adds repeated measured scans with exact four-decimal quantity arithmetic", async () => {
    setReadyTill([]);
    vi.mocked(scanSupermarketTillProduct)
      .mockResolvedValueOnce({ products: [weighedProduct], pagination: { limit: 50, hasMore: false, nextCursor: null } })
      .mockResolvedValueOnce({ products: [weighedProduct], pagination: { limit: 50, hasMore: false, nextCursor: null } });
    renderPage();

    const scanner = await screen.findByRole("searchbox", { name: "Scan or search" });
    fireEvent.change(scanner, { target: { value: "12345" } });
    fireEvent.submit(scanner.closest("form")!);
    fireEvent.change(await screen.findByRole("textbox", { name: /Measured quantity/ }), {
      target: { value: "0.1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add measured item" }));

    fireEvent.change(scanner, { target: { value: "12345" } });
    fireEvent.submit(scanner.closest("form")!);
    fireEvent.change(await screen.findByRole("textbox", { name: /Measured quantity/ }), {
      target: { value: "0.2" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add measured item" }));

    expect(await screen.findByText("0.3 × 1,200 RWF / kg")).toBeTruthy();
  });

  it("uses the server quote rather than the browser estimate for basket totals", async () => {
    setReadyTill([discreteProduct]);
    vi.mocked(getSupermarketTillQuote).mockResolvedValue({
      warehouseId: "store-1",
      registerId: "register-1",
      shiftId: "shift-1",
      quotedAt: "2025-01-01T10:00:00.000Z",
      lines: [{
        productId: discreteProduct._id,
        name: discreteProduct.name,
        unit: "loaf",
        quantity: 1,
        unitPrice: 600,
        taxRate: 0,
        subtotal: 600,
        discountAmount: 0,
        netAmount: 600,
        taxAmount: 0,
        lineTotal: 600,
        availableQuantity: 3,
        tracking: { type: "none", serialNumbers: [], batches: [] },
      }],
      totals: { subtotal: 600, discountAmount: 0, tax: 0, total: 600 },
    } satisfies SupermarketTillQuote);
    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: /^Add item/ }));
    fireEvent.click(screen.getByRole("button", { name: "Check server price and stock" }));

    expect(await screen.findByText("Prices, tax, and stock were checked by the server. Stock is checked again when checkout is completed.")).toBeTruthy();
    expect(screen.getAllByText("600 RWF").length).toBeGreaterThan(0);
    expect(getSupermarketTillQuote).toHaveBeenCalledWith(
      expect.objectContaining({ companyId: "company-1" }),
      "session-token",
      { warehouseId: "store-1", items: [{ productId: "bread-1", quantity: 1 }] },
    );
  });

  it("uses the server-assigned serial for a tracked unit without cashier input", async () => {
    const serialProduct: SupermarketTillProduct = {
      ...discreteProduct,
      _id: "serial-product",
      name: "Phone",
      trackingType: "serial",
    };
    setReadyTill([serialProduct]);
    vi.mocked(getSupermarketTillQuote).mockResolvedValue({
      warehouseId: "store-1",
      registerId: "register-1",
      shiftId: "shift-1",
      quotedAt: "2025-01-01T10:00:00.000Z",
      lines: [{
        productId: "serial-product",
        name: "Phone",
        unit: "loaf",
        quantity: 1,
        unitPrice: 500,
        taxRate: 0,
        subtotal: 500,
        discountAmount: 0,
        netAmount: 500,
        taxAmount: 0,
        lineTotal: 500,
        availableQuantity: 2,
        tracking: { type: "serial", serialNumbers: ["SERIAL-001"], batches: [] },
      }],
      totals: { subtotal: 500, discountAmount: 0, tax: 0, total: 500 },
    } satisfies SupermarketTillQuote);
    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: /^Add item/ }));
    expect(screen.getByText("The server will select available serial numbers when you check the price and stock.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Check server price and stock" }));

    expect(await screen.findByText("Automatically selected serial numbers: SERIAL-001")).toBeTruthy();
    expect(getSupermarketTillQuote).toHaveBeenCalledWith(
      expect.anything(),
      "session-token",
      { warehouseId: "store-1", items: [{ productId: "serial-product", quantity: 1 }] },
    );
  });

  it("applies only the server discount quote and completes the configured manager approval flow", async () => {
    setReadyTill([discreteProduct]);
    vi.mocked(getSupermarketTillQuote).mockResolvedValue({
      warehouseId: "store-1",
      registerId: "register-1",
      shiftId: "shift-1",
      quotedAt: "2025-01-01T10:00:00.000Z",
      lines: [{
        productId: discreteProduct._id,
        name: discreteProduct.name,
        unit: "loaf",
        quantity: 1,
        unitPrice: 500,
        taxRate: 0,
        subtotal: 500,
        discountAmount: 0,
        netAmount: 500,
        taxAmount: 0,
        lineTotal: 500,
        availableQuantity: 3,
        tracking: { type: "none", serialNumbers: [], batches: [] },
      }],
      totals: { subtotal: 500, discountAmount: 0, tax: 0, total: 500 },
    } satisfies SupermarketTillQuote);
    vi.mocked(applySupermarketTillDiscount)
      .mockResolvedValueOnce({
        status: "APPROVAL_REQUIRED",
        approvalContext: { discountPct: 20 },
        quote: { totals: { grandTotal: 400, totalTax: 0, discountAmount: 100 } },
        message: "Manager approval required.",
      })
      .mockResolvedValueOnce({
        status: "APPLIED",
        approvalContext: { discountPct: 20 },
        quote: { totals: { grandTotal: 400, totalTax: 0, discountAmount: 100 } },
      });
    mockAuth.listEligibleApprovalManagers.mockResolvedValue([
      { id: "manager-1", name: "Manager", role: "Manager" },
    ]);
    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: /^Add item/ }));
    fireEvent.click(screen.getByRole("button", { name: "Check server price and stock" }));
    await screen.findByText("Prices, tax, and stock were checked by the server. Stock is checked again when checkout is completed.");
    expect(screen.queryByRole("region", { name: "Discount" })).toBeNull();
    const takePayment = await screen.findByRole("button", { name: "Take payment" });
    await waitFor(() => expect(takePayment.hasAttribute("disabled")).toBe(false));
    fireEvent.click(takePayment);
    expect(await screen.findByRole("region", { name: "Discount" })).toBeTruthy();
    fireEvent.change(screen.getByRole("spinbutton", { name: "Discount percentage" }), { target: { value: "20" } });
    fireEvent.change(screen.getByRole("combobox", { name: "Configured reason" }), { target: { value: "Damaged packaging" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply configured discount" }));

    expect(await screen.findByText("A manager must approve this discount before it is applied.")).toBeTruthy();
    fireEvent.change(await screen.findByRole("combobox", { name: "Approving manager" }), { target: { value: "manager-1" } });
    fireEvent.click(screen.getByRole("button", { name: "Request manager approval" }));

    await waitFor(() => expect(applySupermarketTillDiscount).toHaveBeenCalledTimes(2));
    expect(mockAuth.requestRemoteApproval).toHaveBeenCalledWith("discount", { discountPct: 20 }, "manager-1");
    expect(screen.getAllByText("400 RWF").length).toBeGreaterThan(0);
    expect(vi.mocked(applySupermarketTillDiscount).mock.calls[1][2]).toMatchObject({ managerApprovalId: "manager-approval-1" });
  });

  it("posts quoted serial and lot allocations through the canonical Payments V2 checkout", async () => {
    const serialProduct: SupermarketTillProduct = {
      ...discreteProduct,
      _id: "serial-product",
      name: "Phone",
      trackingType: "serial",
    };
    const batchProduct: SupermarketTillProduct = {
      ...discreteProduct,
      _id: "batch-product",
      name: "Milk",
      trackingType: "batch",
    };
    setReadyTill([serialProduct, batchProduct]);
    vi.mocked(getSupermarketTillQuote).mockResolvedValue({
      warehouseId: "store-1",
      registerId: "register-1",
      shiftId: "shift-1",
      quotedAt: "2025-01-01T10:00:00.000Z",
      lines: [
        {
          productId: "serial-product",
          name: "Phone",
          unit: "loaf",
          quantity: 1,
          unitPrice: 500,
          taxRate: 0,
          subtotal: 500,
          discountAmount: 0,
          netAmount: 500,
          taxAmount: 0,
          lineTotal: 500,
          availableQuantity: 3,
          tracking: { type: "serial", serialNumbers: ["SERIAL-001"], batches: [] },
        },
        {
          productId: "batch-product",
          name: "Milk",
          unit: "loaf",
          quantity: 1,
          unitPrice: 500,
          taxRate: 0,
          subtotal: 500,
          discountAmount: 0,
          netAmount: 500,
          taxAmount: 0,
          lineTotal: 500,
          availableQuantity: 3,
          tracking: {
            type: "batch",
            serialNumbers: [],
            batches: [{ batchId: "batch-1", batchNo: "LOT-1", quantity: 1, expiryDate: null }],
          },
        },
      ],
      totals: { subtotal: 1000, discountAmount: 0, tax: 0, total: 1000 },
    } satisfies SupermarketTillQuote);
    vi.mocked(createSupermarketTillPendingSale).mockResolvedValue({
      id: "sale-1",
      referenceNo: "SM-0001",
      totalAmount: 1000,
    });
    vi.mocked(recordSupermarketTillPayments).mockResolvedValue({ amountPaid: 1000, balanceDue: 0 });
    renderPage();

    const addButtons = await screen.findAllByRole("button", { name: /^Add item/ });
    fireEvent.click(addButtons[0]);
    fireEvent.click(addButtons[1]);
    fireEvent.click(screen.getByRole("button", { name: "Check server price and stock" }));
    await screen.findByText("Prices, tax, and stock were checked by the server. Stock is checked again when checkout is completed.");
    expect(screen.getByText("Automatically selected serial numbers: SERIAL-001")).toBeTruthy();
    expect(screen.getByText("Server-selected lots: LOT-1 · 1 loaf")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Take payment" }));
    fireEvent.click(await screen.findByRole("button", { name: "Confirm payment" }));

    expect(await screen.findByText("Sale completed")).toBeTruthy();
    expect(createSupermarketTillPendingSale).toHaveBeenCalledWith(
      expect.anything(),
      "session-token",
      expect.objectContaining({
        warehouseId: "store-1",
        items: expect.arrayContaining([
          expect.objectContaining({ productId: "serial-product", serialNumbers: ["SERIAL-001"] }),
          expect.objectContaining({
            productId: "batch-product",
            batchAllocations: [{ batchId: "batch-1", quantity: 1 }],
          }),
        ]),
      }),
      expect.any(String),
    );
    expect(recordSupermarketTillPayments).toHaveBeenCalledWith(
      expect.anything(),
      "session-token",
      "sale-1",
      [{ method: "CASH", amount: 1000, tendered: 1000 }],
      expect.any(String),
    );
    expect(completeSupermarketTillPendingSale).toHaveBeenCalled();
  });

  it("recovers a pending sale after reload and takes only its remaining balance", async () => {
    setReadyTill([]);
    vi.mocked(getSupermarketTillPendingShiftSales).mockResolvedValue({
      shiftId: "shift-1",
      unpaidSales: [],
      salesWithMoneyReceived: [{
        saleId: "sale-pending",
        referenceNo: "SM-PENDING-01",
        totalAmount: 500,
        amountReceived: 100,
        amountRefunded: 0,
        balanceDue: 400,
        paymentSummary: [{
          id: "payment-existing",
          method: "CASH",
          status: "SUCCESS",
          amount: 100,
          attempts: [],
        }],
        canTakeRemaining: true,
        canComplete: false,
        canRefundAndCancel: false,
      }],
      pendingProviderSales: [],
      manualMobileMoneyMode: "INSTANT",
      manualMobileMoneyReceivers: {},
      enabledMethods: ["CASH"],
    });
    vi.mocked(recordSupermarketTillPayments).mockResolvedValue({ amountPaid: 400, balanceDue: 0 });
    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: "Resume payment" }));
    expect(await screen.findByText(/Amount due: 400 RWF/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Retry payment" }));

    await waitFor(() => expect(recordSupermarketTillPayments).toHaveBeenCalledWith(
      expect.anything(),
      "session-token",
      "sale-pending",
      [{ method: "CASH", amount: 400, tendered: 400 }],
      expect.any(String),
    ));
    expect(await screen.findByText("Sale completed")).toBeTruthy();
    expect(createSupermarketTillPendingSale).not.toHaveBeenCalled();
  });

  it("blocks new checkout when pending-sale recovery fails", async () => {
    setReadyTill([discreteProduct]);
    vi.mocked(getSupermarketTillPendingShiftSales).mockRejectedValue(new Error("Recovery service unavailable."));
    vi.mocked(getSupermarketTillQuote).mockResolvedValue({
      warehouseId: "store-1",
      registerId: "register-1",
      shiftId: "shift-1",
      quotedAt: "2025-01-01T10:00:00.000Z",
      lines: [{
        productId: discreteProduct._id,
        name: discreteProduct.name,
        unit: "loaf",
        quantity: 1,
        unitPrice: 500,
        taxRate: 0,
        subtotal: 500,
        discountAmount: 0,
        netAmount: 500,
        taxAmount: 0,
        lineTotal: 500,
        availableQuantity: 3,
        tracking: { type: "none", serialNumbers: [], batches: [] },
      }],
      totals: { subtotal: 500, discountAmount: 0, tax: 0, total: 500 },
    } satisfies SupermarketTillQuote);
    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: /^Add item/ }));
    fireEvent.click(screen.getByRole("button", { name: "Check server price and stock" }));
    await screen.findByText("Prices, tax, and stock were checked by the server. Stock is checked again when checkout is completed.");

    expect(await screen.findByText(/Pending sales could not be checked/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Take payment" }).hasAttribute("disabled")).toBe(true);
    expect(createSupermarketTillPendingSale).not.toHaveBeenCalled();
  });

  it("records configured split tender allocations against the authoritative total", async () => {
    setReadyTill([discreteProduct]);
    vi.mocked(getSupermarketTillPaymentFlow).mockResolvedValue({
      registerId: "register-1",
      paymentFlow: "PAYMENTS_V2",
      effectivePaymentMethods: ["CASH", "CARD"].map((method) => ({
        id: method.toLowerCase(),
        type: method,
        displayName: method === "CASH" ? "Cash" : "Card",
        enabled: true,
        requiresReference: false,
        referenceLabel: "Payment reference",
        requiresCustomer: false,
        confirmationMode: "instant" as const,
        providers: [],
      })),
    });
    vi.mocked(getSupermarketTillQuote).mockResolvedValue({
      warehouseId: "store-1",
      registerId: "register-1",
      shiftId: "shift-1",
      quotedAt: "2025-01-01T10:00:00.000Z",
      lines: [{
        productId: discreteProduct._id,
        name: discreteProduct.name,
        unit: "loaf",
        quantity: 1,
        unitPrice: 500,
        taxRate: 0,
        subtotal: 500,
        discountAmount: 0,
        netAmount: 500,
        taxAmount: 0,
        lineTotal: 500,
        availableQuantity: 3,
        tracking: { type: "none", serialNumbers: [], batches: [] },
      }],
      totals: { subtotal: 500, discountAmount: 0, tax: 0, total: 500 },
    } satisfies SupermarketTillQuote);
    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: /^Add item/ }));
    fireEvent.click(screen.getByRole("button", { name: "Check server price and stock" }));
    await screen.findByText("Prices, tax, and stock were checked by the server. Stock is checked again when checkout is completed.");
    fireEvent.click(screen.getByRole("button", { name: "Take payment" }));
    fireEvent.click(await screen.findByRole("button", { name: "Split payment" }));
    fireEvent.click(screen.getByRole("button", { name: "Add payment method" }));
    const amounts = screen.getAllByRole("spinbutton", { name: "Amount allocated (RWF)" });
    fireEvent.change(amounts[0], { target: { value: "200" } });
    fireEvent.change(amounts[1], { target: { value: "300" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirm payment" }));

    await waitFor(() => expect(recordSupermarketTillPayments).toHaveBeenCalledWith(
      expect.anything(),
      "session-token",
      "sale-1",
      [
        { method: "CASH", amount: 200, tendered: 200 },
        { method: "CARD", amount: 300 },
      ],
      expect.any(String),
    ));
    expect(await screen.findByText("Sale completed")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "View / print receipt" }));
    expect(screen.getByTestId("current-path").textContent).toBe("/pos/till/receipt/sale-1");
  });

  it("posts a configured legacy payment through the canonical direct-sale path", async () => {
    setReadyTill([discreteProduct]);
    vi.mocked(getSupermarketTillPaymentFlow).mockResolvedValue({
      registerId: "register-1",
      paymentFlow: "LEGACY",
      effectivePaymentMethods: [{
        id: "cash",
        type: "CASH",
        displayName: "Cash",
        enabled: true,
        requiresReference: false,
        referenceLabel: "Payment reference",
        requiresCustomer: false,
        confirmationMode: "instant",
        providers: [],
      }],
    });
    vi.mocked(getSupermarketTillQuote).mockResolvedValue({
      warehouseId: "store-1",
      registerId: "register-1",
      shiftId: "shift-1",
      quotedAt: "2025-01-01T10:00:00.000Z",
      lines: [{
        productId: discreteProduct._id,
        name: discreteProduct.name,
        unit: "loaf",
        quantity: 1,
        unitPrice: 500,
        taxRate: 0,
        subtotal: 500,
        discountAmount: 0,
        netAmount: 500,
        taxAmount: 0,
        lineTotal: 500,
        availableQuantity: 3,
        tracking: { type: "none", serialNumbers: [], batches: [] },
      }],
      totals: { subtotal: 500, discountAmount: 0, tax: 0, total: 500 },
    } satisfies SupermarketTillQuote);
    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: `Add item: ${discreteProduct.name}` }));
    fireEvent.click(screen.getByRole("button", { name: "Check server price and stock" }));
    await screen.findByText("Prices, tax, and stock were checked by the server. Stock is checked again when checkout is completed.");
    fireEvent.click(screen.getByRole("button", { name: "Take payment" }));
    fireEvent.change(screen.getByRole("spinbutton", { name: "Cash tendered" }), { target: { value: "600" } });
    fireEvent.click(await screen.findByRole("button", { name: "Confirm payment" }));

    expect(await screen.findByText("Sale completed")).toBeTruthy();
    expect(createSupermarketTillSale).toHaveBeenCalledWith(
      expect.anything(),
      "session-token",
      expect.objectContaining({
        warehouseId: "store-1",
        paymentMethod: "cash",
        payments: [{ paymentMethod: "cash", amount: 600 }],
      }),
      expect.any(String),
    );
    expect(createSupermarketTillPendingSale).not.toHaveBeenCalled();
  });

  it("selects an existing customer and includes it in the sale payload", async () => {
    setReadyTill([discreteProduct]);
    const customer = {
      id: "customer-1",
      name: "Aline Uwase",
      code: "CUS-001",
      phone: "+250781234567",
      isWalkIn: false,
    };
    vi.mocked(searchSupermarketTillCustomers).mockResolvedValue([customer]);
    vi.mocked(getSupermarketTillPaymentFlow).mockResolvedValue({
      registerId: "register-1",
      paymentFlow: "LEGACY",
      effectivePaymentMethods: [{
        id: "cash",
        type: "CASH",
        displayName: "Cash",
        enabled: true,
        requiresReference: false,
        referenceLabel: "Payment reference",
        requiresCustomer: false,
        confirmationMode: "instant",
        providers: [],
      }],
    });
    vi.mocked(getSupermarketTillQuote).mockResolvedValue({
      warehouseId: "store-1",
      registerId: "register-1",
      shiftId: "shift-1",
      quotedAt: "2025-01-01T10:00:00.000Z",
      lines: [{
        productId: discreteProduct._id,
        name: discreteProduct.name,
        unit: "loaf",
        quantity: 1,
        unitPrice: 500,
        taxRate: 0,
        subtotal: 500,
        discountAmount: 0,
        netAmount: 500,
        taxAmount: 0,
        lineTotal: 500,
        availableQuantity: 3,
        tracking: { type: "none", serialNumbers: [], batches: [] },
      }],
      totals: { subtotal: 500, discountAmount: 0, tax: 0, total: 500 },
    } satisfies SupermarketTillQuote);
    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: `Add item: ${discreteProduct.name}` }));
    fireEvent.click(screen.getByRole("button", { name: "Check server price and stock" }));
    await screen.findByText("Prices, tax, and stock were checked by the server. Stock is checked again when checkout is completed.");
    fireEvent.click(screen.getByRole("button", { name: "Take payment" }));
    fireEvent.change(screen.getByRole("searchbox", { name: "Search customers by name, phone, or code" }), {
      target: { value: "Aline" },
    });
    fireEvent.click(await screen.findByRole("button", { name: /Aline Uwase/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Confirm payment" }));

    await waitFor(() => expect(createSupermarketTillSale).toHaveBeenCalledWith(
      expect.anything(),
      "session-token",
      expect.objectContaining({
        clientId: "customer-1",
        clientInfo: { name: "Aline Uwase", contact: { phone: "+250781234567" } },
      }),
      expect.any(String),
    ));
  });

  it("quick-adds a customer and selects the created record for checkout", async () => {
    setReadyTill([discreteProduct]);
    vi.mocked(getSupermarketTillQuote).mockResolvedValue({
      warehouseId: "store-1",
      registerId: "register-1",
      shiftId: "shift-1",
      quotedAt: "2025-01-01T10:00:00.000Z",
      lines: [{
        productId: discreteProduct._id,
        name: discreteProduct.name,
        unit: "loaf",
        quantity: 1,
        unitPrice: 500,
        taxRate: 0,
        subtotal: 500,
        discountAmount: 0,
        netAmount: 500,
        taxAmount: 0,
        lineTotal: 500,
        availableQuantity: 3,
        tracking: { type: "none", serialNumbers: [], batches: [] },
      }],
      totals: { subtotal: 500, discountAmount: 0, tax: 0, total: 500 },
    } satisfies SupermarketTillQuote);
    vi.mocked(createSupermarketTillCustomer).mockResolvedValue({
      id: "customer-new",
      name: "Mugisha Eric",
      code: "CUS-002",
      phone: "+250788765432",
      isWalkIn: false,
    });
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: `Add item: ${discreteProduct.name}` }));
    fireEvent.click(screen.getByRole("button", { name: "Check server price and stock" }));
    await screen.findByText("Prices, tax, and stock were checked by the server. Stock is checked again when checkout is completed.");
    fireEvent.click(await screen.findByRole("button", { name: "Take payment" }));
    fireEvent.click(screen.getByRole("button", { name: "Add a new customer" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Customer name" }), {
      target: { value: "Mugisha Eric" },
    });
    fireEvent.change(screen.getByRole("textbox", { name: "Phone number (optional)" }), {
      target: { value: "0788765432" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save and select" }));

    expect(await screen.findByText(/Mugisha Eric.*\+250788765432/)).toBeTruthy();
    expect(createSupermarketTillCustomer).toHaveBeenCalledWith(
      expect.anything(),
      "session-token",
      { name: "Mugisha Eric", phone: "0788765432", warehouseId: "store-1" },
      expect.any(String),
    );
  });

  it("queues an offline cash sale with the sale total separate from cash tendered", async () => {
    setOfflineTill([discreteProduct]);
    vi.mocked(queueOfflinePosSale).mockImplementationOnce(async (sale) => sale);
    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: `Add item: ${discreteProduct.name}` }));
    fireEvent.click(await screen.findByRole("button", { name: "Take payment" }));
    fireEvent.change(screen.getByRole("spinbutton", { name: "Cash tendered" }), {
      target: { value: "600" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Confirm payment" }));

    await waitFor(() => {
      if (!vi.mocked(queueOfflinePosSale).mock.calls.length) {
        const alerts = screen.queryAllByRole("alert").map((alert) => alert.textContent).filter(Boolean).join(" | ");
        if (alerts) throw new Error(alerts);
      }
      expect(queueOfflinePosSale).toHaveBeenCalledOnce();
    });
    const queuedSale = vi.mocked(queueOfflinePosSale).mock.calls[0][0];
    expect(vi.mocked(queueOfflinePosSale).mock.calls[0][1]).toEqual({ appVersion: POS_APP_VERSION });
    expect(screen.queryByRole("region", { name: "Offline queue" })).toBeNull();
    expect(screen.getByRole("button", { name: "Offline queue (1)" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Offline queue (1)" }));
    expect(queuedSale.requestData).toMatchObject({
      paymentAmount: 500,
      payments: [{ paymentMethod: "cash", amount: 500, tendered: 600 }],
      offlineReceiptNumber: "SM-2026-00001",
    });
    expect(queuedSale.receiptSnapshot).toMatchObject({
      total: 500,
      cashReceived: 600,
      changeDue: 100,
      receiptType: "PROVISIONAL_NOT_A_TAX_INVOICE",
    });
    expect(createSupermarketTillSale).not.toHaveBeenCalled();
    expect(createSupermarketTillPendingSale).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole("button", { name: "View receipt" }));
    expect(await screen.findByRole("heading", { name: "Provisional receipt — not a tax invoice" })).toBeTruthy();
    expect(screen.getByText("This receipt records a sale queued on this register. It is not a tax invoice.")).toBeTruthy();
    expect(screen.getByText("100 RWF")).toBeTruthy();
  });

  it("repairs and syncs an existing version-rejected offline sale when the till reconnects", async () => {
    setReadyTill([]);
    const deviceId = getPosDeviceId("company-1");
    const operationId = "offline-sale-version-rejected";
    const createdAt = new Date().toISOString();
    const requestData = {
      offlineReceiptNumber: "SM-2026-00002",
      items: [{ productId: "bread-1", quantity: 1 }],
    };
    const rejectedSale: OfflinePosSale = {
      id: operationId,
      key: operationId,
      companyId: "company-1",
      cashierId: "cashier-1",
      deviceId,
      registerId: "SM-01",
      createdAt,
      paymentFlow: "PAYMENTS_V2",
      total: 15_000,
      currencyCode: "RWF",
      requestData,
      receiptSnapshot: { receiptType: "PROVISIONAL_NOT_A_TAX_INVOICE", total: 15_000 },
      status: "review",
      operationId,
      sequence: 1,
      appVersion: "unknown",
      lastError: "This POS app version is outside the supported window (0.0.1 through 0.0.1).",
    };
    vi.mocked(listOfflinePosSales).mockResolvedValueOnce([rejectedSale]);
    let outboxAppVersion = "unknown";
    const savedOperation: PosSyncOperationEnvelope & { state: "needs_review"; saleId: string } = {
      operationId,
      deviceId,
      registerId: "SM-01",
      companyId: "company-1",
      sequence: 1,
      type: "SALE_COMPLETE",
      payload: requestData,
      deviceTime: createdAt,
      schemaVersion: 2,
      paymentFlow: "PAYMENTS_V2",
      appVersion: "unknown",
      snapshotVersion: null,
      signature: null,
      state: "needs_review",
      saleId: rejectedSale.id,
    };
    vi.mocked(listOfflinePosOperations).mockImplementation(async () => [{
      ...savedOperation,
      appVersion: outboxAppVersion,
    }]);
    vi.mocked(updateOfflinePosSale).mockImplementation(async (sale) => {
      outboxAppVersion = sale.appVersion || outboxAppVersion;
    });
    vi.mocked(pushPosOfflineOperations).mockResolvedValue({
      results: [{
        operationId,
        status: "synced",
        result: { _id: "invoice-752", invoiceNumber: "INV-2026-00752" },
      }],
    });
    renderPage();

    await waitFor(() => {
      expect(pushPosOfflineOperations).toHaveBeenCalledOnce();
      expect(screen.queryByRole("button", { name: "Offline queue (1)" })).toBeNull();
    });
    expect(vi.mocked(pushPosOfflineOperations).mock.calls[0][2][0]).toMatchObject({
      operationId,
      appVersion: POS_APP_VERSION,
      payload: requestData,
    });
    expect(vi.mocked(updateOfflinePosSale).mock.calls.map(([sale]) => sale)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: rejectedSale.id, appVersion: POS_APP_VERSION, status: "queued" }),
        expect.objectContaining({ id: rejectedSale.id, status: "synced", invoiceNumber: "INV-2026-00752" }),
      ]),
    );
  });

  it("blocks serial-tracked products during offline checkout", async () => {
    setOfflineTill([{ ...discreteProduct, trackingType: "serial" }]);
    renderPage();

    const addButton = await screen.findByRole("button", { name: `Add item: ${discreteProduct.name}` });
    expect(addButton.hasAttribute("disabled")).toBe(true);
    expect(screen.getByText("Online checkout required")).toBeTruthy();
    expect(queueOfflinePosSale).not.toHaveBeenCalled();
  });

  it("allows an online cashier to refresh a stale signed offline snapshot", async () => {
    setReadyTill([]);
    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: "Refresh offline data" }));

    await waitFor(() => expect(issueSupermarketOfflineSnapshot).toHaveBeenCalledTimes(2));
  });
});
