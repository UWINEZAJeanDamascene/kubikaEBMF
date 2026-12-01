import { type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import {
  ArrowLeft,
  BellRing,
  CalendarPlus,
  ChefHat,
  Check,
  CircleCheck,
  Flame,
  LoaderCircle,
  Minus,
  Plus,
  RefreshCw,
  ReceiptText,
  Search,
  Send,
  Settings2,
  Star,
  Trash2,
  Utensils,
  Wine,
  Wifi,
  WifiOff,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { usePosAuth } from "@/app/pos-auth/PosAuthProvider";
import { buildPosAuthPath } from "@/app/pos-auth/posAuthNavigation";
import { getRestaurantRealtimeSocket } from "@/lib/realtimeSync";
import { playRestaurantAlert } from "./restaurantSound";
import RestaurantBillPanel from "./RestaurantBillPanel";
import {
  getRestaurantOrder,
  getRestaurantOrdersOverview,
  createRestaurantReservation,
  cancelRestaurantReservation,
  compRestaurantSentItem,
  markRestaurantTableCleaned,
  mergeRestaurantOrders,
  openRestaurantOrder,
  PosAuthError,
  POS_APP_VERSION,
  setRestaurantCourseHold,
  resolveRestaurantSentItemAction,
  sendRestaurantRound,
  transferRestaurantOrderToTable,
  updateRestaurantTicketStatus,
  updateRestaurantUnsentItems,
  voidRestaurantSentItem,
  type RestaurantMenuItem,
  type RestaurantOrderItem,
  type RestaurantOrderRecord,
  type RestaurantOrdersOverview,
  type RestaurantStockWarning,
  type RestaurantTicket,
} from "@/services/posAuthService";
import {
  listOfflinePosSales,
  queueOfflineRestaurantOperation,
  type OfflinePosSale,
} from "@/app/pages/sales-legacy/posOfflineQueueStore";
import {
  cancelRestaurantOfflineConflict,
  syncNextRestaurantOfflineOperation,
} from "./restaurantOfflineSync";
import {
  getRestaurantOfflineValue,
  saveRestaurantOfflineValue,
} from "./restaurantOfflineCache";

type OrderKind = RestaurantOrderRecord["orderKind"];
type SentItemActionDialog = { itemId: string; mode: "void" | "comp" | "approve" | "reject" };
type ComboSelection = { optionId: string; variantId?: string | null };
type DraftLine = (
  | {
    kind: "menu";
    menuItem: RestaurantMenuItem;
    modifierOptionIds: string[];
    variantId: string | null;
    comboSelections: ComboSelection[];
  }
  | { kind: "custom"; name: string; station: "kitchen" | "bar" | "grill" }
) & { key: string; quantity: number; note: string; courseId: string | null; seatNumber: number | null };
type StoredRestaurantDraft = {
  lines: DraftLine[];
  queuedDrafts: Array<[string, string]>;
  batchCount: number;
};

type DraftLineEstimate = {
  key: string;
  name: string;
  quantity: number;
  total: number | null;
};

type DraftEstimate = {
  lines: DraftLineEstimate[];
  subtotal: number;
  discount: number;
  tax: number;
  serviceChargeBase: number;
  total: number;
  hasUnpricedLines: boolean;
};

function requestKey() {
  return crypto.randomUUID();
}

function offlineObjectId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(12)))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function roundMoney(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function estimateDraftLines(lines: DraftLine[]): DraftEstimate {
  let subtotal = 0;
  let discount = 0;
  let tax = 0;
  let serviceChargeBase = 0;
  let hasUnpricedLines = false;

  const estimates = lines.map((line): DraftLineEstimate => {
    if (line.kind === "custom") {
      hasUnpricedLines = true;
      return { key: line.key, name: line.name, quantity: line.quantity, total: null };
    }

    const selectedVariant = line.variantId
      ? line.menuItem.variants.find((variant) => variant.id === line.variantId)
      : undefined;
    const basePrice = Number(selectedVariant?.price ?? line.menuItem.restaurantPrice ?? line.menuItem.product.sellingPrice);
    const activePromotion = line.menuItem.activePromotion;
    const currentPrice = selectedVariant && activePromotion
      ? activePromotion.kind === "fixed_price"
        ? Math.min(basePrice, Number(activePromotion.value))
        : roundMoney(basePrice * (1 - Number(activePromotion.value) / 100))
      : selectedVariant
        ? basePrice
        : Number(line.menuItem.currentPrice);
    const taxRate = Number(line.menuItem.product.taxRate);
    const modifierOptions = line.menuItem.modifierGroups.flatMap((group) => group.modifierGroup.options);
    const selectedModifiers = line.modifierOptionIds.map((id) => modifierOptions.find((option) => option.id === id));
    if (!Number.isFinite(basePrice) || !Number.isFinite(currentPrice) || !Number.isFinite(taxRate)
      || selectedModifiers.some((modifier) => !modifier)) {
      hasUnpricedLines = true;
      return {
        key: line.key,
        name: line.menuItem.menuName || line.menuItem.product.name,
        quantity: line.quantity,
        total: null,
      };
    }

    const modifierTotal = selectedModifiers.reduce((sum, modifier) => sum + Number(modifier?.priceDelta || 0), 0);
    const unitPrice = roundMoney(basePrice + modifierTotal);
    const lineSubtotal = roundMoney(unitPrice * line.quantity);
    const promotionDiscount = Math.max(0, basePrice - currentPrice);
    const discountPct = unitPrice > 0 ? promotionDiscount / unitPrice * 100 : 0;
    const lineDiscount = roundMoney(lineSubtotal * discountPct / 100);
    const lineNet = roundMoney(lineSubtotal - lineDiscount);
    const lineTax = roundMoney(lineNet * taxRate / 100);

    subtotal += lineSubtotal;
    discount += lineDiscount;
    tax += lineTax;
    if (!line.menuItem.serviceChargeExempt) serviceChargeBase += lineNet;

    return {
      key: line.key,
      name: line.menuItem.menuName || line.menuItem.product.name,
      quantity: line.quantity,
      total: roundMoney(lineNet + lineTax),
    };
  });

  const roundedSubtotal = roundMoney(subtotal);
  const roundedDiscount = roundMoney(discount);
  const roundedTax = roundMoney(tax);
  return {
    lines: estimates,
    subtotal: roundedSubtotal,
    discount: roundedDiscount,
    tax: roundedTax,
    serviceChargeBase: roundMoney(serviceChargeBase),
    total: roundMoney(roundedSubtotal - roundedDiscount + roundedTax),
    hasUnpricedLines,
  };
}

function estimateRestaurantOrderAmount(order: RestaurantOrderRecord): number | null {
  let total = 0;
  let pricedItemCount = 0;

  for (const item of order.items) {
    if (item.status === "voided") continue;
    pricedItemCount += 1;

    const basePrice = Number(item.unitPrice);
    const quantity = Number(item.quantity);
    const taxRate = Number(item.taxRate || 0);
    const modifierTotal = item.modifiers.reduce((sum, modifier) => sum + Number(modifier.priceAdjustment), 0);
    const promotionPrice = Number(item.promotionSnapshot?.unitPrice || basePrice);
    if (item.unitPrice == null || !Number.isFinite(basePrice) || basePrice < 0
      || !Number.isFinite(quantity) || quantity <= 0
      || !Number.isFinite(taxRate) || taxRate < 0 || taxRate > 100
      || !Number.isFinite(modifierTotal) || !Number.isFinite(promotionPrice)) {
      return null;
    }

    const unitPrice = roundMoney(basePrice + modifierTotal);
    const promotionDiscount = Math.max(0, basePrice - promotionPrice);
    const discountPct = item.comped
      ? 100
      : (unitPrice > 0 ? promotionDiscount / unitPrice * 100 : 0);
    const lineSubtotal = roundMoney(unitPrice * quantity);
    const lineDiscount = roundMoney(lineSubtotal * discountPct / 100);
    const lineNet = roundMoney(lineSubtotal - lineDiscount);
    total += roundMoney(lineNet + roundMoney(lineNet * taxRate / 100));
  }

  return pricedItemCount ? roundMoney(total) : null;
}

function unsentSignature(order: RestaurantOrderRecord) {
  return JSON.stringify(order.items
    .filter((item) => item.status === "unsent")
    .map((item) => ({
      id: item.id,
      productId: item.productId,
      isCustom: item.isCustom,
      name: item.name,
      station: item.station,
      quantity: item.quantity,
      modifiers: item.modifiers.map((modifier) => modifier.id),
      variantId: item.variantId || null,
      comboComponents: item.comboComponents || [],
      courseId: item.courseId || null,
      seatNumber: item.seatNumber || null,
      note: item.note,
    })));
}

function draftLinesFromOrder(order: RestaurantOrderRecord, menuItems: RestaurantMenuItem[]): DraftLine[] {
  const lines: DraftLine[] = [];
  for (const item of order.items.filter((candidate) => candidate.status === "unsent")) {
    if (item.isCustom) {
      lines.push({
        kind: "custom" as const,
        key: item.id,
        name: item.name,
        station: item.station === "bar" ? "bar" as const : item.station === "grill" ? "grill" as const : "kitchen" as const,
        quantity: item.quantity,
        note: item.note,
        courseId: item.courseId || null,
        seatNumber: item.seatNumber || null,
      });
      continue;
    }
    const menuItem = menuItems.find((candidate) => candidate.productId === item.productId);
    if (!menuItem) continue;
    lines.push({
      kind: "menu" as const,
      key: item.id,
      menuItem,
      quantity: item.quantity,
      modifierOptionIds: item.modifiers.map((modifier) => modifier.id),
      variantId: item.variantId || null,
      comboSelections: (item.comboComponents || [])
        .flatMap((component) => component.optionId
          ? [{ optionId: component.optionId, variantId: component.variantId || null }]
          : []),
      note: item.note,
      courseId: item.courseId || null,
      seatNumber: item.seatNumber || null,
    });
  }
  return lines;
}

function draftLineRequestItem(line: DraftLine) {
  return line.kind === "custom"
    ? {
      type: "custom" as const,
      name: line.name,
      station: line.station,
      quantity: line.quantity,
      courseId: line.courseId,
      seatNumber: line.seatNumber,
      note: line.note,
    }
    : {
      type: "menu" as const,
      productId: line.menuItem.productId,
      quantity: line.quantity,
      modifierOptionIds: line.modifierOptionIds,
      variantId: line.variantId,
      comboSelections: line.comboSelections,
      courseId: line.courseId,
      seatNumber: line.seatNumber,
      note: line.note,
    };
}

function getErrorMessage(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback;
}

function dateTimeLocalToIso(value: string, timeZone: string, invalidTimeMessage: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!match) throw new Error(invalidTimeMessage);
  const desired = match.slice(1).map(Number);
  const desiredUtc = Date.UTC(desired[0], desired[1] - 1, desired[2], desired[3], desired[4]);
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  let timestamp = desiredUtc;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const parts = formatter.formatToParts(new Date(timestamp));
    const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
    const representedUtc = Date.UTC(
      Number(values.year),
      Number(values.month) - 1,
      Number(values.day),
      Number(values.hour),
      Number(values.minute),
    );
    timestamp += desiredUtc - representedUtc;
  }
  const verifiedParts = formatter.formatToParts(new Date(timestamp));
  const verified = Object.fromEntries(verifiedParts.map((part) => [part.type, part.value]));
  if (Number(verified.year) !== desired[0]
    || Number(verified.month) !== desired[1]
    || Number(verified.day) !== desired[2]
    || Number(verified.hour) !== desired[3]
    || Number(verified.minute) !== desired[4]) {
    throw new Error(invalidTimeMessage);
  }
  return new Date(timestamp).toISOString();
}

function dateInTimeZone(value: Date | string, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(value));
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

