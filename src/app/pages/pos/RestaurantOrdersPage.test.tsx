import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, useLocation } from "react-router";
import RestaurantOrdersPage from "./RestaurantOrdersPage";
import type { RestaurantOrdersOverview } from "@/services/posAuthService";

const {
  mockUsePosAuth,
  mockGetOverview,
  mockGetOrder,
  mockOpenRestaurantOrder,
  mockUpdateRestaurantUnsentItems,
  mockGetRealtimeSocket,
  mockCreateRestaurantReservation,
  mockCancelRestaurantReservation,
  mockMarkRestaurantTableCleaned,
  mockSetRestaurantCourseHold,
  mockTransferRestaurantOrderToTable,
  mockMergeRestaurantOrders,
  mockCompRestaurantSentItem,
} = vi.hoisted(() => ({
  mockUsePosAuth: vi.fn(),
  mockGetOverview: vi.fn(),
  mockGetOrder: vi.fn(),
  mockOpenRestaurantOrder: vi.fn(),
  mockUpdateRestaurantUnsentItems: vi.fn(),
  mockGetRealtimeSocket: vi.fn(),
  mockCreateRestaurantReservation: vi.fn(),
  mockCancelRestaurantReservation: vi.fn(),
  mockMarkRestaurantTableCleaned: vi.fn(),
  mockSetRestaurantCourseHold: vi.fn(),
  mockTransferRestaurantOrderToTable: vi.fn(),
  mockMergeRestaurantOrders: vi.fn(),
  mockCompRestaurantSentItem: vi.fn(),
}));

vi.mock("@/app/pos-auth/PosAuthProvider", () => ({
  usePosAuth: mockUsePosAuth,
}));

vi.mock("react-i18next", () => {
  const t = (key: string, options?: { count?: number }) => (
    key === "restaurantOrders.unsentCount" ? `${key}:${options?.count}` : key
  );
  return { useTranslation: () => ({ t }) };
});

vi.mock("@/services/posAuthService", () => ({
  getRestaurantOrdersOverview: mockGetOverview,
  getRestaurantOrder: mockGetOrder,
  openRestaurantOrder: mockOpenRestaurantOrder,
  createRestaurantReservation: mockCreateRestaurantReservation,
  cancelRestaurantReservation: mockCancelRestaurantReservation,
  markRestaurantTableCleaned: mockMarkRestaurantTableCleaned,
  setRestaurantCourseHold: mockSetRestaurantCourseHold,
  transferRestaurantOrderToTable: mockTransferRestaurantOrderToTable,
  mergeRestaurantOrders: mockMergeRestaurantOrders,
  sendRestaurantRound: vi.fn(),
  updateRestaurantTicketStatus: vi.fn(),
  updateRestaurantUnsentItems: mockUpdateRestaurantUnsentItems,
  compRestaurantSentItem: mockCompRestaurantSentItem,
  resolveRestaurantSentItemAction: vi.fn(),
  voidRestaurantSentItem: vi.fn(),
}));

vi.mock("@/lib/realtimeSync", () => ({
  getRestaurantRealtimeSocket: mockGetRealtimeSocket,
}));

function CurrentPath() {
  const location = useLocation();
  return <output>{location.pathname}</output>;
}

afterEach(() => {
  cleanup();
  Object.defineProperty(window.navigator, "onLine", { configurable: true, value: true });
});

beforeEach(() => {
  mockUsePosAuth.mockReset();
  mockGetOverview.mockReset();
  mockGetOrder.mockReset();
  mockOpenRestaurantOrder.mockReset();
  mockUpdateRestaurantUnsentItems.mockReset();
  mockGetRealtimeSocket.mockReset();
  mockCreateRestaurantReservation.mockReset();
  mockCancelRestaurantReservation.mockReset();
  mockMarkRestaurantTableCleaned.mockReset();
  mockSetRestaurantCourseHold.mockReset();
  mockTransferRestaurantOrderToTable.mockReset();
  mockMergeRestaurantOrders.mockReset();
  mockCompRestaurantSentItem.mockReset();
  mockGetRealtimeSocket.mockReturnValue(null);
  mockUsePosAuth.mockReturnValue({
    binding: null,
    sessionToken: null,
    session: null,
    refreshSession: vi.fn(),
    can: vi.fn(() => false),
  });
});

