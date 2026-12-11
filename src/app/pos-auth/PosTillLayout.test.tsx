import { useContext } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createPortal } from "react-dom";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PosTillHeaderActionsSlotContext, PosTillHeaderWarehouseSlotContext, PosTillLayout, PosTillQuickActionsSlotContext } from "./PosTillLayout";

const { posAuth, shift, toast, queryClient, offlineQueue, queueExport } = vi.hoisted(() => ({
  posAuth: {
    binding: { companyId: "company-1", deviceId: null as string | null, register: { id: "register-1", name: "Till 1", branchName: "Kigali branch", systemTillType: "retail" } },
    liveRegisterType: null as string | null,
    session: { status: "active" } as { status: string; register?: { systemTillType?: string } },
    user: {
      id: "cashier-1",
      name: "Aline",
      shiftSchedule: null as { weekdays: number[]; startTime: string; endTime: string } | null,
    },
    can: vi.fn((_permission: string) => false),
    lock: vi.fn(),
  },
  shift: { loading: false, shift: { id: "shift-1" } },
  toast: { info: vi.fn(), warning: vi.fn() },
  queryClient: { invalidateQueries: vi.fn().mockResolvedValue(undefined) },
  offlineQueue: { build: vi.fn(), download: vi.fn() },
  queueExport: { download: vi.fn() },
}));

vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => queryClient }));
vi.mock("./PosAuthProvider", () => ({ usePosAuth: () => posAuth }));
vi.mock("./useShift", () => ({ useShift: () => shift }));
vi.mock("@/app/pages/sales-legacy/posOfflineQueueStore", () => ({
  buildOfflinePosQueueExport: (...args: unknown[]) => offlineQueue.build(...args),
}));
vi.mock("./posDeviceWipe", () => ({ downloadPosOfflineQueueExport: (...args: unknown[]) => queueExport.download(...args) }));
vi.mock("@/lib/api", () => ({
  tillApi: {
    getDeviceRegister: vi.fn(async () => {
      const systemTillType = posAuth.liveRegisterType || posAuth.binding.register.systemTillType;
      return {
        success: true,
        data: {
          _id: posAuth.binding.register.id,
          registerId: "POS-1",
          registerName: posAuth.binding.register.name,
          branchName: posAuth.binding.register.branchName,
          systemTillType,
        },
      };
    }),
  },
}));
vi.mock("sonner", () => ({ toast }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (_key: string, options?: { defaultValue?: string; minutes?: number }) =>
      (options?.defaultValue || _key).replace(/\{\{minutes\}\}/g, String(options?.minutes ?? "{{minutes}}")),
  }),
}));

function CurrentPath() {
  const location = useLocation();
  return <output data-testid="current-path">{location.pathname}</output>;
}

function CurrentSearch() {
  const location = useLocation();
  return <output data-testid="current-search">{location.search}</output>;
}

function QuickActionsProbe() {
  const slot = useContext(PosTillQuickActionsSlotContext);
  return slot ? createPortal(<button type="button">Quick actions probe</button>, slot) : null;
}

function PharmacyWarehouseSlotProbe() {
  const slot = useContext(PosTillHeaderWarehouseSlotContext);
  return slot ? createPortal(<span data-testid="pharmacy-warehouse-slot-content">Warehouse picker</span>, slot) : null;
}

function SupermarketHeaderActionsProbe() {
  const slot = useContext(PosTillHeaderActionsSlotContext);
  return slot ? createPortal(<button type="button" data-testid="supermarket-header-action">Scan</button>, slot) : null;
}