export default function RestaurantOrdersPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { binding, sessionToken, session, refreshSession, can } = usePosAuth();
  const [overview, setOverview] = useState<RestaurantOrdersOverview | null>(null);
  const [activeOrder, setActiveOrder] = useState<RestaurantOrderRecord | null>(null);
  const [draftLines, setDraftLines] = useState<DraftLine[]>([]);
  const [selectedMenuItem, setSelectedMenuItem] = useState<RestaurantMenuItem | null>(null);
  const [modifierSelection, setModifierSelection] = useState<Record<string, string[]>>({});
  const [variantSelectionId, setVariantSelectionId] = useState("");
  const [comboSelection, setComboSelection] = useState<Record<string, ComboSelection[]>>({});
  const [selectedCourseId, setSelectedCourseId] = useState("");
  const [selectedSeatNumber, setSelectedSeatNumber] = useState(1);
  const [targetTableId, setTargetTableId] = useState("");
  const [targetOrderId, setTargetOrderId] = useState("");
  const [courseSavingId, setCourseSavingId] = useState("");
  const [tableOperationSaving, setTableOperationSaving] = useState(false);
  const [itemNote, setItemNote] = useState("");
  const [customItemOpen, setCustomItemOpen] = useState(false);
  const [customItemName, setCustomItemName] = useState("");
  const [customItemStation, setCustomItemStation] = useState<"kitchen" | "bar" | "grill">("kitchen");
  const [customItemNote, setCustomItemNote] = useState("");
  const [query, setQuery] = useState("");
  const [activeCategoryId, setActiveCategoryId] = useState<string | null>(null);
  const [barFavoritesOnly, setBarFavoritesOnly] = useState(false);
  const [view, setView] = useState<"floor" | "tabs" | "offPremise">("floor");
  const [offPremiseDate, setOffPremiseDate] = useState("");
  const [tabName, setTabName] = useState("");
  const [guestCount, setGuestCount] = useState(2);
  const [currentTime, setCurrentTime] = useState(Date.now());
  const [reservationTableId, setReservationTableId] = useState<string | null>(null);
  const [offPremiseKind, setOffPremiseKind] = useState<"takeaway" | "delivery" | null>(null);
  const [billMode, setBillMode] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [networkAvailable, setNetworkAvailable] = useState(() => (
    typeof navigator === "undefined" || navigator.onLine
  ));
  const [offlineCacheSavedAt, setOfflineCacheSavedAt] = useState<string | null>(null);
  const [offlineStorageError, setOfflineStorageError] = useState("");
  const [offlineQueueRevision, setOfflineQueueRevision] = useState(0);
  const [offlineReviewItems, setOfflineReviewItems] = useState<OfflinePosSale[]>([]);
  const [offlineCommandSyncError, setOfflineCommandSyncError] = useState("");
  const [offlineResolutionReason, setOfflineResolutionReason] = useState("");
  const [offlineCashReconciled, setOfflineCashReconciled] = useState(false);
  const [draftSaving, setDraftSaving] = useState(false);
  const [pickupTicketId, setPickupTicketId] = useState<string | null>(null);
  const [sendPending, setSendPending] = useState(false);
  const [stockApprovalRequired, setStockApprovalRequired] = useState(false);
  const [stockApprovalReason, setStockApprovalReason] = useState("");
  const [stockWarnings, setStockWarnings] = useState<RestaurantStockWarning[]>([]);
  const [classificationWarnings, setClassificationWarnings] = useState<Array<{ itemId: string; name: string }>>([]);
  const [error, setError] = useState("");
  const [offlineStationNotice, setOfflineStationNotice] = useState<Array<"kitchen" | "bar" | "grill">>([]);
  const [sentItemActionDialog, setSentItemActionDialog] = useState<SentItemActionDialog | null>(null);
  const [sentItemActionReason, setSentItemActionReason] = useState("");
  const [voidDecision, setVoidDecision] = useState<"waste" | "return">("waste");
  const [sentItemActionSaving, setSentItemActionSaving] = useState(false);
  const sendKey = useRef<{ orderId: string; key: string; version: number; courseId: string | null } | null>(null);
  const seenReadyTickets = useRef(new Set<string>());
  const activeOrderRef = useRef<RestaurantOrderRecord | null>(null);
  const draftSaveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const pendingDraftSavesRef = useRef(0);
  const offlineDraftOperationsRef = useRef(new Map<string, Map<string, string>>());
  const offlineDraftBatchCountRef = useRef(new Map<string, number>());
  const offlineQueuedSendOrdersRef = useRef(new Set<string>());
  const soundEnabledRef = useRef(soundEnabled);
  const offlineSyncInProgress = useRef(false);
  const roundEstimate = useMemo(() => estimateDraftLines(draftLines), [draftLines]);
  const money = useMemo(() => new Intl.NumberFormat(undefined, {
    style: "currency",
    currency: "RWF",
    maximumFractionDigits: 0,
  }), []);

  useEffect(() => {
    activeOrderRef.current = activeOrder;
  }, [activeOrder]);

  useEffect(() => {
    if (!overview) return;
    if (!overview.courses.some((course) => course.id === selectedCourseId)) {
      setSelectedCourseId(overview.courses[0]?.id || "");
    }
  }, [overview?.courses, selectedCourseId]);

  useEffect(() => {
    if (activeOrder?.orderKind === "dining" && selectedSeatNumber > activeOrder.guestCount) {
      setSelectedSeatNumber(Math.max(1, activeOrder.guestCount));
    }
  }, [activeOrder?.guestCount, activeOrder?.orderKind, selectedSeatNumber]);

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  useEffect(() => {
    const updateNetworkState = () => setNetworkAvailable(
      typeof navigator === "undefined" || navigator.onLine,
    );
    window.addEventListener("online", updateNetworkState);
    window.addEventListener("offline", updateNetworkState);
    return () => {
      window.removeEventListener("online", updateNetworkState);
      window.removeEventListener("offline", updateNetworkState);
    };
  }, []);

  const queueRestaurantCommand = useCallback(async (command: string, data: Record<string, unknown>) => {
    if (!binding || !session?.user?.id) {
      throw new Error("A signed-in Restaurant cashier and enrolled POS device are required to queue work.");
    }
    const operationId = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    const queued = await queueOfflineRestaurantOperation({
      id: operationId,
      operationId,
      key: operationId,
      companyId: binding.companyId,
      cashierId: session.user.id,
      deviceId: binding.deviceId || "",
      registerId: binding.register.id,
      createdAt,
      requestData: { command, data },
    }, { appVersion: POS_APP_VERSION });
    setOfflineQueueRevision((revision) => revision + 1);
    return queued;
  }, [binding, session?.user?.id]);

  useEffect(() => {
    if (!draftSaving) return;
    const preventLeavingDuringSave = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", preventLeavingDuringSave);
    return () => window.removeEventListener("beforeunload", preventLeavingDuringSave);
  }, [draftSaving]);

  useEffect(() => {
    if (!overview?.reservations?.length) return;
    const timer = window.setInterval(() => setCurrentTime(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, [overview?.reservations?.length]);

  useEffect(() => {
    if (!binding) return;
    let active = true;
    void listOfflinePosSales(binding.companyId)
      .then((sales) => {
        if (!active) return;
        setOfflineReviewItems(sales.filter((sale) => (
          sale.kind === "restaurant"
          && sale.deviceId === binding.deviceId
          && sale.registerId === binding.register.id
          && (sale.status === "review" || sale.status === "failed")
        )));
      })
      .catch((queueError: unknown) => {
        if (active) setOfflineCommandSyncError(getErrorMessage(
          queueError,
          "Restaurant offline review items could not be loaded from secure storage.",
        ));
      });
    return () => { active = false; };
  }, [binding, offlineQueueRevision]);

  const refreshOverview = useCallback(async () => {
    if (!binding || !sessionToken) return;
    const data = await getRestaurantOrdersOverview(binding, sessionToken);
    setOverview(data);
    try {
      await saveRestaurantOfflineValue(binding, "orders-overview", data);
      setOfflineCacheSavedAt(new Date().toISOString());
      setOfflineStorageError("");
    } catch (cacheError: unknown) {
      setOfflineStorageError(getErrorMessage(
        cacheError,
        "Restaurant data could not be saved securely for offline use.",
      ));
    }
    setOfflineStationNotice((current) => current.filter((station) => !data.displays[station]));
    setActiveOrder((current) => {
      if (!current) return current;
      const latest = data.orders.find((order) => order.id === current.id);
      if (!latest || latest.version <= current.version || unsentSignature(latest) !== unsentSignature(current)) return current;
      return latest;
    });
    for (const ticket of data.readyTickets) seenReadyTickets.current.add(ticket.id);
  }, [binding, sessionToken]);

  useEffect(() => {
    if (!networkAvailable || !binding || !sessionToken || session?.status !== "active"
      || offlineSyncInProgress.current) return;
    let active = true;
    let retryTimer: number | undefined;
    const syncNextCommand = async () => {
      try {
        offlineSyncInProgress.current = true;
        const result = await syncNextRestaurantOfflineOperation(binding, sessionToken);
        if (!active) return;
        if (result.outcome === "waiting") {
          retryTimer = window.setTimeout(
            () => setOfflineQueueRevision((revision) => revision + 1),
            5_000,
          );
        } else if (result.outcome === "synced" || result.outcome === "retry") {
          setOfflineQueueRevision((revision) => revision + 1);
          setOfflineCommandSyncError(result.message || "");
          if (result.outcome === "synced") {
            await refreshOverview();
            if (result.orderId && ["OPEN_ORDER", "ADD_ITEMS", "SEND_ROUND"].includes(result.command || "")) {
              const synchronizedOrder = await getRestaurantOrder(result.orderId, binding, sessionToken);
              const synchronizedDraft = draftLinesFromOrder(synchronizedOrder, overview?.menuItems || []);
              await saveRestaurantOfflineValue(binding, `order-${synchronizedOrder.id}`, synchronizedOrder);
              if (["ADD_ITEMS", "SEND_ROUND"].includes(result.command || "")) {
                offlineDraftOperationsRef.current.delete(result.orderId);
                offlineDraftBatchCountRef.current.delete(result.orderId);
              }
              await saveRestaurantOfflineValue(binding, `draft-${synchronizedOrder.id}`, {
                lines: synchronizedDraft,
                queuedDrafts: [],
                batchCount: 0,
              } satisfies StoredRestaurantDraft);
              if (activeOrderRef.current?.id === result.orderId) {
                activeOrderRef.current = synchronizedOrder;
                setActiveOrder(synchronizedOrder);
                setDraftLines(synchronizedDraft);
              }
              if (result.command === "SEND_ROUND") offlineQueuedSendOrdersRef.current.delete(result.orderId);
            }
          }
        } else if (result.outcome === "review") {
          void listOfflinePosSales(binding.companyId)
            .then((sales) => setOfflineReviewItems(sales.filter((sale) => (
              sale.kind === "restaurant"
              && sale.deviceId === binding.deviceId
              && sale.registerId === binding.register.id
              && (sale.status === "review" || sale.status === "failed")
            ))))
            .catch((queueError: unknown) => setOfflineCommandSyncError(getErrorMessage(
              queueError,
              "Restaurant offline review items could not be loaded from secure storage.",
            )));
          setOfflineCommandSyncError(result.message
            || "A Restaurant operation needs manager review; later device operations remain queued.");
        }
      } catch (syncError: unknown) {
        if (active) setOfflineCommandSyncError(getErrorMessage(
          syncError,
          "Restaurant offline work remains saved on this device and will retry when possible.",
        ));
      } finally {
        offlineSyncInProgress.current = false;
      }
    };
    void syncNextCommand();
    return () => {
      active = false;
      if (retryTimer !== undefined) window.clearTimeout(retryTimer);
    };
  }, [
    binding,
    networkAvailable,
    offlineQueueRevision,
    refreshOverview,
    session?.status,
    sessionToken,
  ]);

  useEffect(() => {
    let active = true;
    if (!binding || !sessionToken || session?.status !== "active") {
      setLoading(false);
      return () => { active = false; };
    }
    setLoading(true);
    void getRestaurantOrdersOverview(binding, sessionToken)
      .then(async (data) => {
        if (!active) return;
        setOverview(data);
        try {
          await saveRestaurantOfflineValue(binding, "orders-overview", data);
          if (active) {
            setOfflineCacheSavedAt(new Date().toISOString());
            setOfflineStorageError("");
          }
        } catch (cacheError: unknown) {
          if (active) {
            setOfflineStorageError(getErrorMessage(
              cacheError,
              "Restaurant data could not be saved securely for offline use.",
            ));
          }
        }
        for (const ticket of data.readyTickets) seenReadyTickets.current.add(ticket.id);
        const billOrderId = searchParams.get("billOrderId");
        if (searchParams.get("bill") === "1" && billOrderId) {
          try {
            const order = await getRestaurantOrder(billOrderId, binding, sessionToken);
            if (!active) return;
            setActiveOrder(order);
            setBillMode(true);
          } catch (loadError: unknown) {
            if (active) setError(getErrorMessage(loadError, t("restaurantOrders.openFailed")));
          }
        }
      })
      .catch(async (loadError: unknown) => {
        if (!active || navigator.onLine) {
          if (active) setError(getErrorMessage(loadError, t("restaurantOrders.loadFailed")));
          return;
        }
        try {
          const cached = await getRestaurantOfflineValue<RestaurantOrdersOverview>(binding, "orders-overview");
          if (!active) return;
          if (!cached) {
            setError(t("restaurantOrders.offlineDataUnavailable", {
              defaultValue: "You are offline and no saved Restaurant data is available on this device.",
            }));
            return;
          }
          setOverview(cached.value);
          setOfflineCacheSavedAt(cached.savedAt);
          setError("");
        } catch (cacheError: unknown) {
          if (active) setError(getErrorMessage(
            cacheError,
            "Saved Restaurant data could not be read securely.",
          ));
        }
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [binding, searchParams, sessionToken, session?.status, t]);

  useEffect(() => {
    if (!binding || !sessionToken || session?.status !== "active") return;
    const socket = getRestaurantRealtimeSocket();
    if (!socket) return;
    const refresh = () => { void refreshOverview().catch((loadError: unknown) => setError(getErrorMessage(loadError, t("restaurantOrders.refreshFailed")))); };
    const joinRestaurantPos = () => {
      socket.emit("restaurant:pos:join", {
        sessionToken,
        deviceToken: binding.deviceToken,
      }, (acknowledgement?: { success?: boolean; message?: string }) => {
        if (acknowledgement?.success) {
          refresh();
          return;
        }
        if (acknowledgement && !acknowledgement.success) {
          const message = acknowledgement.message || t("restaurantOrders.refreshFailed");
          void refreshSession()
            .then((me) => setError(me.session.status === "locked" ? "" : message))
            .catch((sessionError: unknown) => {
              const code = sessionError instanceof PosAuthError ? sessionError.code : undefined;
              if ([
                "POS_SESSION_INVALID",
                "POS_SESSION_EXPIRED",
                "POS_SESSION_REAUTH_REQUIRED",
                "POS_REFRESH_TOKEN_INVALID",
                "POS_SESSION_INACTIVE",
                "POS_DEVICE_INVALID",
                "POS_DEVICE_ENROLLMENT_REQUIRED",
                "POS_USER_INACTIVE",
              ].includes(code || "")) {
                navigate(buildPosAuthPath("/pos/restaurant/orders"), { replace: true });
                return;
              }
              setError(getErrorMessage(sessionError, message));
            });
        }
      });
    };
    const onReady = (event: { ticketId?: string }) => {
      if (!event.ticketId || seenReadyTickets.current.has(event.ticketId)) return;
      seenReadyTickets.current.add(event.ticketId);
      if (soundEnabledRef.current) playRestaurantAlert();
      refresh();
    };
    const onDisplayStatus = () => refresh();
    socket.on("connect", joinRestaurantPos);
    socket.on("restaurant:order-updated", refresh);
    socket.on("restaurant:ticket-updated", refresh);
    socket.on("restaurant:ticket-ready", onReady);
    socket.on("restaurant:display-status", onDisplayStatus);
    if (socket.connected) joinRestaurantPos();
    else socket.connect();
    return () => {
      socket.off("connect", joinRestaurantPos);
      socket.off("restaurant:order-updated", refresh);
      socket.off("restaurant:ticket-updated", refresh);
      socket.off("restaurant:ticket-ready", onReady);
      socket.off("restaurant:display-status", onDisplayStatus);
      socket.emit("restaurant:pos:leave");
    };
  }, [binding, navigate, refreshOverview, refreshSession, session?.status, sessionToken, t]);

  const openOrder = useCallback(async (
    orderKind: OrderKind,
    tableId?: string,
    tab?: string,
    details?: { reservationId?: string; customerName?: string; customerPhone?: string; deliveryAddress?: string },
  ) => {
    if (!binding || !sessionToken) return;
    setSaving(true);
    setError("");
    setOfflineStationNotice([]);
    try {
      if (!networkAvailable) {
        if (!overview) throw new Error("Saved Restaurant setup data is required before opening an offline order.");
        const orderId = offlineObjectId();
        const createdAt = new Date().toISOString();
        const orderData = {
          orderKind,
          ...(tableId ? { tableId } : {}),
          ...(tab ? { tabName: tab } : {}),
          guestCount: orderKind === "dining" ? guestCount : 1,
          ...details,
          offlineOrderId: orderId,
        };
        const order: RestaurantOrderRecord = {
          id: orderId,
          registerId: binding.register.id,
          tableId: tableId || null,
          orderKind,
          status: "open",
          version: 1,
          guestCount: orderData.guestCount,
          waiterId: session?.user?.id || null,
          tabName: tab || null,
          customerName: details?.customerName || null,
          customerPhone: details?.customerPhone || null,
          deliveryAddress: details?.deliveryAddress || null,
          openedAt: createdAt,
          updatedAt: createdAt,
          items: [],
          rounds: [],
          trainingMode: false,
        };
        await queueRestaurantCommand("OPEN_ORDER", orderData);
        try {
          await saveRestaurantOfflineValue(binding, `order-${order.id}`, { ...order, tickets: [] });
          setOfflineCacheSavedAt(createdAt);
          setOfflineStorageError("");
        } catch (cacheError: unknown) {
          setOfflineStorageError(getErrorMessage(
            cacheError,
            "The Restaurant order is queued, but its local display snapshot could not be secured.",
          ));
        }
        setActiveOrder(order);
        activeOrderRef.current = order;
        const localOverview: RestaurantOrdersOverview = {
          ...overview,
          orders: [...overview.orders.filter((candidate) => candidate.id !== order.id), order],
          areas: tableId ? overview.areas.map((area) => ({
            ...area,
            tables: area.tables.map((table) => table.id === tableId
              ? { ...table, state: "occupied", guestCount: order.guestCount }
              : table),
          })) : overview.areas,
        };
        setOverview(localOverview);
        try {
          await saveRestaurantOfflineValue(binding, "orders-overview", localOverview);
        } catch (cacheError: unknown) {
          setOfflineStorageError(getErrorMessage(
            cacheError,
            "The offline order is queued, but the updated Restaurant overview could not be cached.",
          ));
        }
        setBillMode(false);
        setSendPending(false);
        setDraftLines([]);
        setSelectedMenuItem(null);
        setVariantSelectionId("");
        setComboSelection({});
        setTabName("");
        setOffPremiseKind(null);
        return;
      }
      const order = await openRestaurantOrder({
        orderKind,
        ...(tableId ? { tableId } : {}),
        ...(tab ? { tabName: tab } : {}),
        guestCount: orderKind === "dining" ? guestCount : 1,
        ...details,
      }, binding, sessionToken, requestKey());
      setActiveOrder(order);
      activeOrderRef.current = order;
      try {
        await saveRestaurantOfflineValue(binding, `order-${order.id}`, order);
        setOfflineCacheSavedAt(new Date().toISOString());
        setOfflineStorageError("");
      } catch (cacheError: unknown) {
        setOfflineStorageError(getErrorMessage(
          cacheError,
          "The order could not be saved securely for offline use.",
        ));
      }
      setBillMode(false);
      setSendPending(false);
      setStockApprovalRequired(false);
      setStockApprovalReason("");
      setStockWarnings([]);
      setDraftLines([]);
      setSelectedMenuItem(null);
      setVariantSelectionId("");
      setComboSelection({});
      setTabName("");
      setOffPremiseKind(null);
      try {
        await refreshOverview();
      } catch (refreshError) {
        setError(getErrorMessage(refreshError, t("restaurantOrders.refreshFailed")));
      }
    } catch (openError) {
      setError(getErrorMessage(openError, t("restaurantOrders.openFailed")));
    } finally {
      setSaving(false);
    }
  }, [binding, guestCount, networkAvailable, overview, queueRestaurantCommand, refreshOverview, session?.user?.id, sessionToken, t]);

  const submitReservation = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!binding || !sessionToken || !reservationTableId || !overview) return;
    const formData = new FormData(event.currentTarget);
    setSaving(true);
    setError("");
    try {
      const reservationData = {
        tableId: reservationTableId,
        guestName: String(formData.get("guestName") || ""),
        guestPhone: String(formData.get("guestPhone") || ""),
        guestCount: Number(formData.get("guestCount")),
        startsAt: dateTimeLocalToIso(
          String(formData.get("startsAt") || ""),
          overview.companyTimeZone,
          t("restaurantOrders.invalidReservationTime"),
        ),
        endsAt: dateTimeLocalToIso(
          String(formData.get("endsAt") || ""),
          overview.companyTimeZone,
          t("restaurantOrders.invalidReservationTime"),
        ),
      };
      if (!networkAvailable) {
        const id = offlineObjectId();
        await queueRestaurantCommand("CREATE_RESERVATION", {
          ...reservationData,
          offlineReservationId: id,
        });
        const reservation = {
          ...reservationData,
          id,
          status: "reserved" as const,
          seatedOrderId: null,
          offlinePendingAction: "create" as const,
        };
        const updatedOverview = {
          ...overview,
          reservations: [...(overview.reservations || []), reservation],
        };
        setOverview(updatedOverview);
        try {
          await saveRestaurantOfflineValue(binding, "orders-overview", updatedOverview);
        } catch (cacheError: unknown) {
          setOfflineStorageError(getErrorMessage(
            cacheError,
            "The reservation was queued, but the updated floor could not be cached.",
          ));
        }
        setOfflineCommandSyncError("Reservation saved on this device; table availability will be confirmed when reconnected.");
      } else {
        await createRestaurantReservation(reservationData, binding, sessionToken, requestKey());
        await refreshOverview();
      }
      setReservationTableId(null);
    } catch (reservationError) {
      setError(getErrorMessage(reservationError, t("restaurantOrders.reservationFailed")));
    } finally {
      setSaving(false);
    }
  };

  const cancelReservation = async (reservationId: string) => {
    if (!binding || !sessionToken) return;
    setSaving(true);
    setError("");
    try {
      if (!networkAvailable) {
        await queueRestaurantCommand("CANCEL_RESERVATION", { reservationId });
        if (overview) {
          const updatedOverview = {
            ...overview,
            reservations: (overview.reservations || []).map((reservation) => (
              reservation.id === reservationId
                ? { ...reservation, offlinePendingAction: "cancel" as const }
                : reservation
            )),
          };
          setOverview(updatedOverview);
          try {
            await saveRestaurantOfflineValue(binding, "orders-overview", updatedOverview);
          } catch (cacheError: unknown) {
            setOfflineStorageError(getErrorMessage(
              cacheError,
              "The cancellation was queued, but the updated floor could not be cached.",
            ));
          }
        }
        setOfflineCommandSyncError("Cancellation saved on this device; the server will confirm it when reconnected.");
      } else {
        await cancelRestaurantReservation(reservationId, binding, sessionToken, requestKey());
        await refreshOverview();
      }
    } catch (reservationError) {
      setError(getErrorMessage(reservationError, t("restaurantOrders.reservationFailed")));
    } finally {
      setSaving(false);
    }
  };

  const markTableCleaned = async (tableId: string) => {
    if (!binding || !sessionToken) return;
    setSaving(true);
    setError("");
    try {
      await markRestaurantTableCleaned(tableId, binding, sessionToken, requestKey());
      await refreshOverview();
    } catch (cleanError) {
      setError(getErrorMessage(cleanError, t("restaurantOrders.cleaningFailed")));
    } finally {
      setSaving(false);
    }
  };

  const changeCourseHold = async (courseId: string, held: boolean) => {
    if (!activeOrder || !binding || !sessionToken) return;
    setCourseSavingId(courseId);
    setError("");
    try {
      const updated = await setRestaurantCourseHold(
        activeOrder.id,
        courseId,
        { expectedVersion: activeOrder.version, held },
        binding,
        sessionToken,
        requestKey(),
      );
      activeOrderRef.current = updated;
      setActiveOrder(updated);
      await refreshOverview();
    } catch (holdError) {
      setError(getErrorMessage(holdError, t("restaurantOrders.courseHoldFailed", { defaultValue: "Could not update the course hold." })));
    } finally {
      setCourseSavingId("");
    }
  };

  const transferTable = async () => {
    if (!activeOrder || !binding || !sessionToken || !targetTableId) return;
    const targetTable = overview?.areas.flatMap((area) => area.tables).find((table) => table.id === targetTableId);
    if (!targetTable) {
      setError(t("restaurantOrders.transferTargetUnavailable", { defaultValue: "Choose an available table." }));
      return;
    }
    setTableOperationSaving(true);
    setError("");
    try {
      const updated = await transferRestaurantOrderToTable(
        activeOrder.id,
        { expectedVersion: activeOrder.version, targetTableId },
        binding,
        sessionToken,
        requestKey(),
      );
      activeOrderRef.current = updated;
      setActiveOrder(updated);
      setTargetTableId("");
      await refreshOverview();
    } catch (transferError) {
      setError(getErrorMessage(transferError, t("restaurantOrders.transferFailed", { defaultValue: "Could not transfer this table." })));
    } finally {
      setTableOperationSaving(false);
    }
  };

  const mergeOrders = async () => {
    if (!activeOrder || !binding || !sessionToken || !targetOrderId) return;
    const targetOrder = overview?.orders.find((candidate) => candidate.id === targetOrderId);
    if (!targetOrder) {
      setError(t("restaurantOrders.mergeTargetUnavailable", { defaultValue: "Choose an available open order." }));
      return;
    }
    setTableOperationSaving(true);
    setError("");
    try {
      const updated = await mergeRestaurantOrders(
        activeOrder.id,
        {
          expectedVersion: activeOrder.version,
          targetOrderId,
          targetExpectedVersion: targetOrder.version,
        },
        binding,
        sessionToken,
        requestKey(),
      );
      setTargetOrderId("");
      await selectOrder(updated.id);
      await refreshOverview();
    } catch (mergeError) {
      setError(getErrorMessage(mergeError, t("restaurantOrders.mergeFailed", { defaultValue: "Could not merge these orders." })));
    } finally {
      setTableOperationSaving(false);
    }
  };

  const submitOffPremiseOrder = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!offPremiseKind) return;
    const formData = new FormData(event.currentTarget);
    void openOrder(offPremiseKind, undefined, undefined, {
      customerName: String(formData.get("customerName") || "").trim(),
      customerPhone: String(formData.get("customerPhone") || "").trim(),
      deliveryAddress: String(formData.get("deliveryAddress") || "").trim(),
    });
  };

  const selectOrder = useCallback(async (orderId: string) => {
    if (!binding || !sessionToken) return;
    setSaving(true);
    setError("");
    setOfflineStationNotice([]);
    try {
      let order: RestaurantOrderRecord & { tickets: RestaurantTicket[] };
      try {
        order = await getRestaurantOrder(orderId, binding, sessionToken);
        try {
          await saveRestaurantOfflineValue(binding, `order-${order.id}`, order);
          setOfflineCacheSavedAt(new Date().toISOString());
          setOfflineStorageError("");
        } catch (cacheError: unknown) {
          setOfflineStorageError(getErrorMessage(
            cacheError,
            "The order could not be saved securely for offline use.",
          ));
        }
      } catch (orderError: unknown) {
        if (typeof navigator === "undefined" || navigator.onLine) throw orderError;
        const cached = await getRestaurantOfflineValue<RestaurantOrderRecord & { tickets: RestaurantTicket[] }>(
          binding,
          `order-${orderId}`,
        );
        if (!cached) throw orderError;
        order = cached.value;
        setOfflineCacheSavedAt(cached.savedAt);
      }
      activeOrderRef.current = order;
      const pendingSend = sendKey.current?.orderId === order.id ? sendKey.current : null;
      if (pendingSend && !order.items.some((item) => item.status === "unsent")) {
        sendKey.current = null;
        setSendPending(false);
      } else {
        setSendPending(Boolean(pendingSend));
      }
      setActiveOrder(order);
      setBillMode(order.status !== "open");
      try {
        const cachedDraft = await getRestaurantOfflineValue<StoredRestaurantDraft>(binding, `draft-${order.id}`);
        const hasQueuedDrafts = Boolean(cachedDraft?.value.queuedDrafts.length);
        if (cachedDraft && (!networkAvailable || hasQueuedDrafts)) {
          setDraftLines(cachedDraft.value.lines);
          offlineDraftOperationsRef.current.set(order.id, new Map(cachedDraft.value.queuedDrafts));
          offlineDraftBatchCountRef.current.set(order.id, cachedDraft.value.batchCount);
        } else {
          setDraftLines(draftLinesFromOrder(order, overview?.menuItems || []));
          offlineDraftOperationsRef.current.delete(order.id);
          offlineDraftBatchCountRef.current.delete(order.id);
        }
      } catch (draftCacheError: unknown) {
        setOfflineStorageError(getErrorMessage(
          draftCacheError,
          "The saved Restaurant draft could not be loaded from secure storage.",
        ));
        setDraftLines(draftLinesFromOrder(order, overview?.menuItems || []));
      }
      setSelectedMenuItem(null);
      setVariantSelectionId("");
      setComboSelection({});
    } catch (selectError) {
      setError(getErrorMessage(selectError, t("restaurantOrders.openFailed")));
    } finally {
      setSaving(false);
    }
  }, [binding, networkAvailable, overview?.menuItems, sessionToken, t]);

  const firstReviewItem = [...offlineReviewItems]
    .sort((left, right) => Number(left.sequence || 0) - Number(right.sequence || 0))[0];
  const cancelReviewedActions = async () => {
    if (!binding || !sessionToken || !firstReviewItem || !offlineResolutionReason.trim()) return;
    setSaving(true);
    try {
      const cancelled = await cancelRestaurantOfflineConflict(
        binding,
        sessionToken,
        firstReviewItem,
        offlineResolutionReason.trim(),
        offlineCashReconciled,
      );
      setOfflineReviewItems((items) => items.filter((item) => !cancelled.includes(String(item.operationId || item.id))));
      setOfflineResolutionReason("");
      setOfflineCashReconciled(false);
      setOfflineQueueRevision((revision) => revision + 1);
      setError(`${cancelled.length} queued action${cancelled.length === 1 ? "" : "s"} cancelled. Unrelated queued work remains available to sync.`);
    } catch (resolutionError: unknown) {
      setError(getErrorMessage(resolutionError, "The Restaurant offline actions could not be cancelled."));
    } finally {
      setSaving(false);
    }
  };
  const offlineReviewPanel = offlineReviewItems.length ? (
    <section aria-label="Restaurant offline operations requiring review" className="rounded-xl border border-rose-300 bg-rose-50 p-3 text-sm text-rose-950 dark:border-rose-300/30 dark:bg-rose-300/10 dark:text-rose-100">
      <h2 className="font-bold">Manager review required</h2>
      <p className="mt-1">These operations were not accepted by the server. Later device operations are paused. Inspect the order and reconcile any cash before deciding what to cancel.</p>
      <ul className="mt-3 space-y-2">
        {offlineReviewItems.map((item) => {
          const commandData = item.requestData.data as Record<string, unknown> | undefined;
          const orderId = typeof commandData?.orderId === "string" ? commandData.orderId : "";
          const reservationId = typeof commandData?.offlineReservationId === "string"
            ? commandData.offlineReservationId
            : typeof commandData?.reservationId === "string"
              ? commandData.reservationId
              : "";
          return (
            <li key={item.operationId || item.id} className="flex flex-col gap-2 rounded-lg border border-rose-300/70 bg-background/70 p-3 sm:flex-row sm:items-center">
              <span className="min-w-0 flex-1">
                <strong>{String(item.requestData.command || "Restaurant command")}</strong>
                {orderId ? <span> · Order {orderId}</span> : null}
                {reservationId ? <span> · Reservation {reservationId}</span> : null}
                <span className="block text-xs">{item.lastError || "The operation requires manager review."}</span>
              </span>
              {orderId && (
                <button type="button" onClick={() => void selectOrder(orderId)} className="min-h-10 rounded-lg border border-rose-400 px-3 text-xs font-bold">
                  Inspect order
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {can("pos.admin.settings") && networkAvailable && binding && sessionToken && firstReviewItem ? (
        <div className="mt-3 space-y-2 border-t border-rose-300/70 pt-3">
          <label className="block text-xs font-semibold" htmlFor="restaurant-offline-resolution-reason">
            Manager reason (10-1000 characters)
          </label>
          <textarea
            id="restaurant-offline-resolution-reason"
            className="min-h-20 w-full rounded-lg border border-rose-300 bg-background p-2 text-sm text-foreground"
            value={offlineResolutionReason}
            onChange={(event) => setOfflineResolutionReason(event.target.value)}
            maxLength={1000}
          />
          <label className="flex items-start gap-2 text-xs">
            <input
              type="checkbox"
              checked={offlineCashReconciled}
              onChange={(event) => setOfflineCashReconciled(event.target.checked)}
            />
            <span>I reconciled any offline cash capture included in the selected actions against the till.</span>
          </label>
          <button
            type="button"
            disabled={saving || offlineResolutionReason.trim().length < 10 || !offlineCashReconciled}
            onClick={() => void cancelReviewedActions()}
            className="min-h-10 rounded-lg border border-rose-500 px-3 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-50"
          >
            Cancel failed action and its linked actions
          </button>
        </div>
      ) : null}
    </section>
  ) : null;

  const filteredMenuItems = useMemo(() => {
    const items = overview?.menuItems || [];
    const normalizedQuery = query.trim().toLocaleLowerCase();
    return items.filter((item) => {
      const matchesCategory = !activeCategoryId || item.menuCategoryId === activeCategoryId;
      const matchesFavorites = !barFavoritesOnly || (item.stationId === "bar" && item.isBarFavorite === true);
      const matchesText = !normalizedQuery
        || `${item.menuName || item.product.name} ${item.menuDescription || ""} ${item.product.sku}`.toLocaleLowerCase().includes(normalizedQuery);
      return matchesCategory && matchesFavorites && matchesText;
    });
  }, [activeCategoryId, barFavoritesOnly, overview?.menuItems, query]);

  const lastSentRound = useMemo(() => {
    if (!activeOrder) return [];
    const roundNumber = Math.max(0, ...activeOrder.rounds.map((round) => round.roundNumber));
    if (!roundNumber) return [];
    return activeOrder.items.filter((item) => item.status === "sent" && item.roundNumber === roundNumber);
  }, [activeOrder]);

  const repeatLastRound = () => {
    if (!activeOrder || !lastSentRound.length) return;
    const menuItems = overview?.menuItems || [];
    const repeated: DraftLine[] = [];
    for (const item of lastSentRound) {
      if (item.status !== "sent") continue;
      if (item.isCustom) {
        repeated.push({
          kind: "custom",
          key: requestKey(),
          name: item.name,
          station: item.station === "bar" ? "bar" : item.station === "grill" ? "grill" : "kitchen",
          quantity: item.quantity,
          note: item.note,
          courseId: item.courseId || null,
          seatNumber: activeOrder.orderKind === "dining" ? item.seatNumber || null : null,
        });
        continue;
      }
      if (!item.productId) {
        setError(t("restaurantOrders.sameAgainUnavailable", { item: item.name, defaultValue: "{{item}} is no longer available to reorder." }));
        return;
      }
      const menuItem = menuItems.find((candidate) => candidate.productId === item.productId && candidate.isAvailable);
      if (!menuItem || menuItem.stockAvailability?.blocksOrder) {
        setError(t("restaurantOrders.sameAgainUnavailable", { item: item.name, defaultValue: "{{item}} is no longer available to reorder." }));
        return;
      }
      if (item.variantId && !menuItem.variants.some((variant) => variant.id === item.variantId && variant.isAvailable)) {
        setError(t("restaurantOrders.sameAgainUnavailable", { item: item.name, defaultValue: "{{item}} is no longer available to reorder." }));
        return;
      }
      const optionIds = new Set(menuItem.modifierGroups.flatMap((group) => group.modifierGroup.options.map((option) => option.id)));
      if (item.modifiers.some((modifier) => !optionIds.has(modifier.id))) {
        setError(t("restaurantOrders.sameAgainUnavailable", { item: item.name, defaultValue: "{{item}} is no longer available to reorder." }));
        return;
      }
      const componentOptions = new Map(menuItem.comboGroups.flatMap((group) => group.options).map((option) => [option.id, option]));
      if ((item.comboComponents || []).some((component) => (
        !component.optionId || !componentOptions.has(component.optionId)
      ))) {
        setError(t("restaurantOrders.sameAgainUnavailable", { item: item.name, defaultValue: "{{item}} is no longer available to reorder." }));
        return;
      }
      repeated.push({
        kind: "menu",
        key: requestKey(),
        menuItem,
        quantity: item.quantity,
        modifierOptionIds: item.modifiers.map((modifier) => modifier.id),
        variantId: item.variantId || null,
        comboSelections: (item.comboComponents || []).flatMap((component) => (
          component.optionId
            ? [{ optionId: component.optionId, variantId: component.variantId || null }]
            : []
        )),
        note: item.note,
        courseId: item.courseId || null,
        seatNumber: activeOrder.orderKind === "dining" ? item.seatNumber || null : null,
      });
    }
    if (!repeated.length) {
      setError(t("restaurantOrders.sameAgainUnavailable", { item: "", defaultValue: "The last round has no available menu items to repeat." }));
      return;
    }
    const nextLines = [...draftLines, ...repeated];
    setDraftLines(nextLines);
    void persistDraftLines(nextLines);
    setError("");
  };

  const activeTableOrder = useCallback((tableId: string) => (
    overview?.orders.find((order) => order.tableId === tableId
      && (order.status !== "open" || order.items.length > 0 || order.rounds.length > 0))
  ), [overview?.orders]);

  const persistDraftLines = useCallback((lines: DraftLine[]) => {
    if (!binding || !sessionToken) return Promise.resolve(null);
    pendingDraftSavesRef.current += 1;
    setDraftSaving(true);
    const save = async () => {
      const order = activeOrderRef.current;
      if (!order) return null;
      if (!networkAvailable) {
        const queuedDrafts = offlineDraftOperationsRef.current.get(order.id) || new Map<string, string>();
        const linesByKey = new Map(lines.map((line) => [line.key, line]));
        if ([...queuedDrafts.keys()].some((key) => !linesByKey.has(key))) {
          throw new Error("Removing an item created offline requires reconnecting; no item was removed.");
        }
        for (const [key, serialized] of queuedDrafts) {
          const current = linesByKey.get(key);
          if (!current || JSON.stringify(draftLineRequestItem(current)) !== serialized) {
            throw new Error("Editing an already queued item offline requires manager review; the saved item was not changed.");
          }
        }
        const existingUnsent = order.items.filter((item) => item.status === "unsent");
        const additions = lines.filter((line) => {
          const existing = existingUnsent.find((item) => item.id === line.key);
          if (!existing) return !queuedDrafts.has(line.key);
          const unchanged = existing.quantity === line.quantity
            && existing.note === line.note
            && (existing.courseId || null) === line.courseId
            && (existing.seatNumber || null) === line.seatNumber
            && (line.kind === "custom"
              ? existing.isCustom === true && existing.name === line.name && existing.station === line.station
              : existing.isCustom !== true
                && existing.productId === line.menuItem.productId
                && (existing.variantId || null) === line.variantId
                && JSON.stringify(existing.modifiers.map((modifier) => modifier.id).sort())
                  === JSON.stringify([...line.modifierOptionIds].sort()));
          if (!unchanged) {
            throw new Error("Editing an existing item offline requires reconnecting; it was not overwritten.");
          }
          return false;
        });
        if (!additions.length) return order;
        const nextQueued = new Map(queuedDrafts);
        if (additions.length) {
          await queueRestaurantCommand("ADD_ITEMS", {
            orderId: order.id,
            items: additions.map(draftLineRequestItem),
          });
          additions.forEach((line) => nextQueued.set(line.key, JSON.stringify(draftLineRequestItem(line))));
          offlineDraftBatchCountRef.current.set(
            order.id,
            (offlineDraftBatchCountRef.current.get(order.id) || 0) + 1,
          );
        }
        offlineDraftOperationsRef.current.set(order.id, nextQueued);
        await saveRestaurantOfflineValue(binding, `draft-${order.id}`, {
          lines,
          queuedDrafts: [...nextQueued.entries()],
          batchCount: offlineDraftBatchCountRef.current.get(order.id) || 0,
        } satisfies StoredRestaurantDraft);
        return order;
      }
      return updateRestaurantUnsentItems(order.id, {
        expectedVersion: order.version,
        items: lines.map(draftLineRequestItem),
      }, binding, sessionToken, requestKey());
    };
    const task = draftSaveQueueRef.current
      .catch(() => undefined)
      .then(save)
      .then((saved) => {
        if (saved && activeOrderRef.current?.id === saved.id
          && activeOrderRef.current.version <= saved.version) {
          activeOrderRef.current = saved;
          setActiveOrder(saved);
        }
        return saved;
      })
      .catch((saveError: unknown) => {
        setError(getErrorMessage(saveError, t("restaurantOrders.saveFailed")));
        return null;
      })
      .finally(() => {
        pendingDraftSavesRef.current = Math.max(0, pendingDraftSavesRef.current - 1);
        if (pendingDraftSavesRef.current === 0) setDraftSaving(false);
      });
    draftSaveQueueRef.current = task.then(() => undefined, () => undefined);
    return task;
  }, [binding, networkAvailable, queueRestaurantCommand, sessionToken, t]);

  const addSelectedItem = () => {
    if (!selectedMenuItem) return;
    for (const assignment of selectedMenuItem.modifierGroups) {
      const count = modifierSelection[assignment.modifierGroupId]?.length || 0;
      if (count < assignment.minSelections || count > assignment.maxSelections) {
        setError(t("restaurantOrders.modifierRequired", { group: assignment.modifierGroup.name }));
        return;
      }
    }
    if (selectedMenuItem.variants.length && !selectedMenuItem.variants.some((variant) => variant.id === variantSelectionId)) {
      setError(t("restaurantOrders.variantRequired", { defaultValue: "Choose a size before adding this item." }));
      return;
    }
    for (const group of selectedMenuItem.comboGroups) {
      const selected = comboSelection[group.id] || [];
      if (selected.length < group.minSelections || selected.length > group.maxSelections
        || selected.some((entry) => {
          const option = group.options.find((candidate) => candidate.id === entry.optionId);
          return !option || (option.menuItem.variants.length > 0
            && !option.menuItem.variants.some((variant) => variant.id === entry.variantId));
        })) {
        setError(t("restaurantOrders.comboRequired", { group: group.name, defaultValue: `Complete the ${group.name} choices.` }));
        return;
      }
    }
    const nextLines: DraftLine[] = [...draftLines, {
      kind: "menu",
      key: requestKey(),
      menuItem: selectedMenuItem,
      quantity: 1,
      modifierOptionIds: Object.values(modifierSelection).flat(),
      variantId: variantSelectionId || null,
      comboSelections: Object.values(comboSelection).flat(),
      note: itemNote.trim(),
      courseId: selectedCourseId || overview?.courses[0]?.id || null,
      seatNumber: activeOrder?.orderKind === "dining" ? selectedSeatNumber : null,
    }];
    setDraftLines(nextLines);
    void persistDraftLines(nextLines);
    setSelectedMenuItem(null);
    setModifierSelection({});
    setItemNote("");
    setError("");
  };

  const addCustomItem = () => {
    const name = customItemName.trim();
    if (!name) {
      setError(t("restaurantOrders.customItemNameRequired"));
      return;
    }
    const nextLines: DraftLine[] = [...draftLines, {
      kind: "custom",
      key: requestKey(),
      name,
      station: customItemStation,
      quantity: 1,
      note: customItemNote.trim(),
      courseId: selectedCourseId || overview?.courses[0]?.id || null,
      seatNumber: activeOrder?.orderKind === "dining" ? selectedSeatNumber : null,
    }];
    setDraftLines(nextLines);
    void persistDraftLines(nextLines);
    setCustomItemName("");
    setCustomItemNote("");
    setCustomItemStation("kitchen");
    setCustomItemOpen(false);
    setError("");
  };

  const changeQuantity = (key: string, delta: number) => {
    const nextLines = draftLines
      .map((line) => line.key === key ? { ...line, quantity: line.quantity + delta } : line)
      .filter((line) => line.quantity > 0);
    setDraftLines(nextLines);
    void persistDraftLines(nextLines);
  };

  const removeDraftLine = (key: string) => {
    const nextLines = draftLines.filter((line) => line.key !== key);
    setDraftLines(nextLines);
    void persistDraftLines(nextLines);
  };

  const saveUnsent = async () => {
    if (!activeOrder || !binding || !sessionToken) return null;
    setSaving(true);
    setError("");
    try {
      const saved = await persistDraftLines(draftLines);
      if (!saved) return null;
      if (networkAvailable) {
        try {
          await refreshOverview();
        } catch (refreshError) {
          setError(getErrorMessage(refreshError, t("restaurantOrders.refreshFailed")));
        }
      }
      return saved;
    } catch (saveError) {
      setError(getErrorMessage(saveError, t("restaurantOrders.saveFailed")));
      return null;
    } finally {
      setSaving(false);
    }
  };

  const sendItems = async (courseId?: string) => {
    if (!activeOrder || !binding || !sessionToken || !draftLines.length) return;
    if (offlineQueuedSendOrdersRef.current.has(activeOrder.id)) {
      setError("A send for this order is already queued and will be validated after reconnect.");
      return;
    }
    const pending = sendKey.current?.orderId === activeOrder.id ? sendKey.current : null;
    const requestedCourseId = pending ? pending.courseId : courseId || null;
    const saved = pending ? activeOrder : await saveUnsent();
    if (!saved) return;
    const stableKey = pending?.key || requestKey();
    const expectedVersion = pending?.version ?? saved.version;
    sendKey.current = {
      orderId: saved.id,
      key: stableKey,
      version: expectedVersion,
      courseId: requestedCourseId,
    };
    setSendPending(true);
    setSaving(true);
    setError("");
    setOfflineStationNotice([]);
    try {
      if (!networkAvailable) {
        await queueRestaurantCommand("SEND_ROUND", {
          orderId: saved.id,
          body: {
            expectedVersion: saved.version + (offlineDraftBatchCountRef.current.get(saved.id) || 0),
            ...(requestedCourseId ? { courseId: requestedCourseId } : {}),
            ...(stockApprovalReason.trim() ? { stockApprovalReason: stockApprovalReason.trim() } : {}),
          },
        });
        offlineQueuedSendOrdersRef.current.add(saved.id);
        sendKey.current = null;
        setSendPending(false);
        setStockWarnings([]);
        setClassificationWarnings([]);
        setError(t("restaurantOrders.offlineRoundQueued", {
          defaultValue: "Kitchen/bar sends are queued on this device. Tickets, stock changes, and acceptance remain provisional until reconnect.",
        }));
        return;
      }
      const result = await sendRestaurantRound(saved.id, {
        expectedVersion,
        ...(requestedCourseId ? { courseId: requestedCourseId } : {}),
        ...(stockApprovalReason.trim() ? { stockApprovalReason: stockApprovalReason.trim() } : {}),
      }, binding, sessionToken, stableKey);
      sendKey.current = null;
      setSendPending(false);
      setStockApprovalRequired(false);
      setStockApprovalReason("");
      setStockWarnings(result.stockWarnings || []);
      setClassificationWarnings(result.classificationWarnings || []);
      setActiveOrder(result.order);
      activeOrderRef.current = result.order;
      setDraftLines(draftLinesFromOrder(result.order, overview?.menuItems || []));
      const offlineStations = result.tickets
        .filter((ticket) => !result.stationDelivery[ticket.station]?.online)
        .map((ticket) => ticket.station);
      setOfflineStationNotice([...new Set(offlineStations)]);
      try {
        await refreshOverview();
      } catch (refreshError) {
        setError(getErrorMessage(refreshError, t("restaurantOrders.refreshFailed")));
      }
    } catch (sendError) {
      if (sendError instanceof PosAuthError && sendError.code === "RESTAURANT_STOCK_MANAGER_APPROVAL_REQUIRED") {
        setStockApprovalRequired(true);
      }
      setError(getErrorMessage(sendError, t("restaurantOrders.sendFailed")));
    } finally {
      setSaving(false);
    }
  };

  const acknowledgePickup = async (ticketId: string) => {
    if (!binding || !sessionToken) return;
    setPickupTicketId(ticketId);
    setError("");
    try {
      await updateRestaurantTicketStatus(ticketId, "picked_up", binding, sessionToken, requestKey());
      try {
        await refreshOverview();
      } catch (refreshError) {
        setError(getErrorMessage(refreshError, t("restaurantOrders.refreshFailed")));
      }
    } catch (pickupError) {
      setError(getErrorMessage(pickupError, t("restaurantOrders.pickupFailed")));
    } finally {
      setPickupTicketId(null);
    }
  };

  const toggleSound = () => {
    setSoundEnabled((enabled) => {
      if (!enabled) playRestaurantAlert();
      return !enabled;
    });
  };

  const returnToFloor = async () => {
    if (sendPending || draftSaving) {
      setError(t("restaurantOrders.sendPendingWarning"));
      return;
    }
    if (draftLines.length && !window.confirm(t("restaurantOrders.leaveUnsentConfirm", { count: draftLines.length }))) return;
    const order = activeOrderRef.current;
    if (order?.status === "open" && order.tableId && order.items.length === 0
      && !draftLines.length && binding && sessionToken) {
      setSaving(true);
      setError("");
      try {
        const saved = await updateRestaurantUnsentItems(order.id, {
          expectedVersion: order.version,
          items: [],
        }, binding, sessionToken, requestKey());
        activeOrderRef.current = saved;
      } catch (releaseError) {
        setError(getErrorMessage(releaseError, t("restaurantOrders.saveFailed")));
        setSaving(false);
        return;
      }
      setSaving(false);
    }
    activeOrderRef.current = null;
    setActiveOrder(null);
    setBillMode(false);
    setSelectedMenuItem(null);
    setError("");
    setOfflineStationNotice([]);
  };

  const refreshActiveOrder = () => {
    if (!activeOrder) return;
    if (draftLines.length && !window.confirm(t("restaurantOrders.reloadDiscardConfirm"))) return;
    void selectOrder(activeOrder.id);
  };

  const openSentItemActionDialog = (itemId: string, mode: SentItemActionDialog["mode"]) => {
    setSentItemActionDialog({ itemId, mode });
    setSentItemActionReason("");
    setVoidDecision("waste");
  };

  const submitSentItemAction = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!activeOrder || !binding || !sessionToken || !sentItemActionDialog) return;
    const reason = sentItemActionReason.trim();
    if ((sentItemActionDialog.mode === "void" || sentItemActionDialog.mode === "comp" || sentItemActionDialog.mode === "reject")
      && reason.length < 1) {
      setError(t("restaurantOrders.actionReasonRequired", { defaultValue: "Enter a reason to continue." }));
      return;
    }
    if (sentItemActionDialog.mode === "reject" && reason.length < 5) {
      setError(t("restaurantOrders.rejectionReasonRequired", { defaultValue: "Enter at least five characters explaining the rejection." }));
      return;
    }
    setSentItemActionSaving(true);
    setError("");
    try {
      const updated = sentItemActionDialog.mode === "void"
        ? await voidRestaurantSentItem(
          activeOrder.id,
          sentItemActionDialog.itemId,
          { reason, decision: voidDecision },
          binding,
          sessionToken,
          requestKey(),
        )
        : sentItemActionDialog.mode === "comp"
          ? await compRestaurantSentItem(
            activeOrder.id,
            sentItemActionDialog.itemId,
            { reason },
            binding,
            sessionToken,
            requestKey(),
          )
          : await resolveRestaurantSentItemAction(
            activeOrder.id,
            sentItemActionDialog.itemId,
            {
              approved: sentItemActionDialog.mode === "approve",
              ...(reason ? { decisionReason: reason } : {}),
            },
            binding,
            sessionToken,
            requestKey(),
          );
      activeOrderRef.current = updated;
      setActiveOrder(updated);
      setSentItemActionDialog(null);
      setSentItemActionReason("");
      await refreshOverview();
    } catch (actionError) {
      setError(getErrorMessage(actionError, t("restaurantOrders.updateFailed")));
    } finally {
      setSentItemActionSaving(false);
    }
  };

  if (!binding || !sessionToken || session?.status !== "active") {
    return (
      <section
        className="relative isolate mx-auto grid min-h-full w-full place-items-center overflow-hidden bg-slate-950 bg-cover bg-center bg-no-repeat p-4 text-center sm:p-6"
        style={{
          backgroundImage: "linear-gradient(rgba(4, 17, 41, 0.28), rgba(4, 17, 41, 0.42)), url('/images/kubika-restaurant-session-background.png')",
        }}
      >
        <div className="relative z-10 w-full max-w-2xl rounded-3xl border border-white/60 bg-white/80 p-6 text-slate-950 shadow-2xl shadow-slate-950/25 backdrop-blur-xl dark:border-white/15 dark:bg-slate-950/70 dark:text-slate-50 sm:p-9">
          <Utensils className="mx-auto mb-4 h-10 w-10 text-amber-600 dark:text-amber-300" />
          <h1 className="text-xl font-bold">{t("restaurantOrders.sessionRequired")}</h1>
          <p className="mt-2 text-sm text-slate-700 dark:text-slate-300">{t("restaurantOrders.sessionHelp")}</p>
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <button type="button" onClick={() => navigate(buildPosAuthPath("/pos/restaurant/orders"))} className="inline-flex min-h-12 items-center justify-center rounded-xl bg-primary px-5 py-3 font-bold text-primary-foreground transition-colors hover:bg-primary/90">
              {t("restaurantOrders.openPosSession")}
            </button>
            <button type="button" onClick={() => navigate("/pos/admin/restaurant-setup")} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-border bg-background px-5 py-3 font-bold text-foreground transition-colors hover:bg-muted">
              <Settings2 className="h-4 w-4" aria-hidden="true" />
              {t("restaurantOrders.openRestaurantSetup")}
            </button>
          </div>
        </div>
      </section>
    );
  }

  if (loading) {
    return <div className="grid min-h-[50vh] place-items-center text-muted-foreground"><LoaderCircle className="h-7 w-7 animate-spin" aria-label={t("restaurantOrders.loading")} /></div>;
  }

  if (!overview) {
    return <div className="mx-auto max-w-3xl p-6"><p role="alert" className="rounded-xl border border-rose-300 bg-rose-50 p-4 text-rose-800 dark:border-rose-300/30 dark:bg-rose-300/10 dark:text-rose-100">{error || t("restaurantOrders.loadFailed")}</p><button className="mt-3 rounded-lg border border-border bg-card px-4 py-2 text-foreground" onClick={() => void refreshOverview()}>{t("restaurantOrders.retry")}</button></div>;
  }

  if (activeOrder && (billMode || activeOrder.status !== "open")) {
    const canIssueBill = activeOrder.status === "billed"
      || (activeOrder.status === "open"
        && !draftLines.length
        && !activeOrder.items.some((item) => item.status === "unsent")
        && !activeOrder.items.some((item) => item.actionApproval?.status === "pending")
        && activeOrder.items.some((item) => item.status === "sent"));
    return (
      <RestaurantBillPanel
        order={activeOrder}
        binding={binding}
        sessionToken={sessionToken}
        canIssueBill={canIssueBill}
        canReleasePaymentLocks={can("pos.payment.reconcile")}
        canReviewCustomItems={can("pos.payment.reconcile")}
        cashierId={session?.user?.id || ""}
        networkAvailable={networkAvailable}
        syncRevision={offlineQueueRevision}
        reviewItems={offlineReviewItems}
        onBack={returnToFloor}
        onOrderUpdated={(updatedOrder, keepBillOpen) => {
          setActiveOrder(updatedOrder);
          setDraftLines([]);
          setBillMode(keepBillOpen ?? updatedOrder.status !== "open");
          void refreshOverview().catch((refreshError: unknown) => {
            setError(getErrorMessage(refreshError, t("restaurantOrders.refreshFailed")));
          });
        }}
      />
    );
  }

  if (!activeOrder) {
    const openTabs = overview.orders.filter((order) => order.orderKind === "bar_tab");
    const today = dateInTimeZone(new Date(), overview.companyTimeZone);
    const selectedOffPremiseDate = offPremiseDate || today;
    const offPremiseOrders = overview.orders.filter((order) => (
      ["quick_sale", "takeaway", "delivery"].includes(order.orderKind)
      && dateInTimeZone(order.openedAt, overview.companyTimeZone) === selectedOffPremiseDate
    ));
    const reservations = overview.reservations || [];
    const reservationDateTime = new Intl.DateTimeFormat(undefined, {
      timeZone: overview.companyTimeZone,
      dateStyle: "short",
      timeStyle: "short",
    });
    const reservationTable = reservationTableId
      ? overview.areas.flatMap((area) => area.tables).find((table) => table.id === reservationTableId)
      : undefined;
    const readyCount = overview.readyTickets.length;
    return (
      <main className="restaurant-orders-home mx-auto flex w-full max-w-[1500px] flex-col gap-4 p-3 sm:gap-5 sm:p-5 lg:p-6">
        {!networkAvailable && (
          <p role="status" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-300/30 dark:bg-amber-300/10 dark:text-amber-100">
            {t("restaurantOrders.offlineCachedData", {
              savedAt: offlineCacheSavedAt ? new Date(offlineCacheSavedAt).toLocaleString() : t("restaurantOrders.unknown", { defaultValue: "unknown" }),
              defaultValue: "Offline. Showing saved Restaurant data from {{savedAt}}. New orders, item additions, and sends stay provisional on this device until they sync.",
            })}
          </p>
        )}
        {offlineCommandSyncError && (
          <p role="alert" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-300/30 dark:bg-amber-300/10 dark:text-amber-100">
            {offlineCommandSyncError}
          </p>
        )}
        {offlineReviewPanel}
        {offlineStorageError && (
          <p role="alert" className="rounded-xl border border-rose-300 bg-rose-50 p-3 text-sm text-rose-800 dark:border-rose-300/30 dark:bg-rose-300/10 dark:text-rose-100">
            {offlineStorageError}
          </p>
        )}
        <header className="restaurant-orders-header flex flex-col gap-4">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-300">{t("restaurantOrders.eyebrow")}</p>
            <h1 className="text-2xl font-bold sm:text-3xl">{t("restaurantOrders.title")}</h1>
            <p className="mt-1 text-sm text-muted-foreground">{t("restaurantOrders.subtitle")}</p>
          </div>
          <div className="restaurant-orders-controls w-full sm:w-auto">
            <button type="button" onClick={toggleSound} className={`inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border px-4 text-sm font-semibold sm:w-auto ${soundEnabled ? "border-emerald-300 bg-emerald-50 text-emerald-800" : "bg-card"}`}>
              <BellRing className="h-4 w-4" />{soundEnabled ? t("restaurantOrders.soundOn") : t("restaurantOrders.enableSound")}
            </button>
          </div>
          </div>
          <section aria-label={t("restaurantOrders.stationDisplay")} className="grid gap-3 rounded-2xl border border-border bg-card/80 p-3 shadow-sm sm:p-4 lg:grid-cols-2">
            <div className="grid grid-cols-1 gap-2 min-[480px]:grid-cols-3">
              <button type="button" onClick={() => navigate("/pos/restaurant/display/kitchen")} className="inline-flex min-h-11 min-w-0 items-center justify-center gap-2 rounded-xl border border-border bg-background px-3 py-2 text-sm font-semibold text-foreground transition-colors hover:bg-muted"><ChefHat className="h-4 w-4 shrink-0" /><span className="break-words">{t("restaurantOrders.kitchenDisplay")}</span></button>
              <button type="button" onClick={() => navigate("/pos/restaurant/display/bar")} className="inline-flex min-h-11 min-w-0 items-center justify-center gap-2 rounded-xl border border-border bg-background px-3 py-2 text-sm font-semibold text-foreground transition-colors hover:bg-muted"><Wine className="h-4 w-4 shrink-0" /><span className="break-words">{t("restaurantOrders.barDisplay")}</span></button>
              <button type="button" onClick={() => navigate("/pos/restaurant/display/grill")} className="inline-flex min-h-11 min-w-0 items-center justify-center gap-2 rounded-xl border border-border bg-background px-3 py-2 text-sm font-semibold text-foreground transition-colors hover:bg-muted"><Flame className="h-4 w-4 shrink-0" /><span className="break-words">{t("nav.restaurantGrillDisplay", { defaultValue: "Grill display" })}</span></button>
            </div>
            <div className="grid grid-cols-1 gap-2 min-[480px]:grid-cols-3" aria-label={t("restaurantOrders.displayStatusHelp")}>
              <span className="inline-flex min-h-11 min-w-0 items-center gap-2 rounded-xl border border-border bg-background px-3 py-2 text-xs font-medium">
                {overview.displays.kitchen ? <Wifi className="h-4 w-4 shrink-0 text-emerald-600" /> : <WifiOff className="h-4 w-4 shrink-0 text-amber-600" />}
                <span className="min-w-0 break-words">{t("restaurantOrders.kitchen")}: {overview.displays.kitchen ? t("restaurantOrders.online") : t("restaurantOrders.offline")}</span>
              </span>
              <span className="inline-flex min-h-11 min-w-0 items-center gap-2 rounded-xl border border-border bg-background px-3 py-2 text-xs font-medium">
                {overview.displays.bar ? <Wifi className="h-4 w-4 shrink-0 text-emerald-600" /> : <WifiOff className="h-4 w-4 shrink-0 text-amber-600" />}
                <span className="min-w-0 break-words">{t("restaurantOrders.bar")}: {overview.displays.bar ? t("restaurantOrders.online") : t("restaurantOrders.offline")}</span>
              </span>
              <span className="inline-flex min-h-11 min-w-0 items-center gap-2 rounded-xl border border-border bg-background px-3 py-2 text-xs font-medium">
                {overview.displays.grill ? <Wifi className="h-4 w-4 shrink-0 text-emerald-600" /> : <WifiOff className="h-4 w-4 shrink-0 text-amber-600" />}
                <span className="min-w-0 break-words">{t("restaurantOrders.grill", { defaultValue: "Grill" })}: {overview.displays.grill ? t("restaurantOrders.online") : t("restaurantOrders.offline")}</span>
              </span>
            </div>
            <p className="text-xs leading-5 text-muted-foreground lg:col-span-2">{t("restaurantOrders.displayStatusHelp")}</p>
          </section>
        </header>

        {error && <p role="alert" className="rounded-xl border border-rose-300 bg-rose-50 p-3 text-sm text-rose-800 dark:border-rose-300/30 dark:bg-rose-300/10 dark:text-rose-100">{error}</p>}
        {readyCount > 0 && (
          <section aria-live="polite" className="flex flex-col gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-3 text-amber-950 dark:border-amber-300/30 dark:bg-amber-300/10 dark:text-amber-100 sm:p-4">
            <span className="inline-flex items-center gap-2 font-semibold"><BellRing className="h-5 w-5" />{t("restaurantOrders.readyAlert", { count: readyCount })}</span>
            <div className="grid gap-2 sm:grid-cols-2 2xl:grid-cols-3">
              {overview.readyTickets.map((ticket) => (
                <div key={ticket.id} className="flex min-w-0 flex-col gap-2 rounded-xl border border-amber-300 bg-card p-2 text-sm font-semibold text-card-foreground sm:flex-row sm:items-center">
                  <button type="button" onClick={() => void selectOrder(ticket.orderId)} className="min-h-10 min-w-0 flex-1 rounded-md px-2 text-left leading-5 hover:bg-muted">{ticket.payloadJson.tableName || ticket.payloadJson.tabName || (ticket.payloadJson.orderKind === "delivery" ? `${t("restaurantOrders.delivery")} · ${ticket.payloadJson.customerName || ""}` : ticket.payloadJson.orderKind === "takeaway" ? `${t("restaurantOrders.takeaway")} · ${ticket.payloadJson.customerName || ""}` : t("restaurantOrders.counter"))} · {ticket.station === "bar" ? t("restaurantOrders.bar") : ticket.station === "grill" ? t("restaurantOrders.grill", { defaultValue: "Grill" }) : t("restaurantOrders.kitchen")}</button>
                  <button type="button" onClick={() => void acknowledgePickup(ticket.id)} disabled={pickupTicketId === ticket.id} className="min-h-10 shrink-0 rounded-lg bg-emerald-700 px-3 text-white disabled:opacity-50">{pickupTicketId === ticket.id ? t("restaurantOrders.working") : t("restaurantOrders.markPickedUp")}</button>
                </div>
              ))}
            </div>
          </section>
        )}

        <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-start">
          <nav className="restaurant-orders-nav grid grid-cols-1 gap-2 min-[480px]:grid-cols-3 lg:flex" aria-label={t("restaurantOrders.workspaces")}>
            <button type="button" onClick={() => setView("floor")} className={`min-h-12 min-w-0 rounded-xl px-3 py-2 text-center text-sm font-semibold lg:flex-1 ${view === "floor" ? "bg-primary text-primary-foreground" : "border border-border bg-card text-foreground hover:bg-muted"}`}>{t("restaurantOrders.floor")}</button>
            <button type="button" onClick={() => setView("tabs")} className={`min-h-12 min-w-0 rounded-xl px-3 py-2 text-center text-sm font-semibold lg:flex-1 ${view === "tabs" ? "bg-primary text-primary-foreground" : "border border-border bg-card text-foreground hover:bg-muted"}`}>{t("restaurantOrders.tabs", { count: openTabs.length })}</button>
            <button type="button" onClick={() => setView("offPremise")} className={`min-h-12 min-w-0 rounded-xl px-3 py-2 text-center text-sm font-semibold lg:flex-1 ${view === "offPremise" ? "bg-primary text-primary-foreground" : "border border-border bg-card text-foreground hover:bg-muted"}`}>{t("restaurantOrders.offPremiseOrders", { count: offPremiseOrders.length })}</button>
          </nav>
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap lg:justify-end">
            <button type="button" disabled={saving} onClick={() => setOffPremiseKind("takeaway")} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-border bg-card px-4 py-3 text-sm font-semibold text-foreground disabled:opacity-50"><Plus className="h-4 w-4 shrink-0" />{t("restaurantOrders.takeaway")}</button>
            <button type="button" disabled={saving} onClick={() => setOffPremiseKind("delivery")} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-border bg-card px-4 py-3 text-sm font-semibold text-foreground disabled:opacity-50"><Plus className="h-4 w-4 shrink-0" />{t("restaurantOrders.delivery")}</button>
            <button type="button" disabled={saving} onClick={() => void openOrder("quick_sale")} className="col-span-2 inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-amber-500 px-5 py-3 text-sm font-bold text-amber-950 disabled:opacity-50 sm:col-span-1"><Plus className="h-4 w-4 shrink-0" />{t("restaurantOrders.counterOrder")}</button>
          </div>
        </div>

        {view === "floor" ? (
          <div className="grid gap-5">
            <label className="flex w-fit items-center gap-3 rounded-xl border bg-card px-4 py-3 text-sm font-semibold">
              {t("restaurantOrders.guestsLabel")}
              <input type="number" min={1} max={100} value={guestCount} onChange={(event) => setGuestCount(Math.min(100, Math.max(1, Number(event.target.value) || 1)))} className="h-10 w-20 rounded-lg border bg-background px-2 text-center" />
            </label>
            {overview.areas.map((area) => (
              <section key={area.id} className="rounded-2xl border bg-card p-4 shadow-sm">
                <h2 className="mb-3 text-lg font-bold">{area.name}</h2>
                {area.tables.length ? (
                  <div className="restaurant-floor-grid grid grid-cols-1 gap-3 min-[380px]:grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-6">
                    {area.tables.map((table) => {
                      const order = activeTableOrder(table.id);
                      const reservation = reservations.find((candidate) => candidate.tableId === table.id && candidate.status === "reserved");
                      const reservationDue = reservation ? Date.parse(reservation.startsAt) <= currentTime : false;
                      const emptyOrder = overview.orders.some((candidate) => (
                        candidate.tableId === table.id
                        && candidate.status === "open"
                        && candidate.items.length === 0
                        && candidate.rounds.length === 0
                      ));
                      const unsentCount = order?.items.filter((item) => item.status === "unsent").length || 0;
                      const emptyOccupiedTable = emptyOrder && table.state === "occupied";
                      const occupied = Boolean(order) || (table.state !== "free" && !emptyOccupiedTable);
                      const canStartOrder = table.state === "free" && !reservation;
                      const canOpenOrder = Boolean(order) || (!reservation && (canStartOrder || emptyOccupiedTable));
                      const statusLabel = order
                        ? order.status === "billed" ? t("restaurantOrders.billIssued") : t("restaurantOrders.occupied")
                        : table.state === "needs_cleaning"
                          ? t("restaurantOrders.needsCleaning")
                          : reservation
                            ? t("restaurantOrders.reserved")
                            : !occupied
                              ? t("restaurantOrders.free")
                              : t("restaurantOrders.tableNeedsAttention");
                      const canSeatReservation = Boolean(!order && reservation && reservationDue
                        && (table.state === "reserved" || emptyOccupiedTable));
                      return (
                        <div key={table.id} className={`rounded-2xl border-2 p-3 ${occupied ? "border-amber-400 bg-amber-50 dark:bg-amber-950/30" : "border-emerald-300 bg-emerald-50 dark:bg-emerald-950/20"}`}>
                          <button
                            type="button"
                            disabled={saving || !canOpenOrder}
                            onClick={() => {
                              if (order) void selectOrder(order.id);
                              else if (!reservation) void openOrder("dining", table.id);
                            }}
                            className="min-h-24 w-full rounded-xl p-2 text-left transition hover:-translate-y-0.5 hover:shadow-md disabled:opacity-50"
                          >
                            <span className="flex items-start justify-between gap-2">
                              <span className="text-xl font-bold">{table.name}</span>
                              <span className={`rounded-full px-2 py-1 text-xs font-semibold ${occupied ? "bg-amber-200 text-amber-900 dark:bg-amber-400/20 dark:text-amber-100" : "bg-emerald-200 text-emerald-900 dark:bg-emerald-400/20 dark:text-emerald-100"}`}>{statusLabel}</span>
                            </span>
                            <span className="mt-3 block text-sm text-muted-foreground">{order ? t("restaurantOrders.guests", { count: order.guestCount }) : reservation ? t("restaurantOrders.guests", { count: reservation.guestCount }) : occupied ? t("restaurantOrders.tableNeedsAttention") : t("restaurantOrders.seats", { count: table.seats })}</span>
                            {reservation && <span className="mt-1 block truncate text-xs text-muted-foreground">{reservation.guestName} · {reservation.guestPhone}</span>}
                            {reservation && <span className="mt-1 block text-xs text-muted-foreground">{reservationDateTime.format(new Date(reservation.startsAt))} - {reservationDateTime.format(new Date(reservation.endsAt))}{reservation.offlinePendingAction === "cancel" ? " · Cancellation pending sync" : reservation.offlinePendingAction === "create" ? " · Pending sync" : ""}</span>}
                            {order && unsentCount > 0 && <span className="mt-1 block text-xs text-muted-foreground">{t("restaurantOrders.unsentCount", { count: unsentCount })}</span>}
                          </button>
                          {canSeatReservation && reservation && <button type="button" disabled={saving} onClick={() => void openOrder("dining", table.id, undefined, { reservationId: reservation.id })} className="mt-2 inline-flex min-h-9 w-full items-center justify-center gap-2 rounded-lg bg-primary px-3 text-sm font-semibold text-primary-foreground disabled:opacity-50"><Check className="h-4 w-4" />{t("restaurantOrders.seatReservation")}</button>}
                          {reservation && <button type="button" disabled={saving} onClick={() => void cancelReservation(reservation.id)} className="mt-2 inline-flex min-h-9 w-full items-center justify-center gap-2 rounded-lg border bg-card px-3 text-sm font-semibold disabled:opacity-50">{t("restaurantOrders.cancelReservation")}</button>}
                          {table.state === "needs_cleaning" && <button type="button" disabled={saving} onClick={() => void markTableCleaned(table.id)} className="mt-2 inline-flex min-h-9 w-full items-center justify-center gap-2 rounded-lg bg-emerald-700 px-3 text-sm font-semibold text-white disabled:opacity-50"><Check className="h-4 w-4" />{t("restaurantOrders.markCleaned")}</button>}
                          {!reservation && table.state !== "needs_cleaning" && table.state !== "reserved" && <button type="button" disabled={saving} onClick={() => setReservationTableId(table.id)} className="mt-2 inline-flex min-h-9 w-full items-center justify-center gap-2 rounded-lg border bg-card px-3 text-sm font-semibold disabled:opacity-50"><CalendarPlus className="h-4 w-4" />{t("restaurantOrders.reserveTable")}</button>}
                        </div>
                      );
                    })}
                  </div>
                ) : <p className="rounded-xl bg-muted p-4 text-sm text-muted-foreground">{t("restaurantOrders.noTables")}</p>}
              </section>
            ))}
            {!overview.areas.length && <div className="rounded-2xl border border-dashed p-8 text-center"><h2 className="font-semibold">{t("restaurantOrders.noFloorSetup")}</h2><p className="mt-1 text-sm text-muted-foreground">{t("restaurantOrders.askManagerSetup")}</p></div>}
          </div>
        ) : view === "tabs" ? (
          <section className="rounded-2xl border bg-card p-4 shadow-sm">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div><h2 className="text-lg font-bold">{t("restaurantOrders.openTabs")}</h2><p className="text-sm text-muted-foreground">{t("restaurantOrders.tabsHelp")}</p></div>
              <form className="flex w-full min-w-0 gap-2 sm:w-auto" onSubmit={(event) => { event.preventDefault(); const name = tabName.trim(); if (name) void openOrder("bar_tab", undefined, name); }}>
                <input value={tabName} onChange={(event) => setTabName(event.target.value)} maxLength={120} placeholder={t("restaurantOrders.tabName")} className="h-11 min-w-0 flex-1 rounded-xl border bg-background px-3 text-sm sm:w-48 sm:flex-none" />
                <button type="submit" disabled={!tabName.trim() || saving} className="inline-flex h-11 shrink-0 items-center gap-2 rounded-xl bg-amber-500 px-3 font-semibold text-amber-950 disabled:opacity-50 sm:px-4"><Plus className="h-4 w-4" />{t("restaurantOrders.openTab")}</button>
              </form>
            </div>
            {openTabs.length ? <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{openTabs.map((order) => {
              const unsentCount = order.items.filter((item) => item.status === "unsent").length;
              return <button key={order.id} type="button" onClick={() => void selectOrder(order.id)} className="rounded-xl border p-4 text-left hover:bg-muted"><span className="block font-semibold">{order.tabName}</span><span className="mt-1 block text-xs text-muted-foreground">{order.status === "billed" ? t("restaurantOrders.billIssued") : unsentCount > 0 ? `${t("restaurantOrders.unsentCount", { count: unsentCount })} · ${order.rounds.length} ${t("restaurantOrders.rounds")}` : `${order.rounds.length} ${t("restaurantOrders.rounds")}`}</span></button>;
            })}</div> : <p className="rounded-xl bg-muted p-4 text-sm text-muted-foreground">{t("restaurantOrders.noTabs")}</p>}
          </section>
        ) : (
          <section className="rounded-2xl border bg-card p-4 shadow-sm">
            <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold">{t("restaurantOrders.offPremiseOrdersHeading")}</h2>
                <p className="text-sm text-muted-foreground">{t("restaurantOrders.offPremiseHelp")}</p>
              </div>
              <label className="flex items-center gap-2 text-sm font-semibold">
                <span>{t("restaurantOrders.offPremiseDate")}</span>
                <input
                  type="date"
                  aria-label={t("restaurantOrders.offPremiseDate")}
                  value={selectedOffPremiseDate}
                  max={today}
                  onChange={(event) => setOffPremiseDate(event.target.value)}
                  className="h-10 rounded-lg border bg-background px-3 font-normal"
                />
              </label>
            </div>
            {offPremiseOrders.length ? (
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {offPremiseOrders.map((order) => {
                  const amount = estimateRestaurantOrderAmount(order);
                  return (
                    <button key={order.id} type="button" onClick={() => void selectOrder(order.id)} className="rounded-xl border p-4 text-left hover:bg-muted">
                      <span className="block font-semibold">{order.orderKind === "delivery" ? t("restaurantOrders.delivery") : order.orderKind === "takeaway" ? t("restaurantOrders.takeaway") : t("restaurantOrders.counterOrder")}{order.customerName ? ` · ${order.customerName}` : ""}</span>
                      <span className="mt-1 block text-sm text-muted-foreground">{t("restaurantOrders.servedBy")}: {order.waiterName || t("restaurantOrders.unassignedStaff")}</span>
                      {order.customerPhone && <span className="mt-1 block text-sm text-muted-foreground">{order.customerPhone}</span>}
                      {order.deliveryAddress && <span className="mt-1 block text-sm text-muted-foreground">{order.deliveryAddress}</span>}
                      <span className="mt-3 flex items-start justify-between gap-3 border-t pt-3 text-xs">
                        <span className="text-muted-foreground">{t("restaurantOrders.roundTotal")}</span>
                        <span className="text-right font-semibold">{amount === null
                          ? order.items.some((item) => item.status !== "voided")
                            ? t("restaurantOrders.amountPending")
                            : t("restaurantOrders.noItemsYet")
                          : money.format(amount)}</span>
                      </span>
                      <span className="mt-2 block text-xs text-muted-foreground">{order.status === "billed" ? t("restaurantOrders.billIssued") : t("restaurantOrders.open")}</span>
                    </button>
                  );
                })}
              </div>
            ) : <p className="rounded-xl bg-muted p-4 text-sm text-muted-foreground">{t("restaurantOrders.noOffPremiseOrdersForDate")}</p>}
          </section>
        )}
        {reservationTableId && (
          <div role="dialog" aria-modal="true" aria-labelledby="restaurant-reservation-title" className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <form onSubmit={submitReservation} className="w-full max-w-lg space-y-4 rounded-2xl bg-card p-6 shadow-xl">
              <h2 id="restaurant-reservation-title" className="text-xl font-bold">{t("restaurantOrders.createReservation")}</h2>
              <label className="block space-y-1 text-sm font-semibold">{t("restaurantOrders.reservationGuestName")}<input name="guestName" required maxLength={120} className="h-11 w-full rounded-lg border bg-background px-3 font-normal" /></label>
              <label className="block space-y-1 text-sm font-semibold">{t("restaurantOrders.reservationPhone")}<input name="guestPhone" required maxLength={32} type="tel" className="h-11 w-full rounded-lg border bg-background px-3 font-normal" /></label>
              <label className="block space-y-1 text-sm font-semibold">{t("restaurantOrders.reservationGuests")}<input name="guestCount" required type="number" min={1} max={reservationTable?.seats || 100} defaultValue={Math.min(guestCount, reservationTable?.seats || 100)} className="h-11 w-full rounded-lg border bg-background px-3 font-normal" /></label>
              <label className="block space-y-1 text-sm font-semibold">{t("restaurantOrders.reservationStart")}<input name="startsAt" required type="datetime-local" className="h-11 w-full rounded-lg border bg-background px-3 font-normal" /></label>
              <label className="block space-y-1 text-sm font-semibold">{t("restaurantOrders.reservationEnd")}<input name="endsAt" required type="datetime-local" className="h-11 w-full rounded-lg border bg-background px-3 font-normal" /></label>
              <p className="text-xs text-muted-foreground">{t("restaurantOrders.reservationTimeZone", { timeZone: overview.companyTimeZone })}</p>
              <div className="flex justify-end gap-2">
                <button type="button" disabled={saving} onClick={() => setReservationTableId(null)} className="h-10 rounded-lg border px-4 font-semibold disabled:opacity-50">{t("restaurantOrders.cancel")}</button>
                <button type="submit" disabled={saving} className="h-10 rounded-lg bg-primary px-4 font-semibold text-primary-foreground disabled:opacity-50">{saving ? t("restaurantOrders.working") : t("restaurantOrders.createReservation")}</button>
              </div>
            </form>
          </div>
        )}
        {offPremiseKind && (
          <div role="dialog" aria-modal="true" aria-labelledby="restaurant-off-premise-title" className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <form onSubmit={submitOffPremiseOrder} className="w-full max-w-lg space-y-4 rounded-2xl bg-card p-6 shadow-xl">
              <h2 id="restaurant-off-premise-title" className="text-xl font-bold">{offPremiseKind === "delivery" ? t("restaurantOrders.delivery") : t("restaurantOrders.takeaway")}</h2>
              <label className="block space-y-1 text-sm font-semibold">{t("restaurantOrders.customerName")}<input name="customerName" maxLength={120} className="h-11 w-full rounded-lg border bg-background px-3 font-normal" /></label>
              <label className="block space-y-1 text-sm font-semibold">{t("restaurantOrders.customerPhone")}<input name="customerPhone" type="tel" maxLength={32} required={offPremiseKind === "delivery"} className="h-11 w-full rounded-lg border bg-background px-3 font-normal" /></label>
              {offPremiseKind === "delivery" && <label className="block space-y-1 text-sm font-semibold">{t("restaurantOrders.deliveryAddress")}<textarea name="deliveryAddress" required maxLength={500} className="min-h-24 w-full rounded-lg border bg-background px-3 py-2 font-normal" /></label>}
              <div className="flex justify-end gap-2">
                <button type="button" disabled={saving} onClick={() => setOffPremiseKind(null)} className="h-10 rounded-lg border px-4 font-semibold disabled:opacity-50">{t("restaurantOrders.cancel")}</button>
                <button type="submit" disabled={saving} className="h-10 rounded-lg bg-primary px-4 font-semibold text-primary-foreground disabled:opacity-50">{saving ? t("restaurantOrders.working") : t("restaurantOrders.startOrder")}</button>
              </div>
            </form>
          </div>
        )}
        <button type="button" onClick={() => void refreshOverview()} className="inline-flex items-center gap-2 self-start rounded-lg border bg-card px-3 py-2 text-sm font-semibold"><RefreshCw className="h-4 w-4" />{t("restaurantOrders.refresh")}</button>
      </main>
    );
  }

  const sentItems = activeOrder.items.filter((item) => item.status !== "unsent");
  const selectedGroups = selectedMenuItem?.modifierGroups || [];
  const transferTables = overview.areas.flatMap((area) => area.tables)
    .filter((table) => table.state === "free" && !table.mergedIntoTableId && table.id !== activeOrder.tableId);
  const mergeCandidates = overview.orders.filter((order) => (
    order.id !== activeOrder.id
    && order.status === "open"
    && order.orderKind === "dining"
    && Boolean(order.tableId)
    && order.tableId !== activeOrder.tableId
    && order.registerId === activeOrder.registerId
  ));

  return (
    <main className="restaurant-order-workspace mx-auto grid min-h-0 w-full max-w-[1500px] gap-4 p-3 sm:p-5 lg:h-full lg:grid-rows-[minmax(0,1fr)] lg:grid-cols-[minmax(0,1.2fr)_minmax(300px,0.8fr)] lg:overflow-hidden">
      {!networkAvailable && (
        <p role="status" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-300/30 dark:bg-amber-300/10 dark:text-amber-100 lg:col-span-2">
          {t("restaurantOrders.offlineCachedData", {
            savedAt: offlineCacheSavedAt ? new Date(offlineCacheSavedAt).toLocaleString() : t("restaurantOrders.unknown", { defaultValue: "unknown" }),
            defaultValue: "Offline. Showing saved Restaurant data from {{savedAt}}. New orders, item additions, and sends stay provisional on this device until they sync.",
          })}
        </p>
      )}
      {offlineCommandSyncError && (
        <p role="alert" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-300/30 dark:bg-amber-300/10 dark:text-amber-100 lg:col-span-2">
          {offlineCommandSyncError}
        </p>
      )}
      {offlineReviewPanel}
      {offlineStorageError && (
        <p role="alert" className="rounded-xl border border-rose-300 bg-rose-50 p-3 text-sm text-rose-800 dark:border-rose-300/30 dark:bg-rose-300/10 dark:text-rose-100 lg:col-span-2">
          {offlineStorageError}
        </p>
      )}
      <section className="flex min-h-0 min-w-0 flex-col gap-4 lg:overflow-y-auto lg:overscroll-contain lg:pr-2">
        <header className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={() => void returnToFloor()} disabled={saving || draftSaving || sendPending} className="inline-flex h-11 items-center gap-2 rounded-xl border bg-card px-4 font-semibold disabled:opacity-50"><ArrowLeft className="h-4 w-4" />{t("restaurantOrders.back")}</button>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-300">{t("restaurantOrders.order")}</p>
            <h1 className="truncate text-xl font-bold">{activeOrder.tableId
              ? overview.areas.flatMap((area) => area.tables).find((table) => table.id === activeOrder.tableId)?.name
              : activeOrder.tabName
                || (activeOrder.orderKind === "delivery" ? t("restaurantOrders.delivery") : activeOrder.orderKind === "takeaway" ? t("restaurantOrders.takeaway") : t("restaurantOrders.counter"))}</h1>
            {(activeOrder.customerName || activeOrder.customerPhone || activeOrder.deliveryAddress) && (
              <p className="mt-1 truncate text-sm text-muted-foreground">
                {[activeOrder.customerName, activeOrder.customerPhone, activeOrder.deliveryAddress].filter(Boolean).join(" · ")}
              </p>
            )}
          </div>
          {activeOrder.orderKind === "dining" && <span className="rounded-xl border bg-card px-3 py-2 text-sm font-semibold">{t("restaurantOrders.guests", { count: activeOrder.guestCount })}</span>}
        </header>

        {error && <p role="alert" className="rounded-xl border border-rose-300 bg-rose-50 p-3 text-sm text-rose-800 dark:border-rose-300/30 dark:bg-rose-300/10 dark:text-rose-100">{error}</p>}
        {offlineStationNotice.length > 0 && (
          <p role="status" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-300/30 dark:bg-amber-300/10 dark:text-amber-100">
            {t("restaurantOrders.stationOffline", {
              stations: offlineStationNotice.map((station) => t(`restaurantOrders.${station}`)).join(", "),
            })}
          </p>
        )}
        {activeOrder.trainingMode && <p className="rounded-xl border border-sky-300 bg-sky-50 p-3 text-sm font-semibold text-sky-900 dark:border-sky-300/30 dark:bg-sky-300/10 dark:text-sky-100">{t("restaurantOrders.trainingMode")}</p>}

        {activeOrder.orderKind === "dining" && activeOrder.status === "open" && !activeOrder.trainingMode && (
          <section className="grid gap-3 rounded-2xl border bg-card p-4 shadow-sm md:grid-cols-2">
            <h2 className="font-bold md:col-span-2">{t("restaurantOrders.tableOperations", { defaultValue: "Table operations" })}</h2>
            <label className="block min-w-0 text-sm font-semibold">
                {t("restaurantOrders.transferToTable", { defaultValue: "Transfer to free table" })}
                <span className="mt-1 flex min-w-0 gap-2">
                  <select value={targetTableId} onChange={(event) => setTargetTableId(event.target.value)} className="h-11 min-w-0 flex-1 rounded-lg border bg-background px-3 font-normal">
                    <option value="">{t("restaurantOrders.chooseTable", { defaultValue: "Choose a table" })}</option>
                    {transferTables.map((table) => <option key={table.id} value={table.id}>{table.name}</option>)}
                  </select>
                  <button type="button" onClick={() => void transferTable()} disabled={!targetTableId || tableOperationSaving || saving || draftSaving || sendPending} className="min-h-11 shrink-0 whitespace-nowrap rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-50">
                    {t("restaurantOrders.transfer", { defaultValue: "Transfer" })}
                  </button>
                </span>
            </label>
            <label className="block min-w-0 text-sm font-semibold">
                {t("restaurantOrders.mergeWithTable", { defaultValue: "Merge into open table" })}
                <span className="mt-1 flex min-w-0 gap-2">
                  <select value={targetOrderId} onChange={(event) => setTargetOrderId(event.target.value)} className="h-11 min-w-0 flex-1 rounded-lg border bg-background px-3 font-normal">
                    <option value="">{t("restaurantOrders.chooseTable", { defaultValue: "Choose a table" })}</option>
                    {mergeCandidates.map((order) => {
                      const table = overview.areas.flatMap((area) => area.tables).find((candidate) => candidate.id === order.tableId);
                      return <option key={order.id} value={order.id}>{table?.name || order.tableId} · {order.guestCount}</option>;
                    })}
                  </select>
                  <button type="button" onClick={() => void mergeOrders()} disabled={!targetOrderId || tableOperationSaving || saving || draftSaving || sendPending} className="min-h-11 shrink-0 whitespace-nowrap rounded-lg border px-4 text-sm font-semibold disabled:opacity-50">
                    {t("restaurantOrders.merge", { defaultValue: "Merge" })}
                  </button>
                </span>
            </label>
          </section>
        )}

        <section className="rounded-2xl border bg-card p-4 shadow-sm">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div><h2 className="font-bold">{t("restaurantOrders.unsentItems", { count: draftLines.length })}</h2><p className="text-xs text-muted-foreground">{t("restaurantOrders.unsentHelp")}</p></div>
            <div className="flex flex-wrap gap-2">
              {activeOrder.status === "open" && lastSentRound.length > 0 && (
                <button
                  type="button"
                  onClick={repeatLastRound}
                  disabled={saving || draftSaving || sendPending}
                  className="inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-semibold disabled:opacity-50"
                >
                  <RefreshCw className="h-4 w-4" />
                  {t("restaurantOrders.sameAgain", { defaultValue: "Same again" })}
                </button>
              )}
              <button type="button" onClick={() => void saveUnsent()} disabled={saving || draftSaving || sendPending} className="rounded-lg border px-3 py-2 text-sm font-semibold disabled:opacity-50">{draftSaving ? t("restaurantOrders.draftSaving") : t("restaurantOrders.saveUnsent")}</button>
            </div>
          </div>
          {draftLines.length ? (
            <ul className="divide-y">
              {draftLines.map((line) => <li key={line.key} className="flex items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{line.kind === "custom" ? `${t("restaurantOrders.customItem")}: ${line.name}` : line.menuItem.menuName || line.menuItem.product.name}</span>
                  <span className="block text-xs text-muted-foreground">
                    {line.kind === "custom"
                      ? (line.station === "bar" ? t("restaurantOrders.bar") : line.station === "grill" ? t("restaurantOrders.grill", { defaultValue: "Grill" }) : t("restaurantOrders.kitchen"))
                      : line.menuItem.stationId === "bar" ? t("restaurantOrders.bar") : line.menuItem.stationId === "grill" ? t("restaurantOrders.grill", { defaultValue: "Grill" }) : line.menuItem.stationId === "kitchen" ? t("restaurantOrders.kitchen") : t("restaurantOrders.noPreparation")}
                    {line.kind === "menu" && line.variantId
                      ? ` · ${line.menuItem.variants.find((variant) => variant.id === line.variantId)?.name || ""}`
                      : ""}
                    {line.kind === "menu" && line.comboSelections.length
                      ? ` · ${line.comboSelections.map((selection) => line.menuItem.comboGroups
                        .flatMap((group) => group.options)
                        .find((option) => option.id === selection.optionId)?.menuItem.name || "")
                        .filter(Boolean).join(", ")}`
                      : ""}
                    {line.kind === "menu" && line.modifierOptionIds.length ? ` · ${line.modifierOptionIds.length} ${t("restaurantOrders.modifiers")}` : ""}
                    {line.courseId ? ` · ${overview.courses.find((course) => course.id === line.courseId)?.name || ""}` : ""}
                    {line.seatNumber ? ` · ${t("restaurantOrders.seatNumber", { seat: line.seatNumber, defaultValue: `Seat ${line.seatNumber}` })}` : ""}
                    {line.note ? ` · ${line.note}` : ""}
                  </span>
                </div>
                <button type="button" disabled={sendPending} aria-label={t("restaurantOrders.removeItem")} onClick={() => removeDraftLine(line.key)} className="grid h-10 w-10 place-items-center rounded-lg border text-destructive disabled:opacity-50"><Trash2 className="h-4 w-4" /></button>
                <button type="button" disabled={sendPending} aria-label={t("restaurantOrders.removeOne")} onClick={() => changeQuantity(line.key, -1)} className="grid h-10 w-10 place-items-center rounded-lg border disabled:opacity-50"><Minus className="h-4 w-4" /></button>
                <span className="w-7 text-center font-bold">{line.quantity}</span>
                <button type="button" disabled={sendPending} aria-label={t("restaurantOrders.addOne")} onClick={() => changeQuantity(line.key, 1)} className="grid h-10 w-10 place-items-center rounded-lg border disabled:opacity-50"><Plus className="h-4 w-4" /></button>
              </li>)}
            </ul>
          ) : <p className="rounded-xl bg-muted p-4 text-sm text-muted-foreground">{t("restaurantOrders.noUnsent")}</p>}
        </section>

        <section className="rounded-2xl border bg-card p-4 shadow-sm">
          <div className="mb-3 flex flex-wrap items-center gap-3">
            <h2 className="font-bold">{t("restaurantOrders.menu")}</h2>
            <button type="button" disabled={sendPending} onClick={() => setCustomItemOpen((open) => !open)} className="inline-flex h-10 items-center gap-2 rounded-xl border px-3 text-sm font-semibold disabled:opacity-50">
              <Plus className="h-4 w-4" />{t("restaurantOrders.customItem")}
            </button>
            <label className="ml-auto flex h-10 min-w-48 items-center gap-2 rounded-xl border px-3"><Search className="h-4 w-4 text-muted-foreground" /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t("restaurantOrders.searchMenu")} className="min-w-0 flex-1 bg-transparent text-sm outline-none" /></label>
          </div>
          {customItemOpen && (
            <div className="mb-4 grid gap-3 rounded-xl border border-amber-300/70 bg-amber-50/60 p-4 dark:bg-amber-950/15 sm:grid-cols-2">
              <label className="text-sm font-semibold sm:col-span-2">
                {t("restaurantOrders.customItemName")}
                <input value={customItemName} onChange={(event) => setCustomItemName(event.target.value)} maxLength={120} placeholder={t("restaurantOrders.customItemNameHint")} className="mt-1 h-11 w-full rounded-lg border border-input bg-background px-3 font-normal" />
              </label>
              <label className="text-sm font-semibold">
                {t("restaurantOrders.customItemStation")}
                <select value={customItemStation} onChange={(event) => setCustomItemStation(event.target.value === "bar" ? "bar" : event.target.value === "grill" ? "grill" : "kitchen")} className="mt-1 h-11 w-full rounded-lg border border-input bg-background px-3 font-normal">
                  <option value="kitchen">{t("restaurantOrders.kitchen")}</option>
                  <option value="bar">{t("restaurantOrders.bar")}</option>
                  <option value="grill">{t("restaurantOrders.grill", { defaultValue: "Grill" })}</option>
                </select>
              </label>
              {overview.courses.length > 0 && (
                <label className="text-sm font-semibold">
                  {t("restaurantOrders.course", { defaultValue: "Course" })}
                  <select value={selectedCourseId || overview.courses[0].id} onChange={(event) => setSelectedCourseId(event.target.value)} className="mt-1 h-11 w-full rounded-lg border border-input bg-background px-3 font-normal">
                    {overview.courses.map((course) => <option key={course.id} value={course.id}>{course.name}</option>)}
                  </select>
                </label>
              )}
              {activeOrder.orderKind === "dining" && (
                <label className="text-sm font-semibold">
                  {t("restaurantOrders.seat", { defaultValue: "Seat" })}
                  <select value={selectedSeatNumber} onChange={(event) => setSelectedSeatNumber(Number(event.target.value))} className="mt-1 h-11 w-full rounded-lg border border-input bg-background px-3 font-normal">
                    {Array.from({ length: activeOrder.guestCount }, (_, index) => index + 1).map((seat) => <option key={seat} value={seat}>{t("restaurantOrders.seatNumber", { seat, defaultValue: `Seat ${seat}` })}</option>)}
                  </select>
                </label>
              )}
              <label className="text-sm font-semibold">
                {t("restaurantOrders.itemNote")}
                <input value={customItemNote} onChange={(event) => setCustomItemNote(event.target.value)} maxLength={240} placeholder={t("restaurantOrders.itemNoteHint")} className="mt-1 h-11 w-full rounded-lg border border-input bg-background px-3 font-normal" />
              </label>
              <div className="flex flex-wrap gap-2 sm:col-span-2">
                <button type="button" onClick={() => setCustomItemOpen(false)} className="h-10 rounded-lg border px-4 text-sm font-semibold">{t("restaurantOrders.cancel")}</button>
                <button type="button" disabled={sendPending || !customItemName.trim()} onClick={addCustomItem} className="inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-50">
                  <Plus className="h-4 w-4" />{t("restaurantOrders.addCustomItem")}
                </button>
              </div>
            </div>
          )}
          <div className="mb-3 flex gap-2 overflow-x-auto pb-1">
            {overview.menuItems.some((item) => item.stationId === "bar") && (
              <button
                type="button"
                aria-pressed={barFavoritesOnly}
                onClick={() => setBarFavoritesOnly((current) => !current)}
                disabled={sendPending}
                className={`inline-flex shrink-0 items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold disabled:opacity-50 ${barFavoritesOnly ? "bg-primary text-primary-foreground" : "border border-border bg-card text-foreground hover:bg-muted"}`}
              >
                <Star className="h-4 w-4" fill={barFavoritesOnly ? "currentColor" : "none"} />
                {t("restaurantOrders.barFavorites", { defaultValue: "Bar favorites" })}
              </button>
            )}
            <button type="button" onClick={() => setActiveCategoryId(null)} className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold ${!activeCategoryId ? "bg-primary text-primary-foreground" : "border border-border bg-card text-foreground hover:bg-muted"}`}>{t("restaurantOrders.allItems")}</button>
            {overview.categories.map((category) => <button key={category.id} type="button" onClick={() => setActiveCategoryId(category.id)} className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold ${activeCategoryId === category.id ? "bg-primary text-primary-foreground" : "border border-border bg-card text-foreground hover:bg-muted"}`}>{category.name}</button>)}
          </div>
          <div className="restaurant-menu-grid grid grid-cols-1 gap-2 min-[400px]:grid-cols-2 sm:grid-cols-3 xl:grid-cols-4">
            {filteredMenuItems.map((item) => (
              <button key={item.id} type="button" disabled={sendPending || item.stockAvailability?.blocksOrder === true} onClick={() => { setSelectedMenuItem(item); setModifierSelection({}); setVariantSelectionId(item.variants[0]?.id || ""); setComboSelection({}); setItemNote(""); }} className={`min-h-20 rounded-xl border p-3 text-left transition hover:border-amber-400 hover:bg-amber-50 hover:text-slate-950 disabled:opacity-50 dark:hover:bg-amber-950/30 dark:hover:text-foreground ${selectedMenuItem?.id === item.id ? "border-amber-500 bg-amber-50 text-slate-950 ring-2 ring-amber-200 dark:bg-amber-950/30 dark:text-amber-100 dark:ring-amber-800" : "border-border bg-background text-foreground"}`}>
                <span className="block font-semibold">{item.menuName || item.product.name}</span>
                {item.menuDescription && <span className="mt-1 block line-clamp-2 text-xs text-muted-foreground">{item.menuDescription}</span>}
                {item.stockAvailability?.status === "shortage" && <span className="mt-1 inline-block rounded bg-rose-100 px-2 py-0.5 text-xs font-semibold text-rose-800 dark:bg-rose-950 dark:text-rose-200">{t("restaurantOrders.stockShortage")}</span>}
                {item.stockAvailability?.status === "setup_required" && <span title={item.stockAvailability.reason} className="mt-1 inline-block rounded bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900 dark:bg-amber-950 dark:text-amber-200">{t("restaurantOrders.stockSetupRequired")}</span>}
                <span className="mt-1 block text-xs text-muted-foreground">{item.stationId === "bar" ? t("restaurantOrders.bar") : item.stationId === "grill" ? t("restaurantOrders.grill", { defaultValue: "Grill" }) : item.stationId === "kitchen" ? t("restaurantOrders.kitchen") : t("restaurantOrders.noPreparation")}</span>
              </button>
            ))}
          </div>
          {overview.menuItems.some((item) => item.stockAvailability && item.stockAvailability.status !== "not_tracked") && <p className="mt-2 text-xs text-muted-foreground">{t("restaurantOrders.stockAvailabilityHelp")}</p>}
          {!overview.categories.length && <p className="mt-3 text-sm text-muted-foreground">{t("restaurantOrders.noMenuSetup")}</p>}
          {selectedMenuItem && (
            <div className="mt-4 rounded-xl border border-border bg-card p-3 text-card-foreground sm:p-4">
              <div className="flex items-start justify-between gap-3">
                <h3 className="min-w-0 break-words text-lg font-bold leading-6">{selectedMenuItem.menuName || selectedMenuItem.product.name}</h3>
                <button type="button" onClick={() => setSelectedMenuItem(null)} className="min-h-10 shrink-0 rounded-lg border border-border bg-background px-3 text-sm text-foreground">{t("restaurantOrders.cancel")}</button>
              </div>
              {selectedMenuItem.menuDescription && <p className="mt-2 text-sm text-muted-foreground">{selectedMenuItem.menuDescription}</p>}
              {selectedMenuItem.variants.length > 0 && (
                <label className="mt-3 block text-sm font-semibold">
                  {t("restaurantOrders.size", { defaultValue: "Size" })}
                  <select value={variantSelectionId} onChange={(event) => setVariantSelectionId(event.target.value)} className="mt-1 h-11 w-full rounded-lg border bg-background px-3 font-normal">
                    <option value="">{t("restaurantOrders.chooseSize", { defaultValue: "Choose a size" })}</option>
                    {selectedMenuItem.variants.filter((variant) => variant.isAvailable).map((variant) => (
                      <option key={variant.id} value={variant.id}>{variant.name} · {money.format(Number(variant.price))}</option>
                    ))}
                  </select>
                </label>
              )}
              {selectedMenuItem.comboGroups.map((group) => (
                <fieldset key={group.id} className="mt-3 rounded-lg border p-3">
                  <legend className="px-1 text-sm font-semibold">{group.name} · {group.minSelections}-{group.maxSelections}</legend>
                  <div className="grid gap-2">
                    {group.options.map((option) => {
                      const chosen = comboSelection[group.id] || [];
                      const selection = chosen.find((entry) => entry.optionId === option.id);
                      const component = option.menuItem;
                      return (
                        <div key={option.id} className="grid gap-2 rounded-md bg-muted/40 p-2 sm:grid-cols-[minmax(0,1fr)_minmax(9rem,0.8fr)]">
                          <label className="flex items-center gap-2 text-sm">
                            <input
                              type="checkbox"
                              checked={Boolean(selection)}
                              onChange={(event) => setComboSelection((current) => {
                                const values = current[group.id] || [];
                                if (event.target.checked) {
                                  if (values.length >= group.maxSelections) return current;
                                  return {
                                    ...current,
                                    [group.id]: [...values, {
                                      optionId: option.id,
                                      variantId: component.variants[0]?.id || null,
                                    }],
                                  };
                                }
                                return { ...current, [group.id]: values.filter((entry) => entry.optionId !== option.id) };
                              })}
                            />
                            <span>{component.name} × {option.quantity}</span>
                          </label>
                          {component.variants.length > 0 && (
                            <select
                              disabled={!selection}
                              value={selection?.variantId || ""}
                              onChange={(event) => setComboSelection((current) => ({
                                ...current,
                                [group.id]: (current[group.id] || []).map((entry) => entry.optionId === option.id
                                  ? { ...entry, variantId: event.target.value }
                                  : entry),
                              }))}
                              className="h-9 rounded-md border bg-background px-2 text-sm disabled:opacity-50"
                            >
                              <option value="">{t("restaurantOrders.chooseSize", { defaultValue: "Choose a size" })}</option>
                              {component.variants.filter((variant) => variant.isAvailable).map((variant) => <option key={variant.id} value={variant.id}>{variant.name}</option>)}
                            </select>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </fieldset>
              ))}
              {selectedGroups.map((assignment) => {
                const group = assignment.modifierGroup;
                const selectedIds = modifierSelection[group.id] || [];
                return <fieldset key={group.id} className="mt-4 min-w-0">
                  <legend className="max-w-full break-words text-sm font-semibold leading-5">{group.name} {assignment.minSelections > 0 && <span className="text-rose-700 dark:text-rose-300">· {t("restaurantOrders.required")}</span>}</legend>
                  <div className="mt-2 grid min-w-0 grid-cols-1 gap-2 min-[480px]:grid-cols-2 lg:grid-cols-3">
                    {group.options.filter((option) => option.isActive).map((option) => {
                      const checked = selectedIds.includes(option.id);
                      return <button key={option.id} type="button" aria-pressed={checked} onClick={() => setModifierSelection((current) => {
                        const values = current[group.id] || [];
                        const next = checked ? values.filter((id) => id !== option.id) : values.length < assignment.maxSelections ? [...values, option.id] : values;
                        return { ...current, [group.id]: next };
                      })} className={`flex min-h-12 w-full min-w-0 items-center justify-center whitespace-normal break-words rounded-xl border px-3 py-2 text-center text-sm leading-5 transition-colors ${checked ? "border-amber-500 bg-amber-300 font-semibold text-amber-950" : "border-border bg-background text-foreground hover:bg-muted"}`}>{option.name}{Number(option.priceDelta) > 0 ? ` (+${option.priceDelta})` : ""}</button>;
                    })}
                  </div>
                  {assignment.minSelections > 0 && selectedIds.length < assignment.minSelections && <p className="mt-1 text-xs text-rose-700 dark:text-rose-300">{t("restaurantOrders.chooseRequired", { count: assignment.minSelections })}</p>}
                </fieldset>;
              })}
              {(overview.courses.length > 0 || activeOrder.orderKind === "dining") && (
                <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {overview.courses.length > 0 && (
                    <label className="block min-w-0 space-y-1 text-sm font-semibold">
                      {t("restaurantOrders.course", { defaultValue: "Course" })}
                      <select value={selectedCourseId || overview.courses[0].id} onChange={(event) => setSelectedCourseId(event.target.value)} className="h-11 w-full min-w-0 rounded-lg border bg-background px-3 font-normal">
                        {overview.courses.map((course) => <option key={course.id} value={course.id}>{course.name}</option>)}
                      </select>
                    </label>
                  )}
                  {activeOrder.orderKind === "dining" && (
                    <label className="block min-w-0 space-y-1 text-sm font-semibold">
                      {t("restaurantOrders.seat", { defaultValue: "Seat" })}
                      <select value={selectedSeatNumber} onChange={(event) => setSelectedSeatNumber(Number(event.target.value))} className="h-11 w-full min-w-0 rounded-lg border bg-background px-3 font-normal">
                        {Array.from({ length: activeOrder.guestCount }, (_, index) => index + 1).map((seat) => <option key={seat} value={seat}>{t("restaurantOrders.seatNumber", { seat, defaultValue: `Seat ${seat}` })}</option>)}
                      </select>
                    </label>
                  )}
                </div>
              )}
              <label className="mt-3 block text-sm font-medium text-foreground">
                {t("restaurantOrders.itemNote")}
                <input
                  value={itemNote}
                  onChange={(event) => setItemNote(event.target.value)}
                  maxLength={240}
                  placeholder={t("restaurantOrders.itemNoteHint")}
                  className="mt-1 h-11 w-full rounded-lg border border-input bg-background px-3 text-foreground placeholder:text-muted-foreground"
                />
              </label>
              <button type="button" disabled={sendPending} onClick={addSelectedItem} className="mt-3 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 font-semibold text-primary-foreground disabled:opacity-50 sm:w-auto">
                <Plus className="h-4 w-4" />{t("restaurantOrders.addToOrder")}
              </button>
            </div>
          )}
        </section>
      </section>

      <aside className="flex min-h-0 min-w-0 flex-col gap-4 lg:overflow-y-auto lg:overscroll-contain lg:pr-2">
        {overview.courses.length > 0 && draftLines.length > 0 && (
          <section className="rounded-2xl border bg-card p-4 shadow-sm">
            <h2 className="font-bold">{t("restaurantOrders.courses", { defaultValue: "Courses" })}</h2>
            <div className="mt-2 grid gap-2">
              {overview.courses.map((course) => {
                const count = draftLines.filter((line) => line.courseId === course.id).reduce((sum, line) => sum + line.quantity, 0);
                if (!count) return null;
                const held = activeOrder.heldCourseIds?.includes(course.id) || false;
                return (
                  <div key={course.id} className="flex flex-wrap items-center gap-2 rounded-lg border p-2">
                    <span className="min-w-0 flex-1 text-sm font-semibold">{course.name} · {count}</span>
                    <button type="button" onClick={() => void changeCourseHold(course.id, !held)} disabled={saving || draftSaving || sendPending || courseSavingId === course.id} className="min-h-9 rounded-lg border px-2 text-xs font-semibold disabled:opacity-50">
                      {courseSavingId === course.id ? t("restaurantOrders.working") : held
                        ? t("restaurantOrders.releaseCourse", { defaultValue: "Release" })
                        : t("restaurantOrders.holdCourse", { defaultValue: "Hold" })}
                    </button>
                    <button type="button" onClick={() => void sendItems(course.id)} disabled={saving || draftSaving || sendPending || (stockApprovalRequired && (!can("pos.till.void") || !stockApprovalReason.trim()))} className="min-h-9 rounded-lg bg-amber-500 px-2 text-xs font-bold text-amber-950 disabled:opacity-50">
                      {t("restaurantOrders.fireCourse", { defaultValue: "Fire" })}
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        )}
        <section className="rounded-2xl border bg-card p-4 shadow-sm">
          <div className="mb-3 flex items-center justify-between"><h2 className="font-bold">{t("restaurantOrders.sentRounds")}</h2><span className="rounded-full bg-muted px-2.5 py-1 text-xs font-semibold">{activeOrder.rounds.length} {t("restaurantOrders.rounds")}</span></div>
          {sentItems.length ? (
            <ul className="divide-y">
              {sentItems.map((item: RestaurantOrderItem) => {
                const pendingApproval = item.actionApproval?.status === "pending";
                const isOwnRequest = item.actionApproval?.requestedById === session?.user?.id;
                const statusText = item.status === "voided"
                  ? t("restaurantOrders.voided")
                  : pendingApproval
                    ? t("restaurantOrders.awaitingManagerApproval", { defaultValue: "Awaiting manager approval" })
                    : item.comped
                      ? t("restaurantOrders.comped", { defaultValue: "Comped" })
                      : item.actionApproval?.status === "rejected"
                        ? t("restaurantOrders.actionRejected", { defaultValue: "Request rejected" })
                        : item.roundNumber
                          ? t("restaurantOrders.round", { count: item.roundNumber })
                          : t("restaurantOrders.sentItem");
                const statusClass = item.status === "voided"
                  ? "bg-rose-100 text-rose-800 dark:bg-rose-400/15 dark:text-rose-200"
                  : pendingApproval
                    ? "bg-amber-100 text-amber-900 dark:bg-amber-400/15 dark:text-amber-100"
                    : item.comped
                      ? "bg-violet-100 text-violet-900 dark:bg-violet-400/15 dark:text-violet-100"
                      : "bg-emerald-100 text-emerald-800 dark:bg-emerald-400/15 dark:text-emerald-200";
                return (
                  <li key={item.id} className="py-3">
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-semibold">{item.quantity} × {item.name}</span>
                      <span className={`rounded-full px-2 py-1 text-xs font-semibold ${statusClass}`}>{statusText}</span>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {item.modifiers.map((modifier) => modifier.name).join(", ")}
                      {item.note ? ` · ${item.note}` : ""}
                      {item.voidReason ? ` · ${item.voidReason}` : ""}
                      {item.compReason ? ` · ${item.compReason}` : ""}
                    </p>
                    {pendingApproval && item.actionApproval && (
                      <div className="mt-2 rounded-lg border border-amber-300 bg-amber-50 p-2 text-xs text-amber-950 dark:border-amber-300/20 dark:bg-amber-400/10 dark:text-amber-100">
                        <p>{item.actionApproval.action === "void"
                          ? t("restaurantOrders.voidRequest", { defaultValue: "Void request" })
                          : t("restaurantOrders.compRequest", { defaultValue: "Comp request" })}: {item.actionApproval.reason}</p>
                        {can("pos.till.void") && !isOwnRequest && (
                          <div className="mt-2 flex flex-wrap gap-2">
                            <button type="button" onClick={() => openSentItemActionDialog(item.id, "approve")} className="min-h-9 rounded-lg bg-emerald-700 px-3 text-xs font-bold text-white">
                              {t("restaurantOrders.approveAction", { defaultValue: "Approve" })}
                            </button>
                            <button type="button" onClick={() => openSentItemActionDialog(item.id, "reject")} className="min-h-9 rounded-lg border border-rose-300 px-3 text-xs font-bold text-rose-800 dark:text-rose-100">
                              {t("restaurantOrders.rejectAction", { defaultValue: "Reject" })}
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                    {item.actionApproval?.status === "rejected" && item.actionApproval.decisionReason && (
                      <p className="mt-1 text-xs text-rose-700 dark:text-rose-300">
                        {t("restaurantOrders.actionRejectionReason", { defaultValue: "Rejection reason" })}: {item.actionApproval.decisionReason}
                      </p>
                    )}
                    {item.status === "sent" && !item.comped && !pendingApproval && can("pos.till.sell") && (
                      <div className="mt-2 flex flex-wrap gap-2">
                        <button type="button" onClick={() => openSentItemActionDialog(item.id, "void")} disabled={sentItemActionSaving} className="min-h-9 rounded-lg border border-rose-300 px-3 text-xs font-bold text-rose-800 disabled:opacity-50 dark:text-rose-100">
                          {t("restaurantOrders.requestVoid", { defaultValue: "Request void" })}
                        </button>
                        <button type="button" onClick={() => openSentItemActionDialog(item.id, "comp")} disabled={sentItemActionSaving} className="min-h-9 rounded-lg border border-violet-300 px-3 text-xs font-bold text-violet-800 disabled:opacity-50 dark:text-violet-100">
                          {t("restaurantOrders.requestComp", { defaultValue: "Request comp" })}
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : <p className="rounded-xl bg-muted p-4 text-sm text-muted-foreground">{t("restaurantOrders.noSentRounds")}</p>}
        </section>
        {sentItemActionDialog && (
          <div className="fixed inset-0 z-[100] grid place-items-center overflow-y-auto bg-black/50 p-4" role="presentation">
            <form
              role="dialog"
              aria-modal="true"
              aria-labelledby="restaurant-item-action-title"
              onSubmit={(event) => void submitSentItemAction(event)}
              className="w-full max-w-lg rounded-2xl border bg-card p-5 text-foreground shadow-2xl"
            >
              <h2 id="restaurant-item-action-title" className="text-lg font-bold">
                {sentItemActionDialog.mode === "void"
                  ? t("restaurantOrders.requestVoid", { defaultValue: "Request void" })
                  : sentItemActionDialog.mode === "comp"
                    ? t("restaurantOrders.requestComp", { defaultValue: "Request comp" })
                    : sentItemActionDialog.mode === "approve"
                      ? t("restaurantOrders.approveAction", { defaultValue: "Approve action" })
                      : t("restaurantOrders.rejectAction", { defaultValue: "Reject action" })}
              </h2>
              {(sentItemActionDialog.mode === "void" || sentItemActionDialog.mode === "comp" || sentItemActionDialog.mode === "reject") && (
                <label className="mt-4 grid gap-1 text-sm font-semibold">
                  {sentItemActionDialog.mode === "reject"
                    ? t("restaurantOrders.rejectionReason", { defaultValue: "Reason for rejection" })
                    : t("restaurantOrders.actionReason", { defaultValue: "Reason" })}
                  <textarea
                    autoFocus
                    required
                    minLength={sentItemActionDialog.mode === "reject" ? 5 : 1}
                    maxLength={sentItemActionDialog.mode === "reject" ? 500 : 240}
                    value={sentItemActionReason}
                    onChange={(event) => setSentItemActionReason(event.target.value)}
                    className="min-h-24 rounded-lg border border-input bg-background p-3 font-normal"
                  />
                </label>
              )}
              {sentItemActionDialog.mode === "approve" && (
                <label className="mt-4 grid gap-1 text-sm font-semibold">
                  {t("restaurantOrders.approvalNote", { defaultValue: "Approval note (optional)" })}
                  <textarea
                    autoFocus
                    maxLength={500}
                    value={sentItemActionReason}
                    onChange={(event) => setSentItemActionReason(event.target.value)}
                    className="min-h-20 rounded-lg border border-input bg-background p-3 font-normal"
                  />
                </label>
              )}
              {sentItemActionDialog.mode === "void" && (
                <label className="mt-3 grid gap-1 text-sm font-semibold">
                  {t("restaurantOrders.voidStockDecision", { defaultValue: "Stock decision" })}
                  <select value={voidDecision} onChange={(event) => setVoidDecision(event.target.value === "return" ? "return" : "waste")} className="h-11 rounded-lg border border-input bg-background px-3 font-normal">
                    <option value="waste">{t("restaurantOrders.recordWaste", { defaultValue: "Record as waste" })}</option>
                    <option value="return">{t("restaurantOrders.returnStock", { defaultValue: "Return unprepared stock" })}</option>
                  </select>
                </label>
              )}
              {sentItemActionDialog.mode === "comp" && <p className="mt-2 text-xs text-muted-foreground">{t("restaurantOrders.compStockRetained", { defaultValue: "A comp discounts the line to zero; its ingredient stock remains consumed." })}</p>}
              <div className="mt-5 flex justify-end gap-2">
                <button type="button" onClick={() => setSentItemActionDialog(null)} disabled={sentItemActionSaving} className="min-h-10 rounded-lg border px-4 text-sm font-semibold disabled:opacity-50">
                  {t("restaurantOrders.cancel", { defaultValue: "Cancel" })}
                </button>
                <button type="submit" disabled={sentItemActionSaving || !sentItemActionReason.trim() && sentItemActionDialog.mode !== "approve"} className="min-h-10 rounded-lg bg-primary px-4 text-sm font-bold text-primary-foreground disabled:opacity-50">
                  {sentItemActionSaving ? t("restaurantOrders.working") : t("restaurantOrders.confirmAction", { defaultValue: "Continue" })}
                </button>
              </div>
            </form>
          </div>
        )}
        <section className="sticky bottom-2 rounded-2xl border bg-card p-4 shadow-lg">
          {stockApprovalRequired && (
            <div className="mb-3 rounded-xl border border-amber-400/70 bg-amber-50 p-3 text-sm text-amber-950 dark:bg-amber-950/30 dark:text-amber-100" role="alert">
              <p className="font-semibold">{t("restaurantOrders.stockManagerRequired")}</p>
              {can("pos.till.void") ? (
                <label className="mt-2 grid gap-1 text-xs font-semibold">
                  {t("restaurantOrders.stockApprovalReason")}
                  <input
                    className="h-10 rounded-lg border border-amber-700/30 bg-background px-3 text-sm text-foreground"
                    maxLength={500}
                    value={stockApprovalReason}
                    onChange={(event) => setStockApprovalReason(event.target.value)}
                  />
                </label>
              ) : (
                <p className="mt-1 text-xs">{t("restaurantOrders.stockManagerSignIn")}</p>
              )}
            </div>
          )}
          {stockWarnings.length > 0 && (
            <div className="mb-3 rounded-xl border border-amber-400/70 bg-amber-50 p-3 text-sm text-amber-950 dark:bg-amber-950/30 dark:text-amber-100" role="status">
              <p className="font-semibold">{t("restaurantOrders.stockShortageWarning")}</p>
              <ul className="mt-1 list-inside list-disc text-xs">
                {stockWarnings.map((warning) => (
                  <li key={`${warning.productId}-${warning.warehouseId}`}>
                    {warning.productName}: {warning.available} / {warning.required} {warning.unit || ""} · {t("restaurantOrders.shortage")}: {warning.shortage} {warning.unit || ""}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {classificationWarnings.length > 0 && (
            <div className="mb-3 rounded-xl border border-amber-400/70 bg-amber-50 p-3 text-sm text-amber-950 dark:bg-amber-950/30 dark:text-amber-100" role="status">
              <p className="font-semibold">{t("restaurantOrders.unclassifiedWarning")}</p>
              <ul className="mt-1 list-inside list-disc text-xs">
                {classificationWarnings.map((warning) => <li key={warning.itemId}>{warning.name}</li>)}
              </ul>
            </div>
          )}
          {draftLines.length > 0 && (
            <section className="mb-3 rounded-xl border bg-background p-3" aria-labelledby="restaurant-round-estimate-title">
              <h3 id="restaurant-round-estimate-title" className="font-bold">{t("restaurantOrders.roundEstimate")}</h3>
              <ul className="mt-2 divide-y text-sm">
                {roundEstimate.lines.map((line) => (
                  <li key={line.key} className="flex justify-between gap-3 py-2">
                    <span>{line.quantity} × {line.name}</span>
                    <span className="shrink-0 font-semibold">{line.total === null ? t("restaurantOrders.roundPricePending") : money.format(line.total)}</span>
                  </li>
                ))}
              </ul>
              <dl className="mt-2 space-y-1 border-t pt-2 text-sm">
                <div className="flex justify-between gap-3"><dt>{t("restaurantOrders.roundSubtotal")}</dt><dd>{money.format(roundEstimate.subtotal)}</dd></div>
                {roundEstimate.discount > 0 && <div className="flex justify-between gap-3 text-emerald-700 dark:text-emerald-300"><dt>{t("restaurantOrders.roundDiscount")}</dt><dd>−{money.format(roundEstimate.discount)}</dd></div>}
                <div className="flex justify-between gap-3"><dt>{t("restaurantOrders.roundTax")}</dt><dd>{money.format(roundEstimate.tax)}</dd></div>
                <div className="flex justify-between gap-3"><dt>{t("restaurantOrders.roundServiceChargeBase")}</dt><dd>{money.format(roundEstimate.serviceChargeBase)}</dd></div>
                <div className="flex justify-between gap-3 border-t pt-2 font-bold"><dt>{t("restaurantOrders.roundTotal")}</dt><dd>{money.format(roundEstimate.total)}</dd></div>
              </dl>
              <p className="mt-2 text-xs text-muted-foreground">{t("restaurantOrders.roundEstimateNote")}</p>
              {roundEstimate.hasUnpricedLines && <p className="mt-2 text-xs font-medium text-amber-800 dark:text-amber-200">{t("restaurantOrders.roundEstimateIncomplete")}</p>}
            </section>
          )}
          <p className="text-sm text-muted-foreground">{t("restaurantOrders.sendSummary", { count: draftLines.reduce((sum, line) => sum + line.quantity, 0) })}</p>
          <button
            type="button"
            onClick={() => void sendItems()}
            disabled={!draftLines.length || saving || draftSaving || (stockApprovalRequired && (!can("pos.till.void") || !stockApprovalReason.trim()))}
            className="mt-3 flex h-14 w-full items-center justify-center gap-2 rounded-xl bg-amber-500 text-base font-bold text-amber-950 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving ? <LoaderCircle className="h-5 w-5 animate-spin" /> : <Send className="h-5 w-5" />}
            {saving ? t("restaurantOrders.sending") : sendPending ? t("restaurantOrders.retrySend") : t("restaurantOrders.sendOrder")}
          </button>
          <p className="mt-2 text-xs text-muted-foreground">{t("restaurantOrders.sendHelp")}</p>
          <button
            type="button"
            onClick={() => setBillMode(true)}
            disabled={saving || sendPending || activeOrder.trainingMode || draftLines.length > 0
              || activeOrder.items.some((item) => item.status === "unsent")
              || !activeOrder.items.some((item) => item.status === "sent")}
            className="mt-3 flex h-12 w-full items-center justify-center gap-2 rounded-xl border border-amber-500 bg-amber-50 text-sm font-bold text-amber-950 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <ReceiptText className="h-4 w-4" />{t("restaurantOrders.issueBill")}
          </button>
          {(draftLines.length > 0 || activeOrder.items.some((item) => item.status === "unsent")) && (
            <p className="mt-2 text-xs text-muted-foreground">{t("restaurantOrders.billRequiresSentItems")}</p>
          )}
        </section>
        <button type="button" onClick={refreshActiveOrder} disabled={saving || draftSaving || sendPending} className="inline-flex items-center justify-center gap-2 rounded-xl border bg-card px-4 py-3 text-sm font-semibold disabled:opacity-50"><CircleCheck className="h-4 w-4" />{t("restaurantOrders.refreshOrder")}</button>
      </aside>
    </main>
  );
}
