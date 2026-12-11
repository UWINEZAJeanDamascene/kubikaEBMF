import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Navigate, useNavigate } from "react-router";
import { CloudUpload, Download, FileText, MoreHorizontal, Package, Pause, RotateCcw, ShoppingCart, Store, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/app/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/app/components/ui/select";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/app/components/ui/alert-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/app/components/ui/dialog";
import { usePosAuth } from "@/app/pos-auth/PosAuthProvider";
import { usePosOnlineStatus } from "@/app/pos-auth/usePosOnlineStatus";
import { downloadPosOfflineQueueExport } from "@/app/pos-auth/posDeviceWipe";
import { XReportView } from "@/app/pos-auth/ShiftComponents";
import { buildPosAuthPath } from "@/app/pos-auth/posAuthNavigation";
import {
  POS_APP_VERSION,
  PosAuthError,
  issueSupermarketOfflineSnapshot,
  pushPosOfflineOperations,
  applySupermarketTillDiscount,
  completeSupermarketTillPendingSale,
  createSupermarketTillPendingSale,
  createSupermarketTillSale,
  getSupermarketTillAccess,
  getCurrentShift,
  getSupermarketTillDiscountSettings,
  getSupermarketTillPaymentFlow,
  getSupermarketTillPendingShiftSales,
  getSupermarketTillQuote,
  createSupermarketTillCustomer,
  searchSupermarketTillCustomers,
  recordSupermarketTillMobileMoneyPayment,
  recordSupermarketTillPayments,
  type PosPaymentAllocation,
  type SupermarketTillPaymentFlow,
  type SupermarketTillSalePayload,
  type SupermarketTillCustomer,
  type SupermarketTillQuote,
  type SupermarketOfflineSnapshot,
  type SupermarketTillAccess,
  type SupermarketTillProduct,
} from "@/services/posAuthService";
import { getPosRequestIdempotencyKey } from "@/services/posRequestIdempotency";
import { getPosDeviceId } from "@/app/pages/sales-legacy/posDeviceBridge";
import {
  acquirePosTabLease,
  buildOfflinePosQueueExport,
  buildOfflinePosSyncRequestData,
  getPosDeviceSigningPrivateKey,
  getSecureOfflineValue,
  listOfflinePosOperations,
  listOfflinePosSales,
  queueOfflinePosSale,
  releasePosTabLease,
  registerPosOutboxBackgroundSync,
  saveSecureOfflineValue,
  updateOfflinePosSale,
  type OfflinePosSale,
} from "@/app/pages/sales-legacy/posOfflineQueueStore";
import { signPosSyncOperation } from "@/app/pages/sales-legacy/posSyncOperationContract";
import { findAvailableOfflineReceiptNumber } from "@/app/pages/sales-legacy/posOfflineReceiptNumbers";
import { allocateOfflineBatches } from "@/app/pages/sales-legacy/posOfflineBatchAllocation";
import SupermarketCatalogPanel from "./SupermarketCatalogPanel";
import {
  calculateSupermarketBasketTotals,
  calculateSupermarketLine,
  formatSupermarketMoney,
  formatSupermarketQuantity,
  getSupermarketUnitPrice,
  parseSupermarketQuantity,
  sameSupermarketBasketPrice,
  SUPERMARKET_QUANTITY_SCALE,
  type SupermarketBasketItem,
} from "./supermarketBasket";

const TILL_PATH = "/pos/supermarket/till";
const AUTH_PATH = buildPosAuthPath(TILL_PATH, true);

function accessErrorCode(error: unknown): string {
  return error instanceof PosAuthError ? String(error.code || "") : "";
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "The till configuration could not be checked. Try again.";
}

interface HeldSupermarketBasket {
  id: string;
  heldAt: string;
  label: string;
  storeId: string;
  items: SupermarketBasketItem[];
  cartDiscountPct: string;
  cartDiscountReason: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function isSupermarketTillProduct(value: unknown): value is SupermarketTillProduct {
  if (!isRecord(value) || !isRecord(value.supermarketFavorites)) return false;
  return typeof value._id === "string"
    && typeof value.name === "string"
    && typeof value.sku === "string"
    && typeof value.unit === "string"
    && typeof value.sellingPrice === "number"
    && Number.isFinite(value.sellingPrice)
    && typeof value.taxRate === "number"
    && Number.isFinite(value.taxRate)
    && typeof value.taxCode === "string"
    && typeof value.currentStock === "number"
    && Number.isFinite(value.currentStock)
    && typeof value.averageCost === "number"
    && Number.isFinite(value.averageCost)
    && typeof value.isAvailable === "boolean"
    && typeof value.supermarketFavorites.store === "boolean"
    && typeof value.supermarketFavorites.personal === "boolean";
}

function isHeldSupermarketBasket(value: unknown): value is HeldSupermarketBasket {
  if (!isRecord(value) || !Array.isArray(value.items)) return false;
  return typeof value.id === "string"
    && typeof value.heldAt === "string"
    && typeof value.label === "string"
    && typeof value.storeId === "string"
    && typeof value.cartDiscountPct === "string"
    && typeof value.cartDiscountReason === "string"
    && value.items.every((item) => {
      if (!isRecord(item) || !isSupermarketTillProduct(item.product)) return false;
      return typeof item.quantityUnits === "number"
        && Number.isSafeInteger(item.quantityUnits)
        && Number(item.quantityUnits) > 0
        && (item.serialNumbers === undefined
          || (Array.isArray(item.serialNumbers) && item.serialNumbers.every((serial) => typeof serial === "string")));
    });
}

function heldBasketLabel(items: SupermarketBasketItem[], number: number): string {
  const names = items.slice(0, 2).map((item) => item.product.name);
  const remainder = items.length - names.length;
  return names.length
    ? `${names.join(", ")}${remainder > 0 ? ` + ${remainder}` : ""}`
    : `Basket ${number}`;
}

type SupermarketPaymentMethod = "CASH" | "CARD" | "BANK_TRANSFER" | "CHEQUE" | "MTN_MOMO" | "AIRTEL_MONEY";
type SupermarketSplitPaymentMethod = Exclude<SupermarketPaymentMethod, "MTN_MOMO" | "AIRTEL_MONEY">;

interface SupermarketSplitTenderLine {
  method: SupermarketSplitPaymentMethod;
  amount: string;
  tendered: string;
  reference: string;
}

interface SupermarketPaymentOption {
  method: SupermarketPaymentMethod;
  label: string;
  requiresReference: boolean;
  referenceLabel: string;
  requiresCustomer: boolean;
}

type SupermarketSplitPaymentOption = Omit<SupermarketPaymentOption, "method"> & {
  method: SupermarketSplitPaymentMethod;
};

function isSplitPaymentMethod(method: SupermarketPaymentMethod): method is SupermarketSplitPaymentMethod {
  return method !== "MTN_MOMO" && method !== "AIRTEL_MONEY";
}

function normalizePaymentCode(value: unknown): string {
  return String(value || "").replace(/[^a-z]/gi, "").toUpperCase();
}

function getSupermarketPaymentOptions(flow?: SupermarketTillPaymentFlow): SupermarketPaymentOption[] {
  if (!flow) return [];
  const methods: SupermarketPaymentOption[] = [];
  const seen = new Set<SupermarketPaymentMethod>();
  const standardMethods: Record<string, SupermarketPaymentMethod> = {
    CASH: "CASH",
    CARD: "CARD",
    BANKTRANSFER: "BANK_TRANSFER",
    CHEQUE: "CHEQUE",
  };
  for (const setting of flow.effectivePaymentMethods) {
    if (!setting.enabled) continue;
    const codes = [setting.id, setting.type].map(normalizePaymentCode);
    const code = codes.find((candidate) => (
      Object.prototype.hasOwnProperty.call(standardMethods, candidate) || candidate === "MOBILEMONEY"
    ));
    if (!code) continue;
    if (code === "MOBILEMONEY") {
      if (flow.paymentFlow !== "PAYMENTS_V2") continue;
      for (const provider of setting.providers) {
        const providerCode = normalizePaymentCode(provider);
        const method = providerCode === "MTN" || providerCode === "MTNMOMO"
          ? "MTN_MOMO"
          : providerCode === "AIRTEL" || providerCode === "AIRTELMONEY"
            ? "AIRTEL_MONEY"
            : null;
        if (!method || seen.has(method)) continue;
        seen.add(method);
        methods.push({
          method,
          label: method === "MTN_MOMO" ? "MTN MoMo" : "Airtel Money",
          requiresReference: true,
          referenceLabel: setting.referenceLabel || "Transaction reference",
          requiresCustomer: setting.requiresCustomer,
        });
      }
      continue;
    }

    const method = standardMethods[code];
    if (!method || seen.has(method)) continue;
    seen.add(method);
    methods.push({
      method,
      label: setting.displayName || method.replace(/_/g, " "),
      requiresReference: setting.requiresReference,
      referenceLabel: setting.referenceLabel || "Payment reference",
      requiresCustomer: setting.requiresCustomer,
    });
  }
  return methods;
}

export default function SupermarketTillPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const isOnline = usePosOnlineStatus();
  const {
    binding,
    session,
    sessionToken,
    user,
    can,
    listEligibleApprovalManagers,
    requestRemoteApproval,
  } = usePosAuth();
  const [basketItems, setBasketItems] = useState<SupermarketBasketItem[]>([]);
  const [scannerFocusRequest, setScannerFocusRequest] = useState(0);
  const [quantityProduct, setQuantityProduct] = useState<{
    product: SupermarketTillProduct;
    mode: "add" | "edit";
  } | null>(null);
  const [quantityInput, setQuantityInput] = useState("");
  const [quantityError, setQuantityError] = useState("");
  const [basketNotice, setBasketNotice] = useState("");
  const [heldBaskets, setHeldBaskets] = useState<HeldSupermarketBasket[]>([]);
  const [heldBasketsReady, setHeldBasketsReady] = useState(false);
  const [heldBasketsError, setHeldBasketsError] = useState("");
  const [heldBasketDialogOpen, setHeldBasketDialogOpen] = useState(false);
  const [clearBasketConfirmOpen, setClearBasketConfirmOpen] = useState(false);
  const [clearHeldConfirmOpen, setClearHeldConfirmOpen] = useState(false);
  const [xReportOpen, setXReportOpen] = useState(false);
  const [serverQuote, setServerQuote] = useState<{ fingerprint: string; quote: SupermarketTillQuote } | null>(null);
  const [quoteBusy, setQuoteBusy] = useState(false);
  const [quoteError, setQuoteError] = useState("");
  const [cartDiscountPct, setCartDiscountPct] = useState("");
  const [cartDiscountReason, setCartDiscountReason] = useState("");
  const [discountQuote, setDiscountQuote] = useState<{
    fingerprint: string;
    grandTotal: number;
    totalTax: number;
    discountAmount: number;
    managerApprovalId?: string;
  } | null>(null);
  const [discountApprovalRequest, setDiscountApprovalRequest] = useState<{
    context: Record<string, unknown>;
    fingerprint: string;
  } | null>(null);
  const [discountManagerId, setDiscountManagerId] = useState("");
  const [discountMessage, setDiscountMessage] = useState("");
  const [discountBusy, setDiscountBusy] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [checkoutError, setCheckoutError] = useState("");
  const [selectedCustomer, setSelectedCustomer] = useState<SupermarketTillCustomer | null>(null);
  const [customerSearch, setCustomerSearch] = useState("");
  const [customerFormOpen, setCustomerFormOpen] = useState(false);
  const [newCustomerName, setNewCustomerName] = useState("");
  const [newCustomerPhone, setNewCustomerPhone] = useState("");
  const [customerActionBusy, setCustomerActionBusy] = useState(false);
  const [customerError, setCustomerError] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<SupermarketPaymentMethod | "">("");
  const [splitTenderEnabled, setSplitTenderEnabled] = useState(false);
  const [splitTenderLines, setSplitTenderLines] = useState<SupermarketSplitTenderLine[]>([]);
  const [paymentReference, setPaymentReference] = useState("");
  const [cashTendered, setCashTendered] = useState("");
  const [payerPhone, setPayerPhone] = useState("");
  const [confirmMobilePayment, setConfirmMobilePayment] = useState(false);
  const [pendingPaymentSale, setPendingPaymentSale] = useState<{
    id: string;
    referenceNo: string;
    total: number;
    balanceDue: number;
    canComplete: boolean;
    canTakeRemaining: boolean;
    needsManagerReview: boolean;
  } | null>(null);
  const [completedSale, setCompletedSale] = useState<{
    id: string;
    referenceNo: string;
    total: number;
  } | null>(null);
  const [offlineSnapshot, setOfflineSnapshot] = useState<SupermarketOfflineSnapshot | null>(null);
  const [offlineAccess, setOfflineAccess] = useState<SupermarketTillAccess | null>(null);
  const [offlineSales, setOfflineSales] = useState<OfflinePosSale[]>([]);
  const [selectedOfflineSale, setSelectedOfflineSale] = useState<OfflinePosSale | null>(null);
  const [offlineQueueDialogOpen, setOfflineQueueDialogOpen] = useState(false);
  const [offlineQueueLoadFailed, setOfflineQueueLoadFailed] = useState(false);
  const [offlineSyncing, setOfflineSyncing] = useState(false);
  const [offlineStatusError, setOfflineStatusError] = useState("");
  const [offlineSnapshotRefreshRequest, setOfflineSnapshotRefreshRequest] = useState(0);
  const [offlineSnapshotRefreshing, setOfflineSnapshotRefreshing] = useState(false);
  const [mobileTillTab, setMobileTillTab] = useState<"shop" | "basket" | "more">("shop");
  const [compactShell, setCompactShell] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return undefined;
    const media = window.matchMedia("(max-width: 1279px)");
    const sync = () => setCompactShell(media.matches);
    sync();
    if (typeof media.addEventListener === "function") {
      media.addEventListener("change", sync);
      return () => media.removeEventListener("change", sync);
    }
    media.addListener(sync);
    return () => media.removeListener(sync);
  }, []);
  const [compactTillLayout, setCompactTillLayout] = useState(() => (
    typeof window !== "undefined" && window.matchMedia("(max-width: 1279px)").matches
  ));

  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const media = window.matchMedia("(max-width: 1279px)");
    const sync = () => setCompactTillLayout(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);
  const offlineSnapshotRequestKey = useRef("");
  const offlineSyncInProgress = useRef(false);
  const offlineSyncAuthBlockedToken = useRef<string | null>(null);
  const offlineTabOwnerId = useRef(globalThis.crypto?.randomUUID?.() || `supermarket-${Date.now()}`);
  const basketContextRef = useRef("");
  const quoteRequestRef = useRef(0);
  const hasBinding = Boolean(binding);
  const hasActiveSession = session?.status === "active" && Boolean(sessionToken);
  const hasSellPermission = can("pos.till.sell");
  const canDiscount = can("pos.till.discount");
  const canViewXReport = can("pos.report.x");
  const title = (key: string, defaultValue: string) => t(`supermarketTill.${key}`, { defaultValue });
  const xReportQuery = useQuery({
    queryKey: ["supermarketTillXReport", binding?.companyId, binding?.register.id],
    queryFn: () => {
      if (!binding || !sessionToken) throw new Error("The POS session is unavailable.");
      return getCurrentShift(binding, sessionToken);
    },
    enabled: isOnline && xReportOpen && hasActiveSession && canViewXReport,
    staleTime: 10_000,
    retry: false,
  });
  const accessQuery = useQuery({
    queryKey: ["supermarketTillAccess", binding?.companyId, binding?.register.id, user?.id],
    queryFn: () => getSupermarketTillAccess(binding!, sessionToken!),
    enabled: isOnline && hasActiveSession && hasSellPermission,
    retry: false,
    staleTime: 10_000,
  });
  const posDeviceId = binding?.deviceId || (binding ? getPosDeviceId(binding.companyId) : "");
  const offlineCashierId = user?.id || "";
  const offlineAccessStorageKey = `supermarket-access:${offlineCashierId}:${binding?.register.code || ""}`;
  const access = accessQuery.data ?? (!isOnline ? offlineAccess ?? undefined : undefined);
  const stores = access?.stores || [];
  const storePreferenceKey = binding
    ? `kubika:supermarket-warehouse:${binding.companyId}:${binding.register.id}`
    : "";
  const [selectedWarehouseId, setSelectedWarehouseId] = useState(() => {
    if (!binding) return "";
    try {
      return localStorage.getItem(`kubika:supermarket-warehouse:${binding.companyId}:${binding.register.id}`) || "";
    } catch {
      return "";
    }
  });
  const offlineSnapshotStorageKey = `supermarket-snapshot:${offlineCashierId}:${binding?.register.code || ""}:${selectedWarehouseId}`;
  useEffect(() => {
    if (!access) return;
    if (!stores.length) {
      setSelectedWarehouseId("");
      return;
    }
    if (stores.some((store) => store.id === selectedWarehouseId)) return;
    const savedSelection = storePreferenceKey ? localStorage.getItem(storePreferenceKey) : null;
    const nextStore = stores.find((store) => store.id === savedSelection)
      || stores.find((store) => store.id === access?.store.id)
      || stores[0];
    setSelectedWarehouseId(nextStore.id);
  }, [access, selectedWarehouseId, storePreferenceKey, stores]);
  useEffect(() => {
    let cancelled = false;
    setOfflineAccess(null);
    if (!binding || !offlineCashierId) return undefined;
    void getSecureOfflineValue<SupermarketTillAccess>(
      binding.companyId,
      posDeviceId,
      offlineAccessStorageKey,
    ).then((saved) => {
      if (!cancelled && saved) setOfflineAccess(saved);
    }).catch((error) => {
      console.error("Could not load encrypted Supermarket Till context:", error);
      if (!cancelled) setOfflineStatusError(title("offlineStorageReadFailed", "Saved offline register context could not be read."));
    });
    return () => { cancelled = true; };
  }, [binding?.companyId, offlineAccessStorageKey, offlineCashierId, posDeviceId]);
  useEffect(() => {
    if (!binding || !offlineCashierId || !accessQuery.data || !isOnline) return;
    void saveSecureOfflineValue(
      binding.companyId,
      posDeviceId,
      offlineAccessStorageKey,
      accessQuery.data,
    ).catch((error) => {
      console.error("Could not save encrypted Supermarket Till context:", error);
      setOfflineStatusError(title("offlineStorageWriteFailed", "Register context could not be saved for offline use."));
    });
  }, [accessQuery.data, binding?.companyId, isOnline, offlineAccessStorageKey, offlineCashierId, posDeviceId]);
  const selectedStore = stores.find((store) => store.id === selectedWarehouseId) || null;
  useEffect(() => {
    let cancelled = false;
    setOfflineSnapshot(null);
    if (!binding || !offlineCashierId || !selectedWarehouseId) return undefined;
    void getSecureOfflineValue<SupermarketOfflineSnapshot>(
      binding.companyId,
      posDeviceId,
      offlineSnapshotStorageKey,
    ).then((saved) => {
      if (!cancelled && saved) setOfflineSnapshot(saved);
    }).catch((error) => {
      console.error("Could not load encrypted Supermarket snapshot:", error);
      if (!cancelled) setOfflineStatusError(title("offlineStorageReadFailed", "Saved offline catalog could not be read."));
    });
    return () => { cancelled = true; };
  }, [binding?.companyId, offlineCashierId, offlineSnapshotStorageKey, posDeviceId, selectedWarehouseId]);
  useEffect(() => {
    if (!binding || !offlineCashierId || !accessQuery.data || !selectedWarehouseId || !accessQuery.data.shift || !isOnline) return;
    const requestKey = `${binding.companyId}:${binding.register.code}:${selectedWarehouseId}:${accessQuery.data.shift.id}:${offlineSnapshotRefreshRequest}`;
    if (offlineSnapshotRequestKey.current === requestKey) return;
    offlineSnapshotRequestKey.current = requestKey;
    setOfflineSnapshotRefreshing(true);
    void issueSupermarketOfflineSnapshot(binding, sessionToken || "", selectedWarehouseId).then(async (snapshot) => {
      await saveSecureOfflineValue(
        binding.companyId,
        posDeviceId,
        offlineSnapshotStorageKey,
        snapshot,
      );
      setOfflineSnapshot(snapshot);
      setOfflineStatusError("");
    }).catch((error) => {
      console.error("Could not issue signed Supermarket offline snapshot:", error);
      setOfflineStatusError(getErrorMessage(error));
      if (offlineSnapshotRequestKey.current === requestKey) offlineSnapshotRequestKey.current = "";
    }).finally(() => {
      setOfflineSnapshotRefreshing(false);
    });
  }, [
    accessQuery.data,
    binding,
    isOnline,
    offlineCashierId,
    offlineSnapshotStorageKey,
    offlineSnapshotRefreshRequest,
    posDeviceId,
    selectedWarehouseId,
    sessionToken,
  ]);
  useEffect(() => {
    let cancelled = false;
    if (!binding || !offlineCashierId) return undefined;
    setOfflineQueueLoadFailed(false);
    void listOfflinePosSales(binding.companyId).then((sales) => {
      if (!cancelled) setOfflineSales(sales);
    }).catch((error) => {
      console.error("Could not load encrypted Supermarket offline queue:", error);
      if (!cancelled) {
        setOfflineQueueLoadFailed(true);
        setOfflineStatusError(title("offlineQueueReadFailed", "Saved offline sales could not be read. Do not clear browser data."));
      }
    });
    return () => { cancelled = true; };
  }, [binding?.companyId, offlineCashierId]);
  useEffect(() => {
    if (!isOnline || !binding || !sessionToken || offlineSyncing || offlineQueueLoadFailed
      || offlineSyncAuthBlockedToken.current === sessionToken || offlineSyncInProgress.current) return;
    const outstanding = offlineSales
      .filter((sale) => sale.companyId === binding.companyId
        && sale.deviceId === posDeviceId
        && sale.registerId === binding.register.code
        && sale.cashierId === offlineCashierId
        && sale.status !== "synced")
      .sort((left, right) => Number(left.sequence || 0) - Number(right.sequence || 0));
    const first = outstanding[0];
    if (!first) return;
    const hasUnsupportedVersionError = first.lastErrorCode === "POS_SYNC_VERSION_UNSUPPORTED"
      || first.lastError?.startsWith("This POS app version is outside the supported window (");
    const needsVersionRepair = (!first.appVersion || first.appVersion === "unknown")
      && (first.status === "queued" || first.status === "review" && hasUnsupportedVersionError);
    if (needsVersionRepair) {
      const repairedSale: OfflinePosSale = {
        ...first,
        status: "queued",
        appVersion: POS_APP_VERSION,
        lastError: undefined,
        lastErrorCode: undefined,
        nextRetryAt: undefined,
      };
      void updateOfflinePosSale(repairedSale).then(() => {
        setOfflineSales((current) => current.map((sale) => sale.id === first.id ? repairedSale : sale));
        setOfflineStatusError("");
      }).catch((error) => {
        console.error("Could not repair the Supermarket offline sale version:", error);
        setOfflineStatusError(title("offlineQueueUpdateFailed", "Sync status could not be saved. Do not clear browser data."));
      });
      return;
    }
    if (first.status === "review" || first.status === "failed") return;
    if (first.status === "queued" && first.nextRetryAt && Date.parse(first.nextRetryAt) > Date.now()) {
      const delay = Math.min(Date.parse(first.nextRetryAt) - Date.now(), 2_147_000_000);
      const timer = window.setTimeout(() => setOfflineSales((current) => [...current]), delay);
      return () => window.clearTimeout(timer);
    }

    const syncNext = async () => {
      if (offlineSyncInProgress.current) return;
      offlineSyncInProgress.current = true;
      let leaseHeld = false;
      setOfflineSyncing(true);
      try {
        leaseHeld = await acquirePosTabLease(
          binding.companyId,
          posDeviceId,
          binding.register.code,
          offlineTabOwnerId.current,
        );
        if (!leaseHeld) return;
        const syncingSale: OfflinePosSale = {
          ...first,
          status: "syncing",
          lastError: undefined,
          lastErrorCode: undefined,
          nextRetryAt: undefined,
        };
        await updateOfflinePosSale(syncingSale);
        setOfflineSales((current) => current.map((sale) => sale.id === first.id ? syncingSale : sale));
        const operations = await listOfflinePosOperations(binding.companyId);
        const savedOperation = operations.find((operation) => operation.operationId === (first.operationId || first.id));
        if (!savedOperation) throw new Error("The queued Supermarket sale is missing its signed outbox record.");
        const {
          state: _state,
          lastError: _lastError,
          signature: _signature,
          ...unsignedOperation
        } = savedOperation;
        const signingKey = await getPosDeviceSigningPrivateKey(binding.companyId, posDeviceId);
        const signedOperation = await signPosSyncOperation({
          ...unsignedOperation,
          payload: buildOfflinePosSyncRequestData(syncingSale),
        }, signingKey);
        const response = await pushPosOfflineOperations(binding, sessionToken, [signedOperation]);
        const result = response.results.find((item) => item.operationId === signedOperation.operationId);
        if (!result) throw new Error("The sync service did not return a result for the queued Supermarket sale.");
        if (result.status !== "synced") {
          const error = new Error(result.error?.message || "The server did not accept the offline Supermarket sale.");
          Object.assign(error, {
            code: result.error?.code,
            status: result.status === "needs_review" ? 409 : 408,
          });
          throw error;
        }
        const invoice = result.result || {};
        const syncedSale: OfflinePosSale = {
          ...syncingSale,
          status: "synced",
          invoiceId: String(invoice._id || invoice.id || ""),
          invoiceNumber: String(invoice.invoiceNumber || invoice.referenceNo || ""),
          lastError: undefined,
          lastErrorCode: undefined,
        };
        await updateOfflinePosSale(syncedSale);
        setOfflineSales((current) => current.map((sale) => sale.id === first.id ? syncedSale : sale));
        setOfflineStatusError("");
        setOfflineQueueDialogOpen(false);
      } catch (error) {
        const code = String((error as { code?: string; response?: { data?: { code?: string } } })?.code
          || (error as { response?: { data?: { code?: string } } })?.response?.data?.code
          || "");
        const status = Number((error as { status?: number; response?: { status?: number } })?.status
          || (error as { response?: { status?: number } })?.response?.status) || 0;
        const authExpired = code.startsWith("POS_SESSION_") || code.startsWith("POS_USER_");
        const retryable = status === 0 || status === 408 || status === 429 || status >= 500;
        const attempts = Number(first.syncAttempts || 0) + 1;
        const retryDelay = Math.min(5 * 60_000, 2_000 * (2 ** Math.min(attempts - 1, 8)));
        const failedSale: OfflinePosSale = {
          ...first,
          status: retryable || authExpired ? "queued" : "review",
          syncAttempts: attempts,
          lastErrorCode: code || undefined,
          ...(retryable && !authExpired ? { nextRetryAt: new Date(Date.now() + retryDelay).toISOString() } : {}),
          lastError: getErrorMessage(error),
        };
        try {
          await updateOfflinePosSale(failedSale);
          setOfflineSales((current) => current.map((sale) => sale.id === first.id ? failedSale : sale));
          setOfflineStatusError(failedSale.lastError || "");
        } catch (storageError) {
          console.error("Could not save Supermarket offline sync status:", storageError);
          setOfflineStatusError(title("offlineQueueUpdateFailed", "Sync status could not be saved. Do not clear browser data."));
        }
        if (authExpired) offlineSyncAuthBlockedToken.current = sessionToken;
      } finally {
        if (leaseHeld) {
          try {
            await releasePosTabLease(binding.companyId, binding.register.code, offlineTabOwnerId.current);
          } catch (error) {
            console.error("Could not release the Supermarket POS sync lock:", error);
          }
        }
        offlineSyncInProgress.current = false;
        setOfflineSyncing(false);
      }
    };
    void syncNext();
  }, [
    binding,
    isOnline,
    offlineCashierId,
    offlineQueueLoadFailed,
    offlineSales,
    offlineSyncing,
    posDeviceId,
    sessionToken,
  ]);
  const canTakePayment = can("pos.payment.take");
  const paymentFlowQuery = useQuery({
    queryKey: ["supermarketTillPaymentFlow", binding?.companyId, binding?.register.id],
    queryFn: () => getSupermarketTillPaymentFlow(binding!, sessionToken!),
    enabled: isOnline && hasActiveSession && canTakePayment && Boolean(selectedStore && access?.shift),
    staleTime: 15_000,
  });
  const pendingSalesQuery = useQuery({
    queryKey: ["supermarketTillPendingSales", binding?.companyId, binding?.register.id, access?.shift?.id],
    queryFn: () => getSupermarketTillPendingShiftSales(binding!, sessionToken!, access!.shift!.id),
    enabled: isOnline && hasActiveSession
      && canTakePayment
      && paymentFlowQuery.data?.paymentFlow === "PAYMENTS_V2"
      && Boolean(selectedStore && access?.shift),
    retry: false,
    staleTime: 5_000,
  });
  const customerSearchQuery = useQuery({
    queryKey: ["supermarketTillCustomers", binding?.companyId, binding?.register.id, selectedWarehouseId, customerSearch.trim()],
    queryFn: () => {
      if (!binding || !sessionToken || !selectedStore) throw new Error("The POS session or store is unavailable.");
      return searchSupermarketTillCustomers(binding, sessionToken, customerSearch.trim(), selectedStore.id);
    },
    enabled: isOnline && checkoutOpen && !pendingPaymentSale && Boolean(hasActiveSession && selectedStore && customerSearch.trim().length >= 2),
    retry: false,
    staleTime: 10_000,
  });
  const paymentOptions = useMemo(
    () => isOnline
      ? getSupermarketPaymentOptions(paymentFlowQuery.data)
        .filter((option) => !option.requiresCustomer || Boolean(selectedCustomer))
      : [{
        method: "CASH" as const,
        label: title("offlineCash", "Cash (offline)"),
        requiresReference: false,
        referenceLabel: title("paymentReference", "Payment reference"),
        requiresCustomer: false,
      }],
    [isOnline, paymentFlowQuery.data, selectedCustomer],
  );
  const splitPaymentOptions = paymentOptions.filter(
    (option): option is SupermarketSplitPaymentOption => isSplitPaymentMethod(option.method),
  );
  const discountSettingsQuery = useQuery({
    queryKey: ["supermarketTillDiscountSettings", binding?.companyId, binding?.register.id, selectedWarehouseId],
    queryFn: () => getSupermarketTillDiscountSettings(binding!, sessionToken!, selectedWarehouseId),
    enabled: isOnline && hasActiveSession && canDiscount && Boolean(selectedStore && access?.shift),
    staleTime: 15_000,
  });

  const heldBasketStorageKey = selectedStore && binding
    ? `supermarket-till-held-baskets:v1:${binding.companyId}:${binding.register.id}:${selectedStore.id}`
    : "";
  const activeBasketContext = selectedStore
    ? `${binding?.companyId}:${binding?.register.id}:${selectedStore.id}:${access?.shift?.id || ""}`
    : "";
  const offlineSnapshotValid = Boolean(
    offlineSnapshot?.capability
    && offlineSnapshot.offlinePolicy.enabled
    && Date.parse(offlineSnapshot.expiresAt) > Date.now()
    && (!offlineSnapshot.offlinePolicy.requiresFiscalSubmission
      || offlineSnapshot.offlinePolicy.provisionalFiscalReceiptsAllowed),
  );
  const offlineRegisterSales = offlineSales.filter((sale) => (
    sale.companyId === binding?.companyId
    && sale.deviceId === posDeviceId
    && sale.registerId === binding?.register.code
    && sale.cashierId === offlineCashierId
    && sale.kind !== "cash_movement"
    && sale.kind !== "restaurant"
  ));
  const offlineSnapshotSales = offlineRegisterSales.filter((sale) => (
    sale.requestData.offlineSnapshotCapability === offlineSnapshot?.capability
  ));
  const offlineUsedValue = offlineSnapshotSales
    .filter((sale) => sale.status !== "failed")
    .reduce((sum, sale) => sum + Math.max(0, Number(sale.total) || 0), 0);
  const offlineQueuedSales = offlineRegisterSales.filter((sale) => sale.status !== "synced");
  const offlineWarehouseQueuedSales = offlineQueuedSales.filter((sale) => (
    String(sale.requestData.warehouseId || "") === String(selectedWarehouseId || "")
  ));
  const offlineReservedByProduct = new Map<string, number>();
  const offlineReservedByBatch = new Map<string, number>();
  for (const sale of offlineWarehouseQueuedSales) {
    const items = Array.isArray(sale.requestData.items) ? sale.requestData.items : [];
    for (const item of items) {
      const productId = String(item?.productId || "");
      const quantity = Number(item?.quantity);
      if (productId && Number.isFinite(quantity) && quantity > 0) {
        offlineReservedByProduct.set(productId, (offlineReservedByProduct.get(productId) || 0) + quantity);
      }
      for (const allocation of Array.isArray(item?.batchAllocations) ? item.batchAllocations : []) {
        const batchId = String(allocation?.batchId || "");
        const batchQuantity = Number(allocation?.quantity);
        if (batchId && Number.isFinite(batchQuantity) && batchQuantity > 0) {
          offlineReservedByBatch.set(batchId, (offlineReservedByBatch.get(batchId) || 0) + batchQuantity);
        }
      }
    }
  }
  const offlineProducts = (offlineSnapshot?.products || []).map((product) => {
    const currentStock = Math.max(0, Number(product.currentStock || 0) - (offlineReservedByProduct.get(product._id) || 0));
    return {
      ...product,
      currentStock,
      isAvailable: product.isStockable === false || currentStock > 0,
    };
  });
  const offlineProductsById = new Map(offlineProducts.map((product) => [product._id, product]));
  const effectiveBasketItems = isOnline ? basketItems : basketItems.map((item) => ({
    ...item,
    product: offlineProductsById.get(item.product._id) || item.product,
  }));
  const basketTotals = calculateSupermarketBasketTotals(effectiveBasketItems);
  const offlineSnapshotAgeMs = offlineSnapshot ? Math.max(0, Date.now() - Date.parse(offlineSnapshot.issuedAt)) : null;
  const effectivePaymentFlow = paymentFlowQuery.data?.paymentFlow || offlineSnapshot?.paymentFlow;
  useEffect(() => {
    if (isOnline) return;
    setSelectedCustomer(null);
    setCartDiscountPct("");
    setCartDiscountReason("");
    setDiscountQuote(null);
    setDiscountApprovalRequest(null);
    setPaymentMethod("CASH");
    setSplitTenderEnabled(false);
    setSplitTenderLines([]);
    setPaymentReference("");
    setPayerPhone("");
    setConfirmMobilePayment(false);
  }, [isOnline]);
  const basketQuoteItems = basketItems.map((item) => ({
    productId: item.product._id,
    quantity: item.quantityUnits / SUPERMARKET_QUANTITY_SCALE,
  }));
  const basketFingerprint = JSON.stringify({ context: activeBasketContext, items: basketQuoteItems });
  const activeServerQuote = serverQuote?.fingerprint === basketFingerprint ? serverQuote.quote : null;
  const discountRequestPayload = activeServerQuote && selectedStore
    ? {
      items: activeServerQuote.lines.map((line) => ({
        productId: line.productId,
        quantity: line.quantity,
        unitPrice: line.unitPrice,
        catalogUnitPrice: line.unitPrice,
        discountPct: 0,
        discountReason: "",
      })),
      warehouseId: selectedStore.id,
      cartDiscountPct: Number(cartDiscountPct) || 0,
      cartDiscountReason,
    }
    : null;
  const discountRequestFingerprint = discountRequestPayload ? JSON.stringify(discountRequestPayload) : "";
  const activeDiscountQuote = discountQuote?.fingerprint === discountRequestFingerprint ? discountQuote : null;
  const activeDiscountApprovalRequest = discountApprovalRequest?.fingerprint === discountRequestFingerprint
    ? discountApprovalRequest
    : null;

  useEffect(() => {
    setHeldBaskets([]);
    setHeldBasketsError("");
    setHeldBasketsReady(false);
    if (!heldBasketStorageKey) {
      setHeldBasketsReady(true);
      return;
    }
    try {
      const saved = window.localStorage.getItem(heldBasketStorageKey);
      if (!saved) {
        setHeldBasketsReady(true);
        return;
      }
      const parsed: unknown = JSON.parse(saved);
      if (!Array.isArray(parsed) || !parsed.every(isHeldSupermarketBasket)) {
        throw new Error("Saved baskets contain invalid data. Clear browser storage or contact support.");
      }
      setHeldBaskets(parsed);
    } catch (error) {
      setHeldBasketsError(error instanceof Error ? error.message : "Saved baskets could not be loaded.");
    } finally {
      setHeldBasketsReady(true);
    }
  }, [heldBasketStorageKey]);
  const basketFingerprintRef = useRef(basketFingerprint);
  const discountFingerprintRef = useRef(discountRequestFingerprint);
  const approvalManagersQuery = useQuery({
    queryKey: ["supermarketTillDiscountApprovalManagers", binding?.companyId, binding?.register.id],
    queryFn: () => listEligibleApprovalManagers("discount"),
    enabled: hasActiveSession
      && canDiscount
      && Boolean(selectedStore && accessQuery.data?.shift)
      && Boolean(activeDiscountApprovalRequest),
    staleTime: 15_000,
  });
  useEffect(() => {
    if (paymentOptions.some((option) => option.method === paymentMethod)) return;
    setPaymentMethod(paymentOptions[0]?.method || "");
  }, [paymentMethod, paymentOptions]);
  useEffect(() => {
    if (pendingPaymentSale || pendingSalesQuery.isPending || !pendingSalesQuery.data) return;
    const pending = [
      ...pendingSalesQuery.data.unpaidSales,
      ...pendingSalesQuery.data.salesWithMoneyReceived,
      ...pendingSalesQuery.data.pendingProviderSales,
    ].find((sale) => sale.saleId !== completedSale?.id);
    if (!pending) return;
    const providerPending = pendingSalesQuery.data.pendingProviderSales.some((sale) => sale.saleId === pending.saleId);
    const unresolvedPayment = pending.paymentSummary.some((payment) => (
      ["PENDING", "PENDING_VERIFICATION", "UNMATCHED_SUCCESS"].includes(payment.status.toUpperCase())
    ));
    setPendingPaymentSale({
      id: pending.saleId,
      referenceNo: pending.referenceNo,
      total: pending.totalAmount,
      balanceDue: pending.balanceDue,
      canComplete: pending.canComplete,
      canTakeRemaining: pending.canTakeRemaining,
      needsManagerReview: providerPending
        || unresolvedPayment
        || (!pending.canComplete && !pending.canTakeRemaining),
    });
  }, [completedSale?.id, pendingPaymentSale, pendingSalesQuery.data, pendingSalesQuery.isPending]);
  useEffect(() => {
    if (completedSale) {
      void queryClient.invalidateQueries({ queryKey: ["supermarketTillPendingSales"] });
    }
  }, [completedSale, queryClient]);
  const serverQuoteLines = new Map(((isOnline ? activeServerQuote?.lines : null) || []).map((line) => [line.productId, line]));
  const displayedSubtotal = isOnline ? activeServerQuote?.totals.subtotal ?? basketTotals.subtotal : basketTotals.subtotal;
  const displayedTax = isOnline
    ? activeDiscountQuote?.totalTax ?? activeServerQuote?.totals.tax ?? basketTotals.tax
    : basketTotals.tax;
  const displayedTotal = isOnline
    ? activeDiscountQuote?.grandTotal ?? activeServerQuote?.totals.total ?? basketTotals.total
    : basketTotals.total;
  const currentProductQuantity = quantityProduct
    ? basketItems.find((item) => item.product._id === quantityProduct.product._id)?.quantityUnits || 0
    : 0;
  const enteredQuantityUnits = parseSupermarketQuantity(quantityInput);
  const nextQuantityUnits = quantityProduct && enteredQuantityUnits !== null
    ? quantityProduct.mode === "add" ? currentProductQuantity + enteredQuantityUnits : enteredQuantityUnits
    : null;
  const productStockUnits = quantityProduct
    ? parseSupermarketQuantity(String(quantityProduct.product.currentStock)) || 0
    : 0;
  const quantityExceedsStock = Boolean(
    quantityProduct
    && quantityProduct.product.isStockable !== false
    && nextQuantityUnits !== null
    && nextQuantityUnits > productStockUnits,
  );

  useEffect(() => {
    if (!activeBasketContext) return;
    if (!basketContextRef.current) {
      basketContextRef.current = activeBasketContext;
      return;
    }
    if (basketContextRef.current !== activeBasketContext) {
      basketContextRef.current = activeBasketContext;
      setBasketItems([]);
      setServerQuote(null);
      setDiscountQuote(null);
      setDiscountApprovalRequest(null);
      setQuantityProduct(null);
      setBasketNotice(title("basketContextChanged", "Register, store, or shift changed. The previous basket was cleared; scan items again."));
    }
  }, [activeBasketContext]);

  useEffect(() => {
    if (basketFingerprintRef.current === basketFingerprint) return;
    basketFingerprintRef.current = basketFingerprint;
    quoteRequestRef.current += 1;
    setQuoteBusy(false);
    setQuoteError("");
    setServerQuote(null);
    setDiscountQuote(null);
    setDiscountApprovalRequest(null);
    setDiscountMessage("");
  }, [basketFingerprint]);

  useEffect(() => {
    if (discountFingerprintRef.current === discountRequestFingerprint) return;
    discountFingerprintRef.current = discountRequestFingerprint;
    setDiscountQuote(null);
    setDiscountApprovalRequest(null);
    setDiscountMessage("");
  }, [discountRequestFingerprint]);

  function persistHeldBaskets(next: HeldSupermarketBasket[]): boolean {
    if (!heldBasketStorageKey) {
      setHeldBasketsError(title("heldBasketStorageUnavailable", "Saved baskets are unavailable until this register and store are verified."));
      return false;
    }
    try {
      window.localStorage.setItem(heldBasketStorageKey, JSON.stringify(next));
      setHeldBaskets(next);
      setHeldBasketsError("");
      return true;
    } catch (error) {
      setHeldBasketsError(error instanceof Error ? error.message : title("heldBasketSaveFailed", "Saved baskets could not be stored in this browser."));
      return false;
    }
  }

  function makeHeldBasket(items: SupermarketBasketItem[], number: number): HeldSupermarketBasket {
    const id = globalThis.crypto?.randomUUID?.()
      || `held-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    return {
      id,
      heldAt: new Date().toISOString(),
      label: heldBasketLabel(items, number),
      storeId: selectedStore?.id || "",
      items: items.map((item) => ({
        ...item,
        serialNumbers: item.serialNumbers ? [...item.serialNumbers] : undefined,
      })),
      cartDiscountPct,
      cartDiscountReason,
    };
  }

  function resetActiveBasket(notice: string) {
    quoteRequestRef.current += 1;
    setBasketItems([]);
    setServerQuote(null);
    setQuoteBusy(false);
    setQuoteError("");
    setCartDiscountPct("");
    setCartDiscountReason("");
    setDiscountQuote(null);
    setDiscountApprovalRequest(null);
    setDiscountMessage("");
    setBasketNotice(notice);
  }

  function holdCurrentBasket() {
    if (!basketItems.length || pendingPaymentSale || checkoutBusy || !heldBasketsReady || heldBasketsError) return;
    if (heldBaskets.length >= 100) {
      setBasketNotice(title("heldBasketLimit", "This register already has 100 saved baskets. Recall or remove one before holding another."));
      return;
    }
    if (!persistHeldBaskets([...heldBaskets, makeHeldBasket(basketItems, heldBaskets.length + 1)])) return;
    resetActiveBasket(title("basketHeld", "Basket saved. Stock is not reserved; review and recheck prices before checkout."));
  }

  function recallHeldBasket(held: HeldSupermarketBasket) {
    if (pendingPaymentSale || checkoutBusy || held.storeId !== selectedStore?.id) {
      setBasketNotice(title("heldBasketContextMismatch", "This saved basket belongs to a different store or the payment in progress must be resolved first."));
      return;
    }
    const remaining = heldBaskets.filter((candidate) => candidate.id !== held.id);
    if (basketItems.length) {
      if (remaining.length >= 100) {
        setBasketNotice(title("heldBasketLimit", "There is no room to save the current basket before recalling another."));
        return;
      }
      remaining.push(makeHeldBasket(basketItems, heldBaskets.length));
    }
    if (!persistHeldBaskets(remaining)) return;
    setBasketItems(held.items.map((item) => ({
      ...item,
      serialNumbers: item.serialNumbers ? [...item.serialNumbers] : undefined,
    })));
    setServerQuote(null);
    setQuoteBusy(false);
    setQuoteError("");
    setCartDiscountPct(held.cartDiscountPct);
    setCartDiscountReason(held.cartDiscountReason);
    setDiscountQuote(null);
    setDiscountApprovalRequest(null);
    setDiscountMessage("");
    setBasketNotice(title("basketRecalled", "Basket recalled. Check its current server price and stock, then reapply any discount."));
    setHeldBasketDialogOpen(false);
  }

  function clearActiveBasket() {
    if (pendingPaymentSale || checkoutBusy) return;
    resetActiveBasket(title("basketCleared", "Basket cleared."));
    setClearBasketConfirmOpen(false);
  }

  function isWeighedProduct(product: SupermarketTillProduct): boolean {
    return /^(kg|g|gram|grams|kilogram|kilograms)$/i.test(String(product.unit || "").trim());
  }

  function openQuantityDialog(product: SupermarketTillProduct, mode: "add" | "edit") {
    if (pendingPaymentSale) return;
    setQuantityProduct({ product, mode });
    setQuantityInput(mode === "edit"
      ? formatSupermarketQuantity(basketItems.find((item) => item.product._id === product._id)?.quantityUnits || 0)
      : "");
    setQuantityError("");
    setBasketNotice("");
  }

  function addOrEditQuantity(product: SupermarketTillProduct, quantityUnits: number, mode: "add" | "edit"): boolean {
    if (pendingPaymentSale) return false;
    const current = basketItems.find((item) => item.product._id === product._id);
    if (current && !sameSupermarketBasketPrice(current.product, product)) {
      setBasketNotice(title("basketPriceChanged", "The catalog price, tax, or unit changed. Remove this line and add the product again to review the new price."));
      return false;
    }
    const nextUnits = mode === "edit"
      ? quantityUnits
      : (current?.quantityUnits || 0) + quantityUnits;
    const stockUnits = parseSupermarketQuantity(String(product.currentStock)) || 0;
    if (nextUnits > Number.MAX_SAFE_INTEGER
      || (product.isStockable !== false && nextUnits > stockUnits)) {
      setBasketNotice(title("stockShortage", "The requested quantity is greater than the available stock at this store."));
      return false;
    }
    if (!Number.isSafeInteger(nextUnits) || nextUnits <= 0) {
      setBasketNotice(title("quantityInvalid", "Enter a positive quantity with no more than four decimal places."));
      return false;
    }
    setBasketItems((items) => {
      const currentIndex = items.findIndex((item) => item.product._id === product._id);
      if (currentIndex < 0) return [...items, { product, quantityUnits: nextUnits }];
      return items.map((item, index) => index === currentIndex
        ? { ...item, product, quantityUnits: nextUnits }
        : item);
    });
    setBasketNotice("");
    return true;
  }

  function addProduct(product: SupermarketTillProduct) {
    if (pendingPaymentSale) {
      setBasketNotice(title("pendingSaleNeedsReview", "Resolve the pending payment before changing the basket."));
      return;
    }
    setCompletedSale(null);
    if (isWeighedProduct(product)) {
      openQuantityDialog(product, "add");
      return;
    }
    addOrEditQuantity(product, SUPERMARKET_QUANTITY_SCALE, "add");
  }

  function submitMeasuredQuantity() {
    if (pendingPaymentSale) return;
    if (!quantityProduct || enteredQuantityUnits === null || enteredQuantityUnits <= 0) {
      setQuantityError(title("quantityInvalid", "Enter a positive quantity with no more than four decimal places."));
      return;
    }
    if (quantityExceedsStock) {
      setQuantityError(title("stockShortage", "The requested quantity is greater than the available stock at this store."));
      return;
    }
    if (addOrEditQuantity(quantityProduct.product, enteredQuantityUnits, quantityProduct.mode)) {
      setQuantityProduct(null);
      setScannerFocusRequest((request) => request + 1);
    }
  }

  function adjustDiscreteQuantity(item: SupermarketBasketItem, delta: number) {
    if (pendingPaymentSale) return;
    if (item.quantityUnits + delta <= 0) return;
    if (item.product.isStockable !== false) {
      const stockUnits = parseSupermarketQuantity(String(item.product.currentStock)) || 0;
      if (item.quantityUnits + delta > stockUnits) {
        setBasketNotice(title("stockShortage", "The requested quantity is greater than the available stock at this store."));
        return;
      }
    }
    setBasketItems((items) => items.map((current) => current.product._id === item.product._id
      ? { ...current, quantityUnits: current.quantityUnits + delta }
      : current));
    setBasketNotice("");
  }

  function removeProduct(productId: string) {
    if (pendingPaymentSale) return;
    setBasketItems((items) => items.filter((item) => item.product._id !== productId));
    setBasketNotice("");
    setScannerFocusRequest((request) => request + 1);
  }

  async function requestServerQuote() {
    if (!isOnline || !binding || !sessionToken || !selectedStore || !basketItems.length) return;
    const fingerprint = basketFingerprint;
    const requestId = quoteRequestRef.current + 1;
    quoteRequestRef.current = requestId;
    setQuoteBusy(true);
    setQuoteError("");
    setServerQuote(null);
    setDiscountQuote(null);
    setDiscountApprovalRequest(null);
    setDiscountMessage("");
    try {
      const quote = await getSupermarketTillQuote(binding, sessionToken, {
        warehouseId: selectedStore.id,
        items: basketQuoteItems,
      });
      if (quoteRequestRef.current === requestId) setServerQuote({ fingerprint, quote });
    } catch (error) {
      if (quoteRequestRef.current === requestId) setQuoteError(getErrorMessage(error));
    } finally {
      if (quoteRequestRef.current === requestId) setQuoteBusy(false);
    }
  }

  async function applyBasketDiscount(managerApprovalId?: string) {
    if (!isOnline || !binding || !sessionToken || !discountRequestPayload || !canDiscount) return;
    const discountPct = Number(cartDiscountPct);
    const reasons = discountSettingsQuery.data?.discountReasons || [];
    if (!discountSettingsQuery.data?.features.manualDiscounts) {
      setDiscountMessage(title("discountsDisabled", "Manual discounts are disabled for this register."));
      return;
    }
    if (!Number.isFinite(discountPct) || discountPct <= 0 || discountPct > 100) {
      setDiscountMessage(title("discountPercentInvalid", "Enter a discount percentage greater than 0 and no more than 100."));
      return;
    }
    if (!reasons.some((reason) => reason.toLocaleLowerCase() === cartDiscountReason.trim().toLocaleLowerCase())) {
      setDiscountMessage(title("discountReasonRequired", "Choose a configured discount reason."));
      return;
    }

    setDiscountBusy(true);
    setDiscountMessage("");
    try {
      const result = await applySupermarketTillDiscount(
        binding,
        sessionToken,
        {
          ...discountRequestPayload,
          ...(managerApprovalId ? { managerApprovalId } : {}),
        },
      );
      if (result.status === "APPROVAL_REQUIRED" && !managerApprovalId) {
        setDiscountQuote(null);
        setDiscountApprovalRequest({
          context: result.approvalContext,
          fingerprint: discountRequestFingerprint,
        });
        setDiscountMessage(result.message || title("managerApprovalRequired", "A manager must approve this discount before it is applied."));
        return;
      }
      if (result.status !== "APPLIED") {
        throw new Error(result.message || title("discountApplyFailed", "The server could not apply this discount."));
      }
      setDiscountQuote({
        fingerprint: discountRequestFingerprint,
        grandTotal: result.quote.totals.grandTotal,
        totalTax: result.quote.totals.totalTax,
        discountAmount: result.quote.totals.discountAmount,
        ...(managerApprovalId ? { managerApprovalId } : {}),
      });
      setDiscountApprovalRequest(null);
      setDiscountMessage(title("discountApplied", "Server-calculated discount applied.")
        + (managerApprovalId ? ` ${title("managerApproved", "Manager approval recorded.")}` : ""));
    } catch (error) {
      setDiscountMessage(getErrorMessage(error));
    } finally {
      setDiscountBusy(false);
    }
  }

  async function requestDiscountApproval() {
    if (!activeDiscountApprovalRequest || !discountManagerId) return;
    setDiscountBusy(true);
    try {
      const approvalId = await requestRemoteApproval(
        "discount",
        activeDiscountApprovalRequest.context,
        discountManagerId,
      );
      await applyBasketDiscount(approvalId);
    } catch (error) {
      setDiscountMessage(getErrorMessage(error));
    } finally {
      setDiscountBusy(false);
    }
  }

  function buildSalePayload(): SupermarketTillSalePayload | null {
    if (!activeServerQuote || !selectedStore) return null;
    const items = activeServerQuote.lines.map((line) => ({
      productId: line.productId,
      quantity: line.quantity,
      unitPrice: line.unitPrice,
      catalogUnitPrice: line.unitPrice,
      ...(line.tracking.batches.length
        ? {
          batchAllocations: line.tracking.batches.map((batch) => ({
            batchId: batch.batchId,
            quantity: batch.quantity,
          })),
        }
        : {}),
      ...(line.tracking.serialNumbers.length
        ? { serialNumbers: line.tracking.serialNumbers }
        : {}),
    }));
    if (!items.length) return null;

    return {
      warehouseId: selectedStore.id,
      items,
      ...(selectedCustomer
        ? {
          clientId: selectedCustomer.id,
          clientInfo: {
            name: selectedCustomer.name,
            ...(selectedCustomer.phone ? { contact: { phone: selectedCustomer.phone } } : {}),
          },
        }
        : {}),
      ...(activeDiscountQuote
        ? {
          cartDiscountPct: Number(cartDiscountPct),
          cartDiscountReason,
          ...(activeDiscountQuote.managerApprovalId
            ? {
              managerApprovalId: activeDiscountQuote.managerApprovalId,
              discountApprovalScope: "DISCOUNT_APPLICATION" as const,
            }
            : {}),
        }
        : {}),
    };
  }

  function buildOfflineSalePayload(snapshot: SupermarketOfflineSnapshot): SupermarketTillSalePayload | null {
    if (!selectedStore || !effectiveBasketItems.length) return null;
    const now = new Date();
    const reservedBatches = new Map(offlineReservedByBatch);
    const items: SupermarketTillSalePayload["items"] = [];
    for (const item of effectiveBasketItems) {
      const { product } = item;
      if (!offlineProductsById.has(product._id) || product.offlineSellable === false || product.trackingType === "serial") return null;
      const quantity = item.quantityUnits / SUPERMARKET_QUANTITY_SCALE;
      if (!Number.isFinite(quantity) || quantity <= 0
        || (product.isStockable !== false && quantity > product.currentStock)) return null;
      if (product.trackingType === "batch") {
        const allocations = allocateOfflineBatches(
          snapshot.batchesByProduct[product._id] || [],
          quantity,
          reservedBatches,
          now,
        );
        if (!allocations) return null;
        allocations.forEach((allocation) => reservedBatches.set(
          allocation.batchId,
          (reservedBatches.get(allocation.batchId) || 0) + allocation.quantity,
        ));
        items.push({
          productId: product._id,
          quantity,
          unitPrice: product.sellingPrice,
          catalogUnitPrice: product.sellingPrice,
          batchAllocations: allocations,
        });
      } else {
        items.push({
          productId: product._id,
          quantity,
          unitPrice: product.sellingPrice,
          catalogUnitPrice: product.sellingPrice,
        });
      }
    }
    return { warehouseId: selectedStore.id, items };
  }

  async function submitCheckout() {
    const paymentFlow = paymentFlowQuery.data?.paymentFlow || offlineSnapshot?.paymentFlow;
    if (!binding || !sessionToken || !paymentFlow) return;
    if (pendingPaymentSale?.needsManagerReview) {
      setCheckoutError(title("pendingSaleManagerReview", "This pending sale has an unconfirmed payment. Ask a manager to review it before continuing."));
      return;
    }
    if (pendingPaymentSale && !pendingPaymentSale.canComplete && !pendingPaymentSale.canTakeRemaining) {
      setCheckoutError(title("pendingSaleManagerReview", "This pending sale must be reviewed by a manager before continuing."));
      return;
    }
    if (isOnline && !pendingPaymentSale && !activeServerQuote) {
      setCheckoutError(title("serverQuoteRequired", "Check the server price and stock before taking payment."));
      return;
    }
    if (isOnline && !pendingPaymentSale && Number(cartDiscountPct) > 0 && !activeDiscountQuote) {
      setCheckoutError(title("discountMustBeApproved", "Apply and approve the configured discount before taking payment."));
      return;
    }
    if (!isOnline && (!offlineSnapshotValid || offlineQueueLoadFailed || offlineCashierId !== access?.cashier.id)) {
      setCheckoutError(title("offlineSnapshotUnavailable", "A valid signed offline snapshot and saved cashier context are required. No sale was recorded."));
      return;
    }
    if (!isOnline && (pendingPaymentSale || selectedCustomer || splitTenderEnabled || Number(cartDiscountPct) > 0 || activeDiscountQuote)) {
      setCheckoutError(title("offlineSaleRestricted", "Offline checkout supports walk-in cash sales only. Customer sales, discounts, split tenders, and pending payments require a connection."));
      return;
    }
    const needsPayment = !pendingPaymentSale?.canComplete;
    const selectedOption = needsPayment
      ? paymentOptions.find((option) => option.method === paymentMethod)
      : undefined;
    if (needsPayment && !selectedOption) {
      if (!splitTenderEnabled) {
        setCheckoutError(title("paymentMethodUnavailable", "No enabled payment method is available for this register."));
        return;
      }
    }
    if (needsPayment && !paymentMethod && !splitTenderEnabled) {
      setCheckoutError(title("paymentMethodUnavailable", "No enabled payment method is available for this register."));
      return;
    }
    if (needsPayment && !splitTenderEnabled && selectedOption?.requiresReference && !paymentReference.trim()) {
      setCheckoutError(title("paymentReferenceRequired", "Enter the required payment reference."));
      return;
    }
    if (needsPayment && !splitTenderEnabled && (paymentMethod === "MTN_MOMO" || paymentMethod === "AIRTEL_MONEY") && !confirmMobilePayment) {
      setCheckoutError(title("confirmMobilePaymentRequired", "Confirm that the mobile-money payment was received before continuing."));
      return;
    }

    const salePayload = pendingPaymentSale
      ? null
      : isOnline
        ? buildSalePayload()
        : offlineSnapshot
          ? buildOfflineSalePayload(offlineSnapshot)
          : null;
    if (isOnline && !pendingPaymentSale && !salePayload) {
      setCheckoutError(title("serverQuoteRequired", "Check the server price and stock before taking payment."));
      return;
    }
    const quotedTotal = pendingPaymentSale?.balanceDue ?? displayedTotal;
    if (!Number.isSafeInteger(quotedTotal) || quotedTotal < 0) {
      setCheckoutError(title("wholeRwfRequired", "Payment is blocked because the server total is not a whole-number RWF amount."));
      return;
    }
    if (splitTenderEnabled && paymentFlow !== "PAYMENTS_V2") {
      setCheckoutError(title("splitTenderNeedsV2", "Split tender requires the configured Payments V2 flow."));
      return;
    }
    let splitAllocations: PosPaymentAllocation[] = [];
    if (needsPayment && splitTenderEnabled) {
      const standardOptions = paymentOptions.filter((option) => (
        option.method !== "MTN_MOMO" && option.method !== "AIRTEL_MONEY"
      ));
      if (splitTenderLines.length < 2 || splitTenderLines.length > 10) {
        setCheckoutError(title("splitTenderLineCountInvalid", "A split payment needs between two and ten payment lines."));
        return;
      }
      splitAllocations = [];
      for (const line of splitTenderLines) {
        const option = standardOptions.find((candidate) => candidate.method === line.method);
        const amount = Number(line.amount);
        const lineTendered = line.method === "CASH" && line.tendered.trim()
          ? Number(line.tendered)
          : amount;
        if (!option || !Number.isSafeInteger(amount) || amount <= 0) {
          setCheckoutError(title("splitTenderAmountInvalid", "Choose an enabled payment method and enter a positive whole-RWF amount for every line."));
          return;
        }
        if (option.requiresReference && !line.reference.trim()) {
          setCheckoutError(title("paymentReferenceRequired", "Enter the required payment reference."));
          return;
        }
        if (!Number.isSafeInteger(lineTendered) || lineTendered < amount) {
          setCheckoutError(title("cashTenderedInvalid", "Cash tendered must be a whole-number amount at least equal to its allocated amount."));
          return;
        }
        splitAllocations.push({
          method: line.method,
          amount,
          ...(line.method === "CASH" ? { tendered: lineTendered } : {}),
          ...(line.reference.trim() ? { reference: line.reference.trim() } : {}),
        });
      }
      const allocatedTotal = splitAllocations.reduce((sum, allocation) => sum + allocation.amount, 0);
      if (!Number.isSafeInteger(allocatedTotal) || allocatedTotal !== quotedTotal) {
        setCheckoutError(title("splitTenderMustMatchTotal", "Payment line amounts must add up exactly to the amount due."));
        return;
      }
    }
    const tendered = paymentMethod === "CASH" ? Number(cashTendered || quotedTotal) : quotedTotal;
    if (needsPayment && !splitTenderEnabled && (!Number.isSafeInteger(tendered) || tendered < quotedTotal)) {
      setCheckoutError(title("cashTenderedInvalid", "Cash tendered must be a whole-number amount at least equal to the total due."));
      return;
    }

    setCheckoutBusy(true);
    setCheckoutError("");
    try {
      if (!isOnline) {
        const snapshot = offlineSnapshot;
        if (!snapshot || !salePayload) {
          throw new Error(title("offlineProductUnavailable", "One or more basket products are not supported by this signed offline catalog or have insufficient stock."));
        }
        if (paymentMethod !== "CASH" || splitTenderEnabled || selectedOption?.method !== "CASH") {
          throw new Error(title("offlineCashOnly", "Only one cash payment is available while this till is offline."));
        }
        if (snapshot.offlinePolicy.actions.cash_sales !== true) {
          throw new Error(title("offlineCashDisabled", "Cash sales are disabled by this register’s offline policy."));
        }
        const total = basketTotals.total;
        const tenderAmount = Number(cashTendered || total);
        const snapshotSales = offlineSnapshotSales.filter((sale) => sale.status !== "failed");
        if (!Number.isSafeInteger(total) || total <= 0
          || total > snapshot.offlinePolicy.maxSingleSaleRwf
          || snapshotSales.length + 1 > snapshot.offlinePolicy.maxSales
          || offlineUsedValue + total > snapshot.offlinePolicy.maxTotalValueRwf) {
          throw new Error(title("offlineSaleLimit", "This sale exceeds the signed offline amount or count limits."));
        }
        if (!Number.isSafeInteger(tenderAmount) || tenderAmount < total) {
          throw new Error(title("cashTenderedInvalid", "Cash tendered must be a whole-number amount at least equal to the total due."));
        }
        const receiptNumber = findAvailableOfflineReceiptNumber(
          snapshot.receiptNumbers,
          new Set(offlineSales.map((sale) => String(sale.requestData.offlineReceiptNumber || "")).filter(Boolean)),
        );
        if (!receiptNumber) {
          throw new Error(title("offlineReceiptNumbersExhausted", "The signed offline receipt numbers are exhausted. Reconnect and refresh the snapshot."));
        }
        const id = crypto.randomUUID();
        const createdAt = new Date().toISOString();
        const requestData = {
          ...salePayload,
          registerId: binding.register.code,
          deviceId: posDeviceId,
          paymentMethod: "cash",
          paymentAmount: total,
          payments: [{ paymentMethod: "cash", amount: total, tendered: tenderAmount }],
          displayTotal: total,
          offlineSnapshotCapability: snapshot.capability,
          offlineReceiptNumber: receiptNumber,
          offlineSaleId: id,
          offlineOperationId: id,
          offlineCreatedAt: createdAt,
          offlinePaymentFlow: snapshot.paymentFlow,
        };
        const committedSale = await queueOfflinePosSale({
          id,
          key: id,
          companyId: binding.companyId,
          cashierId: offlineCashierId,
          deviceId: posDeviceId,
          registerId: binding.register.code,
          createdAt,
          paymentFlow: snapshot.paymentFlow,
          total,
          currencyCode: "RWF",
          requestData,
          receiptSnapshot: {
            receiptType: "PROVISIONAL_NOT_A_TAX_INVOICE",
            createdAt,
            cashierId: offlineCashierId,
            registerName: access?.register.name || binding.register.name,
            warehouseName: selectedStore?.name || "Store",
            customerName: "Walk-in customer",
            paymentMethod: "cash",
            cashReceived: tenderAmount,
            changeDue: tenderAmount - total,
            items: salePayload.items.map((item) => {
              const product = offlineProductsById.get(item.productId);
              const lineTotals = product
                ? calculateSupermarketLine(product, Math.round(item.quantity * SUPERMARKET_QUANTITY_SCALE))
                : null;
              return {
                productId: item.productId,
                description: product?.name || item.productId,
                quantity: item.quantity,
                unit: product?.unit || "",
                unitPrice: item.unitPrice,
                taxRate: product?.taxRate || 0,
                taxCode: product?.taxCode || "A",
                ...(lineTotals ? { subtotal: lineTotals.subtotal, tax: lineTotals.tax, total: lineTotals.total } : {}),
              };
            }),
            subtotal: basketTotals.subtotal,
            discount: 0,
            tax: basketTotals.tax,
            total,
          },
          status: "queued",
        }, { appVersion: POS_APP_VERSION });
        setOfflineSales((current) => [...current, committedSale]);
        void registerPosOutboxBackgroundSync();
        setCompletedSale(null);
        setSelectedCustomer(null);
        setBasketItems([]);
        setServerQuote(null);
        setDiscountQuote(null);
        setCartDiscountPct("");
        setCartDiscountReason("");
        setCheckoutOpen(false);
        setBasketNotice("");
        setScannerFocusRequest((request) => request + 1);
        return;
      }
      if (paymentFlow === "LEGACY") {
        if (!salePayload) throw new Error(title("serverQuoteRequired", "Check the server price and stock before taking payment."));
        if (paymentMethod === "MTN_MOMO" || paymentMethod === "AIRTEL_MONEY") {
          throw new Error(title("mobileMoneyNeedsV2", "Mobile-money checkout requires the configured Payments V2 flow."));
        }
        const legacyMethod: NonNullable<SupermarketTillSalePayload["paymentMethod"]> =
          paymentMethod === "CASH" ? "cash"
            : paymentMethod === "CARD" ? "card"
              : paymentMethod === "BANK_TRANSFER" ? "bank_transfer"
                : "cheque";
        const paymentAmount = paymentMethod === "CASH" ? tendered : quotedTotal;
        const payload = {
          ...salePayload,
          paymentMethod: legacyMethod,
          payments: [{
            paymentMethod: legacyMethod,
            amount: paymentAmount,
            ...(paymentReference.trim() ? { reference: paymentReference.trim() } : {}),
          }],
        };
        const requestKey = await getPosRequestIdempotencyKey("POST", "/pos/supermarket/checkout", payload);
        const sale = await createSupermarketTillSale(binding, sessionToken, payload, requestKey);
        const id = String(sale.id || sale._id || "");
        if (!id) {
          throw new Error(title("saleReferenceMissing", "The sale response did not include a reference. Retry this same checkout so its idempotent result can be recovered."));
        }
        finishCheckout({
          id,
          referenceNo: sale.referenceNo || id,
          total: Number(sale.totalAmount ?? quotedTotal),
        });
        return;
      }

      let pending = pendingPaymentSale;
      if (!pending) {
        if (!salePayload) throw new Error(title("serverQuoteRequired", "Check the server price and stock before taking payment."));
        const requestKey = await getPosRequestIdempotencyKey("POST", "/pos/supermarket/pending-sale", salePayload);
        const sale = await createSupermarketTillPendingSale(binding, sessionToken, salePayload, requestKey);
        const id = String(sale.id || sale._id || "");
        if (!id) {
          throw new Error(title("pendingSaleReferenceMissing", "The server did not return a pending-sale reference. Retry this same checkout to recover it safely."));
        }
        pending = {
          id,
          referenceNo: sale.referenceNo || id,
          total: Number(sale.totalAmount ?? quotedTotal),
          balanceDue: Number(sale.totalAmount ?? quotedTotal),
          canComplete: false,
          canTakeRemaining: true,
          needsManagerReview: false,
        };
        setPendingPaymentSale(pending);
        setCashTendered(String(Math.ceil(pending.balanceDue)));
        if (!Number.isSafeInteger(pending.total) || pending.total < 0) {
          throw new Error(title("serverAmountInvalid", "The server returned an invalid sale total. Ask a manager to review this pending sale."));
        }
        if (pending.total !== displayedTotal) {
          throw new Error(`${title("serverAmountChanged", "The server recalculated the total. Review the updated amount before accepting payment.")} ${formatSupermarketMoney(pending.total)} RWF`);
        }
      }

      if (pending.needsManagerReview) {
        throw new Error(title("pendingSaleManagerReview", "This pending sale has an unconfirmed payment. Ask a manager to review it before continuing."));
      }

      if (pending.canComplete) {
        // The server reports that this pending sale is already fully paid.
      } else if (paymentMethod === "MTN_MOMO" || paymentMethod === "AIRTEL_MONEY") {
        const result = await recordSupermarketTillMobileMoneyPayment(
          binding,
          sessionToken,
          pending.id,
          {
            provider: paymentMethod,
            amount: pending.balanceDue,
            reference: paymentReference.trim(),
            payerPhone: payerPhone.trim(),
            confirmReceived: confirmMobilePayment,
          },
          await getPosRequestIdempotencyKey(
            "POST",
            `/pos/supermarket/sales/${pending.id}/mobile-money`,
            {
              method: paymentMethod,
              amount: pending.balanceDue,
              reference: paymentReference.trim(),
              phone: payerPhone.trim(),
              confirmReceived: confirmMobilePayment,
            },
          ),
        );
        if (!["SUCCESS", "COMPLETED", "CONFIRMED"].includes(String(result.payment.status).toUpperCase())) {
          setPendingPaymentSale({ ...pending, needsManagerReview: true });
          setCheckoutError(`${title("mobileMoneyPending", "Mobile-money payment was recorded but is not confirmed. Do not retry with a different reference; ask a manager to reconcile it.")} ${result.payment.status}`);
          return;
        }
      } else {
        let payments = splitAllocations;
        if (!splitTenderEnabled) {
          const method = selectedOption?.method;
          if (!method || method === "MTN_MOMO" || method === "AIRTEL_MONEY") {
            throw new Error(title("paymentMethodUnavailable", "No enabled payment method is available for this register."));
          }
          payments = [{
            method,
            amount: pending.balanceDue,
            ...(method === "CASH" ? { tendered } : {}),
            ...(paymentReference.trim() ? { reference: paymentReference.trim() } : {}),
          }];
        }
        const paymentsPath = `/pos/supermarket/sales/${pending.id}/payments`;
        const paymentKey = await getPosRequestIdempotencyKey("POST", paymentsPath, { payments });
        const result = await recordSupermarketTillPayments(
          binding,
          sessionToken,
          pending.id,
          payments,
          paymentKey,
        );
        if (result.balanceDue > 0) {
          setPendingPaymentSale({ ...pending, balanceDue: result.balanceDue });
          throw new Error(`${title("paymentBalanceRemaining", "Payment is still incomplete. Balance remaining:")} ${formatSupermarketMoney(result.balanceDue)} RWF`);
        }
      }

      const completionPath = `/pos/supermarket/sales/${pending.id}/complete`;
      const completionKey = await getPosRequestIdempotencyKey("POST", completionPath, {});
      const completed = await completeSupermarketTillPendingSale(
        binding,
        sessionToken,
        pending.id,
        completionKey,
      );
      finishCheckout({
        id: completed.id || pending.id,
        referenceNo: pending.referenceNo,
        total: pending.total,
      });
    } catch (error) {
      setCheckoutError(getErrorMessage(error));
    } finally {
      setCheckoutBusy(false);
    }
  }

  async function addSupermarketCustomer() {
    if (!binding || !sessionToken || !selectedStore || !newCustomerName.trim()) return;
    setCustomerActionBusy(true);
    setCustomerError("");
    try {
      const path = "/pos/supermarket/customers/quick-add";
      const input = {
        name: newCustomerName.trim(),
        ...(newCustomerPhone.trim() ? { phone: newCustomerPhone.trim() } : {}),
        warehouseId: selectedStore.id,
      };
      const idempotencyKey = await getPosRequestIdempotencyKey("POST", path, input);
      const customer = await createSupermarketTillCustomer(binding, sessionToken, input, idempotencyKey);
      setSelectedCustomer(customer);
      setCustomerSearch("");
      setNewCustomerName("");
      setNewCustomerPhone("");
      setCustomerFormOpen(false);
    } catch (error) {
      setCustomerError(getErrorMessage(error));
    } finally {
      setCustomerActionBusy(false);
    }
  }

  function finishCheckout(sale: { id: string; referenceNo: string; total: number }) {
    setCompletedSale(sale);
    setPendingPaymentSale(null);
    setCheckoutOpen(false);
    setBasketItems([]);
    setServerQuote(null);
    setDiscountQuote(null);
    setDiscountApprovalRequest(null);
    setCartDiscountPct("");
    setCartDiscountReason("");
    setDiscountManagerId("");
    setPaymentReference("");
    setCashTendered("");
    setSplitTenderEnabled(false);
    setSplitTenderLines([]);
    setPayerPhone("");
    setConfirmMobilePayment(false);
    setSelectedCustomer(null);
    setCustomerSearch("");
    setCustomerFormOpen(false);
    setNewCustomerName("");
    setNewCustomerPhone("");
    setCustomerError("");
  }

  async function retryOfflineSale(sale: OfflinePosSale) {
    const queued = {
      ...sale,
      status: "queued" as const,
      nextRetryAt: undefined,
      lastError: undefined,
      lastErrorCode: undefined,
    };
    try {
      await updateOfflinePosSale(queued);
      setOfflineSales((current) => current.map((item) => item.id === queued.id ? queued : item));
      setOfflineStatusError("");
    } catch (error) {
      console.error("Could not reset Supermarket offline sale for retry:", error);
      setOfflineStatusError(title("offlineRetrySaveFailed", "The saved sale could not be prepared for retry."));
    }
  }

  async function exportOfflineQueue() {
    if (!binding) return;
    try {
      const queue = await buildOfflinePosQueueExport(binding.companyId, posDeviceId);
      downloadPosOfflineQueueExport(queue);
    } catch (error) {
      console.error("Could not export the Supermarket offline queue:", error);
      setOfflineStatusError(title("offlineExportFailed", "The offline queue could not be exported. The queue has not been changed."));
    }
  }

  const basketCount = basketItems.length;
  const selectedOfflineReceiptItems = Array.isArray(selectedOfflineSale?.receiptSnapshot.items)
    ? selectedOfflineSale.receiptSnapshot.items.filter(isRecord)
    : [];
  const statusPanel = (heading: string, detail: string, action?: { label: string; onClick: () => void }) => (
    <section className="mx-auto flex w-full max-w-3xl flex-col items-center gap-5 rounded-3xl border border-border bg-card p-7 text-center shadow-sm sm:p-10" aria-live="polite">
      <span className="grid h-14 w-14 place-items-center rounded-2xl bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" aria-hidden="true">
        <Store className="h-7 w-7" />
      </span>
      <div className="space-y-2">
        <h1 className="text-2xl font-bold tracking-tight text-foreground">{heading}</h1>
        <p className="max-w-xl text-sm leading-6 text-muted-foreground">{detail}</p>
      </div>
      {action && (
        <Button type="button" className="min-h-11 bg-emerald-700 px-5 text-white hover:bg-emerald-800" onClick={action.onClick}>
          {action.label}
        </Button>
      )}
    </section>
  );

  if (!hasBinding) {
    return (
      <main className="flex min-h-full items-center justify-center bg-muted/20 p-4 sm:p-8">
        {statusPanel(
          title("registerSetupTitle", "Set up this Supermarket Till"),
          title("registerSetupDescription", "Pair this device with a supermarket register to continue. This screen will stay here while setup is completed."),
          { label: title("pairRegister", "Pair this register"), onClick: () => navigate(AUTH_PATH) },
        )}
      </main>
    );
  }

  if (!hasActiveSession) {
    return <Navigate to={AUTH_PATH} replace />;
  }

  if (!hasSellPermission) {
    return (
      <main className="flex min-h-full items-center justify-center bg-muted/20 p-4 sm:p-8">
        {statusPanel(
          title("permissionDeniedTitle", "Supermarket Till access denied"),
          title("permissionDeniedDescription", "Your cashier role does not have permission to use this register. Ask a manager to review POS access."),
        )}
      </main>
    );
  }

  if (accessQuery.isPending && (isOnline || !offlineAccess)) {
    return (
      <main className="flex min-h-full items-center justify-center bg-muted/20 p-4 sm:p-8">
        <div className="rounded-2xl border border-border bg-card px-6 py-5 text-sm text-muted-foreground" role="status">
          {title("checkingAccess", "Checking register, store, shift, and cashier access…")}
        </div>
      </main>
    );
  }

  if (accessQuery.isError && (isOnline || !offlineAccess)) {
    const code = accessErrorCode(accessQuery.error);
    const message = getErrorMessage(accessQuery.error);
    if (code === "POS_SYSTEM_TILL_TYPE_INVALID") {
      return (
        <main className="flex min-h-full items-center justify-center bg-muted/20 p-4 sm:p-8">
          {statusPanel(
            title("wrongRegisterTitle", "This is not a Supermarket register"),
            title("wrongRegisterDescription", "Ask a manager to assign the Supermarket till type to this register. No retail or other till workflow was opened."),
          )}
        </main>
      );
    }
    if (["POS_SESSION_LOCKED", "POS_SESSION_INACTIVE", "POS_SESSION_INVALID", "POS_SESSION_EXPIRED", "POS_SESSION_REAUTH_REQUIRED"].includes(code)) {
      return (
        <main className="flex min-h-full items-center justify-center bg-muted/20 p-4 sm:p-8">
          {statusPanel(
            title("sessionExpiredTitle", "Cashier session expired"),
            title("sessionExpiredDescription", "Verify the cashier PIN again. No Supermarket Till action was started."),
            { label: title("signInAgain", "Sign in again"), onClick: () => navigate(AUTH_PATH) },
          )}
        </main>
      );
    }
    if (["POS_DEVICE_INVALID", "POS_DEVICE_DISABLED", "POS_DEVICE_ENROLLMENT_REQUIRED", "POS_SESSION_DEVICE_MISMATCH", "POS_SYNC_DEVICE_REVOKED"].includes(code)) {
      return (
        <main className="flex min-h-full items-center justify-center bg-muted/20 p-4 sm:p-8">
          {statusPanel(
            title("deviceUnavailableTitle", "Register device unavailable"),
            message || title("deviceUnavailableDescription", "This register device is not active or is not enrolled. Ask a manager to review device setup."),
            { label: title("openDeviceSetup", "Open register setup"), onClick: () => navigate("/pos/register-settings") },
          )}
        </main>
      );
    }
    if (["POS_PERMISSION_DENIED", "POS_PERMISSION_REQUIRED"].includes(code)) {
      return (
        <main className="flex min-h-full items-center justify-center bg-muted/20 p-4 sm:p-8">
          {statusPanel(
            title("permissionDeniedTitle", "Supermarket Till access denied"),
            message || title("permissionDeniedDescription", "Your cashier role does not have permission to use this register. Ask a manager to review POS access."),
          )}
        </main>
      );
    }
    if (code === "MODULE_NOT_FOUND") {
      return (
        <main className="flex min-h-full items-center justify-center bg-muted/20 p-4 sm:p-8">
          {statusPanel(
            title("moduleUnavailableTitle", "Supermarket Till is not enabled"),
            title("moduleUnavailableDescription", "Ask your company administrator to enable the Supermarket Till feature for this company."),
          )}
        </main>
      );
    }
    return (
      <main className="flex min-h-full items-center justify-center bg-muted/20 p-4 sm:p-8">
        {statusPanel(
          title("accessCheckFailedTitle", "Could not verify this register"),
          message,
          { label: title("retryAccessCheck", "Try again"), onClick: () => void accessQuery.refetch() },
        )}
      </main>
    );
  }

  if (!access) {
    return (
      <main className="flex min-h-full items-center justify-center bg-muted/20 p-4 sm:p-8" role="status">
        {title("loadingStores", "Loading available stores…")}
      </main>
    );
  }

  if (!stores.length) {
    return (
      <main className="flex min-h-full items-center justify-center bg-muted/20 p-4 sm:p-8">
        {statusPanel(
          title("storeAssignmentTitle", "Store assignment needed"),
          title("storeAssignmentDescription", "No active stores or stock locations are available for this company. Ask a manager to add or activate a warehouse."),
          { label: title("openRegisterSetup", "Open register setup"), onClick: () => navigate("/pos/register-settings") },
        )}
      </main>
    );
  }

  if (!selectedStore) {
    return (
      <main className="flex min-h-full items-center justify-center bg-muted/20 p-4 sm:p-8" role="status">
        {title("loadingStores", "Loading available stores…")}
      </main>
    );
  }

  if (!access.shift) {
    return (
      <main className="flex min-h-full items-center justify-center bg-muted/20 p-4 sm:p-8">
        {statusPanel(
          title("shiftRequiredTitle", "Open a shift to begin"),
          title("shiftRequiredDescription", "This register and store are assigned, but there is no open shift. Complete the shift opening steps before serving customers."),
          { label: title("openShift", "Open shift"), onClick: () => navigate(AUTH_PATH) },
        )}
      </main>
    );
  }

  const storeSelectControl = (
    <Select
      value={selectedWarehouseId}
      disabled={Boolean(pendingPaymentSale || checkoutBusy)}
      onValueChange={(warehouseId) => {
        if (warehouseId === selectedWarehouseId) return;
        if (basketItems.length) {
          setBasketNotice(title("finishBasketBeforeStoreSwitch", "Finish or clear the current basket before switching stores."));
          return;
        }
        setSelectedWarehouseId(warehouseId);
        if (storePreferenceKey) {
          try {
            localStorage.setItem(storePreferenceKey, warehouseId);
          } catch {
            // Store selection still applies for this session if storage is unavailable.
          }
        }
        setBasketNotice("");
        setQuoteError("");
        setDiscountMessage("");
        setScannerFocusRequest((request) => request + 1);
      }}
    >
      <SelectTrigger aria-label={title("selectStore", "Select store")} className="supermarket-till-store-select h-9 w-[min(48vw,14rem)] border-border bg-background">
        <Store className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <SelectValue placeholder={title("selectWarehouse", "Select a warehouse")} />
      </SelectTrigger>
      <SelectContent>
        {stores.map((store) => (
          <SelectItem key={store.id} value={store.id}>{store.name}{store.code ? ` · ${store.code}` : ""}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );

  const desktopToolbarActions = (
    <div className="supermarket-till-desktop-actions flex flex-wrap items-center gap-2">
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="min-h-9"
        disabled={!basketItems.length || Boolean(pendingPaymentSale) || checkoutBusy || !heldBasketsReady || Boolean(heldBasketsError)}
        onClick={holdCurrentBasket}
      >
        <Pause className="mr-2 h-4 w-4" aria-hidden="true" />
        {title("holdBasket", "Hold basket")}
      </Button>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="min-h-9"
        disabled={!heldBasketsReady || !heldBaskets.length || Boolean(pendingPaymentSale) || checkoutBusy}
        onClick={() => setHeldBasketDialogOpen(true)}
      >
        <RotateCcw className="mr-2 h-4 w-4" aria-hidden="true" />
        {title("recallBasket", "Recall")} ({heldBaskets.length})
      </Button>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="min-h-9"
        disabled={!basketItems.length || Boolean(pendingPaymentSale) || checkoutBusy}
        onClick={() => setClearBasketConfirmOpen(true)}
      >
        <Trash2 className="mr-2 h-4 w-4" aria-hidden="true" />
        {title("clearBasket", "Clear basket")}
      </Button>
      {canViewXReport && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="min-h-9"
          disabled={!isOnline}
          onClick={() => setXReportOpen(true)}
        >
          <FileText className="mr-2 h-4 w-4" aria-hidden="true" />
          {title("xReport", "X-report")}
        </Button>
      )}
      {(offlineQueuedSales.length > 0 || offlineStatusError || offlineQueueLoadFailed
        || offlineSnapshot && !offlineSnapshotValid) && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-label={title("offlineQueue", "Offline queue")}
          className="min-h-9"
          onClick={() => setOfflineQueueDialogOpen(true)}
        >
          <CloudUpload className="mr-2 h-4 w-4" aria-hidden="true" />
          {title("offlineQueue", "Offline queue")}
          {offlineQueuedSales.length > 0 && <span className="ml-1">({offlineQueuedSales.length})</span>}
        </Button>
      )}
    </div>
  );

  return (
    <main
      className="supermarket-till-screen flex h-full min-h-0 flex-col overflow-hidden bg-muted/20 text-foreground"
      aria-label={title("workspaceLabel", "Supermarket Till workspace")}
      data-supermarket-till-tab={mobileTillTab}
    >
      <div className="supermarket-till-content flex min-h-0 w-full min-w-0 flex-1 flex-col gap-2 overflow-hidden px-2 pt-2 sm:px-3 sm:pt-3">
        <header className="supermarket-till-toolbar flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card px-3 py-2 shadow-sm">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
            <div className="supermarket-till-toolbar-identity min-w-0">
              <h1 className="truncate text-sm font-bold leading-tight sm:text-base">{title("title", "Supermarket Till")}</h1>
              <p className="truncate text-xs text-muted-foreground">{selectedStore.name} · {access.register.name}</p>
            </div>
            {storeSelectControl}
          </div>
          {!compactShell ? desktopToolbarActions : null}
        </header>

        {offlineQueueDialogOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="presentation" onClick={() => setOfflineQueueDialogOpen(false)}>
            <section
              className="max-h-[85vh] w-full max-w-2xl space-y-3 overflow-y-auto rounded-xl border border-border bg-card p-4 shadow-xl"
              aria-label={title("offlineQueue", "Offline queue")}
              aria-modal="true"
              role="dialog"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-base font-semibold">{title("offlineQueue", "Offline queue")}</h2>
                <Button type="button" variant="outline" size="sm" onClick={() => setOfflineQueueDialogOpen(false)}>
                  {title("close", "Close")}
                </Button>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs text-muted-foreground">
                    {offlineSnapshot && offlineSnapshotAgeMs !== null
                      ? `${title("snapshotAge", "Signed snapshot age")}: ${Math.floor(offlineSnapshotAgeMs / 60_000)} ${title("minutes", "minutes")} · ${title("snapshotExpires", "Expires")} ${new Date(offlineSnapshot.expiresAt).toLocaleString()}`
                      : title("snapshotUnavailable", "No signed offline snapshot is stored for this register and store.")}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={!isOnline || offlineSnapshotRefreshing || !selectedStore}
                    onClick={() => {
                      setOfflineStatusError("");
                      setOfflineSnapshotRefreshRequest((request) => request + 1);
                    }}
                  >
                    {title("refreshOfflineSnapshot", "Refresh offline data")}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={offlineQueueLoadFailed || offlineQueuedSales.length === 0}
                    onClick={() => void exportOfflineQueue()}
                  >
                    <Download className="mr-2 h-4 w-4" aria-hidden="true" />
                    {title("exportOfflineQueue", "Export queue")}
                  </Button>
                </div>
              </div>
              {!isOnline && !offlineSnapshotValid && (
                <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">
                  {title("offlineCheckoutBlocked", "Offline sales are blocked because the signed snapshot is missing, expired, disabled, or not approved for provisional receipts.")}
                </p>
              )}
              {offlineStatusError && <p className="text-sm text-destructive" role="alert">{offlineStatusError}</p>}
              {offlineQueueLoadFailed && <p className="text-sm text-destructive" role="alert">{title("offlineQueueReadFailed", "Saved offline sales could not be read. Do not clear browser data.")}</p>}
              <div className="max-h-80 space-y-2 overflow-y-auto" aria-label={title("queuedSales", "Saved offline sales")}>
                {offlineQueuedSales.map((sale) => (
                  <div key={sale.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3 py-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">
                        {String(sale.requestData.offlineReceiptNumber || sale.id)}
                        {" · "}
                        {sale.status === "queued"
                          ? title("awaitingSync", "Awaiting sync")
                          : sale.status === "syncing"
                            ? title("syncInProgress", "Sync in progress")
                            : sale.status === "review"
                              ? title("needsReview", "Needs review")
                              : sale.status === "failed"
                                ? title("failed", "Failed")
                                : title("savedOffline", "Saved offline")}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {formatSupermarketMoney(sale.total)} RWF · {title("provisionalNotTaxInvoice", "Provisional receipt — not a tax invoice")}
                        {sale.lastError ? ` · ${sale.lastError}` : ""}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <Button type="button" size="sm" variant="outline" onClick={() => setSelectedOfflineSale(sale)}>
                        {title("viewProvisionalReceipt", "View receipt")}
                      </Button>
                      {sale.status === "queued" && isOnline && !offlineSyncing && (
                        <Button type="button" size="sm" variant="outline" onClick={() => void retryOfflineSale(sale)}>
                          {title("retrySync", "Retry sync")}
                        </Button>
                      )}
                      {sale.status === "review" && <span className="self-center text-xs text-amber-800">{title("managerReviewRequired", "Manager review required")}</span>}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}

        {completedSale && (
          <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-emerald-950 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-100" role="status">
            <div>
              <h2 className="font-semibold">{title("saleCompleted", "Sale completed")}</h2>
              <p className="text-sm">{title("receiptReference", "Receipt reference")}: {completedSale.referenceNo} · {formatSupermarketMoney(completedSale.total)} RWF</p>
            </div>
            <Button
              type="button"
              variant="outline"
              onClick={() => navigate(`/pos/till/receipt/${encodeURIComponent(completedSale.id)}`)}
            >
              {title("viewPrintReceipt", "View / print receipt")}
            </Button>
            <Button type="button" variant="outline" onClick={() => {
              setCompletedSale(null);
              setScannerFocusRequest((request) => request + 1);
            }}>
              {title("newSale", "Start next sale")}
            </Button>
          </section>
        )}

        <section className="supermarket-till-panels -mt-1 grid min-h-0 flex-1 gap-3 overflow-hidden" aria-label={title("workspaceLabel", "Supermarket Till workspace")}>
          <div className="supermarket-till-shop-panel min-h-0 min-w-0">
            <SupermarketCatalogPanel
              key={selectedWarehouseId}
              binding={binding!}
              sessionToken={sessionToken!}
              warehouseId={selectedWarehouseId}
              canManageStoreFavorites={can("pos.admin.settings")}
              isOnline={isOnline}
              offlineProducts={offlineProducts}
              focusRequest={scannerFocusRequest}
              onAddProduct={addProduct}
            />
            {compactShell ? (
              <button
                type="button"
                className="pos-till-shop-cart-hint supermarket-till-cart-hint"
                onClick={() => setMobileTillTab("basket")}
              >
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold">{title("viewBasket", "View basket")}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {basketCount} · {formatSupermarketMoney(displayedTotal)} RWF
                  </span>
                </span>
                <ShoppingCart className="h-5 w-5 shrink-0" aria-hidden="true" />
              </button>
            ) : null}
          </div>

          <aside className="supermarket-till-basket-panel flex min-h-0 flex-col overflow-hidden rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5" aria-label={title("basket", "Basket")}>
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold">{title("basket", "Basket")}</h2>
              <span className="rounded-full bg-muted px-2.5 py-1 text-xs text-muted-foreground">{basketCount}</span>
            </div>
            {heldBasketsError && (
              <div className="mt-3 rounded-lg bg-destructive/10 p-3 text-sm text-destructive" role="alert">
                <p>{title("heldBasketLoadFailed", "Saved baskets could not be loaded.")} {heldBasketsError}</p>
                <Button type="button" variant="outline" size="sm" className="mt-2" onClick={() => setClearHeldConfirmOpen(true)}>
                  {title("discardUnreadableBaskets", "Discard unreadable saved baskets")}
                </Button>
              </div>
            )}
            {!heldBasketsReady && <p className="mt-2 text-xs text-muted-foreground" role="status">{title("loadingHeldBaskets", "Loading saved baskets…")}</p>}
            {basketNotice && <p className="mt-3 rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-amber-900 dark:text-amber-200" role="alert">{basketNotice}</p>}
            {pendingPaymentSale && <p className="mt-3 rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-amber-900 dark:text-amber-200" role="alert">{title("pendingPaymentResume", "A sale is awaiting payment. Resume it before changing the basket.")} {pendingPaymentSale.referenceNo}</p>}
            {basketItems.length ? (
              <ul className="mt-4 min-h-0 flex-1 space-y-2 overflow-y-auto rounded-xl border border-border p-3">
                {basketItems.map((item) => {
                  const { product, quantityUnits } = item;
                  const line = calculateSupermarketLine(product, quantityUnits);
                  const quoteLine = serverQuoteLines.get(product._id);
                  const trackingType = product.trackingType === "serial"
                    ? "serial"
                    : product.trackingType === "batch"
                      ? "batch"
                      : "none";
                  const stockUnits = parseSupermarketQuantity(String(product.currentStock)) || 0;
                  const canIncrease = product.isStockable === false || quantityUnits + SUPERMARKET_QUANTITY_SCALE <= stockUnits;
                  return (
                  <li key={product._id} className="border-b border-border pb-3 last:border-b-0">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{product.name}</p>
                        <p className="text-sm text-muted-foreground">
                          {formatSupermarketQuantity(quantityUnits)} × {formatSupermarketMoney(getSupermarketUnitPrice(product, quantityUnits))} RWF / {product.unit}
                        </p>
                        <p className="mt-1 text-sm font-medium">{title("lineTotal", "Line total")}: {formatSupermarketMoney(quoteLine?.lineTotal ?? line.total)} RWF</p>
                      </div>
                      <Button type="button" variant="ghost" size="sm" className="min-h-9 shrink-0 px-2" onClick={() => removeProduct(product._id)}>
                        {title("remove", "Remove")}
                      </Button>
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <span className="text-sm text-muted-foreground">{title("quantity", "Quantity")} · {product.unit}</span>
                      {isWeighedProduct(product) ? (
                        <Button type="button" variant="outline" size="sm" className="min-h-9" onClick={() => openQuantityDialog(product, "edit")}>
                          {title("editQuantity", "Edit quantity")}
                        </Button>
                      ) : (
                        <div className="flex items-center gap-2">
                          <Button type="button" variant="outline" size="icon" className="h-9 w-9" aria-label={`${title("decreaseQuantity", "Decrease quantity")}: ${product.name}`} disabled={quantityUnits <= SUPERMARKET_QUANTITY_SCALE} onClick={() => adjustDiscreteQuantity(item, -SUPERMARKET_QUANTITY_SCALE)}>-</Button>
                          <span className="min-w-8 text-center text-sm font-semibold">{formatSupermarketQuantity(quantityUnits)}</span>
                          <Button type="button" variant="outline" size="icon" className="h-9 w-9" aria-label={`${title("increaseQuantity", "Increase quantity")}: ${product.name}`} disabled={!canIncrease} onClick={() => adjustDiscreteQuantity(item, SUPERMARKET_QUANTITY_SCALE)}>+</Button>
                        </div>
                      )}
                    </div>
                    {trackingType === "serial" && (
                      <p className="mt-3 rounded-lg bg-muted/60 px-3 py-2 text-sm text-muted-foreground" aria-live="polite">
                        {quoteLine?.tracking.serialNumbers.length
                          ? `${title("automaticSerialAllocation", "Automatically selected serial numbers")}: ${quoteLine.tracking.serialNumbers.join(", ")}`
                          : title("serialAllocationPending", "The server will select available serial numbers when you check the price and stock.")}
                      </p>
                    )}
                    {trackingType === "batch" && (
                      <p className="mt-2 rounded-lg bg-muted/60 px-3 py-2 text-sm text-muted-foreground" aria-live="polite">
                        {quoteLine?.tracking.batches.length
                          ? `${title("lotAllocation", "Server-selected lots")}: ${quoteLine.tracking.batches
                            .map((batch) => `${batch.batchNo || batch.batchId} · ${formatSupermarketQuantity(parseSupermarketQuantity(String(batch.quantity)) || 0)} ${product.unit}`)
                            .join(", ")}`
                          : title("batchAllocationPending", "Eligible batches will be selected automatically when you check the price and stock.")}
                      </p>
                    )}
                  </li>
                  );
                })}
              </ul>
            ) : (
              <div className="mt-4 flex flex-1 items-center justify-center rounded-xl border border-dashed border-border p-5 text-center text-sm text-muted-foreground">
                {title("basketEmpty", "Scanned items will appear here for review.")}
              </div>
            )}
            <div className="supermarket-till-basket-footer mt-4 border-t border-border pt-4">
              <Button
                type="button"
                variant="outline"
                className="mb-3 min-h-11 w-full"
                disabled={!isOnline || !basketItems.length || quoteBusy}
                onClick={() => void requestServerQuote()}
              >
                {quoteBusy
                  ? title("quotingBasket", "Checking prices and stock…")
                  : activeServerQuote
                    ? title("refreshServerQuote", "Refresh server quote")
                    : title("calculateServerQuote", "Check server price and stock")}
              </Button>
              {quoteError && <p className="mb-3 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">{quoteError}</p>}
              <p className="mb-3 text-xs text-muted-foreground" role="status">
                {!isOnline
                  ? title("signedSnapshotPricing", "Prices, tax, and stock use the signed offline snapshot. Server checks will run when connectivity returns.")
                  : activeServerQuote
                  ? title("serverQuoteReady", "Prices, tax, and stock were checked by the server. Stock is checked again when checkout is completed.")
                  : title("estimateOnly", "Amounts below are a browser estimate. Check a server quote before applying a discount or proceeding.")}
              </p>
              <div className="space-y-1.5 text-sm text-muted-foreground">
                <div className="flex items-center justify-between">
                  <span>{title("subtotal", "Subtotal")}</span>
                  <span>{formatSupermarketMoney(displayedSubtotal)} RWF</span>
                </div>
                <div className="flex items-center justify-between">
                  <span>{activeServerQuote ? title("tax", "Tax") : title("taxPreview", "Configured tax estimate")}</span>
                  <span>{formatSupermarketMoney(displayedTax)} RWF</span>
                </div>
                {activeDiscountQuote && (
                  <div className="flex items-center justify-between text-emerald-700 dark:text-emerald-300">
                    <span>{title("discountAmount", "Discount")}</span>
                    <span>−{formatSupermarketMoney(activeDiscountQuote.discountAmount)} RWF</span>
                  </div>
                )}
              </div>
              <div className="flex items-center justify-between text-sm font-bold">
                <span>{title("totalDue", "Total due")}</span>
                <span>{formatSupermarketMoney(displayedTotal)} RWF</span>
              </div>
              {isOnline && paymentFlowQuery.isError && <p className="mt-3 text-sm text-destructive" role="alert">{title("paymentFlowFailed", "Payment settings could not be loaded.")} {getErrorMessage(paymentFlowQuery.error)}</p>}
              {!canTakePayment && <p className="mt-3 text-sm text-destructive" role="alert">{title("paymentPermissionRequired", "Your cashier role cannot accept payment on this register.")}</p>}
              {isOnline && paymentFlowQuery.data?.paymentFlow === "PAYMENTS_V2" && pendingSalesQuery.isError && (
                <div className="mt-3 space-y-2 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">
                  <p>{title("pendingSalesRecoveryFailed", "Pending sales could not be checked. Starting another sale is blocked to prevent duplicates.")} {getErrorMessage(pendingSalesQuery.error)}</p>
                  <Button type="button" variant="outline" size="sm" onClick={() => void pendingSalesQuery.refetch()}>
                    {title("retryPendingSalesCheck", "Retry pending-sale check")}
                  </Button>
                </div>
              )}
              {isOnline && paymentFlowQuery.data?.paymentFlow === "PAYMENTS_V2" && pendingSalesQuery.isPending && (
                <p className="mt-3 text-xs text-muted-foreground" role="status">{title("checkingPendingSales", "Checking this shift for an unfinished sale…")}</p>
              )}
              {canTakePayment && effectivePaymentFlow && paymentOptions.length === 0 && (
                <p className="mt-3 text-sm text-destructive" role="alert">{title("noPaymentMethods", "No supported payment method is enabled for this register. Ask a manager to review payment settings.")}</p>
              )}
              <Button
                type="button"
                className="mt-4 min-h-12 w-full bg-emerald-700 text-white hover:bg-emerald-800"
                disabled={
                  (!pendingPaymentSale && (!basketItems.length || (isOnline && !activeServerQuote) || (!isOnline && !offlineSnapshotValid)))
                  || !canTakePayment
                  || (isOnline && paymentFlowQuery.isPending)
                  || (isOnline && paymentFlowQuery.isError)
                  || (isOnline && paymentFlowQuery.data?.paymentFlow === "PAYMENTS_V2" && (pendingSalesQuery.isPending || pendingSalesQuery.isError))
                  || (!pendingPaymentSale?.canComplete && !pendingPaymentSale?.needsManagerReview && !paymentOptions.length)
                  || checkoutBusy
                }
                onClick={() => {
                  setCheckoutError("");
                  setCashTendered(String(Math.ceil(pendingPaymentSale?.balanceDue ?? displayedTotal)));
                  setSplitTenderEnabled(false);
                  setSplitTenderLines([]);
                  setCheckoutOpen(true);
                }}
              >
                {pendingPaymentSale
                  ? title("resumePayment", "Resume payment")
                  : title("takePayment", "Take payment")}
              </Button>
              {isOnline && paymentFlowQuery.isPending && <p className="mt-2 text-center text-xs text-muted-foreground" role="status">{title("loadingPaymentMethods", "Loading configured payment methods…")}</p>}
              {pendingPaymentSale && <p className="mt-2 text-center text-xs text-muted-foreground">{title("pendingPaymentReference", "Pending sale")}: {pendingPaymentSale.referenceNo}</p>}
            </div>
          </aside>

          {compactShell ? (
            <section className="supermarket-till-more-panel min-h-0 overflow-y-auto rounded-2xl border border-border bg-card p-4 shadow-sm" aria-label={title("moreActions", "More actions")}>
              <h2 className="text-base font-bold">{title("moreActions", "More actions")}</h2>
              <p className="mt-1 text-sm text-muted-foreground">{selectedStore.name} · {access.register.name}</p>
              <div className="mt-4 grid gap-2">
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11 justify-start"
                  disabled={!basketItems.length || Boolean(pendingPaymentSale) || checkoutBusy || !heldBasketsReady || Boolean(heldBasketsError)}
                  onClick={holdCurrentBasket}
                >
                  <Pause className="mr-2 h-4 w-4" aria-hidden="true" />
                  {title("holdBasket", "Hold basket")}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11 justify-start"
                  disabled={!heldBasketsReady || !heldBaskets.length || Boolean(pendingPaymentSale) || checkoutBusy}
                  onClick={() => setHeldBasketDialogOpen(true)}
                >
                  <RotateCcw className="mr-2 h-4 w-4" aria-hidden="true" />
                  {title("recallBasket", "Recall")} ({heldBaskets.length})
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11 justify-start"
                  disabled={!basketItems.length || Boolean(pendingPaymentSale) || checkoutBusy}
                  onClick={() => setClearBasketConfirmOpen(true)}
                >
                  <Trash2 className="mr-2 h-4 w-4" aria-hidden="true" />
                  {title("clearBasket", "Clear basket")}
                </Button>
                {canViewXReport && (
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11 justify-start"
                    disabled={!isOnline}
                    onClick={() => setXReportOpen(true)}
                  >
                    <FileText className="mr-2 h-4 w-4" aria-hidden="true" />
                    {title("xReport", "X-report")}
                  </Button>
                )}
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11 justify-start"
                  aria-label={title("offlineQueue", "Offline queue")}
                  onClick={() => setOfflineQueueDialogOpen(true)}
                >
                  <CloudUpload className="mr-2 h-4 w-4" aria-hidden="true" />
                  {title("offlineQueue", "Offline queue")}
                  {offlineQueuedSales.length > 0 && <span className="ml-1">({offlineQueuedSales.length})</span>}
                </Button>
              </div>
            </section>
          ) : null}
        </section>
      </div>

      {compactShell ? (
        <nav className="pos-till-bottom-nav" aria-label={title("workspaceLabel", "Supermarket Till workspace")}>
          <button type="button" aria-current={mobileTillTab === "shop" ? "page" : undefined} onClick={() => setMobileTillTab("shop")}>
            <Package className="h-5 w-5" aria-hidden="true" />
            {title("navShop", "Shop")}
          </button>
          <button
            type="button"
            className="relative"
            aria-current={mobileTillTab === "basket" ? "page" : undefined}
            aria-label={`${title("navBasket", "Basket")}, ${basketCount}`}
            onClick={() => setMobileTillTab("basket")}
          >
            <ShoppingCart className="h-5 w-5" aria-hidden="true" />
            {title("navBasket", "Basket")}
            {basketCount > 0 && <span className="pos-till-nav-badge">{basketCount > 99 ? "99+" : basketCount}</span>}
          </button>
          <button type="button" aria-current={mobileTillTab === "more" ? "page" : undefined} onClick={() => setMobileTillTab("more")}>
            <MoreHorizontal className="h-5 w-5" aria-hidden="true" />
            {title("navMore", "More")}
          </button>
        </nav>
      ) : null}

      <Dialog open={heldBasketDialogOpen} onOpenChange={setHeldBasketDialogOpen}>
        <DialogContent className="supermarket-till-sheet max-h-[92dvh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{title("heldBasketsTitle", "Held baskets")}</DialogTitle>
            <DialogDescription>{title("heldBasketsDescription", "Saved only on this register's browser. Stock is not reserved and discounts must be reviewed again.")}</DialogDescription>
          </DialogHeader>
          {heldBasketsError && <p className="text-sm text-destructive" role="alert">{heldBasketsError}</p>}
          {!heldBaskets.length && !heldBasketsError && (
            <p className="py-6 text-center text-sm text-muted-foreground">{title("noHeldBaskets", "There are no held baskets for this register.")}</p>
          )}
          <ul className="space-y-2">
            {heldBaskets.map((held) => (
              <li key={held.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3">
                <div className="min-w-0">
                  <p className="truncate font-medium">{held.label}</p>
                  <p className="text-xs text-muted-foreground">
                    {held.items.length} · {new Date(held.heldAt).toLocaleString()} · {title("discountRequiresReapproval", "Discount requires reapproval")}
                  </p>
                </div>
                <div className="flex shrink-0 gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={Boolean(pendingPaymentSale) || checkoutBusy || Boolean(heldBasketsError)}
                    onClick={() => recallHeldBasket(held)}
                  >
                    {title("recallBasket", "Recall")}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    aria-label={`${title("removeHeldBasket", "Remove held basket")} ${held.label}`}
                    onClick={() => persistHeldBaskets(heldBaskets.filter((candidate) => candidate.id !== held.id))}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setHeldBasketDialogOpen(false)}>{title("close", "Close")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={xReportOpen} onOpenChange={setXReportOpen}>
        <DialogContent className="supermarket-till-sheet max-h-[92dvh] max-w-5xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{title("xReport", "X-report")}</DialogTitle>
            <DialogDescription>{title("xReportDescription", "Live, non-closing summary for the current register shift.")}</DialogDescription>
          </DialogHeader>
          {!isOnline && (
            <p className="text-sm text-muted-foreground" role="status">
              {title("offlineXReportUnavailable", "The live shift report is unavailable offline. No local or unsynced totals are presented as a complete shift report.")}
            </p>
          )}
          {xReportQuery.isPending && <p className="py-6 text-sm text-muted-foreground" role="status">{title("loadingXReport", "Loading current shift report…")}</p>}
          {xReportQuery.isError && (
            <div className="space-y-3" role="alert">
              <p className="text-sm text-destructive">{title("xReportFailed", "The current shift report could not be loaded.")} {getErrorMessage(xReportQuery.error)}</p>
              <Button type="button" variant="outline" onClick={() => void xReportQuery.refetch()}>{title("retryXReport", "Retry report")}</Button>
            </div>
          )}
          {xReportQuery.data && (
            <XReportView
              shift={xReportQuery.data.shift}
              totals={xReportQuery.data.totals}
              report={xReportQuery.data.report || null}
            />
          )}
        </DialogContent>
      </Dialog>
      <Dialog open={Boolean(selectedOfflineSale)} onOpenChange={(open) => {
        if (!open) setSelectedOfflineSale(null);
      }}>
        <DialogContent className="supermarket-till-sheet max-h-[92dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{title("provisionalNotTaxInvoice", "Provisional receipt — not a tax invoice")}</DialogTitle>
            <DialogDescription>{title("offlineReceiptDescription", "This receipt records a sale queued on this register. It is not a tax invoice.")}</DialogDescription>
          </DialogHeader>
          {selectedOfflineSale && (
            <div className="space-y-4">
              <div className="flex flex-wrap justify-between gap-2 text-sm">
                <span>{title("receiptReference", "Receipt reference")}: {String(selectedOfflineSale.requestData.offlineReceiptNumber || selectedOfflineSale.id)}</span>
                <span>{selectedOfflineSale.status === "synced" ? title("synced", "Synced") : title("awaitingSync", "Awaiting sync")}</span>
              </div>
              <ul className="space-y-2 border-y border-border py-3" aria-label={title("basket", "Basket")}>
                {selectedOfflineReceiptItems.map((item, index) => (
                  <li key={`${String(item.productId || item.description || "item")}-${index}`} className="flex justify-between gap-3 text-sm">
                    <span>
                      {String(item.description || item.productId || title("item", "Item"))}
                      <span className="block text-xs text-muted-foreground">
                        {formatSupermarketQuantity(Number(item.quantity) || 0)} {String(item.unit || "")} × {formatSupermarketMoney(Number(item.unitPrice) || 0)} RWF
                      </span>
                    </span>
                    <strong>{formatSupermarketMoney(Number(item.total) || (Number(item.quantity) || 0) * (Number(item.unitPrice) || 0))} RWF</strong>
                  </li>
                ))}
              </ul>
              <dl className="space-y-1 text-sm">
                <div className="flex justify-between"><dt>{title("subtotal", "Subtotal")}</dt><dd>{formatSupermarketMoney(Number(selectedOfflineSale.receiptSnapshot.subtotal) || 0)} RWF</dd></div>
                <div className="flex justify-between"><dt>{title("tax", "Tax")}</dt><dd>{formatSupermarketMoney(Number(selectedOfflineSale.receiptSnapshot.tax) || 0)} RWF</dd></div>
                <div className="flex justify-between border-t border-border pt-2 text-base font-bold"><dt>{title("totalDue", "Total due")}</dt><dd>{formatSupermarketMoney(selectedOfflineSale.total)} RWF</dd></div>
                <div className="flex justify-between"><dt>{title("cashTendered", "Cash tendered")}</dt><dd>{formatSupermarketMoney(Number(selectedOfflineSale.receiptSnapshot.cashReceived) || 0)} RWF</dd></div>
                <div className="flex justify-between"><dt>{title("changeDue", "Change due")}</dt><dd>{formatSupermarketMoney(Number(selectedOfflineSale.receiptSnapshot.changeDue) || 0)} RWF</dd></div>
              </dl>
              {selectedOfflineSale.lastError && <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">{selectedOfflineSale.lastError}</p>}
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setSelectedOfflineSale(null)}>{title("close", "Close")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <AlertDialog open={clearBasketConfirmOpen} onOpenChange={setClearBasketConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{title("clearBasketConfirmTitle", "Clear this basket?")}</AlertDialogTitle>
            <AlertDialogDescription>{title("clearBasketConfirmDescription", "This removes the current items and any applied discount from the till. It does not cancel or change a pending payment.")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{title("cancel", "Cancel")}</AlertDialogCancel>
            <AlertDialogAction disabled={Boolean(pendingPaymentSale) || checkoutBusy} onClick={clearActiveBasket}>
              {title("clearBasket", "Clear basket")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={clearHeldConfirmOpen} onOpenChange={setClearHeldConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{title("discardUnreadableBasketsTitle", "Discard saved baskets?")}</AlertDialogTitle>
            <AlertDialogDescription>{title("discardUnreadableBasketsDescription", "This removes all held baskets saved for this company, store, and register in this browser so new baskets can be saved.")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{title("cancel", "Cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (persistHeldBaskets([])) {
                  setClearHeldConfirmOpen(false);
                  setHeldBasketDialogOpen(false);
                }
              }}
            >
              {title("discardSavedBaskets", "Discard saved baskets")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <Dialog
        open={Boolean(quantityProduct)}
        onOpenChange={(open) => {
          if (!open) {
            setQuantityProduct(null);
            setQuantityError("");
            setScannerFocusRequest((request) => request + 1);
          }
        }}
      >
        <DialogContent className="supermarket-till-sheet">
          <DialogHeader>
            <DialogTitle>{quantityProduct?.mode === "edit" ? title("editMeasuredQuantity", "Edit measured quantity") : title("enterMeasuredQuantity", "Enter measured quantity")}</DialogTitle>
            <DialogDescription>
              {quantityProduct?.product.name} · {quantityProduct?.product.unit} · {formatSupermarketMoney(quantityProduct ? getSupermarketUnitPrice(quantityProduct.product, enteredQuantityUnits || SUPERMARKET_QUANTITY_SCALE) : 0)} RWF / {quantityProduct?.product.unit}
            </DialogDescription>
          </DialogHeader>
          <p className="rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-amber-900 dark:text-amber-200">
            {title("manualWeighingInstruction", "Weigh this item using the shop's external scale, then type the measured quantity. This till does not connect to a scale.")}
          </p>
          <label className="space-y-2 text-sm font-medium" htmlFor="supermarket-measured-quantity">
            <span>{title("measuredQuantity", "Measured quantity")} ({quantityProduct?.product.unit})</span>
            <input
              id="supermarket-measured-quantity"
              type="text"
              inputMode="decimal"
              autoComplete="off"
              className="min-h-12 w-full rounded-lg border border-input bg-background px-3 text-lg"
              value={quantityInput}
              aria-invalid={Boolean(quantityError || quantityExceedsStock)}
              aria-describedby="supermarket-quantity-help"
              onChange={(event) => {
                setQuantityInput(event.target.value);
                setQuantityError("");
              }}
            />
          </label>
          <p id="supermarket-quantity-help" className="text-xs text-muted-foreground">
            {title("quantityPrecisionHelp", "Use a positive quantity with up to four decimal places.")}
            {quantityProduct && quantityProduct.product.isStockable !== false && ` ${title("availableStock", "Available")}: ${formatSupermarketQuantity(Math.max(0, productStockUnits - (quantityProduct.mode === "add" ? currentProductQuantity : 0)))} ${quantityProduct.product.unit}.`}
          </p>
          {quantityError && <p className="text-sm text-destructive" role="alert">{quantityError}</p>}
          {quantityExceedsStock && !quantityError && <p className="text-sm text-destructive" role="alert">{title("stockShortage", "The requested quantity is greater than the available stock at this store.")}</p>}
          {enteredQuantityUnits !== null && enteredQuantityUnits > 0 && quantityProduct && (
            <div className="flex items-center justify-between rounded-lg bg-muted px-3 py-2 text-sm">
              <span>{title("lineTotal", "Line total")}</span>
              <strong>{formatSupermarketMoney(calculateSupermarketLine(quantityProduct.product, enteredQuantityUnits).total)} RWF</strong>
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setQuantityProduct(null)}>{title("cancel", "Cancel")}</Button>
            <Button type="button" className="bg-emerald-700 text-white hover:bg-emerald-800" onClick={submitMeasuredQuantity}>
              {quantityProduct?.mode === "edit" ? title("saveQuantity", "Save quantity") : title("addMeasuredItem", "Add measured item")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog
        open={checkoutOpen}
        onOpenChange={(open) => {
          if (!checkoutBusy) setCheckoutOpen(open);
        }}
      >
        <DialogContent className="supermarket-till-sheet max-h-[92dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{title("paymentDialogTitle", "Take payment")}</DialogTitle>
            <DialogDescription>
              {title("amountDue", "Amount due")}: {formatSupermarketMoney(pendingPaymentSale?.balanceDue ?? displayedTotal)} RWF
              {pendingPaymentSale ? ` · ${pendingPaymentSale.referenceNo}` : ""}
            </DialogDescription>
          </DialogHeader>
          {isOnline && !pendingPaymentSale && (
            <section className="space-y-3 rounded-xl border border-border p-3" aria-label={title("customerSection", "Customer")}>
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-sm font-semibold">{title("customerSection", "Customer")}</h3>
                <Button
                  type="button"
                  variant={!selectedCustomer ? "secondary" : "outline"}
                  size="sm"
                  disabled={checkoutBusy || customerActionBusy}
                  onClick={() => {
                    setSelectedCustomer(null);
                    setCustomerError("");
                  }}
                >
                  {title("walkInCustomer", "Walk-in customer")}
                </Button>
              </div>
              <p className="text-sm text-muted-foreground" aria-live="polite">
                {selectedCustomer
                  ? `${selectedCustomer.name}${selectedCustomer.phone ? ` · ${selectedCustomer.phone}` : ""}`
                  : title("walkInSelected", "Walk-in selected")}
              </p>
              <label className="block space-y-1 text-sm font-medium" htmlFor="supermarket-customer-search">
                <span>{title("customerSearch", "Search customers by name, phone, or code")}</span>
                <input
                  id="supermarket-customer-search"
                  type="search"
                  className="min-h-11 w-full rounded-lg border border-input bg-background px-3"
                  placeholder={title("customerSearchPlaceholder", "Search name, phone, or code")}
                  value={customerSearch}
                  disabled={checkoutBusy || customerActionBusy}
                  onChange={(event) => {
                    setCustomerSearch(event.target.value);
                    setCustomerError("");
                  }}
                />
              </label>
              {customerSearch.trim().length < 2 && (
                <p className="text-xs text-muted-foreground">{title("customerSearchHelp", "Enter at least two characters to search.")}</p>
              )}
              {customerSearchQuery.isPending && customerSearch.trim().length >= 2 && (
                <p className="text-xs text-muted-foreground" role="status">{title("searchingCustomers", "Searching customers…")}</p>
              )}
              {customerSearchQuery.isError && (
                <p className="text-sm text-destructive" role="alert">{getErrorMessage(customerSearchQuery.error)}</p>
              )}
              {customerSearch.trim().length >= 2 && customerSearchQuery.data && (
                <ul className="max-h-36 space-y-1 overflow-y-auto" aria-label={title("customerSearchResults", "Customer search results")}>
                  {customerSearchQuery.data.filter((customer) => !customer.isWalkIn).map((customer) => (
                    <li key={customer.id}>
                      <button
                        type="button"
                        className="flex min-h-11 w-full items-center justify-between rounded-lg px-3 text-left text-sm hover:bg-muted"
                        disabled={checkoutBusy || customerActionBusy}
                        onClick={() => {
                          setSelectedCustomer(customer);
                          setCustomerSearch("");
                          setCustomerFormOpen(false);
                          setCustomerError("");
                        }}
                      >
                        <span className="font-medium">{customer.name}</span>
                        <span className="text-muted-foreground">{customer.phone || customer.code}</span>
                      </button>
                    </li>
                  ))}
                  {!customerSearchQuery.data.some((customer) => !customer.isWalkIn) && (
                    <li className="px-3 py-2 text-sm text-muted-foreground">{title("noCustomerMatches", "No matching customers found.")}</li>
                  )}
                </ul>
              )}
              <Button
                type="button"
                variant="outline"
                className="w-full"
                disabled={checkoutBusy || customerActionBusy}
                onClick={() => {
                  setCustomerFormOpen((open) => !open);
                  setCustomerError("");
                }}
              >
                {title("quickAddCustomer", "Add a new customer")}
              </Button>
              {customerFormOpen && (
                <div className="space-y-2 rounded-lg bg-muted/40 p-3">
                  <label className="block space-y-1 text-sm font-medium" htmlFor="supermarket-new-customer-name">
                    <span>{title("customerName", "Customer name")}</span>
                    <input
                      id="supermarket-new-customer-name"
                      className="min-h-11 w-full rounded-lg border border-input bg-background px-3"
                      maxLength={160}
                      value={newCustomerName}
                      disabled={customerActionBusy}
                      onChange={(event) => setNewCustomerName(event.target.value)}
                    />
                  </label>
                  <label className="block space-y-1 text-sm font-medium" htmlFor="supermarket-new-customer-phone">
                    <span>{title("customerPhoneOptional", "Phone number (optional)")}</span>
                    <input
                      id="supermarket-new-customer-phone"
                      type="tel"
                      className="min-h-11 w-full rounded-lg border border-input bg-background px-3"
                      value={newCustomerPhone}
                      disabled={customerActionBusy}
                      onChange={(event) => setNewCustomerPhone(event.target.value)}
                    />
                  </label>
                  <Button
                    type="button"
                    className="w-full bg-emerald-700 text-white hover:bg-emerald-800"
                    disabled={customerActionBusy || !newCustomerName.trim()}
                    onClick={() => void addSupermarketCustomer()}
                  >
                    {customerActionBusy ? title("savingCustomer", "Saving customer…") : title("saveCustomer", "Save and select")}
                  </Button>
                </div>
              )}
              {customerError && <p className="text-sm text-destructive" role="alert">{customerError}</p>}
            </section>
          )}
          {pendingPaymentSale?.needsManagerReview && (
            <p className="rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-amber-900 dark:text-amber-200" role="alert">
              {title("pendingSaleManagerReview", "This pending sale has an unconfirmed payment. Ask a manager to review it before continuing.")}
            </p>
          )}
          {isOnline && canDiscount && !pendingPaymentSale && (
            <section className="space-y-3 rounded-xl border border-border p-3" aria-label={title("discountSection", "Discount")}>
              <h3 className="text-sm font-semibold">{title("discountSection", "Discount")}</h3>
              {discountSettingsQuery.isError && (
                <p className="text-xs text-destructive" role="alert">{getErrorMessage(discountSettingsQuery.error)}</p>
              )}
              {discountSettingsQuery.data && !discountSettingsQuery.data.features.manualDiscounts && (
                <p className="text-xs text-muted-foreground">{title("discountsDisabled", "Manual discounts are disabled for this register.")}</p>
              )}
              {discountSettingsQuery.data?.features.manualDiscounts && (
                <>
                  <label className="block space-y-1 text-xs font-medium" htmlFor="supermarket-discount-percent">
                    <span>{title("discountPercent", "Discount percentage")}</span>
                    <input
                      id="supermarket-discount-percent"
                      type="number"
                      min="0"
                      max="100"
                      step="0.01"
                      inputMode="decimal"
                      className="min-h-10 w-full rounded-lg border border-input bg-background px-3 text-sm"
                      value={cartDiscountPct}
                      disabled={checkoutBusy || discountBusy}
                      onChange={(event) => {
                        setCartDiscountPct(event.target.value);
                        setDiscountQuote(null);
                        setDiscountApprovalRequest(null);
                      }}
                    />
                  </label>
                  <label className="block space-y-1 text-xs font-medium" htmlFor="supermarket-discount-reason">
                    <span>{title("discountReason", "Configured reason")}</span>
                    <select
                      id="supermarket-discount-reason"
                      className="min-h-10 w-full rounded-lg border border-input bg-background px-3 text-sm"
                      value={cartDiscountReason}
                      disabled={checkoutBusy || discountBusy}
                      onChange={(event) => {
                        setCartDiscountReason(event.target.value);
                        setDiscountQuote(null);
                        setDiscountApprovalRequest(null);
                      }}
                    >
                      <option value="">{title("selectDiscountReason", "Select a reason")}</option>
                      {(discountSettingsQuery.data.discountReasons || []).map((reason) => (
                        <option key={reason} value={reason}>{reason}</option>
                      ))}
                    </select>
                  </label>
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-10 w-full"
                    disabled={!activeServerQuote || discountBusy || quoteBusy || !cartDiscountPct.trim() || Boolean(activeDiscountQuote)}
                    onClick={() => void applyBasketDiscount()}
                  >
                    {discountBusy ? title("applyingDiscount", "Applying discount…") : title("applyDiscount", "Apply configured discount")}
                  </Button>
                </>
              )}
              {discountMessage && <p className="text-xs text-muted-foreground" role="status">{discountMessage}</p>}
              {activeDiscountApprovalRequest && (
                <div className="space-y-2 rounded-lg bg-amber-500/10 p-3">
                  <p className="text-xs text-amber-900 dark:text-amber-200">{title("managerApprovalRequired", "A manager must approve this discount before it is applied.")}</p>
                  {approvalManagersQuery.isError && (
                    <p className="text-xs text-destructive" role="alert">{getErrorMessage(approvalManagersQuery.error)}</p>
                  )}
                  <label className="block space-y-1 text-xs font-medium" htmlFor="supermarket-discount-manager">
                    <span>{title("selectManager", "Approving manager")}</span>
                    <select
                      id="supermarket-discount-manager"
                      className="min-h-10 w-full rounded-lg border border-input bg-background px-3 text-sm"
                      value={discountManagerId}
                      onChange={(event) => setDiscountManagerId(event.target.value)}
                    >
                      <option value="">{title("selectManager", "Select a manager")}</option>
                      {(approvalManagersQuery.data || []).map((manager) => (
                        <option key={manager.id} value={manager.id}>{manager.name} · {manager.role}</option>
                      ))}
                    </select>
                  </label>
                  <Button
                    type="button"
                    className="min-h-10 w-full bg-amber-700 text-white hover:bg-amber-800"
                    disabled={!discountManagerId || discountBusy || approvalManagersQuery.isPending}
                    onClick={() => void requestDiscountApproval()}
                  >
                    {title("requestManagerApproval", "Request manager approval")}
                  </Button>
                </div>
              )}
            </section>
          )}
          {isOnline && paymentFlowQuery.isError && <p className="text-sm text-destructive" role="alert">{getErrorMessage(paymentFlowQuery.error)}</p>}
          {isOnline && paymentFlowQuery.data?.paymentFlow === "PAYMENTS_V2"
            && !pendingPaymentSale?.canComplete
            && splitPaymentOptions.length > 1 && (
              <Button
                type="button"
                variant="outline"
                className="w-full"
                disabled={checkoutBusy || Boolean(pendingPaymentSale?.needsManagerReview)}
                onClick={() => {
                  if (splitTenderEnabled) {
                    setSplitTenderEnabled(false);
                    setSplitTenderLines([]);
                    return;
                  }
                  const firstOption = splitPaymentOptions.find((option) => option.method === paymentMethod)
                    || splitPaymentOptions[0];
                  setSplitTenderLines([{
                    method: firstOption.method,
                    amount: String(pendingPaymentSale?.balanceDue ?? displayedTotal),
                    tendered: "",
                    reference: "",
                  }]);
                  setSplitTenderEnabled(true);
                  setCheckoutError("");
                }}
              >
                {splitTenderEnabled
                  ? title("useSinglePayment", "Use one payment method")
                  : title("splitPayment", "Split payment")}
              </Button>
            )}
          {splitTenderEnabled && !pendingPaymentSale?.canComplete ? (
            <section className="space-y-3 rounded-lg border p-3" aria-label={title("splitPayment", "Split payment")}>
              {splitTenderLines.map((line, index) => {
                const option = splitPaymentOptions.find((candidate) => candidate.method === line.method);
                return (
                  <div className="space-y-2 rounded-md bg-muted/50 p-3" key={`split-${index}`}>
                    <div className="flex items-center justify-between">
                      <strong className="text-sm">{title("paymentLine", "Payment")} {index + 1}</strong>
                      {splitTenderLines.length > 1 && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={checkoutBusy}
                          onClick={() => setSplitTenderLines((lines) => lines.filter((_, lineIndex) => lineIndex !== index))}
                        >
                          {title("removePaymentLine", "Remove")}
                        </Button>
                      )}
                    </div>
                    <label className="block space-y-1 text-sm font-medium" htmlFor={`supermarket-split-method-${index}`}>
                      <span>{title("paymentMethod", "Payment method")}</span>
                      <select
                        id={`supermarket-split-method-${index}`}
                        className="min-h-11 w-full rounded-lg border border-input bg-background px-3"
                        value={line.method}
                        disabled={checkoutBusy}
                        onChange={(event) => {
                          const nextOption = splitPaymentOptions.find((candidate) => candidate.method === event.target.value);
                          if (!nextOption) return;
                          setSplitTenderLines((lines) => lines.map((current, lineIndex) => (
                            lineIndex === index
                              ? { ...current, method: nextOption.method, reference: "", tendered: "" }
                              : current
                          )));
                        }}
                      >
                        {splitPaymentOptions.map((paymentOption) => (
                          <option key={paymentOption.method} value={paymentOption.method}>{paymentOption.label}</option>
                        ))}
                      </select>
                    </label>
                    <label className="block space-y-1 text-sm font-medium" htmlFor={`supermarket-split-amount-${index}`}>
                      <span>{title("allocatedAmount", "Amount allocated (RWF)")}</span>
                      <input
                        id={`supermarket-split-amount-${index}`}
                        type="number"
                        min="1"
                        step="1"
                        inputMode="numeric"
                        className="min-h-11 w-full rounded-lg border border-input bg-background px-3"
                        value={line.amount}
                        disabled={checkoutBusy}
                        onChange={(event) => setSplitTenderLines((lines) => lines.map((current, lineIndex) => (
                          lineIndex === index ? { ...current, amount: event.target.value } : current
                        )))}
                      />
                    </label>
                    {line.method === "CASH" && (
                      <label className="block space-y-1 text-sm font-medium" htmlFor={`supermarket-split-tendered-${index}`}>
                        <span>{title("cashTenderedOptional", "Cash tendered (optional)")}</span>
                        <input
                          id={`supermarket-split-tendered-${index}`}
                          type="number"
                          min={line.amount || "1"}
                          step="1"
                          inputMode="numeric"
                          className="min-h-11 w-full rounded-lg border border-input bg-background px-3"
                          value={line.tendered}
                          disabled={checkoutBusy}
                          onChange={(event) => setSplitTenderLines((lines) => lines.map((current, lineIndex) => (
                            lineIndex === index ? { ...current, tendered: event.target.value } : current
                          )))}
                        />
                      </label>
                    )}
                    {option?.requiresReference && (
                      <label className="block space-y-1 text-sm font-medium" htmlFor={`supermarket-split-reference-${index}`}>
                        <span>{option.referenceLabel || title("paymentReference", "Payment reference")}</span>
                        <input
                          id={`supermarket-split-reference-${index}`}
                          className="min-h-11 w-full rounded-lg border border-input bg-background px-3"
                          value={line.reference}
                          disabled={checkoutBusy}
                          onChange={(event) => setSplitTenderLines((lines) => lines.map((current, lineIndex) => (
                            lineIndex === index ? { ...current, reference: event.target.value } : current
                          )))}
                        />
                      </label>
                    )}
                  </div>
                );
              })}
              {splitTenderLines.length < 10 && (
                <Button
                  type="button"
                  variant="outline"
                  className="w-full"
                  disabled={checkoutBusy}
                  onClick={() => {
                    const nextOption = splitPaymentOptions.find((option) => (
                      !splitTenderLines.some((line) => line.method === option.method)
                    )) || splitPaymentOptions[0];
                    setSplitTenderLines((lines) => [...lines, {
                      method: nextOption.method,
                      amount: "",
                      tendered: "",
                      reference: "",
                    }]);
                  }}
                >
                  {title("addPaymentLine", "Add payment method")}
                </Button>
              )}
              <p className="text-sm text-muted-foreground" role="status">
                {title("splitAllocatedTotal", "Allocated")}: {formatSupermarketMoney(
                  splitTenderLines.reduce((sum, line) => sum + (Number(line.amount) || 0), 0),
                )} / {formatSupermarketMoney(pendingPaymentSale?.balanceDue ?? displayedTotal)} RWF
              </p>
            </section>
          ) : null}
          {!splitTenderEnabled && effectivePaymentFlow && !pendingPaymentSale?.canComplete && (
            <label className="block space-y-1 text-sm font-medium" htmlFor="supermarket-payment-method">
              <span>{title("paymentMethod", "Payment method")}</span>
              <select
                id="supermarket-payment-method"
                className="min-h-11 w-full rounded-lg border border-input bg-background px-3"
                value={paymentMethod}
                disabled={checkoutBusy || Boolean(pendingPaymentSale?.needsManagerReview)}
                onChange={(event) => {
                  setPaymentMethod(event.target.value as SupermarketPaymentMethod);
                  setPaymentReference("");
                  setPayerPhone("");
                  setConfirmMobilePayment(false);
                }}
              >
                {paymentOptions.map((option) => (
                  <option key={option.method} value={option.method}>{option.label}</option>
                ))}
              </select>
            </label>
          )}
          {!splitTenderEnabled && paymentMethod === "CASH" && effectivePaymentFlow && !pendingPaymentSale?.canComplete && (
            <label className="block space-y-1 text-sm font-medium" htmlFor="supermarket-cash-tendered">
              <span>{title("cashTendered", "Cash tendered")}</span>
              <input
                id="supermarket-cash-tendered"
                type="number"
                min={pendingPaymentSale?.balanceDue ?? displayedTotal}
                step="1"
                inputMode="numeric"
                className="min-h-11 w-full rounded-lg border border-input bg-background px-3"
                value={cashTendered}
                disabled={checkoutBusy || Boolean(pendingPaymentSale?.needsManagerReview)}
                onChange={(event) => setCashTendered(event.target.value)}
              />
            </label>
          )}
          {!splitTenderEnabled && paymentMethod === "CASH" && Number(cashTendered) > (pendingPaymentSale?.balanceDue ?? displayedTotal) && (
            <p className="text-sm font-medium text-emerald-700 dark:text-emerald-300" role="status">
              {title("changeDue", "Change due")}: {formatSupermarketMoney(Number(cashTendered) - (pendingPaymentSale?.balanceDue ?? displayedTotal))} RWF
            </p>
          )}
          {!splitTenderEnabled && paymentOptions.find((option) => option.method === paymentMethod)?.requiresReference && (
            <label className="block space-y-1 text-sm font-medium" htmlFor="supermarket-payment-reference">
              <span>{paymentOptions.find((option) => option.method === paymentMethod)?.referenceLabel || title("paymentReference", "Payment reference")}</span>
              <input
                id="supermarket-payment-reference"
                className="min-h-11 w-full rounded-lg border border-input bg-background px-3"
                value={paymentReference}
                disabled={checkoutBusy || Boolean(pendingPaymentSale?.needsManagerReview)}
                onChange={(event) => setPaymentReference(event.target.value)}
              />
            </label>
          )}
          {!splitTenderEnabled && !pendingPaymentSale?.canComplete && (paymentMethod === "MTN_MOMO" || paymentMethod === "AIRTEL_MONEY") && (
            <>
              <label className="block space-y-1 text-sm font-medium" htmlFor="supermarket-payer-phone">
                <span>{title("payerPhone", "Payer phone (optional)")}</span>
                <input
                  id="supermarket-payer-phone"
                  type="tel"
                  className="min-h-11 w-full rounded-lg border border-input bg-background px-3"
                  value={payerPhone}
                  disabled={checkoutBusy || Boolean(pendingPaymentSale?.needsManagerReview)}
                  onChange={(event) => setPayerPhone(event.target.value)}
                />
              </label>
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={confirmMobilePayment}
                  disabled={checkoutBusy || Boolean(pendingPaymentSale?.needsManagerReview)}
                  onChange={(event) => setConfirmMobilePayment(event.target.checked)}
                />
                <span>{title("confirmMobilePayment", "I confirm that I received and checked this mobile-money payment.")}</span>
              </label>
            </>
          )}
          {checkoutError && <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">{checkoutError}</p>}
          {pendingPaymentSale && <p className="text-xs text-muted-foreground">{title("pendingSaleRetryHelp", "This pending sale will be reused on retry; do not start a second sale.")}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={checkoutBusy} onClick={() => setCheckoutOpen(false)}>
              {title("close", "Close")}
            </Button>
            <Button
              type="button"
              className="bg-emerald-700 text-white hover:bg-emerald-800"
              disabled={
                checkoutBusy
                || (isOnline && paymentFlowQuery.isPending)
                || (isOnline && paymentFlowQuery.isError)
                || Boolean(pendingPaymentSale?.needsManagerReview)
                || (!pendingPaymentSale?.canComplete && (!paymentOptions.length || (!splitTenderEnabled && !paymentMethod)))
              }
              onClick={() => void submitCheckout()}
            >
              {checkoutBusy
                ? title("processingPayment", "Processing payment…")
                : pendingPaymentSale
                  ? pendingPaymentSale.canComplete
                    ? title("completePendingSale", "Complete sale")
                    : title("retryPayment", "Retry payment")
                  : title("confirmPayment", "Confirm payment")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </main>
  );
}