describe("POS till shell", () => {
  beforeEach(() => {
    cleanup();
    localStorage.clear();
    posAuth.binding = {
      companyId: "company-1",
      deviceId: null,
      register: { id: "register-1", name: "Till 1", branchName: "Kigali branch", systemTillType: "retail" },
    };
    posAuth.liveRegisterType = null;
    posAuth.lock.mockReset();
    offlineQueue.build.mockReset().mockResolvedValue({ queueDepth: 0, sales: [], operations: [] });
    queueExport.download.mockReset();
    queryClient.invalidateQueries.mockClear();
    posAuth.binding.register.systemTillType = "retail";
    posAuth.session = { status: "active" };
    posAuth.user = { id: "cashier-1", name: "Aline", shiftSchedule: null };
    posAuth.can.mockReset().mockReturnValue(false);
    toast.info.mockClear();
    toast.warning.mockClear();
    shift.loading = false;
    shift.shift = { id: "shift-1" };
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("shows the till context and shift controls without ERP navigation", () => {
    render(<MemoryRouter initialEntries={["/pos/till"]}><PosTillLayout><div>Sale screen</div></PosTillLayout></MemoryRouter>);

    expect(document.querySelector(".pos-till-density")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("Online");
    expect(screen.getByText("Till 1")).toBeTruthy();
    expect(screen.getByText("Kigali branch")).toBeTruthy();
    expect(screen.getByText("Aline")).toBeTruthy();
    expect(screen.getByText("Shift open")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Lock register" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Back to POS apps" })).toBeTruthy();
    expect(document.querySelector(".pos-till-header-status")?.textContent).toContain("Online");
    expect(document.querySelector(".pos-till-header-status")?.textContent).toContain("Shift open");
    expect(document.querySelector(".pos-till-header-controls")?.querySelector('[aria-label="Lock register"]')).toBeTruthy();
    expect(screen.queryByRole("navigation")).toBeNull();
    expect(screen.queryByRole("complementary")).toBeNull();
    expect(screen.getByText("Sale screen")).toBeTruthy();
  });

  it("provides an in-header slot for the sales quick actions menu", () => {
    render(
      <MemoryRouter initialEntries={["/pos/till"]}>
        <PosTillLayout><QuickActionsProbe /></PosTillLayout>
      </MemoryRouter>,
    );

    const quickActions = screen.getByRole("button", { name: "Quick actions probe" });
    expect(document.querySelector(".pos-till-header-actions")?.contains(quickActions)).toBe(true);
  });

  it("provides a Pharmacy checkout action slot beside the till session controls", () => {
    posAuth.binding.register.systemTillType = "pharmacy";
    render(
      <MemoryRouter initialEntries={["/pos/pharmacy/checkout"]}>
        <PosTillLayout><><QuickActionsProbe /><PharmacyWarehouseSlotProbe /></></PosTillLayout>
      </MemoryRouter>,
    );

    expect(document.querySelector(".pos-till-density")).toBeTruthy();
    const quickActions = screen.getByRole("button", { name: "Quick actions probe" });
    expect(document.querySelector(".pos-till-header-controls")?.contains(quickActions)).toBe(true);
    const warehouseSlot = document.querySelector(".pos-till-header-warehouse-slot");
    expect(warehouseSlot).toBeTruthy();
    expect(document.querySelector(".pos-till-header")?.contains(warehouseSlot)).toBe(true);
    expect(warehouseSlot?.querySelector("[data-testid='pharmacy-warehouse-slot-content']")).toBeTruthy();
  });

  it("places Pharmacy checkout next to Lock for users with Pharmacy selling permission", () => {
    posAuth.binding.register.systemTillType = "pharmacy";
    posAuth.can.mockReturnValue(true);
    render(
      <MemoryRouter initialEntries={["/pos/pharmacy/till"]}>
        <PosTillLayout><CurrentPath /></PosTillLayout>
      </MemoryRouter>,
    );

    const checkout = screen.getByRole("button", { name: "Open Pharmacy checkout" }) as HTMLButtonElement;
    const controls = document.querySelector(".pos-till-header-controls");
    expect(controls?.contains(checkout)).toBe(true);
    expect(controls?.querySelector('[aria-label="Lock register"]')).toBeTruthy();
    fireEvent.click(checkout);
    expect(screen.getByTestId("current-path").textContent).toBe("/pos/pharmacy/checkout");
  });

  it("places Supermarket Till header actions immediately before the register lock control", () => {
    render(
      <MemoryRouter initialEntries={["/pos/supermarket/till"]}>
        <PosTillLayout><SupermarketHeaderActionsProbe /></PosTillLayout>
      </MemoryRouter>,
    );

    const actions = screen.getByTestId("supermarket-header-action");
    const lock = screen.getByRole("button", { name: "Lock register" });
    const controls = actions.closest(".pos-till-header-controls");
    expect(controls).toBe(document.querySelector(".pos-till-header-controls"));
    expect(Array.from(controls!.children).indexOf(actions.parentElement!)).toBe(
      Array.from(controls!.children).indexOf(lock) - 1,
    );
  });

  it("places Pharmacy desk navigation before Apps in the top bar", async () => {
    posAuth.binding.register.systemTillType = "pharmacy";
    render(
      <MemoryRouter initialEntries={["/pos/pharmacy/checkout"]}>
        <PosTillLayout><CurrentPath /></PosTillLayout>
      </MemoryRouter>,
    );

    const appsButton = screen.getByRole<HTMLButtonElement>("button", { name: "Back to POS apps" });
    const deskButton = screen.getByRole<HTMLButtonElement>("button", { name: "Pharmacy desk" });
    const headerButtons = Array.from(document.querySelector(".pos-till-header")?.querySelectorAll("button") ?? []);
    expect(headerButtons.indexOf(deskButton)).toBe(headerButtons.indexOf(appsButton) - 1);

    fireEvent.click(deskButton);
    await waitFor(() => expect(screen.getByTestId("current-path").textContent).toBe("/pos/pharmacy/till"));
  });

  it("shows Offline in the till header when the browser loses its connection", () => {
    const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    render(<MemoryRouter initialEntries={["/pos/till"]}><PosTillLayout><div>Sale screen</div></PosTillLayout></MemoryRouter>);

    fireEvent(window, new Event("offline"));

    expect(screen.getByRole("status").textContent).toBe("Offline");
    expect(screen.getByRole("status").className).toContain("bg-amber-400/15");
    online.mockRestore();
  });

  it("refreshes the connectivity badge when the viewport is resized", () => {
    const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    render(<MemoryRouter initialEntries={["/pos/till"]}><PosTillLayout><div>Sale screen</div></PosTillLayout></MemoryRouter>);

    fireEvent(window, new Event("resize"));

    expect(screen.getByRole("status").textContent).toBe("Offline");
    online.mockRestore();
  });

  it("locks the cashier session and returns to the app launcher", async () => {
    render(
      <MemoryRouter initialEntries={["/pos/till"]}>
        <PosTillLayout><CurrentPath /></PosTillLayout>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Back to POS apps" }));

    await waitFor(() => expect(screen.getByTestId("current-path").textContent).toBe("/launcher"));
    expect(posAuth.lock).toHaveBeenCalledTimes(1);
  });

  it("returns to the Restaurant screen after locking its POS session", async () => {
    posAuth.binding.register.systemTillType = "restaurant";
    render(
      <MemoryRouter initialEntries={["/pos/restaurant/orders"]}>
        <PosTillLayout><><CurrentPath /><CurrentSearch /></></PosTillLayout>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Lock register" }));

    await waitFor(() => expect(screen.getByTestId("current-path").textContent).toBe("/pos/auth"));
    expect(new URLSearchParams(screen.getByTestId("current-search").textContent || "").get("returnTo"))
      .toBe("/pos/restaurant/orders");
  });

  it("redirects Retail registers away from Restaurant order screens", () => {
    posAuth.binding.register.systemTillType = "retail";

    render(
      <MemoryRouter initialEntries={["/pos/restaurant/orders"]}>
        <PosTillLayout><CurrentPath /></PosTillLayout>
      </MemoryRouter>,
    );

    expect(screen.getByTestId("current-path").textContent).toBe("/pos/till");
  });

  it("redirects Restaurant registers away from the retail till", () => {
    posAuth.binding.register.systemTillType = "restaurant";

    render(
      <MemoryRouter initialEntries={["/pos/till"]}>
        <PosTillLayout><CurrentPath /></PosTillLayout>
      </MemoryRouter>,
    );

    expect(screen.getByTestId("current-path").textContent).toBe("/pos/restaurant/orders");
  });

  it("redirects Pharmacy registers away from the retail till", () => {
    posAuth.binding.register.systemTillType = "pharmacy";

    render(
      <MemoryRouter initialEntries={["/pos/till"]}>
        <PosTillLayout><CurrentPath /></PosTillLayout>
      </MemoryRouter>,
    );

    expect(screen.getByTestId("current-path").textContent).toBe("/pos/pharmacy/till");
  });

  it("redirects non-Pharmacy registers away from the Pharmacy till", () => {
    posAuth.binding.register.systemTillType = "retail";

    render(
      <MemoryRouter initialEntries={["/pos/pharmacy/till"]}>
        <PosTillLayout><CurrentPath /></PosTillLayout>
      </MemoryRouter>,
    );

    expect(screen.getByTestId("current-path").textContent).toBe("/pos/till");
  });

  it("bounds the Pharmacy desk scroll area inside the compact shell", () => {
    posAuth.binding.register.systemTillType = "pharmacy";

    render(
      <MemoryRouter initialEntries={["/pos/pharmacy/till"]}>
        <PosTillLayout>
          <main className="min-h-0 flex-1 overflow-y-auto">Pharmacy desk content</main>
        </PosTillLayout>
      </MemoryRouter>,
    );

    const shellContent = screen.getByText("Pharmacy desk content");
    const scrollContainer = shellContent.closest("main");
    const shellViewport = scrollContainer?.parentElement;

    expect(shellViewport?.classList.contains("flex")).toBe(true);
    expect(shellViewport?.classList.contains("flex-col")).toBe(true);
    expect(shellViewport?.classList.contains("overflow-hidden")).toBe(true);
    expect(scrollContainer?.classList.contains("min-h-0")).toBe(true);
    expect(scrollContainer?.classList.contains("flex-1")).toBe(true);
    expect(scrollContainer?.classList.contains("overflow-y-auto")).toBe(true);
  });

  it("supports embedding the Pharmacy Till shell inside the app sidebar frame", () => {
    posAuth.binding.register.systemTillType = "pharmacy";

    render(
      <MemoryRouter initialEntries={["/pos/pharmacy/till"]}>
        <PosTillLayout embedded>
          <div>Pharmacy desk content</div>
        </PosTillLayout>
      </MemoryRouter>,
    );

    const shell = document.querySelector(".pos-page");
    expect(shell?.className).toContain("h-full");
    expect(shell?.className).not.toContain("h-dvh");
    expect(shell?.className).not.toContain("pos-till-density");
    expect(screen.getByText("Pharmacy desk content")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Back to POS apps" })).toBeTruthy();
  });

  it("allows Restaurant registers to open shared POS receipt routes", () => {
    posAuth.binding.register.systemTillType = "restaurant";

    render(
      <MemoryRouter initialEntries={["/pos/till/receipt/invoice-1?print=1"]}>
        <PosTillLayout><CurrentPath /></PosTillLayout>
      </MemoryRouter>,
    );

    expect(screen.getByTestId("current-path").textContent).toBe("/pos/till/receipt/invoice-1");
  });

  it("uses the current register type instead of a stale session register type", () => {
    posAuth.binding.register.systemTillType = "restaurant";
    posAuth.session = { status: "active", register: { systemTillType: "retail" } };

    render(
      <MemoryRouter initialEntries={["/pos/till"]}>
        <PosTillLayout><CurrentPath /></PosTillLayout>
      </MemoryRouter>,
    );

    expect(screen.getByTestId("current-path").textContent).toBe("/pos/till");
  });

  it("uses the live assigned register type after a back-office till change", async () => {
    posAuth.binding.deviceId = "device-1";
    posAuth.binding.register.systemTillType = "restaurant";
    posAuth.liveRegisterType = "pharmacy";

    render(
      <MemoryRouter initialEntries={["/pos/till"]}>
        <PosTillLayout><CurrentPath /></PosTillLayout>
      </MemoryRouter>,
    );

    expect(screen.getByRole("status").textContent).toBe("Checking till configuration…");
    await waitFor(() => {
      expect(screen.getByTestId("current-path").textContent).toBe("/pos/pharmacy/till");
    });
  });

  it("blocks restaurant reports on registers configured for another till type", () => {
    posAuth.binding.register.systemTillType = "retail";

    render(
      <MemoryRouter initialEntries={["/pos/restaurant/reports"]}>
        <PosTillLayout><CurrentPath /></PosTillLayout>
      </MemoryRouter>,
    );

    expect(screen.getByTestId("current-path").textContent).toBe("/pos/till");
  });

  it("uses the Restaurant return path when the active cashier returns from authentication", () => {
    posAuth.binding.register.systemTillType = "restaurant";
    render(
      <MemoryRouter initialEntries={["/pos/auth?returnTo=%2Fpos%2Frestaurant%2Forders"]}>
        <PosTillLayout><CurrentPath /></PosTillLayout>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Return to till" }));

    expect(screen.getByTestId("current-path").textContent).toBe("/pos/restaurant/orders");
  });

  it("exports pending work before allowing the cashier to leave the till", async () => {
    const queue = {
      queueDepth: 1,
      sales: [{ id: "offline-sale-1", status: "queued", syncAttempts: 0 }],
      operations: [{ operationId: "offline-sale-1", state: "pending" }],
    };
    offlineQueue.build.mockResolvedValue(queue);
    render(
      <MemoryRouter initialEntries={["/pos/till"]}>
        <PosTillLayout><CurrentPath /></PosTillLayout>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Back to POS apps" }));
    await waitFor(() => expect(queueExport.download).toHaveBeenCalledWith(queue));
    expect(screen.getByTestId("current-path").textContent).toBe("/pos/till");
    expect(posAuth.lock).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toContain("were exported");

    fireEvent.click(screen.getByRole("button", { name: "Back to POS apps" }));
    await waitFor(() => expect(screen.getByTestId("current-path").textContent).toBe("/launcher"));
    expect(queueExport.download).toHaveBeenCalledTimes(1);
    expect(posAuth.lock).toHaveBeenCalledTimes(1);
  });

  it("invalidates the active till cache when returning from the session screen", async () => {
    render(
      <MemoryRouter initialEntries={["/pos/auth"]}>
        <PosTillLayout><CurrentPath /></PosTillLayout>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Return to till" }));

    await waitFor(() => expect(screen.getByTestId("current-path").textContent).toBe("/pos/till"));
    expect(queryClient.invalidateQueries).toHaveBeenCalledWith({ queryKey: ["pos", "active-till"] });
  });

  it("returns to the till without waiting for active-till cache invalidation", () => {
    queryClient.invalidateQueries.mockReturnValueOnce(new Promise(() => {}));
    render(
      <MemoryRouter initialEntries={["/pos/auth"]}>
        <PosTillLayout><CurrentPath /></PosTillLayout>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Return to till" }));

    expect(screen.getByTestId("current-path").textContent).toBe("/pos/till");
  });

  it("automatically shows a deduplicated popup when the cashier schedule ends", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 4, 17, 5));
    posAuth.user = {
      id: "cashier-1",
      name: "Aline",
      shiftSchedule: { weekdays: [1, 2, 3, 4, 5], startTime: "08:00", endTime: "17:00" },
    };
    const view = render(<MemoryRouter initialEntries={["/pos/till"]}><PosTillLayout><div>Sale screen</div></PosTillLayout></MemoryRouter>);

    expect(toast.warning).toHaveBeenCalledWith(
      "Your scheduled shift has ended. Please arrange handover or close your till shift when ready.",
      { duration: 10_000 },
    );
    expect(screen.getByText("Shift ended")).toBeTruthy();
    expect(shift.shift).toEqual({ id: "shift-1" });
    view.unmount();
    render(<MemoryRouter initialEntries={["/pos/till"]}><PosTillLayout><div>Sale screen</div></PosTillLayout></MemoryRouter>);
    expect(toast.warning).toHaveBeenCalledTimes(1);
  });

  it("keeps the ended label after the reminder window expires", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 5, 10, 0));
    posAuth.user = {
      id: "cashier-1",
      name: "Aline",
      shiftSchedule: { weekdays: [3], startTime: "08:00", endTime: "17:00" },
    };
    render(<MemoryRouter initialEntries={["/pos/till"]}><PosTillLayout><div>Sale screen</div></PosTillLayout></MemoryRouter>);

    expect(screen.getByText("Shift ended")).toBeTruthy();
    expect(screen.getByText("Shift ended").className).toContain("text-red-200");
    expect(toast.warning).not.toHaveBeenCalled();
    expect(shift.shift).toEqual({ id: "shift-1" });
  });

  it("automatically shows an upcoming shift-end popup", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 4, 16, 50));
    posAuth.user = {
      id: "cashier-1",
      name: "Aline",
      shiftSchedule: { weekdays: [1, 2, 3, 4, 5], startTime: "08:00", endTime: "17:00" },
    };
    render(<MemoryRouter initialEntries={["/pos/till"]}><PosTillLayout><div>Sale screen</div></PosTillLayout></MemoryRouter>);

    expect(toast.info).toHaveBeenCalledWith(
      "Your scheduled shift ends in 10 minutes. Please prepare for handover.",
      { duration: 10_000 },
    );
  });

  it("shows setup context without exposing cashier controls before pairing", () => {
    posAuth.binding = null as unknown as typeof posAuth.binding;
    posAuth.session = null as unknown as typeof posAuth.session;
    render(<MemoryRouter initialEntries={["/pos/auth"]}><PosTillLayout><div>Pairing screen</div></PosTillLayout></MemoryRouter>);

    expect(document.querySelector(".pos-till-density")).toBeNull();
    expect(screen.getByText("POS till")).toBeTruthy();
    expect(screen.getByText("Pairing screen")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Lock register" })).toBeNull();
  });

  it("keeps a wrong-type Supermarket route in place so its own page can explain the issue", () => {
    posAuth.binding = {
      companyId: "company-1",
      deviceId: null,
      register: { id: "register-1", name: "Till 1", branchName: "Kigali branch", systemTillType: "retail" },
    };
    posAuth.binding.register.systemTillType = "retail";
    posAuth.liveRegisterType = "retail";
    render(
      <MemoryRouter initialEntries={["/pos/supermarket/till"]}>
        <PosTillLayout><CurrentPath /></PosTillLayout>
      </MemoryRouter>,
    );

    expect(screen.getByTestId("current-path").textContent).toBe("/pos/supermarket/till");
  });
});