function authenticatePosSession() {
  mockUsePosAuth.mockReturnValue({
    binding: {
      companyId: "company-1",
      deviceId: "device-1",
      deviceToken: "device-token",
      register: { id: "register-1", code: "R1", name: "Register 1" },
    },
    sessionToken: "session-token",
    session: { status: "active", user: { id: "cashier-1" } },
    refreshSession: vi.fn(),
    can: vi.fn(() => false),
  });
}

function overviewWithOrderItemStatus(itemStatus: "sent" | "unsent"): RestaurantOrdersOverview {
  return {
    companyTimeZone: "Africa/Kigali",
    categories: [],
    menuItems: [],
    courses: [],
    reservations: [],
    areas: [{
      id: "area-1",
      name: "Dining room",
      sortOrder: 1,
      isActive: true,
      tables: [{
        id: "table-1",
        areaId: "area-1",
        name: "T2",
        seats: 4,
        sortOrder: 1,
        state: "occupied",
        guestCount: 2,
      }],
    }],
    orders: [{
      id: "order-1",
      registerId: "register-1",
      tableId: "table-1",
      orderKind: "dining",
      status: "open",
      version: 2,
      guestCount: 2,
      waiterId: "user-1",
      tabName: null,
      customerName: null,
      customerPhone: null,
      deliveryAddress: null,
      openedAt: "2026-01-01T10:00:00.000Z",
      updatedAt: "2026-01-01T10:05:00.000Z",
      items: [{
        id: "item-1",
        productId: "product-1",
        name: "Soup",
        sku: "SOUP",
        quantity: 1,
        unitPrice: "3000",
        taxCode: "A",
        taxRate: "0",
        serviceChargeExempt: false,
        station: "kitchen",
        modifiers: [],
        note: "",
        status: itemStatus,
        roundNumber: itemStatus === "sent" ? 1 : null,
      }],
      rounds: itemStatus === "sent" ? [{ roundNumber: 1, sentAt: "2026-01-01T10:05:00.000Z", ticketIds: [] }] : [],
      trainingMode: false,
    }],
    readyTickets: [],
    displays: { kitchen: true, bar: true, grill: true },
  };
}

function overviewWithEmptyOpenOrder() {
  const overview = overviewWithOrderItemStatus("sent");
  overview.orders[0].items = [];
  overview.orders[0].rounds = [];
  return overview;
}

function dateInKigali(daysFromToday = 0) {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: "Africa/Kigali",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map((part) => [part.type, Number(part.value)]));
  const date = new Date(Date.UTC(values.year, values.month - 1, values.day + daysFromToday, 10));
  return new Intl.DateTimeFormat("en", {
    timeZone: "Africa/Kigali",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date).reduce<Record<string, string>>((result, part) => {
    result[part.type] = part.value;
    return result;
  }, {});
}

function makeMenuItem(
  productId: string,
  name: string,
  stationId: "kitchen" | "bar" | "grill",
  isBarFavorite = false,
): RestaurantOrdersOverview["menuItems"][number] {
  return {
    id: `menu-${productId}`,
    productId,
    favoriteRegisterIds: isBarFavorite ? ["register-1"] : [],
    isBarFavorite,
    menuCategoryId: "category-1",
    stationId,
    prepTimeMinutes: null,
    sortOrder: 1,
    isAvailable: true,
    serviceChargeExempt: false,
    stockMode: "none",
    restaurantPrice: null,
    priceUsesProduct: true,
    restaurantTaxRateId: null,
    taxCode: null,
    taxRate: null,
    taxUsesProduct: true,
    taxOverrideStatus: "none",
    classification: "goods",
    menuName: name,
    menuDescription: null,
    stockAvailability: { status: "not_tracked", blocksOrder: false },
    barMeasure: null,
    recipeIngredients: [],
    promotions: [],
    currentPrice: 100,
    activePromotion: null,
    product: {
      id: productId,
      name,
      sku: name.toUpperCase(),
      categoryId: "category-1",
      categoryName: "Menu",
      sellingPrice: 100,
      taxCode: "A",
      taxRate: 0,
      unit: "each",
      isStockable: false,
      purchaseUnits: [],
    },
    category: { id: "category-1", name: "Menu" },
    station: null,
    modifierGroups: [],
    variants: [],
    comboGroups: [],
  };
}

