import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PosTillHeaderWarehouseSlotContext, PosTillQuickActionsSlotContext } from "@/app/pos-auth/PosTillLayout";
import PharmacyCheckoutPage from "./PharmacyCheckoutPage";

const { mockAuth, mockApi, mockLib, mockOffline, mockCatalog } = vi.hoisted(() => ({
  mockAuth: {
    binding: {
      companyId: "company-1",
      deviceId: "device-1",
      deviceToken: "device-token",
      register: { id: "register-1", code: "PH-01", name: "Pharmacy 1", systemTillType: "pharmacy" },
    },
    session: { status: "active", user: { id: "user-1", name: "Pharmacist" } },
    sessionToken: "session-token",
    user: { id: "user-1", name: "Pharmacist" },
    can: vi.fn(() => true),
    listEligibleApprovalManagers: vi.fn(),
    requestRemoteApproval: vi.fn(),
  },
  mockApi: {
    listPharmacyCheckoutWarehouses: vi.fn(),
    getPharmacyCheckoutPaymentFlow: vi.fn(),
    getPharmacyCheckoutCustomer: vi.fn(),
    getPharmacyCheckoutFiscalReceipt: vi.fn(),
    getCurrentShift: vi.fn(),
    getLegacyTillActive: vi.fn(),
    listPharmacyPrescriptions: vi.fn(),
    listPharmacyCheckoutBatches: vi.fn(),
    searchPharmacyCheckoutProducts: vi.fn(),
    searchPharmacyCheckoutCustomers: vi.fn(),
    searchPharmacyPatients: vi.fn(),
    createPharmacyCheckoutSale: vi.fn(),
    createPosPendingSale: vi.fn(),
    recordPosManualMobileMoneyPayment: vi.fn(),
    recordPosPaymentAllocations: vi.fn(),
    listPharmacyInsuranceProviders: vi.fn(),
    listPharmacyInsuranceMembers: vi.fn(),
    createPharmacyInsuranceMember: vi.fn(),
    verifyPharmacyInsuranceMember: vi.fn(),
    recordPharmacyInsuranceEligibility: vi.fn(),
    requestPharmacyInsuranceAuthorization: vi.fn(),
    recordPharmacyInsuranceAuthorizationResponse: vi.fn(),
    createPharmacyInsuranceClaim: vi.fn(),
    listPharmacyInsuranceClaims: vi.fn(),
    submitPharmacyInsuranceClaim: vi.fn(),
    recordPharmacyInsuranceClaimDecision: vi.fn(),
    recordPharmacyInsuranceSettlement: vi.fn(),
    recordPharmacyInsuranceAdjustment: vi.fn(),
    completePosPendingSale: vi.fn(),
    pushPosOfflineOperations: vi.fn(),
  },
  mockLib: {
    getCheckoutPaymentFlow: vi.fn(),
    applyDiscounts: vi.fn(),
    issueOfflineSnapshot: vi.fn(),
    getInvoices: vi.fn(),
    getCreditNotes: vi.fn(),
    getPosCreditAccount: vi.fn(),
    getCustomerStatement: vi.fn(),
  },
  mockOffline: {
    getPosDeviceSigningPrivateKey: vi.fn(),
    getSecureOfflineValue: vi.fn(),
    listOfflinePosOperations: vi.fn(),
    listOfflinePosSales: vi.fn(),
    queueOfflinePosSale: vi.fn(),
    registerPosOutboxBackgroundSync: vi.fn(),
    saveSecureOfflineValue: vi.fn(),
    updateOfflinePosSale: vi.fn(),
  },
  mockCatalog: {
    readPosCatalogSnapshot: vi.fn(),
    writePosCatalogSnapshot: vi.fn(),
  },
}));

vi.mock("@/app/pos-auth/PosAuthProvider", () => ({
  usePosAuth: () => mockAuth,
}));

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ hasPermission: () => true }),
}));

vi.mock("@/services/posAuthService", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/services/posAuthService")>();
  return { ...actual, ...mockApi };
});

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return {
    ...actual,
    salesLegacyApi: {
      ...actual.salesLegacyApi,
      getCheckoutPaymentFlow: mockLib.getCheckoutPaymentFlow,
      applyDiscounts: mockLib.applyDiscounts,
      issueOfflineSnapshot: mockLib.issueOfflineSnapshot,
      getCustomerStatement: mockLib.getCustomerStatement,
    },
    posCreditAccountsApi: {
      ...actual.posCreditAccountsApi,
      get: mockLib.getPosCreditAccount,
    },
    invoicesApi: {
      ...actual.invoicesApi,
      getAll: mockLib.getInvoices,
    },
    creditNotesApi: {
      ...actual.creditNotesApi,
      getAll: mockLib.getCreditNotes,
    },
  };
});

vi.mock("@/app/pages/sales-legacy/posOfflineQueueStore", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/app/pages/sales-legacy/posOfflineQueueStore")>();
  return { ...actual, ...mockOffline };
});

vi.mock("@/app/pages/sales-legacy/posCatalogCache", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/app/pages/sales-legacy/posCatalogCache")>();
  return { ...actual, ...mockCatalog };
});

vi.mock("@/services/posRequestIdempotency", () => ({
  getPosRequestIdempotencyKey: vi.fn(async () => "pharmacy-checkout-test-key"),
}));

vi.mock("@/app/components/BarcodeScanner", () => ({
  default: ({ onScan }: { onScan: (value: string) => void }) => (
    <button type="button" onClick={() => onScan("123456789")}>Simulate QR scan</button>
  ),
}));

const otcMedicine = {
  _id: "medicine-1",
  name: "Paracetamol 500mg",
  sku: "PARA-500",
  barcode: "123456789",
  sellingPrice: 1000,
  unit: "tablet",
  taxRate: 0,
  taxCode: "A",
  currentStock: 30,
  averageCost: 500,
  isAvailable: true,
  trackingType: "none" as const,
  pharmacy: {
    genericName: "Paracetamol",
    brandName: "Pain Relief",
    manufacturerName: "Example Labs",
    activeIngredients: [{ name: "Paracetamol", strength: "500 mg" }],
    atcCode: "N02BE01",
    atcName: "Anilides",
    atcLevel: "Chemical substance",
    strength: "500mg",
    dosageForm: "tablet",
    prescriptionStatus: "OTC" as const,
    controlled: false,
  },
};

