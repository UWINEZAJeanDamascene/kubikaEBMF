import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PharmacySetupPage from "./PharmacySetupPage";

const mocks = vi.hoisted(() => ({
  getPharmacySettings: vi.fn(),
  getPharmacyInsuranceProviders: vi.fn(),
  getPharmacyInsuranceFormulary: vi.fn(),
  getPharmacyStaffRegistrations: vi.fn(),
  getPharmacyColdStorageUnits: vi.fn(),
  createPharmacyColdStorageUnit: vi.fn(),
  updatePharmacyColdStorageUnit: vi.fn(),
  recordPharmacyTemperature: vi.fn(),
  resolvePharmacyTemperatureExcursion: vi.fn(),
  updatePharmacyInsuranceProvider: vi.fn(),
  upsertPharmacyInsuranceFormularyItem: vi.fn(),
  updatePharmacyStaffRegistration: vi.fn(),
  updatePharmacySettings: vi.fn(),
  getPharmacyBranchProfiles: vi.fn(),
  updatePharmacyBranchProfile: vi.fn(),
}));

vi.mock("@/store/authStore", () => ({
  useAuthStore: (selector: (state: { accessToken: string; activeCompanyId: string }) => unknown) =>
    selector({ accessToken: "admin-token", activeCompanyId: "company-1" }),
}));

vi.mock("@/app/layout/Layout", () => ({ Layout: ({ children }: { children: React.ReactNode }) => <>{children}</> }));

vi.mock("@/services/posAuthService", () => mocks);

const settings = {
  profile: {
    pharmacyLicenseNumber: "",
    licenseIssuer: "",
    licenseExpiry: null,
    responsiblePharmacistName: "",
    responsiblePharmacistId: "",
    premisesPermit: "",
    controlledMedicineAuthorized: false,
    privacyNoticeEnabled: true,
  },
  branchRestrictions: [],
  registerRestrictions: {},
  reviewStatus: "draft" as const,
  updatedBy: "",
};

const coldStorageUnit = {
  id: "unit-1",
  warehouseId: "warehouse-1",
  code: "FRIDGE-1",
  name: "Dispensing refrigerator",
  minimumTemperatureC: 2,
  maximumTemperatureC: 8,
  maximumLogIntervalMinutes: 60,
  isActive: true,
  status: "normal" as const,
  lastTemperatureC: 5,
  lastLoggedAt: new Date().toISOString(),
  lastExcursionAt: null,
  lastResolutionAt: null,
  lastResolutionReason: null,
  warehouse: { id: "warehouse-1", name: "Main warehouse", code: "WH-1" },
  temperatureLogs: [],
};

describe("PharmacySetupPage", () => {
  beforeEach(() => {
    mocks.getPharmacySettings.mockResolvedValue({ settings, features: [], permissions: [], roles: {}, regulatoryStatus: "not_verified" });
    mocks.getPharmacyInsuranceProviders.mockResolvedValue({ providers: [] });
    mocks.getPharmacyStaffRegistrations.mockResolvedValue({ staff: [] });
    mocks.getPharmacyBranchProfiles.mockResolvedValue({ branches: [], providers: [], priceLists: [] });
    // posAuthService.request returns the response's `data` property directly.
    mocks.getPharmacyColdStorageUnits.mockResolvedValue({
      warehouses: [{ id: "warehouse-1", name: "Main warehouse", code: "WH-1" }],
      units: [coldStorageUnit],
    });
    mocks.recordPharmacyTemperature.mockResolvedValue({
      unit: coldStorageUnit,
      log: { id: "log-1", quarantinedBatchCount: 1 },
      quarantinedBatchCount: 1,
    });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("renders the unwrapped cold-storage response and reports a saved excursion", async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <MemoryRouter>
        <QueryClientProvider client={queryClient}>
          <PharmacySetupPage />
        </QueryClientProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByRole("option", { name: "Main warehouse (WH-1)" })).toBeTruthy();
    expect(screen.getByText("Dispensing refrigerator")).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Current temperature °C"), { target: { value: "9" } });
    fireEvent.click(screen.getByRole("button", { name: "Record reading" }));

    expect(await screen.findByText("Temperature excursion logged. 1 stock batch(es) were quarantined.")).toBeTruthy();
  });
});