function dateTimeInZone(timestamp: number, timeZone: string) {
  const values = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(timestamp)).map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}T${values.hour}:${values.minute}`;
}

describe("Restaurant orders session-required screen", () => {
  it("shows POS session and restaurant setup actions", () => {
    render(
      <MemoryRouter initialEntries={["/pos/restaurant/orders"]}>
        <RestaurantOrdersPage />
      </MemoryRouter>,
    );

    expect(screen.getByRole("button", { name: "restaurantOrders.openPosSession" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "restaurantOrders.openRestaurantSetup" })).toBeTruthy();
  });

  it("opens restaurant setup from the session-required screen", () => {
    render(
      <MemoryRouter initialEntries={["/pos/restaurant/orders"]}>
        <RestaurantOrdersPage />
        <CurrentPath />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: "restaurantOrders.openRestaurantSetup" }));

    expect(screen.getByText("/pos/admin/restaurant-setup")).toBeTruthy();
  });
});

describe("Restaurant floor unsent counts", () => {
  it("reconnects the POS socket and refreshes display status after joining", async () => {
    authenticatePosSession();
    const baseOverview = overviewWithEmptyOpenOrder();
    mockGetOverview
      .mockResolvedValueOnce({ ...baseOverview, displays: { kitchen: false, bar: false, grill: false } })
      .mockResolvedValue({ ...baseOverview, displays: { kitchen: true, bar: true, grill: true } });
    const listeners = new Map<string, (payload?: unknown) => void>();
    let connected = false;
    const socket = {
      get connected() {
        return connected;
      },
      on: vi.fn((event: string, listener: (payload?: unknown) => void) => {
        listeners.set(event, listener);
      }),
      off: vi.fn(),
      emit: vi.fn((event: string, _payload: unknown, acknowledge?: (result: { success: boolean }) => void) => {
        if (event === "restaurant:pos:join") acknowledge?.({ success: true });
      }),
      connect: vi.fn(() => {
        connected = true;
        listeners.get("connect")?.();
      }),
    };
    mockGetRealtimeSocket.mockReturnValue(socket);

    render(
      <MemoryRouter initialEntries={["/pos/restaurant/orders"]}>
        <RestaurantOrdersPage />
      </MemoryRouter>,
    );

    expect(await screen.findAllByText(/restaurantOrders\.online/)).toHaveLength(3);
    expect(socket.connect).toHaveBeenCalledTimes(1);
    expect(mockGetOverview).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("button", { name: "restaurantOrders.soundOn" })).toBeTruthy();
  });

  it("shows a stale empty order's table as available and lets staff reopen it", async () => {
    authenticatePosSession();
    mockGetOverview.mockResolvedValue(overviewWithEmptyOpenOrder());

    render(
      <MemoryRouter initialEntries={["/pos/restaurant/orders"]}>
        <RestaurantOrdersPage />
      </MemoryRouter>,
    );

    const table = await screen.findByRole("button", { name: /T2/ });
    expect(screen.getByText("restaurantOrders.free")).toBeTruthy();
    expect(table.hasAttribute("disabled")).toBe(false);
  });

  it("does not label a table with zero unsent items after its round is sent", async () => {
    authenticatePosSession();
    mockGetOverview.mockResolvedValue(overviewWithOrderItemStatus("sent"));

    render(
      <MemoryRouter initialEntries={["/pos/restaurant/orders"]}>
        <RestaurantOrdersPage />
      </MemoryRouter>,
    );

    await screen.findByText("T2");
    await waitFor(() => expect(screen.queryByText("restaurantOrders.unsentCount:0")).toBeNull());
  });

  it("filters the menu to favorites assigned to the active register", async () => {
    authenticatePosSession();
    const overview = overviewWithEmptyOpenOrder();
    overview.menuItems = [
      makeMenuItem("soup-product", "Soup", "kitchen"),
      makeMenuItem("gin-product", "Gin", "bar", true),
    ];
    mockGetOverview.mockResolvedValue(overview);
    mockOpenRestaurantOrder.mockResolvedValue({
      ...overview.orders[0],
      id: "counter-order",
      tableId: null,
      orderKind: "quick_sale",
      items: [],
      rounds: [],
    });

    render(
      <MemoryRouter initialEntries={["/pos/restaurant/orders"]}>
        <RestaurantOrdersPage />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole("button", { name: "restaurantOrders.counterOrder" }));
    expect(await screen.findByRole("button", { name: /Soup/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Gin/ })).toBeTruthy();

    const favoritesButton = screen.getByRole("button", { name: "restaurantOrders.barFavorites" });
    fireEvent.click(favoritesButton);

    expect(favoritesButton.getAttribute("aria-pressed")).toBe("true");
    expect(screen.queryByRole("button", { name: /Soup/ })).toBeNull();
    expect(screen.getByRole("button", { name: /Gin/ })).toBeTruthy();
  });

  it("shows assigned staff and the estimated total on off-premise order cards", async () => {
    authenticatePosSession();
    const overview = overviewWithOrderItemStatus("sent");
    const today = dateInKigali();
    const counterOrder: RestaurantOrdersOverview["orders"][number] = {
      ...overview.orders[0],
      id: "counter-order-1",
      orderKind: "quick_sale",
      tableId: null,
      waiterName: "Aline",
      customerName: null,
      openedAt: `${today.year}-${today.month}-${today.day}T00:30:00+02:00`,
    };
    overview.orders = [
      counterOrder,
      { ...counterOrder, id: "empty-counter-order", items: [], waiterName: null },
    ];
    mockGetOverview.mockResolvedValue(overview);

    render(
      <MemoryRouter initialEntries={["/pos/restaurant/orders"]}>
        <RestaurantOrdersPage />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole("button", { name: "restaurantOrders.offPremiseOrders" }));

    expect(await screen.findByText("restaurantOrders.offPremiseOrdersHeading")).toBeTruthy();
    expect(await screen.findByText(/Aline/)).toBeTruthy();
    expect(screen.getByText((content) => content.includes("3,000"))).toBeTruthy();
    expect(screen.getByText("restaurantOrders.noItemsYet")).toBeTruthy();
    expect(screen.queryByText("order-1")).toBeNull();
  });

  it("shows off-premise orders for today by default and lets the user filter to an earlier date", async () => {
    authenticatePosSession();
    const overview = overviewWithOrderItemStatus("sent");
    const today = dateInKigali();
    const yesterday = dateInKigali(-1);
    const todayOrder: RestaurantOrdersOverview["orders"][number] = {
      ...overview.orders[0],
      id: "today-order",
      orderKind: "takeaway",
      tableId: null,
      customerName: "Today customer",
      openedAt: `${today.year}-${today.month}-${today.day}T00:30:00+02:00`,
    };
    const yesterdayOrder: RestaurantOrdersOverview["orders"][number] = {
      ...todayOrder,
      id: "yesterday-order",
      customerName: "Yesterday customer",
      openedAt: `${yesterday.year}-${yesterday.month}-${yesterday.day}T10:00:00+02:00`,
    };
    overview.orders = [todayOrder, yesterdayOrder];
    mockGetOverview.mockResolvedValue(overview);

    render(
      <MemoryRouter initialEntries={["/pos/restaurant/orders"]}>
        <RestaurantOrdersPage />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole("button", { name: "restaurantOrders.offPremiseOrders" }));

    const dateInput = await screen.findByLabelText("restaurantOrders.offPremiseDate") as HTMLInputElement;
    expect(dateInput.value).toBe(`${today.year}-${today.month}-${today.day}`);
    expect(screen.getByRole("button", { name: /Today customer/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Yesterday customer/ })).toBeNull();

    fireEvent.change(dateInput, { target: { value: `${yesterday.year}-${yesterday.month}-${yesterday.day}` } });

    expect(screen.getByRole("button", { name: /Yesterday customer/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Today customer/ })).toBeNull();
  });

  it("shows one seat selector after all modifier groups", async () => {
    authenticatePosSession();
    const overview = overviewWithOrderItemStatus("sent");
    const chicken = makeMenuItem("chicken-product", "Grilled chicken", "grill");
    overview.categories = [{
      id: "category-1",
      name: "Meals",
      sortOrder: 1,
      isEnabled: true,
    }];
    chicken.modifierGroups = [
      {
        id: "assignment-side",
        modifierGroupId: "group-side",
        minSelections: 1,
        maxSelections: 1,
        sortOrder: 1,
        modifierGroup: {
          id: "group-side",
          name: "Choose a side",
          selectionMode: "single",
          isRequired: true,
          minSelections: 1,
          maxSelections: 1,
          sortOrder: 1,
          isActive: true,
          options: [{ id: "chips", name: "Chips", priceDelta: 0, sortOrder: 1, isActive: true }],
        },
      },
      {
        id: "assignment-extras",
        modifierGroupId: "group-extras",
        minSelections: 1,
        maxSelections: 2,
        sortOrder: 2,
        modifierGroup: {
          id: "group-extras",
          name: "Chicken extras",
          selectionMode: "multiple",
          isRequired: true,
          minSelections: 1,
          maxSelections: 2,
          sortOrder: 2,
          isActive: true,
          options: [
            { id: "mozzarella", name: "Extra mozzarella", priceDelta: 2000, sortOrder: 1, isActive: true },
            { id: "sauce", name: "Extra sauce", priceDelta: 500, sortOrder: 2, isActive: true },
          ],
        },
      },
    ];
    overview.menuItems = [chicken];
    mockGetOverview.mockResolvedValue(overview);
    mockGetOrder.mockResolvedValue(overview.orders[0]);

    render(
      <MemoryRouter initialEntries={["/pos/restaurant/orders"]}>
        <RestaurantOrdersPage />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole("button", { name: /T2/ }));
    fireEvent.click(await screen.findByRole("button", { name: /Grilled chicken/ }));

    expect(await screen.findByRole("button", { name: "Chips" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Extra mozzarella (+2000)" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Extra sauce (+500)" })).toBeTruthy();
    expect(screen.getAllByLabelText("restaurantOrders.seat")).toHaveLength(1);
  });

  it("repeats the last sent round into the draft without immediately sending it", async () => {
    authenticatePosSession();
    const overview = overviewWithOrderItemStatus("sent");
    overview.menuItems = [makeMenuItem("product-1", "Soup", "kitchen")];
    mockGetOverview.mockResolvedValue(overview);
    mockGetOrder.mockResolvedValue(overview.orders[0]);
    mockUpdateRestaurantUnsentItems.mockResolvedValue(overview.orders[0]);

    render(
      <MemoryRouter initialEntries={["/pos/restaurant/orders"]}>
        <RestaurantOrdersPage />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole("button", { name: /T2/ }));
    fireEvent.click(await screen.findByRole("button", { name: "restaurantOrders.sameAgain" }));

    await waitFor(() => expect(mockUpdateRestaurantUnsentItems).toHaveBeenCalled());
    const [, payload] = mockUpdateRestaurantUnsentItems.mock.calls[0];
    expect(payload.items).toEqual([expect.objectContaining({
      type: "menu",
      productId: "product-1",
      quantity: 1,
    })]);
  });

  it("requests a comp with a reason and shows it pending manager approval", async () => {
    const permissions = vi.fn((permission: string) => permission === "pos.till.sell");
    const binding = {
      companyId: "company-1",
      deviceId: "device-1",
      deviceToken: "device-token",
      register: { id: "register-1", code: "R1", name: "Register 1" },
    };
    const order = overviewWithOrderItemStatus("sent").orders[0];
    const pendingOrder = {
      ...order,
      version: 3,
      items: [{
        ...order.items[0],
        actionApproval: {
          action: "comp" as const,
          status: "pending" as const,
          reason: "Service recovery",
          requestedById: "user-1",
          requestedAt: "2026-01-01T10:10:00.000Z",
        },
      }],
    };
    authenticatePosSession();
    mockUsePosAuth.mockReturnValue({
      binding,
      sessionToken: "session-token",
      session: { status: "active", user: { id: "user-1" } },
      refreshSession: vi.fn(),
      can: permissions,
    });
    mockGetOverview.mockResolvedValue(overviewWithOrderItemStatus("sent"));
    mockGetOrder.mockResolvedValue(order);
    mockCompRestaurantSentItem.mockResolvedValue(pendingOrder);

    render(
      <MemoryRouter initialEntries={["/pos/restaurant/orders"]}>
        <RestaurantOrdersPage />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole("button", { name: /T2/ }));
    fireEvent.click(await screen.findByRole("button", { name: "restaurantOrders.requestComp" }));
    fireEvent.change(screen.getByRole("textbox", { name: "restaurantOrders.actionReason" }), {
      target: { value: "Service recovery" },
    });
    fireEvent.click(screen.getByRole("button", { name: "restaurantOrders.confirmAction" }));

    await waitFor(() => expect(mockCompRestaurantSentItem).toHaveBeenCalledWith(
      "order-1",
      "item-1",
      { reason: "Service recovery" },
      binding,
      "session-token",
      expect.any(String),
    ));
    expect(await screen.findByText("restaurantOrders.awaitingManagerApproval")).toBeTruthy();
  });

  it("shows the count when a table has saved unsent items", async () => {
    authenticatePosSession();
    mockGetOverview.mockResolvedValue(overviewWithOrderItemStatus("unsent"));

    render(
      <MemoryRouter initialEntries={["/pos/restaurant/orders"]}>
        <RestaurantOrdersPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText("restaurantOrders.unsentCount:1")).toBeTruthy();
  });

  it("submits a scheduled table reservation", async () => {
    authenticatePosSession();
    const overview = overviewWithEmptyOpenOrder();
    overview.areas[0].tables[0].state = "free";
    overview.orders = [];
    mockGetOverview.mockResolvedValue(overview);
    mockCreateRestaurantReservation.mockResolvedValue({});

    render(
      <MemoryRouter initialEntries={["/pos/restaurant/orders"]}>
        <RestaurantOrdersPage />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole("button", { name: "restaurantOrders.reserveTable" }));
    fireEvent.change(screen.getByLabelText("restaurantOrders.reservationGuestName"), { target: { value: "Aline" } });
    fireEvent.change(screen.getByLabelText("restaurantOrders.reservationPhone"), { target: { value: "+250700000000" } });
    fireEvent.change(screen.getByLabelText("restaurantOrders.reservationGuests"), { target: { value: "3" } });
    fireEvent.change(screen.getByLabelText("restaurantOrders.reservationStart"), {
      target: { value: dateTimeInZone(Date.now() + 2 * 60 * 60 * 1000, "Africa/Kigali") },
    });

    fireEvent.change(screen.getByLabelText("restaurantOrders.reservationEnd"), {
      target: { value: dateTimeInZone(Date.now() + 3 * 60 * 60 * 1000, "Africa/Kigali") },
    });
    fireEvent.click(screen.getByRole("button", { name: "restaurantOrders.createReservation" }));

    await waitFor(() => expect(mockCreateRestaurantReservation).toHaveBeenCalledWith(
      expect.objectContaining({
        tableId: "table-1",
        guestName: "Aline",
        guestPhone: "+250700000000",
        guestCount: 3,
      }),
      expect.any(Object),
      "session-token",
      expect.any(String),
    ));
  });

  it("offers a seat action when a reservation is due", async () => {
    authenticatePosSession();
    const overview = overviewWithEmptyOpenOrder();
    const order = overview.orders[0];
    overview.orders = [];
    overview.areas[0].tables[0].state = "reserved";
    overview.reservations = [{
      id: "reservation-1",
      tableId: "table-1",
      guestName: "Aline",
      guestPhone: "+250700000000",
      guestCount: 2,
      startsAt: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
      endsAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
      status: "reserved",
      seatedOrderId: null,
    }];
    mockGetOverview.mockResolvedValue(overview);
    mockOpenRestaurantOrder.mockResolvedValue({ ...order, status: "open" });

    render(
      <MemoryRouter initialEntries={["/pos/restaurant/orders"]}>
        <RestaurantOrdersPage />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole("button", { name: "restaurantOrders.seatReservation" }));
    await waitFor(() => expect(mockOpenRestaurantOrder).toHaveBeenCalledWith(
      expect.objectContaining({
        orderKind: "dining",
        tableId: "table-1",
        reservationId: "reservation-1",
      }),
      expect.any(Object),
      "session-token",
      expect.any(String),
    ));
  });

  it("marks a paid table's cleaning status as complete", async () => {
    authenticatePosSession();
    const overview = overviewWithEmptyOpenOrder();
    overview.areas[0].tables[0].state = "needs_cleaning";
    overview.orders = [];
    mockGetOverview.mockResolvedValue(overview);
    mockMarkRestaurantTableCleaned.mockResolvedValue({ id: "table-1", state: "free" });

    render(
      <MemoryRouter initialEntries={["/pos/restaurant/orders"]}>
        <RestaurantOrdersPage />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole("button", { name: "restaurantOrders.markCleaned" }));
    await waitFor(() => expect(mockMarkRestaurantTableCleaned).toHaveBeenCalledWith(
      "table-1",
      expect.any(Object),
      "session-token",
      expect.any(String),
    ));
  });

  it("starts a delivery order with captured customer details", async () => {
    authenticatePosSession();
    const overview = overviewWithEmptyOpenOrder();
    const emptyOrder = overview.orders[0];
    overview.orders = [];
    mockGetOverview.mockResolvedValue(overview);
    mockOpenRestaurantOrder.mockResolvedValue({
      ...emptyOrder,
      id: "delivery-order",
      tableId: null,
      orderKind: "delivery",
      customerName: "Aline",
      customerPhone: "+250700000000",
      deliveryAddress: "KG 12 Ave",
    });

    render(
      <MemoryRouter initialEntries={["/pos/restaurant/orders"]}>
        <RestaurantOrdersPage />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole("button", { name: "restaurantOrders.delivery" }));
    fireEvent.change(screen.getByLabelText("restaurantOrders.customerName"), { target: { value: "Aline" } });
    fireEvent.change(screen.getByLabelText("restaurantOrders.customerPhone"), { target: { value: "+250700000000" } });
    fireEvent.change(screen.getByLabelText("restaurantOrders.deliveryAddress"), { target: { value: "KG 12 Ave" } });
    fireEvent.click(screen.getByRole("button", { name: "restaurantOrders.startOrder" }));

    await waitFor(() => expect(mockOpenRestaurantOrder).toHaveBeenCalledWith(
      expect.objectContaining({
        orderKind: "delivery",
        customerName: "Aline",
        customerPhone: "+250700000000",
        deliveryAddress: "KG 12 Ave",
      }),
      expect.any(Object),
      "session-token",
      expect.any(String),
    ));
  });
});

describe("Restaurant menu stock availability", () => {
  it("disables a menu item with a blocking shortage and explains the status", async () => {
    authenticatePosSession();
    mockGetOverview.mockResolvedValue({
      categories: [],
      courses: [],
      menuItems: [{
        id: "menu-item-1",
        productId: "product-1",
        menuCategoryId: "category-1",
        stationId: "kitchen",
        sortOrder: 1,
        isAvailable: true,
        serviceChargeExempt: false,
        stockMode: "recipe",
        restaurantPrice: null,
        variants: [],
        comboGroups: [],
        menuName: "Soup",
        menuDescription: null,
        stockAvailability: { status: "shortage", blocksOrder: true },
        barMeasure: null,
        recipeIngredients: [],
        promotions: [],
        currentPrice: 3000,
        product: {
          id: "product-1",
          name: "Soup",
          sku: "SOUP",
          categoryId: "category-1",
          categoryName: "Food",
          sellingPrice: 3000,
          taxCode: "A",
          taxRate: 0,
          unit: "bowl",
          isStockable: true,
          purchaseUnits: [],
        },
        category: { id: "category-1", name: "Food" },
        station: null,
        modifierGroups: [],
      }],
      areas: [],
      orders: [],
      readyTickets: [],
      displays: { kitchen: true, bar: true, grill: true },
    });
    mockOpenRestaurantOrder.mockResolvedValue({
      id: "order-1",
      tableId: null,
      orderKind: "quick_sale",
      status: "open",
      version: 1,
      guestCount: 1,
      waiterId: "user-1",
      tabName: null,
      openedAt: "2026-01-01T10:00:00.000Z",
      updatedAt: "2026-01-01T10:00:00.000Z",
      items: [],
      rounds: [],
      trainingMode: false,
    });

    render(
      <MemoryRouter initialEntries={["/pos/restaurant/orders"]}>
        <RestaurantOrdersPage />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole("button", { name: "restaurantOrders.counterOrder" }));
    const soupButton = await screen.findByRole("button", { name: /Soup/ });
    expect(soupButton.getAttribute("disabled")).not.toBeNull();
    expect(screen.getByText("restaurantOrders.stockShortage")).toBeTruthy();
    expect(screen.getByText("restaurantOrders.stockAvailabilityHelp")).toBeTruthy();
  });
});

describe("Restaurant order round estimate", () => {
  it("shows promotion, tax, and service-charge-exempt totals before sending", async () => {
    authenticatePosSession();
    mockGetOverview.mockResolvedValue({
      categories: [],
      courses: [],
      menuItems: [{
        id: "menu-item-1",
        productId: "product-1",
        menuCategoryId: "category-1",
        stationId: "kitchen",
        sortOrder: 1,
        isAvailable: true,
        serviceChargeExempt: true,
        stockMode: "recipe",
        restaurantPrice: null,
        variants: [],
        comboGroups: [],
        menuName: null,
        menuDescription: "Slow-roasted Irish potatoes with fresh herbs.",
        stockAvailability: { status: "shortage", blocksOrder: false },
        barMeasure: null,
        recipeIngredients: [],
        promotions: [],
        currentPrice: 22500,
        activePromotion: {
          id: "promotion-1",
          name: "Test promotion",
          kind: "percent",
          value: 10,
          baseUnitPrice: 25000,
          unitPrice: 22500,
          discountAmount: 2500,
          appliedAt: "2026-01-01T10:00:00.000Z",
        },
        product: {
          id: "product-1",
          name: "Irish Potatoes 50kg",
          sku: "POTATO",
          categoryId: "category-1",
          categoryName: "Food",
          sellingPrice: 25000,
          taxCode: "A",
          taxRate: 0,
          unit: "box",
          isStockable: true,
          purchaseUnits: [],
        },
        category: { id: "category-1", name: "Food" },
        station: null,
        modifierGroups: [],
      }],
      areas: [],
      orders: [],
      readyTickets: [],
      displays: { kitchen: true, bar: true, grill: true },
    });
    mockOpenRestaurantOrder.mockResolvedValue({
      id: "order-1",
      tableId: null,
      orderKind: "quick_sale",
      status: "open",
      version: 1,
      guestCount: 1,
      waiterId: "user-1",
      tabName: null,
      openedAt: "2026-01-01T10:00:00.000Z",
      updatedAt: "2026-01-01T10:00:00.000Z",
      items: [],
      rounds: [],
      trainingMode: false,
    });
    mockUpdateRestaurantUnsentItems.mockResolvedValue({
      id: "order-1",
      tableId: null,
      orderKind: "quick_sale",
      status: "open",
      version: 2,
      guestCount: 1,
      waiterId: "user-1",
      tabName: null,
      openedAt: "2026-01-01T10:00:00.000Z",
      updatedAt: "2026-01-01T10:00:01.000Z",
      items: [{
        id: "saved-item-1",
        productId: "product-1",
        name: "Irish Potatoes 50kg",
        sku: "POTATO",
        quantity: 1,
        unitPrice: "25000",
        taxCode: "A",
        taxRate: "0",
        serviceChargeExempt: true,
        station: "kitchen",
        modifiers: [],
        note: "",
        status: "unsent",
        roundNumber: null,
      }],
      rounds: [],
      trainingMode: false,
    });

    render(
      <MemoryRouter initialEntries={["/pos/restaurant/orders"]}>
        <RestaurantOrdersPage />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole("button", { name: "restaurantOrders.counterOrder" }));
    const potatoesButton = await screen.findByRole("button", { name: /Irish Potatoes 50kg/ });
    expect(potatoesButton.getAttribute("disabled")).toBeNull();
    expect(screen.getByText("restaurantOrders.stockShortage")).toBeTruthy();
    expect(screen.getByText("restaurantOrders.stockAvailabilityHelp")).toBeTruthy();
    fireEvent.click(potatoesButton);
    expect(screen.getAllByText("Slow-roasted Irish potatoes with fresh herbs.").length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "restaurantOrders.addToOrder" }));

    await waitFor(() => expect(mockUpdateRestaurantUnsentItems).toHaveBeenCalledWith(
      "order-1",
      expect.objectContaining({
        expectedVersion: 1,
        items: [expect.objectContaining({ type: "menu", productId: "product-1", quantity: 1 })],
      }),
      expect.any(Object),
      "session-token",
      expect.any(String),
    ));
    expect(screen.getByText("restaurantOrders.roundEstimate")).toBeTruthy();
    expect(screen.getByText("restaurantOrders.roundDiscount")).toBeTruthy();
    expect(screen.getByText("restaurantOrders.roundServiceChargeBase")).toBeTruthy();
    expect(screen.getByText("restaurantOrders.roundTotal")).toBeTruthy();
    expect(screen.getAllByText(/22,500/).length).toBeGreaterThan(0);
    expect(screen.getByText("restaurantOrders.roundEstimateNote")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "restaurantOrders.removeItem" }));
    await waitFor(() => expect(mockUpdateRestaurantUnsentItems).toHaveBeenLastCalledWith(
      "order-1",
      expect.objectContaining({ expectedVersion: 2, items: [] }),
      expect.any(Object),
      "session-token",
      expect.any(String),
    ));
    expect(screen.queryByRole("button", { name: "restaurantOrders.removeItem" })).toBeNull();
  });
});
