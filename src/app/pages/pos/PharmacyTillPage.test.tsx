import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import {
  getPharmacyPatientClinicalProfile,
  getPharmacyPrescriptionSafetyCheck,
  listPharmacyDrugInteractionRules,
  listPharmacyPrescriptions,
  searchPharmacyPrescriptionProducts,
  savePharmacyDrugInteractionRule,
  updatePharmacyPatientClinicalProfile,
  uploadPharmacyPrescriptionScan,
  type PharmacyPrescriptionRecord,
} from "@/services/posAuthService";
import PharmacyTillPage from "./PharmacyTillPage";

const { mockAuth, mockAppAuth } = vi.hoisted(() => ({
  mockAuth: {
    binding: null as { companyId: string; register: { id: string; name: string; systemTillType: string } } | null,
    session: null as { status: string } | null,
    sessionToken: null as string | null,
    user: null as { id: string; name: string } | null,
    can: vi.fn(() => false),
    refreshSession: vi.fn().mockResolvedValue(undefined),
  },
  mockAppAuth: {
    hasPermission: vi.fn((permission: string) => permission === "pos.admin:settings"),
    user: { role: "cashier", roles: [] as string[] },
  },
}));

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => mockAppAuth,
}));
vi.mock("@/app/pos-auth/PosAuthProvider", () => ({
  usePosAuth: () => mockAuth,
}));
vi.mock("@/app/pos-auth/PosTillLayout", () => ({
  PosTillLayout: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock("@/services/posAuthService", () => ({
  cancelPharmacyPrescription: vi.fn(),
  createPharmacyPatient: vi.fn(),
  createPharmacyPrescription: vi.fn(),
  getPharmacyDashboard: vi.fn().mockResolvedValue({ registerName: "Pharmacy register" }),
  getPharmacyPrescriptionLabel: vi.fn(),
  getPharmacyPatientClinicalProfile: vi.fn().mockResolvedValue({ id: "patient-1", allergies: [], currentMedications: [], allergyHistoryStatus: "UNKNOWN", medicationHistoryStatus: "UNKNOWN" }),
  getPharmacyPrescriptionSafetyCheck: vi.fn().mockResolvedValue({ patientId: "patient-1", alerts: [], checkHash: "b".repeat(64), coverageNote: "Tenant configured rules only." }),
  listPharmacyDrugInteractionRules: vi.fn().mockResolvedValue([]),
  holdPharmacyPrescription: vi.fn(),
  listPharmacyPrescriptions: vi.fn().mockResolvedValue([]),
  requestPharmacyRefill: vi.fn(),
  reviewPharmacyPrescription: vi.fn(),
  savePharmacyDrugInteractionRule: vi.fn(),
  searchPharmacyPrescriptionProducts: vi.fn().mockResolvedValue([]),
  searchPharmacyPatients: vi.fn().mockResolvedValue([]),
  updatePharmacyPatientClinicalProfile: vi.fn(),
  uploadPharmacyPrescriptionScan: vi.fn().mockResolvedValue({ scan: { fileName: "rx.pdf" } }),
}));

function CurrentPath() {
  const location = useLocation();
  return <output data-testid="current-path">{`${location.pathname}${location.search}`}</output>;
}

describe("Pharmacy Till signed-out state", () => {
  afterEach(() => {
    cleanup();
    mockAuth.binding = null;
    mockAuth.session = null;
    mockAuth.sessionToken = null;
    mockAuth.user = null;
    mockAuth.can.mockReset().mockReturnValue(false);
    mockAuth.refreshSession.mockReset().mockResolvedValue(undefined);
  });

  it("shows a Till-style session screen and returns to the Pharmacy Till after sign-in", () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const { container } = render(
      <MemoryRouter initialEntries={["/pos/pharmacy/till"]}>
        <QueryClientProvider client={queryClient}>
          <Routes>
            <Route path="/pos/pharmacy/till" element={<PharmacyTillPage />} />
            <Route path="/pos/auth" element={<CurrentPath />} />
            <Route path="/pos/admin/pharmacy-setup" element={<CurrentPath />} />
          </Routes>
        </QueryClientProvider>
      </MemoryRouter>,
    );

    expect(screen.getByRole("heading", { name: "Pharmacy register session required" })).toBeTruthy();
    expect(container.querySelector('section > div[style*="pharmacy-session-background.png"]')).toBeTruthy();
    expect(screen.getByRole("button", { name: "Open Pharmacy setup" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Open POS session" }));

    expect(screen.getByTestId("current-path").textContent).toBe("/pos/auth?returnTo=%2Fpos%2Fpharmacy%2Ftill");
  });

  it("opens Pharmacy setup from the signed-out screen", () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    render(
      <MemoryRouter initialEntries={["/pos/pharmacy/till"]}>
        <QueryClientProvider client={queryClient}>
          <Routes>
            <Route path="/pos/pharmacy/till" element={<PharmacyTillPage />} />
            <Route path="/pos/auth" element={<CurrentPath />} />
            <Route path="/pos/admin/pharmacy-setup" element={<CurrentPath />} />
          </Routes>
        </QueryClientProvider>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Open Pharmacy setup" }));

    expect(screen.getByTestId("current-path").textContent).toBe("/pos/admin/pharmacy-setup");
  });
});

describe("Pharmacy Till mobile navigation", () => {
  afterEach(() => {
    cleanup();
    mockAuth.binding = null;
    mockAuth.session = null;
    mockAuth.sessionToken = null;
    mockAuth.user = null;
    mockAuth.can.mockReset().mockReturnValue(false);
    mockAuth.refreshSession.mockReset().mockResolvedValue(undefined);
    mockAppAuth.hasPermission.mockReset().mockImplementation((permission) => permission === "pos.admin:settings");
    mockAppAuth.user = { role: "cashier", roles: [] };
    vi.mocked(searchPharmacyPrescriptionProducts).mockReset().mockResolvedValue([]);
    vi.mocked(getPharmacyPatientClinicalProfile).mockReset().mockResolvedValue({ id: "patient-1", allergies: [], currentMedications: [], allergyHistoryStatus: "UNKNOWN", medicationHistoryStatus: "UNKNOWN" });
    vi.mocked(getPharmacyPrescriptionSafetyCheck).mockReset().mockResolvedValue({ patientId: "patient-1", alerts: [], checkHash: "b".repeat(64), coverageNote: "Tenant configured rules only." });
    vi.mocked(listPharmacyDrugInteractionRules).mockReset().mockResolvedValue([]);
    vi.mocked(savePharmacyDrugInteractionRule).mockReset();
    vi.mocked(updatePharmacyPatientClinicalProfile).mockReset();
    vi.mocked(listPharmacyPrescriptions).mockReset().mockResolvedValue([]);
    vi.mocked(uploadPharmacyPrescriptionScan).mockReset().mockResolvedValue({
      scan: { fileName: "rx.pdf", mimeType: "application/pdf", fileSize: 12, sha256: "a".repeat(64), uploadedAt: "2026-11-30T00:00:00.000Z" },
    });
  });

  it("switches between capture, queue, and review sections", async () => {
    mockAuth.binding = {
      companyId: "company-1",
      register: { id: "register-1", name: "Pharmacy register", systemTillType: "pharmacy" },
    };
    mockAuth.session = { status: "active" };
    mockAuth.sessionToken = "session-token";
    mockAuth.user = { id: "cashier-1", name: "Cashier" };
    mockAuth.can.mockReturnValue(true);

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    render(
      <MemoryRouter initialEntries={["/pos/pharmacy/till"]}>
        <QueryClientProvider client={queryClient}>
          <PharmacyTillPage />
        </QueryClientProvider>
      </MemoryRouter>,
    );

    const navigation = await screen.findByRole("navigation", { name: "Pharmacy sections" });
    const workspace = document.querySelector(".pharmacy-till-workspace");
    expect(document.querySelector(".pharmacy-till-overview")).toBeNull();
    expect(screen.queryByText("Prescription review, safe dispensing records, and patient profiles")).toBeNull();
    expect(screen.queryByRole("button", { name: "Open Pharmacy checkout" })).toBeNull();
    expect(workspace?.getAttribute("data-mobile-section")).toBe("queue");
    expect(screen.getByRole("heading", { name: "Prescriptions" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Prescription queue" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Capture prescription" }));
    await waitFor(() => expect(workspace?.getAttribute("data-mobile-section")).toBe("capture"));
    expect(screen.getByRole("heading", { name: "Patient profile" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Capture prescription" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Prescription queue" }));
    await waitFor(() => expect(workspace?.getAttribute("data-mobile-section")).toBe("queue"));
    expect(screen.getByRole("button", { name: "Prescription queue" }).getAttribute("aria-pressed")).toBe("true");

    fireEvent.click(screen.getByRole("button", { name: "Prescription review" }));
    await waitFor(() => expect(workspace?.getAttribute("data-mobile-section")).toBe("review"));
    expect(screen.getByRole("button", { name: "Prescription review" }).getAttribute("aria-pressed")).toBe("true");

    fireEvent.click(screen.getByRole("button", { name: "Capture prescription" }));
    await waitFor(() => expect(workspace?.getAttribute("data-mobile-section")).toBe("capture"));
    expect(navigation).toBeTruthy();
  });

  it("gives the desktop intake and review columns their own scroll areas", async () => {
    mockAuth.binding = {
      companyId: "company-1",
      register: { id: "register-1", name: "Pharmacy register", systemTillType: "pharmacy" },
    };
    mockAuth.session = { status: "active" };
    mockAuth.sessionToken = "session-token";
    mockAuth.user = { id: "pharmacist-1", name: "Pharmacist" };
    mockAuth.can.mockReturnValue(true);

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    render(
      <MemoryRouter initialEntries={["/pos/pharmacy/till"]}>
        <QueryClientProvider client={queryClient}>
          <PharmacyTillPage />
        </QueryClientProvider>
      </MemoryRouter>,
    );

    const intakeColumn = await screen.findByRole("region", { name: "Prescription intake and queue" });
    const reviewColumn = screen.getByRole("region", { name: "Prescription review" });
    expect(intakeColumn.className).toContain("xl:overflow-y-auto");
    expect(intakeColumn.className).toContain("xl:min-h-0");
    expect(reviewColumn.className).toContain("xl:overflow-y-auto");
    expect(reviewColumn.className).toContain("min-h-0");
    const workspace = document.querySelector(".pharmacy-till-workspace");
    expect(workspace?.className).toContain("xl:overflow-hidden");
    expect(workspace?.className).toContain("xl:grid-rows-[minmax(0,1fr)]");
  });

  it("does not render the removed overview banner on the active till", async () => {
    mockAuth.binding = {
      companyId: "company-1",
      register: { id: "register-1", name: "Pharmacy register", systemTillType: "pharmacy" },
    };
    mockAuth.session = { status: "active" };
    mockAuth.sessionToken = "session-token";
    mockAuth.user = { id: "manager-1", name: "Manager" };
    mockAuth.can.mockReturnValue(false);

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    render(
      <MemoryRouter initialEntries={["/pos/pharmacy/till"]}>
        <QueryClientProvider client={queryClient}>
          <PharmacyTillPage />
        </QueryClientProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByText(/does not have permission to view patient prescriptions/)).toBeTruthy();
    expect(document.querySelector(".pharmacy-till-overview")).toBeNull();
    expect(screen.queryByRole("button", { name: "Open Pharmacy setup" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Pharmacy reports" })).toBeNull();
  });

  it("shows dosage validation beside the add-line action and adds the line when complete", async () => {
    mockAuth.binding = {
      companyId: "company-1",
      register: { id: "register-1", name: "Pharmacy register", systemTillType: "pharmacy" },
    };
    mockAuth.session = { status: "active" };
    mockAuth.sessionToken = "session-token";
    mockAuth.user = { id: "pharmacist-1", name: "Pharmacist" };
    mockAuth.can.mockReturnValue(true);
    vi.mocked(searchPharmacyPrescriptionProducts).mockResolvedValue([{
      id: "medicine-1",
      name: "Amoxicillin",
      sku: "MED-001",
      genericName: "Amoxicillin",
      manufacturerName: "Example Labs",
      activeIngredients: [{ name: "Amoxicillin", strength: "625 mg" }],
      atcCode: "J01CA04",
      atcName: "Ampicillin",
      atcLevel: "Chemical substance",
      strength: "625 mg",
      dosageForm: "tablet",
      prescriptionStatus: "PRESCRIPTION",
      controlled: false,
    }]);

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    render(
      <MemoryRouter initialEntries={["/pos/pharmacy/till"]}>
        <QueryClientProvider client={queryClient}>
          <PharmacyTillPage />
        </QueryClientProvider>
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByLabelText("Search prescription medicine"), { target: { value: "am" } });
    fireEvent.click(await screen.findByRole("button", { name: /Amoxicillin · 625 mg/ }));
    expect(screen.getByText(/Amoxicillin 625 mg · Example Labs · ATC J01CA04 · Ampicillin/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Add prescription line" }));
    expect(screen.getByText("Enter dosage instructions before adding this line.")).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Dosage instructions"), { target: { value: "Take one tablet daily" } });
    fireEvent.click(screen.getByRole("button", { name: "Add prescription line" }));

    expect(screen.getByText(/Amoxicillin · 1 · Take one tablet daily/)).toBeTruthy();
  });

  it("attaches a private prescription scan from the review screen", async () => {
    mockAuth.binding = {
      companyId: "company-1",
      register: { id: "register-1", name: "Pharmacy register", systemTillType: "pharmacy" },
    };
    mockAuth.session = { status: "active" };
    mockAuth.sessionToken = "session-token";
    mockAuth.user = { id: "capture-user", name: "Capture staff" };
    mockAuth.can.mockReturnValue(true);
    const prescription: PharmacyPrescriptionRecord = {
      id: "prescription-1",
      prescriptionNumber: "RX-2026-1",
      prescriberName: "Dr Example",
      prescriberLicense: "LIC-1",
      issueDate: "2026-11-30",
      expiryDate: "2026-12-30",
      status: "pending_review",
      refillsAuthorized: 0,
      refillsUsed: 0,
      createdAt: "2026-11-30T00:00:00.000Z",
      scan: null,
      patient: { id: "patient-1", patientCode: "PAT-1", fullName: "Test Patient", phone: null, dateOfBirth: null },
      lines: [{
        id: "line-1",
        productId: "medicine-1",
        productName: "Medicine",
        genericName: "Ingredient",
        strength: "10 mg",
        dosageForm: "tablet",
        prescriptionStatus: "PRESCRIPTION",
        controlled: false,
        prescribedQuantity: "2",
        dosageInstructions: "Take once daily",
        substitutionAllowed: false,
      }],
      currentFill: {
        id: "fill-1",
        fillNumber: 1,
        status: "pending_review",
        reviewedById: null,
        reviewedAt: null,
        reviewNote: null,
        safetyCheckHash: null,
        safetyAcknowledgedAt: null,
        safetyAcknowledgedById: null,
        holdReason: null,
        dispensedQuantities: {},
      },
    };
    vi.mocked(listPharmacyPrescriptions).mockResolvedValue([prescription]);

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <MemoryRouter initialEntries={["/pos/pharmacy/till"]}>
        <QueryClientProvider client={queryClient}><PharmacyTillPage /></QueryClientProvider>
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole("button", { name: /RX-2026-1/ }));
    const file = new File([new Uint8Array([37, 80, 68, 70, 45, 49])], "prescription.pdf", { type: "application/pdf" });
    fireEvent.change(screen.getByLabelText("Attach scan"), { target: { files: [file] } });
    fireEvent.click(screen.getByRole("button", { name: "Save scan attachment" }));

    await waitFor(() => expect(uploadPharmacyPrescriptionScan).toHaveBeenCalledWith(
      "prescription-1",
      file,
      mockAuth.binding,
      "session-token",
    ));
  });

  it("offers a session permission refresh when prescription access is missing", async () => {
    mockAuth.binding = {
      companyId: "company-1",
      register: { id: "register-1", name: "Pharmacy register", systemTillType: "pharmacy" },
    };
    mockAuth.session = { status: "active" };
    mockAuth.sessionToken = "session-token";
    mockAuth.user = { id: "cashier-1", name: "Cashier" };

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    render(
      <MemoryRouter initialEntries={["/pos/pharmacy/till"]}>
        <QueryClientProvider client={queryClient}>
          <PharmacyTillPage />
        </QueryClientProvider>
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole("button", { name: "Refresh permissions" }));
    await waitFor(() => expect(mockAuth.refreshSession).toHaveBeenCalledOnce());
  });
});