function renderPage(initialPath = "/pos/pharmacy/checkout") {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const globalHeader = document.createElement("div");
  globalHeader.className = "pharmacy-checkout-test-header";
  globalHeader.dataset.testid = "pharmacy-global-header";
  const headerActions = document.createElement("div");
  headerActions.className = "pos-till-header-controls";
  const warehouseSlot = document.createElement("div");
  warehouseSlot.className = "pos-till-header-warehouse-slot";
  globalHeader.append(warehouseSlot, headerActions);
  document.body.append(globalHeader);

  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <QueryClientProvider client={queryClient}>
        <PosTillQuickActionsSlotContext.Provider value={headerActions}>
          <PosTillHeaderWarehouseSlotContext.Provider value={warehouseSlot}>
            <PharmacyCheckoutPage />
            <CurrentLocation />
          </PosTillHeaderWarehouseSlotContext.Provider>
        </PosTillQuickActionsSlotContext.Provider>
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

function CurrentLocation() {
  const location = useLocation();
  return <output data-testid="router-location">{`${location.pathname}${location.search}`}</output>;
}

describe("Pharmacy checkout", () => {
  afterEach(() => {
    cleanup();
    document.querySelectorAll(".pharmacy-checkout-test-header").forEach((header) => header.remove());
    Object.defineProperty(navigator, "onLine", { configurable: true, value: true });
    onlineManager.setOnline(true);
    window.dispatchEvent(new Event("online"));
  });

  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(navigator, "onLine", { configurable: true, value: true });
    onlineManager.setOnline(true);
    sessionStorage.clear();
    mockAuth.can.mockReturnValue(true);
    mockAuth.listEligibleApprovalManagers.mockResolvedValue([{ id: "manager-1", name: "Manager", role: "Manager" }]);
    mockAuth.requestRemoteApproval.mockResolvedValue("discount-approval-1");
    mockLib.getCheckoutPaymentFlow.mockResolvedValue({
      success: true,
      data: {
        discountReasons: ["Damaged packaging"],
        features: { manualDiscounts: true },
      },
    });
    mockLib.applyDiscounts.mockResolvedValue({
      success: true,
      data: {
        status: "APPLIED",
        quote: { totals: { grandTotal: 900, totalTax: 0, discountAmount: 100 } },
      },
    });
    mockLib.getInvoices.mockResolvedValue({ success: true, data: { invoices: [] } });
    mockLib.getCreditNotes.mockResolvedValue({ success: true, data: { data: [] } });
    mockLib.getPosCreditAccount.mockResolvedValue({
      success: true,
      data: {
        account: { creditAccountStatus: "ACTIVE", creditLimit: 5000, outstandingBalance: 0, creditTermsDays: 30, isWalkIn: false },
        openInvoices: [],
      },
    });
    mockLib.getCustomerStatement.mockResolvedValue({
      success: true,
      data: { summary: { invoiceCount: 0, totalPaid: 0, totalOutstanding: 0 }, invoices: [], receipts: [] },
    });
    mockLib.issueOfflineSnapshot.mockResolvedValue({
      success: true,
      data: {
        capability: "signed-pharmacy-capability",
        issuedAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
        queueLimit: 10,
        maxHours: 1,
        offlinePolicy: {
          enabled: true,
          requiresFiscalSubmission: false,
          provisionalFiscalReceiptsAllowed: false,
          maxHours: 1,
          maxSales: 10,
          maxSingleSaleRwf: 10000,
          maxTotalValueRwf: 50000,
          actions: {},
        },
        offlineActionCaps: {},
        offlineManagerApproval: { enabled: false, caps: {} },
        paymentFlow: "LEGACY",
        receiptNumbers: ["PH-2026-00001"],
        productCount: 1,
        pharmacySellingUnitsByProduct: {
          "medicine-1": [{ code: "base", label: "tablet", baseQuantity: 1, priceRwf: 1000, priceTiers: [] }],
        },
        serialNumbersByProduct: {},
        batchesByProduct: {},
        transfersByProduct: {},
      },
    });
    mockOffline.getPosDeviceSigningPrivateKey.mockResolvedValue({});
    mockOffline.getSecureOfflineValue.mockResolvedValue(null);
    mockOffline.listOfflinePosOperations.mockResolvedValue([]);
    mockOffline.listOfflinePosSales.mockResolvedValue([]);
    mockOffline.queueOfflinePosSale.mockImplementation(async (sale) => sale);
    mockOffline.registerPosOutboxBackgroundSync.mockResolvedValue(undefined);
    mockOffline.saveSecureOfflineValue.mockResolvedValue(undefined);
    mockOffline.updateOfflinePosSale.mockResolvedValue(undefined);
    mockCatalog.readPosCatalogSnapshot.mockResolvedValue(null);
    mockCatalog.writePosCatalogSnapshot.mockResolvedValue(undefined);
    mockApi.listPharmacyCheckoutWarehouses.mockResolvedValue([{ id: "warehouse-1", name: "Pharmacy stock", code: "PH" }]);
    mockApi.getPharmacyCheckoutPaymentFlow.mockResolvedValue({
      paymentFlow: "LEGACY",
      effectivePaymentMethods: [{
        id: "cash",
        type: "cash",
        displayName: "Cash",
        enabled: true,
        requiresReference: false,
        referenceLabel: "",
        requiresCustomer: false,
        confirmationMode: "instant",
        providers: [],
      }],
    });
    mockApi.getLegacyTillActive.mockResolvedValue({
      success: true,
      data: { _id: "till-session-1", status: "open", openedAt: "2026-01-01T10:00:00.000Z", openingFloat: 0 },
    });
    mockApi.listPharmacyPrescriptions.mockResolvedValue([]);
    mockApi.searchPharmacyPatients.mockResolvedValue([]);
    mockApi.searchPharmacyCheckoutCustomers.mockResolvedValue([]);
    mockApi.listPharmacyInsuranceProviders.mockResolvedValue({ providers: [], verificationMode: "manual" });
    mockApi.listPharmacyInsuranceMembers.mockResolvedValue({ members: [] });
    mockApi.createPharmacyInsuranceMember.mockResolvedValue({ member: { id: "member-1" } });
    mockApi.verifyPharmacyInsuranceMember.mockResolvedValue({ member: { id: "member-1", status: "active" } });
    mockApi.recordPharmacyInsuranceEligibility.mockResolvedValue({ eligibility: { id: "eligibility-1" }, requiresPreauthorization: false });
    mockApi.requestPharmacyInsuranceAuthorization.mockResolvedValue({ authorization: { id: "authorization-1" } });
    mockApi.recordPharmacyInsuranceAuthorizationResponse.mockResolvedValue({ authorization: { id: "authorization-1" } });
    mockApi.createPharmacyInsuranceClaim.mockResolvedValue({ claim: { id: "claim-1", claimNumber: "IC-1" } });
    mockApi.listPharmacyInsuranceClaims.mockResolvedValue({ claims: [] });
    mockApi.getPharmacyCheckoutCustomer.mockResolvedValue({
      id: "customer-1",
      name: "Kigali Clinic",
      code: "CL-01",
      phone: "0780000000",
    });
    mockApi.getPharmacyCheckoutFiscalReceipt.mockResolvedValue({
      fiscalMode: "none",
      fiscalStatus: "not_required",
      fiscalReceiptNumber: null,
      fiscalReceiptDate: null,
      fiscalQrCodeDataUrl: null,
      fiscalError: null,
    });
    mockApi.searchPharmacyCheckoutProducts.mockReset();
    mockApi.searchPharmacyCheckoutProducts.mockResolvedValue({
      products: [otcMedicine],
      pagination: { limit: 50, hasMore: false, nextCursor: null },
    });
    mockApi.createPharmacyCheckoutSale.mockResolvedValue({
      id: "invoice-1",
      referenceNo: "PH-SALE-1",
      totalAmount: "1000.00",
    });
    mockApi.createPosPendingSale.mockResolvedValue({
      id: "invoice-v2-1",
      referenceNo: "PH-SALE-V2-1",
      totalAmount: 1000,
    });
    mockApi.recordPosPaymentAllocations.mockResolvedValue({ amountPaid: 1000, balanceDue: 0 });
    mockApi.recordPosManualMobileMoneyPayment.mockResolvedValue({
      payment: { id: "mobile-payment-1", status: "SUCCESS" },
      replayed: false,
    });
    mockApi.completePosPendingSale.mockResolvedValue(undefined);
  });

  it("completes an OTC sale through the Pharmacy checkout endpoint", async () => {
    mockApi.searchPharmacyCheckoutProducts.mockResolvedValue({
      products: [{ ...otcMedicine, trackingType: "batch" }],
      pagination: { limit: 50, hasMore: false, nextCursor: null },
    });
    mockApi.listPharmacyCheckoutBatches.mockResolvedValue([{
      id: "batch-early",
      batchNo: "LOT-1",
      availableQuantity: 30,
      expiryDate: "2027-01-01T00:00:00.000Z",
    }]);
    renderPage();

    const checkoutHeader = screen.getByRole("banner");
    expect(within(checkoutHeader).getByLabelText("Scan barcode or search medicine")).toBeTruthy();
    expect(within(screen.getByTestId("pharmacy-global-header")).getByLabelText("Stock location")).toBeTruthy();
    expect(await screen.findByText("Pharmacy medicine shelf")).toBeTruthy();
    expect(await screen.findByText("Paracetamol 500mg")).toBeTruthy();
    expect(await screen.findByText(/Paracetamol 500 mg · Example Labs · ATC N02BE01 · Anilides/)).toBeTruthy();
    expect(await screen.findByText("(available 30)")).toBeTruthy();
    fireEvent.click(await screen.findByRole("button", { name: "Add to sale" }));
    expect(await screen.findByText("Automatic FEFO allocation")).toBeTruthy();

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Complete Pharmacy sale" }).hasAttribute("disabled")).toBe(false);
    });

    fireEvent.click(screen.getByRole("button", { name: "Complete Pharmacy sale" }));

    const paymentDialog = await screen.findByRole("dialog", { name: "Payment" });
    expect(within(paymentDialog).getByText(/Review payment for/)).toBeTruthy();
    fireEvent.click(within(paymentDialog).getByRole("button", { name: "Confirm payment & complete sale" }));

    expect(await screen.findByText("Sale completed")).toBeTruthy();
    expect(mockApi.createPharmacyCheckoutSale).toHaveBeenCalledWith(
      expect.objectContaining({
        warehouseId: "warehouse-1",
        items: [expect.objectContaining({ productId: "medicine-1", quantity: 1 })],
        tillSession: expect.objectContaining({ id: "till-session-1" }),
      }),
      mockAuth.binding,
      "session-token",
      "pharmacy-checkout-test-key",
    );
    const submittedSale = mockApi.createPharmacyCheckoutSale.mock.calls[mockApi.createPharmacyCheckoutSale.mock.calls.length - 1]?.[0];
    expect(submittedSale?.items[0]).not.toHaveProperty("batchAllocations");
    expect(await screen.findByText("Fiscal receipt: not required")).toBeTruthy();

    const printSpy = vi.spyOn(window, "print").mockImplementation(() => {});
    fireEvent.click(screen.getByRole("button", { name: "Print receipt" }));
    await waitFor(() => {
      const currentLocation = screen.getByTestId("router-location").textContent || "";
      expect(currentLocation).toContain("/pos/till/receipt/invoice-1?");
      const params = new URLSearchParams(currentLocation.split("?")[1]);
      expect(params.get("print")).toBe("1");
      expect(params.get("returnTo")).toBe("/pos/pharmacy/checkout");
    });
    expect(printSpy).not.toHaveBeenCalled();
    expect(document.querySelector(".pharmacy-print-receipt")).toBeNull();
    printSpy.mockRestore();
  });

  it("sells mixed Pharmacy units while sending pack quantity and price and base-unit quantity separately", async () => {
    mockApi.searchPharmacyCheckoutProducts.mockResolvedValue({
      products: [{
        ...otcMedicine,
        sellingPrice: 100,
        currentStock: 60,
        pharmacy: {
          ...otcMedicine.pharmacy,
          sellingUnits: [
            { code: "base", label: "tablet", baseQuantity: 1, priceRwf: 100, priceTiers: [], customerGroupPrices: [] },
            { code: "box", label: "Box", baseQuantity: 24, priceRwf: 2208, priceTiers: [], customerGroupPrices: [] },
          ],
        },
      }],
      pagination: { limit: 50, hasMore: false, nextCursor: null },
    });
    renderPage();

    const unitPicker = await screen.findByRole("combobox", { name: "Selling unit for Paracetamol 500mg" });
    fireEvent.change(unitPicker, { target: { value: "box" } });
    fireEvent.click(screen.getByRole("button", { name: "Add Box" }));
    fireEvent.change(unitPicker, { target: { value: "base" } });
    fireEvent.click(screen.getByRole("button", { name: "Add to sale" }));

    fireEvent.click(await screen.findByRole("button", { name: "Sale, 2 items" }));
    expect((await screen.findAllByText(/Box · 24 tablet/)).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("spinbutton", { name: "Quantity" })).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Complete Pharmacy sale" }));
    const paymentDialog = await screen.findByRole("dialog", { name: "Payment" });
    fireEvent.click(within(paymentDialog).getByRole("button", { name: "Confirm payment & complete sale" }));

    await waitFor(() => {
      expect(mockApi.createPharmacyCheckoutSale).toHaveBeenCalledWith(
        expect.objectContaining({
          items: expect.arrayContaining([
            expect.objectContaining({ productId: "medicine-1", quantity: 1, salesUnitCode: "box", unitPrice: 2208 }),
            expect.objectContaining({ productId: "medicine-1", quantity: 1, unitPrice: 100 }),
          ]),
        }),
        mockAuth.binding,
        "session-token",
        "pharmacy-checkout-test-key",
      );
    });
  });

  it("blocks non-positive and over-precision base quantities", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Add to sale" }));
    fireEvent.click(screen.getByRole("button", { name: "Sale, 1 item" }));

    const quantity = screen.getByRole("spinbutton", { name: "Quantity" }) as HTMLInputElement;
    const completeSale = screen.getByRole("button", { name: "Complete Pharmacy sale" });
    fireEvent.change(quantity, { target: { value: "-1" } });
    expect((await screen.findByRole("alert")).textContent).toContain("Enter a quantity greater than zero.");
    expect(quantity.getAttribute("aria-invalid")).toBe("true");
    expect(completeSale.hasAttribute("disabled")).toBe(true);

    fireEvent.change(quantity, { target: { value: "0" } });
    expect(screen.getByRole("alert").textContent).toContain("Enter a quantity greater than zero.");

    fireEvent.change(quantity, { target: { value: "0.00001" } });
    expect(screen.getByRole("alert").textContent).toContain("Base-unit quantities can have at most 4 decimal places.");
    expect(completeSale.hasAttribute("disabled")).toBe(true);

    fireEvent.change(quantity, { target: { value: "0.0001" } });
    await waitFor(() => {
      expect(screen.queryByRole("alert")).toBeNull();
      expect(completeSale.hasAttribute("disabled")).toBe(false);
    });
  });

  it("blocks fractional pack quantities before payment can be opened", async () => {
    const packedMedicine = {
      ...otcMedicine,
      pharmacy: {
        ...otcMedicine.pharmacy,
        sellingUnits: [
          { code: "base", label: "tablet", baseQuantity: 1, priceRwf: 1000, priceTiers: [], customerGroupPrices: [] },
          { code: "box", label: "Box of 10", baseQuantity: 10, priceRwf: 9000, priceTiers: [], customerGroupPrices: [] },
        ],
      },
    };
    mockApi.searchPharmacyCheckoutProducts.mockResolvedValue({
      products: [packedMedicine],
      pagination: { limit: 50, hasMore: false, nextCursor: null },
    });
    renderPage();

    fireEvent.change(await screen.findByRole("combobox", { name: "Selling unit for Paracetamol 500mg" }), {
      target: { value: "box" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add Box of 10" }));
    fireEvent.click(screen.getByRole("button", { name: "Sale, 1 item" }));

    const quantity = screen.getByRole("spinbutton", { name: "Quantity" });
    fireEvent.change(quantity, { target: { value: "1.5" } });

    expect((await screen.findByRole("alert")).textContent).toContain(
      "Pack quantities must be whole numbers. Use the base unit to sell a partial pack.",
    );
    expect(screen.getByRole("button", { name: "Complete Pharmacy sale" }).hasAttribute("disabled")).toBe(true);
    expect(screen.queryByRole("dialog", { name: "Payment" })).toBeNull();
  });

  it("blocks fractional quantities when the catalog base unit is a box", async () => {
    mockApi.searchPharmacyCheckoutProducts.mockResolvedValue({
      products: [{ ...otcMedicine, unit: "box" }],
      pagination: { limit: 50, hasMore: false, nextCursor: null },
    });
    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: "Add to sale" }));
    fireEvent.click(screen.getByRole("button", { name: "Sale, 1 item" }));
    fireEvent.change(screen.getByRole("spinbutton", { name: "Quantity" }), {
      target: { value: "1.5" },
    });

    expect((await screen.findByRole("alert")).textContent).toContain(
      "Pack quantities must be whole numbers. Use the base unit to sell a partial pack.",
    );
    expect(screen.getByRole("button", { name: "Complete Pharmacy sale" }).hasAttribute("disabled")).toBe(true);
  });

  it("blocks batch-tracked checkout when eligible FEFO stock is missing", async () => {
    mockApi.searchPharmacyCheckoutProducts.mockResolvedValue({
      products: [{ ...otcMedicine, trackingType: "batch" }],
      pagination: { limit: 50, hasMore: false, nextCursor: null },
    });
    mockApi.listPharmacyCheckoutBatches.mockResolvedValue([]);
    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: "Add to sale" }));

    expect(await screen.findByText(/No eligible batch stock was found for this medicine at the selected warehouse/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Inspect this medicine’s batches" }).getAttribute("href"))
      .toBe("/batches?product=medicine-1&warehouse=warehouse-1");
    expect(screen.getByRole("button", { name: "Complete Pharmacy sale" }).hasAttribute("disabled")).toBe(true);
    expect(mockApi.createPharmacyCheckoutSale).not.toHaveBeenCalled();
  });

  it("adds repeated medicine-card clicks to the same cart quantity", async () => {
    renderPage();

    const medicineCard = await screen.findByRole("button", { name: "Add Paracetamol 500mg to sale, 30 available" });
    fireEvent.click(medicineCard);
    fireEvent.click(medicineCard);

    const navigation = within(screen.getByRole("navigation", { name: "Pharmacy checkout navigation" }));
    const saleButton = await navigation.findByRole("button", { name: "Sale, 2 items" });
    fireEvent.click(saleButton);
    expect((await screen.findByRole("spinbutton", { name: "Quantity" }) as HTMLInputElement).value).toBe("2");
  });

  it("shows a Pharmacy-specific bottom navigation and tools view", async () => {
    renderPage();

    const navigation = within(screen.getByRole("navigation", { name: "Pharmacy checkout navigation" }));
    expect(navigation.getByRole("button", { name: "Medicines" }).getAttribute("aria-current")).toBe("page");
    fireEvent.click(navigation.getByRole("button", { name: "Sale, 0 items" }));
    expect(navigation.getByRole("button", { name: "Sale, 0 items" }).getAttribute("aria-current")).toBe("page");

    fireEvent.click(navigation.getByRole("button", { name: "More" }));
    expect(navigation.getByRole("button", { name: "More" }).getAttribute("aria-current")).toBe("page");
    const tools = within(screen.getByRole("region", { name: "Pharmacy tools" }));
    fireEvent.click(tools.getByRole("button", { name: "Open patient and prescription" }));
    expect(await screen.findByRole("dialog", { name: "Patient and prescription" })).toBeTruthy();
  });

  it("opens Pharmacy transaction history and returned-items views", async () => {
    mockLib.getInvoices.mockResolvedValue({
      success: true,
      data: {
        invoices: [{
          _id: "invoice-transaction-1",
          invoiceNumber: "PH-INV-001",
          status: "fully_paid",
          totalAmount: 1000,
          clientInfo: { name: "Kigali Clinic" },
        }],
      },
    });
    renderPage();

    const navigation = within(screen.getByRole("navigation", { name: "Pharmacy checkout navigation" }));
    fireEvent.click(navigation.getByRole("button", { name: "More" }));
    const tools = within(screen.getByRole("region", { name: "Pharmacy tools" }));
    expect(tools.getByRole("button", { name: "Transactions and returns" }).className).toContain("pharmacy-more-activity-trigger");

    const globalHeader = screen.getByTestId("pharmacy-global-header");
    expect(within(globalHeader).getByRole("button", { name: "Transactions and returns" }).className).toContain("pharmacy-header-activity-trigger");
    fireEvent.click(tools.getByRole("button", { name: "Transactions and returns" }));
    const activityMenu = await screen.findByRole("dialog", { name: "Sales activity actions" });
    fireEvent.click(within(activityMenu).getByRole("button", { name: "Transactions" }));
    const historyDialog = await screen.findByRole("dialog", { name: "Recent POS invoices" });
    const invoiceRow = (await within(historyDialog).findByText("PH-INV-001")).closest("article");
    expect(invoiceRow?.textContent).toMatch(/1,000/);
    expect(within(historyDialog).getByRole("button", { name: /Print/ })).toBeTruthy();
    fireEvent.click(within(historyDialog).getByRole("button", { name: /Refund/ }));
    await waitFor(() => {
      expect(screen.getByTestId("router-location").textContent).toBe("/credit-notes/new?invoice=invoice-transaction-1");
    });

    fireEvent.click(tools.getByRole("button", { name: "Transactions and returns" }));
    const reopenedActivityMenu = await screen.findByRole("dialog", { name: "Sales activity actions" });
    fireEvent.click(within(reopenedActivityMenu).getByRole("button", { name: "Returned items" }));
    const returnedItemsDialog = await screen.findByRole("dialog");
    expect(within(returnedItemsDialog).getByText("creditNotes.returnedItems")).toBeTruthy();
    await waitFor(() => expect(mockLib.getCreditNotes).toHaveBeenCalled());
  });

  it("recovers a completed insurance sale when claim creation was interrupted", async () => {
    mockApi.listPharmacyInsuranceClaims.mockResolvedValue({
      claims: [],
      recoverableSales: [{
        invoiceId: "invoice-recover-1",
        eligibilityId: "eligibility-recover-1",
        authorizationId: "authorization-recover-1",
        referenceNo: "PH-RECOVER-001",
        totalAmount: "100.00",
        invoiceDate: "2026-12-17T00:00:00.000Z",
        coveredAmount: "80.00",
        copayAmount: "20.00",
        provider: {
          id: "provider-1",
          code: "INS",
          name: "Insurer",
          requiresPreauthorization: true,
          submissionInstructions: null,
        },
        member: { id: "member-1", memberNumber: "M-1", policyNumber: null },
        patient: { id: "patient-1", fullName: "Patient One", patientCode: "P-1" },
      }],
    });

    mockApi.createPharmacyInsuranceClaim.mockResolvedValue({
      claim: { id: "claim-recovered-1", claimNumber: "IC-RECOVERED-1" },
    });
    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: "More Pharmacy tools" }));
    const moreActions = await screen.findByRole("dialog", { name: "More Pharmacy tools" });
    expect(within(moreActions).getByRole("button", { name: "Open patient and prescription" })).toBeTruthy();
    expect(within(moreActions).getByRole("button", { name: "Scan medicine barcode or QR" })).toBeTruthy();
    expect(within(moreActions).getByRole("button", { name: "Hold current sale" })).toBeTruthy();
    expect(within(moreActions).getByRole("button", { name: "View held sales (0)" })).toBeTruthy();
    expect(within(moreActions).getByRole("button", { name: "Prescription desk" })).toBeTruthy();
    expect(within(moreActions).getByRole("button", { name: "Pharmacy reports" })).toBeTruthy();
    expect(within(moreActions).getByRole("button", { name: "View X-report" })).toBeTruthy();
    expect(within(moreActions).getByRole("button", { name: "Transactions" })).toBeTruthy();
    expect(within(moreActions).getByRole("button", { name: "Returned items" })).toBeTruthy();
    fireEvent.click(within(moreActions).getByRole("button", { name: "Insurance claims and settlements" }));

    const claimsDialog = await screen.findByRole("dialog", { name: "Insurance claims" });
    fireEvent.click(await within(claimsDialog).findByRole("button", { name: "Create missing claim" }));

    await waitFor(() => {
      expect(mockApi.createPharmacyInsuranceClaim).toHaveBeenCalledWith(
        {
          invoiceId: "invoice-recover-1",
          eligibilityId: "eligibility-recover-1",
          authorizationId: "authorization-recover-1",
        },
        mockAuth.binding,
        "session-token",
      );
    });
  });

  it("opens insurance claims when navigated from the Pharmacy reports alert", async () => {
    mockApi.listPharmacyInsuranceClaims.mockResolvedValue({ claims: [] });
    renderPage("/pos/pharmacy/checkout?open=insuranceClaims");

    expect(await screen.findByRole("dialog", { name: "Insurance claims" })).toBeTruthy();
    await waitFor(() => expect(mockApi.listPharmacyInsuranceClaims).toHaveBeenCalledWith(
      mockAuth.binding,
      "session-token",
    ));
  });

  it("shows a live X-report from the More screen without closing the shift", async () => {
    mockApi.getCurrentShift.mockResolvedValue({
      shift: {
        id: "shift-pharmacy-1",
        shiftNumber: 3,
        status: "open",
        openedById: "user-1",
        openedAt: "2026-11-25T07:00:00.000Z",
        openingFloat: 5000,
      },
      totals: { salesCount: 2, salesTotal: 2500, cashIn: 0, cashOut: 0, safeDrops: 0 },
      cashMovements: [],
      bankDepositClearingBalance: 0,
      restaurantOpenOrders: [],
      report: null,
      settings: {
        denominations: [],
        defaultFloat: null,
        cashOutApprovalLimit: 50000,
        cashAccountability: "REGISTER",
        drawerWarnAmount: null,
      },
    });
    renderPage();

    const navigation = within(screen.getByRole("navigation", { name: "Pharmacy checkout navigation" }));
    fireEvent.click(navigation.getByRole("button", { name: "More" }));
    const tools = within(screen.getByRole("region", { name: "Pharmacy tools" }));
    expect(tools.getByRole("button", { name: "View X-report" }).className).toContain("pharmacy-more-x-report-trigger");
    fireEvent.click(tools.getByRole("button", { name: "View X-report" }));

    const reportDialog = await screen.findByRole("dialog", { name: "Pharmacy X-report" });
    expect(mockApi.getCurrentShift).toHaveBeenCalledWith(mockAuth.binding, mockAuth.sessionToken);
    fireEvent.click(within(reportDialog).getByRole("button", { name: "posShift.xReport posShift.shiftOpen" }));
    const salesCountLabel = within(reportDialog).getByText("posShift.salesCount");
    expect(salesCountLabel.parentElement?.textContent).toBe("posShift.salesCount2");
    expect(within(reportDialog).getByText("2")).toBeTruthy();
    expect(within(reportDialog).getByText("posShift.xReportBlindCountNotice")).toBeTruthy();
    expect(within(reportDialog).getByRole("button", { name: "Close X-report" })).toBeTruthy();
  });

  it("queues eligible OTC cash checkout in the signed offline outbox", async () => {
    renderPage();
    expect(await screen.findByText("Paracetamol 500mg")).toBeTruthy();
    await waitFor(() => {
      expect(mockLib.issueOfflineSnapshot).toHaveBeenCalled();
      expect(mockOffline.saveSecureOfflineValue).toHaveBeenCalled();
      expect(mockOffline.listOfflinePosSales).toHaveBeenCalled();
    });
    fireEvent.click(await screen.findByRole("button", { name: "Add to sale" }));
    Object.defineProperty(navigator, "onLine", { configurable: true, value: false });
    window.dispatchEvent(new Event("offline"));

    fireEvent.click(screen.getByRole("button", { name: "Complete Pharmacy sale" }));
    const paymentDialog = await screen.findByRole("dialog", { name: "Payment" });
    const confirmPayment = within(paymentDialog).getByRole("button", { name: "Confirm payment & complete sale" });
    await waitFor(() => expect(confirmPayment.hasAttribute("disabled")).toBe(false));
    fireEvent.click(confirmPayment);

    await waitFor(() => expect(mockOffline.queueOfflinePosSale).toHaveBeenCalled());
    const queuedSale = mockOffline.queueOfflinePosSale.mock.calls[0][0];
    expect(queuedSale).toMatchObject({
      paymentFlow: "LEGACY",
      status: "queued",
      requestData: {
        offlineSnapshotCapability: "signed-pharmacy-capability",
        offlineReceiptNumber: "PH-2026-00001",
        paymentMethod: "cash",
        items: [{ productId: "medicine-1", quantity: 1 }],
      },
    });
    expect(mockApi.createPharmacyCheckoutSale).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Payment" })).toBeNull());
  });

  it("queues configured Pharmacy pack sales offline using base-stock conversion", async () => {
    const packedMedicine = {
      ...otcMedicine,
      pharmacy: {
        ...otcMedicine.pharmacy,
        sellingUnits: [
          { code: "base", label: "tablet", baseQuantity: 1, priceRwf: 1000, priceTiers: [], customerGroupPrices: [] },
          {
            code: "box",
            label: "Box of 10",
            baseQuantity: 10,
            priceRwf: 9000,
            priceTiers: [],
            customerGroupPrices: [],
          },
        ],
      },
    };
    mockApi.searchPharmacyCheckoutProducts.mockResolvedValue({
      products: [packedMedicine],
      pagination: { limit: 50, hasMore: false, nextCursor: null },
    });
    mockLib.issueOfflineSnapshot.mockResolvedValue({
      success: true,
      data: {
        capability: "signed-pharmacy-capability",
        issuedAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
        queueLimit: 50000,
        maxHours: 1,
        offlinePolicy: {
          enabled: true,
          requiresFiscalSubmission: false,
          provisionalFiscalReceiptsAllowed: false,
          maxHours: 1,
          maxSales: 10,
          maxSingleSaleRwf: 10000,
          maxTotalValueRwf: 50000,
          actions: {},
        },
        offlineActionCaps: {},
        offlineManagerApproval: { enabled: false, caps: {} },
        paymentFlow: "LEGACY",
        receiptNumbers: ["PH-2026-00001"],
        productCount: 1,
        pharmacySellingUnitsByProduct: {
          "medicine-1": [
            { code: "base", label: "tablet", baseQuantity: 1, priceRwf: 1000, priceTiers: [] },
            { code: "box", label: "Box of 10", baseQuantity: 10, priceRwf: 9000, priceTiers: [] },
          ],
        },
        serialNumbersByProduct: {},
        batchesByProduct: {},
        transfersByProduct: {},
      },
    });
    renderPage();
    expect(await screen.findByText("Paracetamol 500mg")).toBeTruthy();
    await waitFor(() => expect(mockLib.issueOfflineSnapshot).toHaveBeenCalled());
    Object.defineProperty(navigator, "onLine", { configurable: true, value: false });
    window.dispatchEvent(new Event("offline"));
    fireEvent.change(screen.getByLabelText("Selling unit for Paracetamol 500mg"), { target: { value: "box" } });
    fireEvent.click(await screen.findByRole("button", { name: "Add Box of 10" }));
    fireEvent.click(screen.getByRole("button", { name: "Complete Pharmacy sale" }));
    const paymentDialog = await screen.findByRole("dialog", { name: "Payment" });
    const confirmPayment = within(paymentDialog).getByRole("button", { name: "Confirm payment & complete sale" });
    await waitFor(() => expect(confirmPayment.hasAttribute("disabled")).toBe(false));
    fireEvent.click(confirmPayment);

    await waitFor(() => expect(mockOffline.queueOfflinePosSale).toHaveBeenCalled());
    const queuedSale = mockOffline.queueOfflinePosSale.mock.calls[0][0];
    expect(queuedSale.requestData.items).toEqual([expect.objectContaining({
      productId: "medicine-1",
      quantity: 1,
      salesUnitCode: "box",
      unitPrice: 9000,
      catalogUnitPrice: 9000,
    })]);
    expect(queuedSale.receiptSnapshot.items).toEqual([expect.objectContaining({
      quantity: 1,
      unitPrice: 9000,
      description: "Paracetamol 500mg · Box of 10",
    })]);
    expect(mockCatalog.writePosCatalogSnapshot).toHaveBeenCalledWith(
      "company-1",
      "warehouse-1",
      expect.objectContaining({ products: [expect.objectContaining({ currentStock: 20 })] }),
    );
  });

  it("holds a sale and recalls it from the shared top header", async () => {
    renderPage();

    const globalHeader = screen.getByTestId("pharmacy-global-header");
    const holdButton = within(globalHeader).getByRole("button", { name: "Hold sale" });
    expect(within(globalHeader).getByRole("button", { name: "Held sales (0)" })).toBeTruthy();
    expect(globalHeader.querySelector(".pos-till-header-controls")?.contains(holdButton)).toBe(true);

    fireEvent.click(await screen.findByRole("button", { name: "Add to sale" }));
    fireEvent.click(holdButton);
    expect(await screen.findByText("No medicines added")).toBeTruthy();
    expect(document.querySelector(".pharmacy-checkout-sale-panel")?.classList.contains("pharmacy-checkout-sale-panel-empty")).toBe(true);

    const heldSalesButton = within(globalHeader).getByRole("button", { name: "Held sales (1)" });
    fireEvent.click(heldSalesButton);
    const heldSalesDialog = await screen.findByRole("dialog", { name: "Held Pharmacy sales" });
    fireEvent.click(within(heldSalesDialog).getByRole("button", { name: "Recall Paracetamol 500mg" }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(screen.getAllByText("Paracetamol 500mg")).toHaveLength(2);
      expect(within(globalHeader).getByRole("button", { name: "Held sales (0)" })).toBeTruthy();
    });
    expect(document.querySelector(".pharmacy-checkout-sale-panel")?.classList.contains("pharmacy-checkout-sale-panel-empty")).toBe(false);
  });

  it("loads the next page of medicines from the catalog", async () => {
    mockApi.searchPharmacyCheckoutProducts
      .mockResolvedValueOnce({
        products: [otcMedicine],
        pagination: { limit: 1, hasMore: true, nextCursor: "catalog-cursor-1" },
      })
      .mockResolvedValueOnce({
        products: [{ ...otcMedicine, _id: "medicine-2", name: "Ibuprofen 200mg" }],
        pagination: { limit: 1, hasMore: false, nextCursor: null },
      });

    renderPage();

    expect(await screen.findByText("Paracetamol 500mg")).toBeTruthy();
    fireEvent.click(await screen.findByRole("button", { name: "Load more medicines" }));

    expect(await screen.findByText("Ibuprofen 200mg")).toBeTruthy();
    expect(mockApi.searchPharmacyCheckoutProducts).toHaveBeenLastCalledWith(
      "",
      "warehouse-1",
      mockAuth.binding,
      "session-token",
      "catalog-cursor-1",
    );
  });

  it("scans a QR code with the camera and searches the medicine catalog", async () => {
    renderPage();

    const globalHeader = screen.getByTestId("pharmacy-global-header");
    const scanButton = within(globalHeader).getByRole("button", { name: "Scan barcode or QR with camera" });
    expect(globalHeader.querySelector(".pos-till-header-controls")?.contains(scanButton)).toBe(true);
    fireEvent.click(scanButton);
    const scannerDialog = await screen.findByRole("dialog", { name: "Scan medicine barcode or QR code" });
    fireEvent.click(within(scannerDialog).getByRole("button", { name: "Simulate QR scan" }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
      expect((screen.getByLabelText("Scan barcode or search medicine") as HTMLInputElement).value).toBe("123456789");
      expect(mockApi.searchPharmacyCheckoutProducts).toHaveBeenLastCalledWith(
        "123456789",
        "warehouse-1",
        mockAuth.binding,
        "session-token",
        undefined,
      );
    });
  });

  it("opens the patient and prescription card from the header icon", async () => {
    renderPage();

    expect(screen.queryByRole("dialog")).toBeNull();
    const globalHeader = screen.getByTestId("pharmacy-global-header");
    const patientAction = within(globalHeader).getByRole("button", { name: "Patient and prescription" });
    expect(globalHeader.querySelector(".pos-till-header-controls")?.contains(patientAction)).toBe(true);
    fireEvent.click(patientAction);

    const patientDialog = await screen.findByRole("dialog", { name: "Patient and prescription" });
    expect(within(patientDialog).getByLabelText("Approved prescription")).toBeTruthy();
    expect(within(patientDialog).getByLabelText("Optional patient for OTC sale")).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape", code: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    fireEvent.click(screen.getByRole("button", { name: "Patient and customer context" }));
    expect(await screen.findByRole("dialog", { name: "Patient and prescription" })).toBeTruthy();
  });

  it("shows a stock-reserved status when payment is pending", async () => {
    mockApi.getPharmacyCheckoutPaymentFlow.mockResolvedValue({
      paymentFlow: "PAYMENTS_V2",
      effectivePaymentMethods: [{
        id: "cash",
        type: "CASH",
        displayName: "Cash",
        enabled: true,
        requiresReference: false,
        referenceLabel: "",
        requiresCustomer: false,
        confirmationMode: "instant",
        providers: [],
      }],
    });
    mockApi.recordPosPaymentAllocations.mockResolvedValue({ amountPaid: 0, balanceDue: 1000 });

    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Add to sale" }));
    fireEvent.click(screen.getByRole("button", { name: "Complete Pharmacy sale" }));
    const paymentDialog = await screen.findByRole("dialog", { name: "Payment" });
    fireEvent.click(within(paymentDialog).getByRole("button", { name: "Confirm payment & complete sale" }));

    expect(await screen.findByText(/Stock reserved while this sale awaits payment/)).toBeTruthy();
    expect(mockApi.createPosPendingSale).toHaveBeenCalled();
    expect(mockApi.recordPosPaymentAllocations).toHaveBeenCalled();
  });

  it("shows configured mobile-money providers and records the confirmed provider payment", async () => {
    mockApi.getPharmacyCheckoutPaymentFlow.mockResolvedValue({
      paymentFlow: "PAYMENTS_V2",
      effectivePaymentMethods: [
        { id: "CASH", type: "cash", displayName: "Cash", enabled: true, requiresReference: false, referenceLabel: "", requiresCustomer: false, confirmationMode: "instant", providers: [] },
        { id: "MOBILE_MONEY", type: "mobile_money", displayName: "Mobile money", enabled: true, requiresReference: true, referenceLabel: "Transaction ID", requiresCustomer: false, confirmationMode: "instant", providers: ["MTN", "AIRTEL"] },
      ],
    });

    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Add to sale" }));
    fireEvent.click(await screen.findByRole("button", { name: "Complete Pharmacy sale" }));
    const paymentDialog = await screen.findByRole("dialog", { name: "Payment" });
    const methodSelect = within(paymentDialog).getByLabelText("Method");
    expect(within(methodSelect).getByRole("option", { name: "MTN MoMo" })).toBeTruthy();
    expect(within(methodSelect).getByRole("option", { name: "Airtel Money" })).toBeTruthy();

    fireEvent.change(methodSelect, { target: { value: "MTN_MOMO" } });
    expect(within(paymentDialog).queryByLabelText("Transaction ID")).toBeNull();
    fireEvent.change(within(paymentDialog).getByLabelText("Payer phone (optional)"), { target: { value: "+250788123456" } });
    fireEvent.click(within(paymentDialog).getByRole("checkbox"));
    fireEvent.click(within(paymentDialog).getByRole("button", { name: "Confirm payment & complete sale" }));

    expect(await screen.findByText("Sale completed")).toBeTruthy();
    expect(mockApi.recordPosManualMobileMoneyPayment).toHaveBeenCalledWith(
      mockAuth.binding,
      "session-token",
      "invoice-v2-1",
      expect.objectContaining({
        provider: "MTN_MOMO",
        amount: 1000,
        reference: undefined,
        payerPhone: "+250788123456",
        confirmReceived: true,
      }),
      "invoice-v2-1-pharmacy-mobile-mtn_momo",
    );
    expect(mockApi.recordPosPaymentAllocations).not.toHaveBeenCalled();
    expect(mockApi.completePosPendingSale).toHaveBeenCalled();
  });

  it("reconciles insurer coverage and patient copay through a completed sale and claim", async () => {
    mockApi.getPharmacyCheckoutPaymentFlow.mockResolvedValue({
      paymentFlow: "PAYMENTS_V2",
      effectivePaymentMethods: [{
        id: "cash",
        type: "CASH",
        displayName: "Cash",
        enabled: true,
        requiresReference: false,
        referenceLabel: "",
        requiresCustomer: false,
        confirmationMode: "instant",
        providers: [],
      }],
    });
    mockApi.listPharmacyInsuranceProviders.mockResolvedValue({
      providers: [{
        id: "provider-1",
        code: "INS",
        name: "Insurer",
        requiresPreauthorization: false,
      }],
      verificationMode: "manual",
    });
    mockApi.listPharmacyInsuranceMembers.mockResolvedValue({
      members: [{
        id: "member-1",
        memberNumber: "MEM-001",
        policyNumber: null,
        groupNumber: null,
        relationshipToHolder: null,
        effectiveFrom: null,
        effectiveTo: null,
        status: "active",
        verifiedAt: "2026-12-17T00:00:00.000Z",
        verificationReference: "VER-001",
        verificationNote: "Verified with insurer.",
        provider: { id: "provider-1", code: "INS", name: "Insurer", requiresPreauthorization: false },
      }],
    });
    mockApi.searchPharmacyPatients.mockResolvedValue([{
      id: "patient-1",
      patientCode: "PAT-1",
      fullName: "Patient One",
      phone: null,
    }]);

    renderPage();
    fireEvent.click(within(screen.getByTestId("pharmacy-global-header")).getByRole("button", { name: "Patient and prescription" }));
    const patientDialog = await screen.findByRole("dialog", { name: "Patient and prescription" });
    fireEvent.change(within(patientDialog).getByLabelText("Optional patient for OTC sale"), { target: { value: "Patient One" } });
    fireEvent.click(await within(patientDialog).findByRole("button", { name: /Patient One/ }));
    fireEvent.keyDown(document, { key: "Escape", code: "Escape" });

    fireEvent.click(await screen.findByRole("button", { name: "Add to sale" }));
    fireEvent.click(await screen.findByRole("button", { name: "Complete Pharmacy sale" }));
    const paymentDialog = await screen.findByRole("dialog", { name: "Payment" });
    fireEvent.click(within(paymentDialog).getByRole("button", { name: "Add split payment" }));
    const methods = within(paymentDialog).getAllByLabelText("Method");
    fireEvent.change(methods[1], { target: { value: "INSURANCE" } });
    const amounts = within(paymentDialog).getAllByLabelText("Amount");
    fireEvent.change(amounts[0], { target: { value: "200" } });
    fireEvent.change(amounts[1], { target: { value: "800" } });
    fireEvent.change(within(paymentDialog).getByLabelText("Insurance provider"), { target: { value: "provider-1" } });
    fireEvent.change(within(paymentDialog).getByLabelText("Patient membership"), { target: { value: "member-1" } });
    fireEvent.change(within(paymentDialog).getByLabelText("Eligibility response note"), { target: { value: "Coverage confirmed with insurer." } });
    fireEvent.click(within(paymentDialog).getByRole("checkbox", { name: /I confirmed with the insurer/ }));
    fireEvent.click(within(paymentDialog).getByRole("button", { name: "Confirm payment & complete sale" }));

    expect(await screen.findByText("Sale completed")).toBeTruthy();
    expect(mockApi.recordPharmacyInsuranceEligibility).toHaveBeenCalledWith(
      expect.objectContaining({ coveredAmount: 800, copayAmount: 200, status: "eligible" }),
      mockAuth.binding,
      "session-token",
    );
    expect(mockApi.recordPosPaymentAllocations).toHaveBeenCalledWith(
      mockAuth.binding,
      "session-token",
      "invoice-v2-1",
      [
        { method: "CASH", amount: 200, tendered: 200 },
        { method: "INSURANCE", amount: 800 },
      ],
      "invoice-v2-1-pharmacy-payments",
    );
    expect(mockApi.createPharmacyInsuranceClaim).toHaveBeenCalledWith(
      { invoiceId: "invoice-v2-1", eligibilityId: "eligibility-1" },
      mockAuth.binding,
      "session-token",
    );
  });

  it("allows customer-account payment only with a selected customer and configured V2 tender", async () => {
    mockApi.getPharmacyCheckoutPaymentFlow.mockResolvedValue({
      paymentFlow: "PAYMENTS_V2",
      effectivePaymentMethods: [
        { id: "cash", type: "CASH", displayName: "Cash", enabled: true, requiresReference: false, referenceLabel: "", requiresCustomer: false, confirmationMode: "instant", providers: [] },
        { id: "CUSTOMER_CREDIT", type: "customer_credit", displayName: "Customer credit", enabled: true, requiresReference: false, referenceLabel: "", requiresCustomer: true, confirmationMode: "instant", providers: [] },
      ],
    });

    mockApi.searchPharmacyCheckoutCustomers.mockResolvedValue([
      { id: "customer-1", name: "Kigali Clinic", code: "CL-01", phone: "0780000000" },
    ]);

    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Patient and prescription" }));
    fireEvent.change(await screen.findByLabelText("Customer account (required for account payment)"), { target: { value: "clinic" } });
    fireEvent.click(await screen.findByRole("button", { name: /Kigali Clinic/ }));
    fireEvent.keyDown(document, { key: "Escape", code: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    fireEvent.click(await screen.findByRole("button", { name: "Add to sale" }));
    fireEvent.click(screen.getByRole("button", { name: "Complete Pharmacy sale" }));

    const paymentDialog = await screen.findByRole("dialog", { name: "Payment" });
    fireEvent.change(within(paymentDialog).getByLabelText("Method"), { target: { value: "CREDIT" } });
    fireEvent.click(within(paymentDialog).getByRole("button", { name: "Confirm payment & complete sale" }));

    await waitFor(() => {
      expect(mockApi.createPosPendingSale).toHaveBeenCalledWith(
        mockAuth.binding,
        "session-token",
        expect.objectContaining({ clientId: "customer-1", clientInfo: expect.objectContaining({ name: "Kigali Clinic" }) }),
        "pharmacy-checkout-test-key",
      );
      expect(mockApi.recordPosPaymentAllocations).toHaveBeenCalledWith(
        mockAuth.binding,
        "session-token",
        "invoice-v2-1",
        [expect.objectContaining({ method: "CREDIT", amount: 1000 })],
        "invoice-v2-1-pharmacy-payments",
      );
    });
  });

  it("stores only the customer ID in held sales and reloads the account on recall", async () => {
    mockApi.getPharmacyCheckoutPaymentFlow.mockResolvedValue({
      paymentFlow: "PAYMENTS_V2",
      effectivePaymentMethods: [
        { id: "cash", type: "CASH", displayName: "Cash", enabled: true, requiresReference: false, referenceLabel: "", requiresCustomer: false, confirmationMode: "instant", providers: [] },
        { id: "CUSTOMER_CREDIT", type: "customer_credit", displayName: "Customer credit", enabled: true, requiresReference: false, referenceLabel: "", requiresCustomer: true, confirmationMode: "instant", providers: [] },
      ],
    });
    mockApi.searchPharmacyCheckoutCustomers.mockResolvedValue([
      { id: "customer-1", name: "Kigali Clinic", code: "CL-01", phone: "0780000000" },
    ]);

    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Patient and prescription" }));
    fireEvent.change(await screen.findByLabelText("Customer account (required for account payment)"), { target: { value: "clinic" } });
    fireEvent.click(await screen.findByRole("button", { name: /Kigali Clinic/ }));
    fireEvent.keyDown(document, { key: "Escape", code: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    fireEvent.click(await screen.findByRole("button", { name: "Add to sale" }));
    fireEvent.click(within(screen.getByTestId("pharmacy-global-header")).getByRole("button", { name: "Hold sale" }));

    const stored = sessionStorage.getItem("kubika:pharmacy-held-sales:company-1:register-1") || "";
    expect(stored).toContain('"customerId":"customer-1"');
    expect(stored).not.toContain("Kigali Clinic");
    expect(stored).not.toContain("0780000000");

    fireEvent.click(within(screen.getByTestId("pharmacy-global-header")).getByRole("button", { name: "Held sales (1)" }));
    const heldSalesDialog = await screen.findByRole("dialog", { name: "Held Pharmacy sales" });
    fireEvent.click(within(heldSalesDialog).getByRole("button", { name: "Recall Paracetamol 500mg" }));

    await waitFor(() => {
      expect(mockApi.getPharmacyCheckoutCustomer).toHaveBeenCalledWith(
        "customer-1",
        mockAuth.binding,
        "session-token",
      );
      expect(screen.queryByRole("dialog")).toBeNull();
    });
  });

  it("applies the server-quoted discount to the Pharmacy sale", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Add to sale" }));
    expect(screen.queryByLabelText("Percent")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Discount and approval" }));
    fireEvent.change(await screen.findByLabelText("Percent"), { target: { value: "10" } });
    fireEvent.change(screen.getByLabelText("Reason"), { target: { value: "Damaged packaging" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply discount" }));

    await screen.findByText(/server-calculated total/);
    expect(mockLib.applyDiscounts).toHaveBeenCalledWith(
      expect.objectContaining({ cartDiscountPct: 10, cartDiscountReason: "Damaged packaging" }),
      { sessionToken: "session-token", deviceToken: "device-token" },
    );
    fireEvent.click(screen.getByRole("button", { name: "Complete Pharmacy sale" }));
    const paymentDialog = await screen.findByRole("dialog", { name: "Payment" });
    fireEvent.click(within(paymentDialog).getByRole("button", { name: "Confirm payment & complete sale" }));

    await waitFor(() => {
      expect(mockApi.createPharmacyCheckoutSale).toHaveBeenCalledWith(
        expect.objectContaining({ cartDiscountPct: 10, cartDiscountReason: "Damaged packaging" }),
        mockAuth.binding,
        "session-token",
        "pharmacy-checkout-test-key",
      );
    });
  });

  it("requires a remote manager approval when discount limits are exceeded", async () => {
    const approvalContext = { warehouseId: "warehouse-1", cartDiscountPct: 10, cartDiscountReason: "Damaged packaging" };
    mockLib.applyDiscounts
      .mockResolvedValueOnce({
        success: true,
        data: {
          status: "APPROVAL_REQUIRED",
          approvalContext,
          message: "Manager approval required.",
        },
        })
      .mockResolvedValueOnce({
          success: true,
          data: {
            status: "APPLIED",
            quote: { totals: { grandTotal: 900, totalTax: 0, discountAmount: 100 } },
          },
      });

    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Add to sale" }));
    fireEvent.click(screen.getByRole("button", { name: "Discount and approval" }));
    fireEvent.change(await screen.findByLabelText("Percent"), { target: { value: "10" } });
    fireEvent.change(screen.getByLabelText("Reason"), { target: { value: "Damaged packaging" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply discount" }));
    await screen.findByRole("option", { name: "Manager · Manager" });
    fireEvent.change(screen.getByLabelText("Approving manager"), { target: { value: "manager-1" } });
    fireEvent.click(screen.getByRole("button", { name: "Request manager approval" }));

    await screen.findByText(/manager approved/);
    expect(mockAuth.requestRemoteApproval).toHaveBeenCalledWith("discount", approvalContext, "manager-1");
    fireEvent.click(screen.getByRole("button", { name: "Complete Pharmacy sale" }));
    const paymentDialog = await screen.findByRole("dialog", { name: "Payment" });
    fireEvent.click(within(paymentDialog).getByRole("button", { name: "Confirm payment & complete sale" }));

    await waitFor(() => {
      expect(mockApi.createPharmacyCheckoutSale).toHaveBeenCalledWith(
        expect.objectContaining({
          managerApprovalId: "discount-approval-1",
          discountApprovalScope: "DISCOUNT_APPLICATION",
        }),
        mockAuth.binding,
        "session-token",
        "pharmacy-checkout-test-key",
      );
    });
  });
});
