import { useCallback, useEffect, useState, type ReactNode } from "react";
import {
  Banknote,
  CalendarDays,
  ChefHat,
  CircleAlert,
  CircleDollarSign,
  Clock3,
  Download,
  FileText,
  LoaderCircle,
  Printer,
  RefreshCw,
  ReceiptText,
  Store,
  Tag,
  TrendingUp,
  Utensils,
  Users,
  Wine,
  type LucideIcon,
} from "lucide-react";
import { saveAs } from "file-saver";
import { useTranslation } from "react-i18next";
import { usePosAuth } from "@/app/pos-auth/PosAuthProvider";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/app/components/ui/button";
import { Input } from "@/app/components/ui/input";
import {
  getRestaurantReport,
  getRestaurantReportRegisters,
  getRestaurantWaiterTipBalances,
  payRestaurantWaiterTips,
  reverseRestaurantCashTip,
  PosAuthError,
  type RestaurantReport,
  type RestaurantAdvancedReportRow,
  type RestaurantReportRegister,
  type RestaurantReportType,
  type RestaurantWaiterTipBalance,
} from "@/services/posAuthService";
import {
  getRestaurantOfflineValue,
  saveRestaurantOfflineValue,
} from "./restaurantOfflineCache";

const REPORTS: Array<{ type: RestaurantReportType; label: string; icon: LucideIcon }> = [
  { type: "sales-by-item", label: "salesByItem", icon: TrendingUp },
  { type: "sales-by-category", label: "salesByCategory", icon: Utensils },
  { type: "sales-by-payment-method", label: "salesByPaymentMethod", icon: Banknote },
  { type: "open-orders", label: "openOrders", icon: Utensils },
  { type: "service-charges", label: "serviceCharges", icon: Banknote },
  { type: "tips", label: "tips", icon: CircleDollarSign },
  { type: "voids", label: "voids", icon: CircleAlert },
  { type: "comps", label: "comps", icon: CircleAlert },
  { type: "shifts", label: "shifts", icon: CalendarDays },
  { type: "sales-by-hour", label: "salesByHour", icon: Clock3 },
  { type: "waiter-performance", label: "waiterPerformance", icon: Users },
  { type: "promotion-effectiveness", label: "promotionEffectiveness", icon: Tag },
  { type: "recipe-consumption", label: "recipeConsumption", icon: ChefHat },
  { type: "bar-measures", label: "barMeasures", icon: Wine },
  { type: "item-margin", label: "grossMarginByItem", icon: CircleDollarSign },
];

const ADVANCED_COLUMNS: Partial<Record<RestaurantReportType, Array<{ key: string; label: string; format?: "money" | "percent" }>>> = {
  "sales-by-category": [
    { key: "name", label: "category" },
    { key: "quantity", label: "quantity" },
    { key: "sales", label: "sales", format: "money" },
  ],
  "sales-by-payment-method": [
    { key: "name", label: "paymentMethod" },
    { key: "paymentCount", label: "paymentCount" },
    { key: "invoiceCount", label: "invoiceCount" },
    { key: "sales", label: "sales", format: "money" },
  ],
  comps: [
    { key: "name", label: "item" },
    { key: "quantity", label: "quantity" },
    { key: "waivedSubtotal", label: "compValue", format: "money" },
    { key: "reason", label: "reason" },
    { key: "requestedByName", label: "requestedBy" },
    { key: "approvedByName", label: "approvedBy" },
  ],
  "sales-by-hour": [
    { key: "hour", label: "hour" },
    { key: "invoiceCount", label: "invoiceCount" },
    { key: "sales", label: "sales", format: "money" },
  ],
  "waiter-performance": [
    { key: "name", label: "staff" },
    { key: "invoiceCount", label: "invoiceCount" },
    { key: "sales", label: "sales", format: "money" },
    { key: "averageSale", label: "averageSale", format: "money" },
  ],
  "promotion-effectiveness": [
    { key: "name", label: "promotion" },
    { key: "itemCount", label: "itemCount" },
    { key: "quantity", label: "quantity" },
    { key: "discount", label: "discount", format: "money" },
    { key: "sales", label: "promotionSales", format: "money" },
  ],
  "recipe-consumption": [
    { key: "productName", label: "stockItem" },
    { key: "quantity", label: "quantity" },
    { key: "unit", label: "unit" },
    { key: "status", label: "status" },
    { key: "cost", label: "cost", format: "money" },
  ],
  "bar-measures": [
    { key: "productName", label: "stockItem" },
    { key: "servings", label: "servings" },
    { key: "stockUsed", label: "stockUsed" },
    { key: "unit", label: "unit" },
    { key: "bottleEquivalent", label: "bottleEquivalent" },
    { key: "cost", label: "cost", format: "money" },
  ],
  "item-margin": [
    { key: "name", label: "item" },
    { key: "quantity", label: "quantity" },
    { key: "netSales", label: "netSales", format: "money" },
    { key: "cost", label: "cost", format: "money" },
    { key: "margin", label: "grossMargin", format: "money" },
    { key: "marginPct", label: "grossMarginPct", format: "percent" },
  ],
  tips: [
    { key: "collected", label: "tipsCollected", format: "money" },
    { key: "reversed", label: "tipsReversed", format: "money" },
    { key: "paidOut", label: "tipsPaidOut", format: "money" },
    { key: "available", label: "tipsAvailable", format: "money" },
  ],
};

function dateValue(value: Date) {
  return value.toISOString().slice(0, 10);
}

function money(value: number | null | undefined) {
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency: "RWF",
    maximumFractionDigits: 0,
  }).format(Number.isFinite(value) ? Number(value) : 0);
}

function errorText(error: unknown, fallback: string) {
  return error instanceof PosAuthError || error instanceof Error ? error.message : fallback;
}

export default function RestaurantReportsPage() {
  const { t } = useTranslation();
  const { binding, sessionToken, can } = usePosAuth();
  const { accessToken, companyId } = useAuth();
  const [type, setType] = useState<RestaurantReportType>("sales-by-item");
  const [to, setTo] = useState(() => dateValue(new Date()));
  const [from, setFrom] = useState(() => dateValue(new Date(Date.now() - 29 * 24 * 60 * 60 * 1000)));
  const [registers, setRegisters] = useState<RestaurantReportRegister[]>([]);
  const [registerId, setRegisterId] = useState("");
  const [registersLoading, setRegistersLoading] = useState(true);
  const [registersError, setRegistersError] = useState("");
  const [report, setReport] = useState<RestaurantReport | null>(null);
  const [reportFromCache, setReportFromCache] = useState(false);
  const [reportCacheSavedAt, setReportCacheSavedAt] = useState<string | null>(null);
  const [offlineCacheError, setOfflineCacheError] = useState("");
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");
  const [waiterTipBalances, setWaiterTipBalances] = useState<RestaurantWaiterTipBalance[]>([]);
  const [tipPayoutWaiterId, setTipPayoutWaiterId] = useState("");
  const [tipPayoutAmount, setTipPayoutAmount] = useState("");
  const [tipPayoutReason, setTipPayoutReason] = useState("");
  const [tipPayoutBusy, setTipPayoutBusy] = useState(false);
  const [tipActionError, setTipActionError] = useState("");
  const [tipActionMessage, setTipActionMessage] = useState("");
  const [tipReversalAmounts, setTipReversalAmounts] = useState<Record<string, string>>({});
  const [tipReversalReasons, setTipReversalReasons] = useState<Record<string, string>>({});
  const [networkAvailable, setNetworkAvailable] = useState(() => (
    typeof navigator === "undefined" || navigator.onLine
  ));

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

  useEffect(() => {
    let active = true;
    setRegisters([]);
    setRegisterId("");
    setReport(null);
    setRegistersError("");
    if (!accessToken || !companyId) {
      setRegistersLoading(false);
      return () => { active = false; };
    }

    setRegistersLoading(true);
    const loadRegisters = async () => {
      try {
        let result: RestaurantReportRegister[];
        if (typeof navigator !== "undefined" && !navigator.onLine) {
          const cached = binding
            ? await getRestaurantOfflineValue<RestaurantReportRegister[]>(binding, "report-registers")
            : null;
          if (!cached) throw new Error(t("restaurantReports.offlineRegistersUnavailable", {
            defaultValue: "No saved Restaurant report registers are available on this device.",
          }));
          result = cached.value;
        } else {
          result = await getRestaurantReportRegisters(accessToken, companyId);
          if (binding) {
            try {
              await saveRestaurantOfflineValue(binding, "report-registers", result);
            } catch (cacheError: unknown) {
              if (active) setOfflineCacheError(errorText(
                cacheError,
                "Report registers could not be cached for offline use.",
              ));
            }
          }
        }
        if (!active) return;
        setRegisters(result);
        const boundRegisterId = binding?.register.id;
        setRegisterId(result.find((register) => register.id === boundRegisterId)?.id || result[0]?.id || "");
      } catch (loadError: unknown) {
        if (active) setRegistersError(errorText(loadError, t("restaurantReports.registersLoadFailed")));
      } finally {
        if (active) setRegistersLoading(false);
      }
    };
    void loadRegisters();

    return () => { active = false; };
  }, [accessToken, binding?.register.id, companyId, t]);

  const loadReport = useCallback(async () => {
    if (!accessToken || !companyId || !registerId || !registers.some((register) => register.id === registerId)) return;
    setLoading(true);
    setError("");
    setReport(null);
    setReportFromCache(false);
    setReportCacheSavedAt(null);
    try {
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        const cached = binding
          ? await getRestaurantOfflineValue<RestaurantReport>(
            binding,
            `report-${registerId}-${type}-${from}-${to}`,
          )
          : null;
        if (!cached) {
          throw new Error(t("restaurantReports.offlineReportUnavailable", {
            defaultValue: "No saved copy of this report is available on this device.",
          }));
        }
        setReport(cached.value);
        setReportFromCache(true);
        setReportCacheSavedAt(cached.savedAt);
      } else {
        const result = await getRestaurantReport(type, from, to, registerId, accessToken, companyId);
        setReport(result);
        if (binding) {
          try {
            await saveRestaurantOfflineValue(binding, `report-${registerId}-${type}-${from}-${to}`, result);
            setOfflineCacheError("");
          } catch (cacheError: unknown) {
            setOfflineCacheError(errorText(
              cacheError,
              "This report could not be cached for offline use.",
            ));
          }
        }
      }
    } catch (loadError) {
      setError(errorText(loadError, t("restaurantReports.loadFailed")));
    } finally {
      setLoading(false);
    }
  }, [accessToken, binding, companyId, from, registerId, registers, t, to, type]);

  useEffect(() => {
    if (!registersLoading && registerId) void loadReport();
  }, [loadReport, registerId, registersLoading]);

  useEffect(() => {
    let active = true;
    if (type !== "tips" || !binding || !sessionToken || !can("pos.payment.reconcile")) {
      setWaiterTipBalances([]);
      return () => { active = false; };
    }
    void getRestaurantWaiterTipBalances(binding, sessionToken)
      .then((balances) => { if (active) setWaiterTipBalances(balances); })
      .catch((loadError: unknown) => {
        if (active) setTipActionError(errorText(loadError, t("restaurantReports.tipsLoadFailed")));
      });
    return () => { active = false; };
  }, [binding, can, sessionToken, t, type]);

  const refreshTipBalances = async () => {
    if (!binding || !sessionToken) return;
    setWaiterTipBalances(await getRestaurantWaiterTipBalances(binding, sessionToken));
  };

  const submitTipPayout = async () => {
    if (!networkAvailable) {
      setTipActionError(t("restaurantReports.offlineTipActionsUnavailable", {
        defaultValue: "Tip payouts and reversals require a server connection.",
      }));
      return;
    }
    if (!binding || !sessionToken || !tipPayoutWaiterId) return;
    setTipPayoutBusy(true);
    setTipActionError("");
    setTipActionMessage("");
    try {
      const result = await payRestaurantWaiterTips({
        waiterId: tipPayoutWaiterId,
        amount: Number(tipPayoutAmount),
        reason: tipPayoutReason.trim(),
      }, binding, sessionToken, crypto.randomUUID());
      setTipActionMessage(result.payout.postingStatus === "posted"
        ? t("restaurantReports.tipPayoutRecorded")
        : t("restaurantReports.tipPostingPending"));
      setTipPayoutAmount("");
      setTipPayoutReason("");
      await Promise.all([loadReport(), refreshTipBalances()]);
    } catch (actionError) {
      setTipActionError(errorText(actionError, t("restaurantReports.tipPayoutFailed")));
    } finally {
      setTipPayoutBusy(false);
    }
  };

  const submitTipReversal = async (tipId: string) => {
    if (!networkAvailable) {
      setTipActionError(t("restaurantReports.offlineTipActionsUnavailable", {
        defaultValue: "Tip payouts and reversals require a server connection.",
      }));
      return;
    }
    if (!binding || !sessionToken) return;
    setTipPayoutBusy(true);
    setTipActionError("");
    setTipActionMessage("");
    try {
      const result = await reverseRestaurantCashTip(tipId, {
        amount: Number(tipReversalAmounts[tipId]),
        reason: tipReversalReasons[tipId]?.trim() || "",
      }, binding, sessionToken, crypto.randomUUID());
      setTipActionMessage(result.reversal.postingStatus === "posted"
        ? t("restaurantReports.tipReversalRecorded")
        : t("restaurantReports.tipPostingPending"));
      setTipReversalAmounts((current) => ({ ...current, [tipId]: "" }));
      setTipReversalReasons((current) => ({ ...current, [tipId]: "" }));
      await Promise.all([loadReport(), refreshTipBalances()]);
    } catch (actionError) {
      setTipActionError(errorText(actionError, t("restaurantReports.tipReversalFailed")));
    } finally {
      setTipPayoutBusy(false);
    }
  };

  const selectedRegister = registers.find((register) => register.id === registerId);

  const exportToExcel = async () => {
    if (!report) return;
    setExporting(true);
    setError("");
    try {
      const ExcelJS = await import("exceljs");
      const workbook = new ExcelJS.Workbook();
      const reportLabel = t(`restaurantReports.${REPORTS.find((entry) => entry.type === report.type)?.label || report.type}`);
      const summary = workbook.addWorksheet("Summary");
      summary.addRows([
        [t("restaurantReports.report"), reportLabel],
        [t("restaurantReports.register"), selectedRegister ? `${selectedRegister.name} (${selectedRegister.code})` : ""],
        [t("restaurantReports.from"), report.from.slice(0, 10)],
        [t("restaurantReports.to"), report.to.slice(0, 10)],
        ...Object.entries(report)
          .filter(([key, value]) => !["type", "from", "to"].includes(key)
            && (value == null || ["string", "number", "boolean"].includes(typeof value)))
          .map(([key, value]) => [t(`restaurantReports.${key}`), value ?? ""]),
      ]);
      const rows = exportRows(report);
      const details = workbook.addWorksheet("Details");
      if (rows.length) {
        const headers = [...new Set(rows.flatMap((row) => Object.keys(row)))];
        details.addRow(headers.map((key) => exportColumnLabel(report.type, key, t)));
        for (const row of rows) {
          details.addRow(headers.map((key) => excelCell(row[key])));
        }
        details.getRow(1).font = { bold: true };
        details.views = [{ state: "frozen", ySplit: 1 }];
        details.columns = headers.map((header) => ({
          width: Math.min(Math.max(header.length + 2, 14), 36),
        }));
      } else {
        details.addRow([t("restaurantReports.noRows")]);
      }
      summary.getColumn(1).width = 28;
      summary.getColumn(2).width = 36;
      const buffer = await workbook.xlsx.writeBuffer();
      const filename = `restaurant-${report.type}-${report.from.slice(0, 10)}-to-${report.to.slice(0, 10)}.xlsx`;
      saveAs(new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), filename);
    } catch (exportError) {
      setError(errorText(exportError, t("restaurantReports.exportFailed")));
    } finally {
      setExporting(false);
    }
  };

  const printReport = () => {
    if (!report) return;
    const previousTitle = document.title;
    document.title = `restaurant-${report.type}-${report.from.slice(0, 10)}-to-${report.to.slice(0, 10)}`;
    try {
      window.print();
    } finally {
      document.title = previousTitle;
    }
  };

  const dateFilters = type !== "open-orders";
  const advancedColumns = ADVANCED_COLUMNS[type];
  const advancedRows: RestaurantAdvancedReportRow[] = report?.type === "sales-by-hour"
    ? report.hours || []
    : report?.type === "tips"
      ? report.waiters || []
      : report?.rows || [];
  return (
    <main className="restaurant-reports-page mx-auto grid w-full max-w-[1480px] gap-5 px-3 py-4 text-foreground sm:gap-6 sm:px-5 sm:py-6 lg:px-8 lg:py-8">
      <style>{`@media print {
        @page { margin: 12mm; }
        body * { visibility: hidden !important; }
        .restaurant-reports-page, .restaurant-reports-page * { visibility: visible !important; }
        .restaurant-reports-page { position: absolute !important; inset: 0 !important; width: 100% !important; max-width: none !important; padding: 0 !important; }
        .restaurant-report-controls, .restaurant-report-tabs, .restaurant-report-actions { display: none !important; }
      }`}</style>
      <header className="relative isolate overflow-hidden rounded-[1.75rem] border border-border bg-gradient-to-br from-card via-card to-amber-500/5 p-5 text-card-foreground shadow-sm sm:p-7 lg:p-8">
        <div className="pointer-events-none absolute -right-10 -top-20 -z-10 size-64 rounded-full bg-primary/10 blur-3xl" />
        <div className="flex items-start gap-4 sm:items-center">
          <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-primary text-primary-foreground shadow-sm sm:size-14">
            <Store className="size-6 sm:size-7" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-[0.68rem] font-bold uppercase tracking-[0.2em] text-primary sm:text-xs">
              {t("restaurantReports.eyebrow")}
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl lg:text-4xl">
              {t("restaurantReports.title")}
            </h1>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground sm:text-base">
              {t("restaurantReports.subtitle")}
            </p>
          </div>
        </div>
      </header>

      {registersLoading ? (
        <div className="flex items-center gap-3 rounded-2xl border border-border bg-card p-5 text-sm text-muted-foreground" role="status">
          <LoaderCircle className="size-5 animate-spin text-amber-500" />
          {t("restaurantReports.loadingRegisters")}
        </div>
      ) : registersError ? (
        <StateMessage icon={CircleAlert} role="alert" tone="error" text={registersError} />
      ) : !registers.length ? (
        <StateMessage icon={Store} text={t("restaurantReports.noRegisters")} />
      ) : (
        <>
          <div className="-mx-3 overflow-x-auto px-3 sm:mx-0 sm:px-0">
            <nav
              className="restaurant-report-tabs flex w-max min-w-full gap-2 rounded-2xl border border-border bg-card/80 p-1.5 shadow-sm sm:min-w-0 sm:w-fit"
              aria-label={t("restaurantReports.title")}
              role="tablist"
            >
              {REPORTS.map(({ type: reportType, label, icon: Icon }) => {
                const selected = type === reportType;
                return (
                  <button
                    key={reportType}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    tabIndex={selected ? 0 : -1}
                    onClick={() => setType(reportType)}
                    className={`inline-flex min-h-11 items-center justify-center gap-2 whitespace-nowrap rounded-xl px-3.5 text-sm font-semibold transition-colors sm:px-5 ${
                      selected
                        ? "bg-amber-400 text-amber-950 shadow-sm"
                        : "text-muted-foreground hover:bg-muted hover:text-foreground"
                    }`}
                  >
                    <Icon className="size-4" aria-hidden="true" />
                    {t(`restaurantReports.${label}`)}
                  </button>
                );
              })}
            </nav>
          </div>

          <section aria-label={t("restaurantReports.filters")} className="restaurant-report-controls rounded-3xl border border-border bg-card p-4 shadow-sm sm:p-5">
            <div className={`grid gap-3 ${dateFilters ? "sm:grid-cols-2 xl:grid-cols-[minmax(0,1.4fr)_repeat(2,minmax(0,1fr))_auto]" : "sm:grid-cols-[minmax(0,1fr)_auto]"}`}>
              <label className="grid min-w-0 gap-1.5 text-sm font-semibold">
                {t("restaurantReports.register")}
                <select
                  value={registerId}
                  onChange={(event) => setRegisterId(event.target.value)}
                  className="h-11 w-full min-w-0 rounded-xl border border-input bg-background px-3 text-sm font-medium text-foreground outline-none transition focus-visible:ring-2 focus-visible:ring-amber-400"
                >
                  {registers.map((register) => (
                    <option key={register.id} value={register.id}>
                      {register.name} · {register.code}{register.isActive ? "" : ` · ${t("restaurantReports.inactive")}`}
                    </option>
                  ))}
                </select>
              </label>
              {dateFilters && (
                <>
                  <label className="grid min-w-0 gap-1.5 text-sm font-semibold">
                    {t("restaurantReports.from")}
                    <Input
                      type="date"
                      value={from}
                      max={to}
                      onChange={(event) => setFrom(event.target.value)}
                      className="h-11 w-full min-w-0 rounded-xl"
                    />
                  </label>
                  <label className="grid min-w-0 gap-1.5 text-sm font-semibold">
                    {t("restaurantReports.to")}
                    <Input
                      type="date"
                      value={to}
                      min={from}
                      max={dateValue(new Date())}
                      onChange={(event) => setTo(event.target.value)}
                      className="h-11 w-full min-w-0 rounded-xl"
                    />
                  </label>
                </>
              )}
              <Button
                type="button"
                variant="outline"
                disabled={loading || !registerId}
                onClick={() => void loadReport()}
                className={`h-11 w-full self-end rounded-xl border-border ${dateFilters ? "sm:col-span-2 xl:col-span-1" : "sm:col-span-1"}`}
              >
                {loading ? <LoaderCircle className="mr-2 size-4 animate-spin" /> : <RefreshCw className="mr-2 size-4" />}
                {t("restaurantReports.refresh")}
              </Button>
            </div>
          </section>

          {report && reportFromCache && (
            <aside role="status" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-300/30 dark:bg-amber-300/10 dark:text-amber-100">
              {t("restaurantReports.cachedReportNotice", {
                defaultValue: "Offline copy — this report is not current.",
              })}
              {reportCacheSavedAt
                ? ` ${t("restaurantReports.cachedReportUpdatedAt", { defaultValue: "Last updated" })} ${new Date(reportCacheSavedAt).toLocaleString()}.`
                : ""}
            </aside>
          )}

          {offlineCacheError && (
            <StateMessage icon={CircleAlert} role="alert" tone="error" text={offlineCacheError} />
          )}

          {error && <StateMessage icon={CircleAlert} role="alert" tone="error" text={error} />}

          {loading && !report ? (
            <ReportLoading text={t("restaurantReports.loading")} />
          ) : report ? (
            <section role="tabpanel" className="grid min-w-0 gap-5 sm:gap-6">
              <p className="text-sm text-muted-foreground">
                {t("restaurantReports.register")}: {selectedRegister
                  ? `${selectedRegister.name} (${selectedRegister.code})`
                  : registerId}
                {" · "}
                {t("restaurantReports.from")} {report.from.slice(0, 10)} — {t("restaurantReports.to")} {report.to.slice(0, 10)}
              </p>
              <div className="restaurant-report-actions flex flex-wrap justify-end gap-2">
                <Button type="button" variant="outline" permission="pos.report.x" onClick={printReport} className="min-h-10 rounded-xl">
                  <Printer className="mr-2 size-4" />
                  {t("restaurantReports.exportPdf")}
                </Button>
                <Button type="button" permission="pos.report.x" onClick={() => void exportToExcel()} disabled={exporting} className="min-h-10 rounded-xl">
                  {exporting ? <LoaderCircle className="mr-2 size-4 animate-spin" /> : <Download className="mr-2 size-4" />}
                  {exporting ? t("restaurantReports.exporting") : t("restaurantReports.exportExcel")}
                </Button>
              </div>
              {report.type === "comps" && (
                <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-3">
                  <Summary icon={CircleAlert} tone="amber" label={t("restaurantReports.compCount")} value={String(report.count || 0)} />
                  <Summary icon={Utensils} tone="blue" label={t("restaurantReports.quantity")} value={String(report.totalQuantity || 0)} />
                  <Summary icon={CircleDollarSign} tone="violet" label={t("restaurantReports.compValue")} value={money(report.totalValue)} />
                </div>
              )}
              {report.type === "item-margin" && (
                <aside
                  aria-label={t("restaurantReports.costingUnavailableTitle")}
                  className="grid gap-2 rounded-2xl border border-amber-300/70 bg-amber-50/80 p-4 text-sm leading-6 text-amber-950 dark:border-amber-300/20 dark:bg-amber-300/10 dark:text-amber-100"
                >
                  <p>{t("restaurantReports.grossMarginScope")}</p>
                  <p>{t("restaurantReports.laborUnavailable")}</p>
                  <p>{t("restaurantReports.profitUnavailable")}</p>
                </aside>
              )}
              {report.type === "sales-by-item" && (
                <>
                  <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 2xl:grid-cols-4">
                    <Summary icon={Banknote} tone="emerald" label={t("restaurantReports.paidSales")} value={money(report.totalSales)} />
                    <Summary icon={ReceiptText} tone="blue" label={t("restaurantReports.invoices")} value={String(report.invoiceCount || 0)} />
                    <Summary icon={FileText} tone="amber" label={t("restaurantReports.billsIssued")} value={String(report.billsIssued || 0)} />
                    <Summary icon={TrendingUp} tone="violet" label={t("restaurantReports.billedTotal")} value={money(report.billedTotal)} />
                  </div>
                  <ReportCard title={t("restaurantReports.salesByItem")} icon={TrendingUp}>
                    <div className="hidden overflow-x-auto sm:block">
                      <table className="w-full min-w-[32rem] text-left text-sm">
                        <thead className="bg-muted/70 text-xs uppercase tracking-wide text-muted-foreground">
                          <tr>
                            <th scope="col" className="px-4 py-3">{t("restaurantReports.item")}</th>
                            <th scope="col" className="px-4 py-3">{t("restaurantReports.quantity")}</th>
                            <th scope="col" className="px-4 py-3 text-right">{t("restaurantReports.sales")}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {report.items?.map((item) => (
                            <tr key={`${item.productId}-${item.name}`} className="border-t border-border/70 transition-colors hover:bg-muted/30">
                              <td className="px-4 py-3.5 font-semibold">{item.name}</td>
                              <td className="px-4 py-3.5 tabular-nums">{item.quantity}</td>
                              <td className="px-4 py-3.5 text-right font-semibold tabular-nums">{money(item.sales)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <div className="grid gap-2 p-3 sm:hidden">
                      {report.items?.map((item) => (
                        <article key={`${item.productId}-${item.name}`} className="rounded-2xl border border-border bg-background p-4">
                          <h3 className="break-words font-semibold">{item.name}</h3>
                          <div className="mt-3 flex items-end justify-between gap-3 text-sm">
                            <span className="text-muted-foreground">{t("restaurantReports.quantity")}: {item.quantity}</span>
                            <span className="text-right font-bold tabular-nums">{money(item.sales)}</span>
                          </div>
                        </article>
                      ))}
                    </div>
                    {!report.items?.length && <Empty icon={ReceiptText} text={t("restaurantReports.noPaidRows")} />}
                  </ReportCard>
                </>
              )}

              {advancedColumns && (
                <ReportCard
                  title={t(`restaurantReports.${REPORTS.find((entry) => entry.type === report.type)?.label || ""}`)}
                  icon={REPORTS.find((entry) => entry.type === report.type)?.icon || TrendingUp}
                >
                  {advancedRows.length ? (
                    <div className="grid gap-3 p-3 sm:grid-cols-2 2xl:grid-cols-3">
                      {advancedRows.map((row, rowIndex) => (
                        <article
                          key={String(row.id || row.productId || row.promotionId || row.waiterId || row.hour || rowIndex)}
                          className="min-w-0 rounded-2xl border border-border bg-background p-4"
                        >
                          <h3 className="break-words font-semibold">
                            {row.hour != null
                              ? `${String(row.hour).padStart(2, "0")}:00`
                              : String(row.name || row.productName || row.promotionName || row.waiterId || t("restaurantReports.stockItem"))}
                          </h3>
                          <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
                            {advancedColumns.filter((column) => column.key !== "name" && column.key !== "productName").map((column) => {
                              const value = row[column.key];
                              const formatted = value == null
                                ? "—"
                                : column.format === "money"
                                  ? money(Number(value))
                                  : column.format === "percent"
                                    ? `${Number(value).toFixed(1)}%`
                                    : String(value);
                              return (
                                <div key={column.key} className="min-w-0">
                                  <dt className="text-xs text-muted-foreground">{t(`restaurantReports.${column.label}`)}</dt>
                                  <dd className="mt-0.5 break-words font-semibold tabular-nums">{formatted}</dd>
                                </div>
                              );
                            })}
                          </dl>
                        </article>
                      ))}
                    </div>
                  ) : (
                    <Empty icon={CircleAlert} text={t("restaurantReports.noRows")} />
                  )}
                </ReportCard>
              )}

              {report.type === "open-orders" && (
                <>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                    <Summary icon={Utensils} tone="blue" label={t("restaurantReports.openOrderCount", { count: report.count || 0 })} value={String(report.count || 0)} />
                    <Summary icon={ReceiptText} tone="amber" label={t("restaurantReports.billedTotal")} value={money(report.billedTotal)} />
                    <Summary icon={Banknote} tone="emerald" label={t("restaurantReports.amountReceived")} value={money(report.amountReceived)} />
                  </div>
                  <p className="rounded-2xl border border-amber-300/70 bg-amber-50/80 px-4 py-3 text-sm leading-6 text-amber-950 dark:border-amber-300/20 dark:bg-amber-300/10 dark:text-amber-100">
                    {t("restaurantReports.openOrderBillingHelp")}
                  </p>
                  <ReportCard title={t("restaurantReports.openOrders")} icon={Utensils}>
                    <div className="hidden overflow-x-auto lg:block">
                      <table className="w-full min-w-[58rem] text-left text-sm">
                        <thead className="bg-muted/70 text-xs uppercase tracking-wide text-muted-foreground">
                          <tr>
                            <th scope="col" className="px-4 py-3">{t("restaurantReports.order")}</th>
                            <th scope="col" className="px-4 py-3">{t("restaurantReports.status")}</th>
                            <th scope="col" className="px-4 py-3">{t("restaurantReports.quantity")}</th>
                            <th scope="col" className="px-4 py-3 text-right">{t("restaurantReports.billedTotal")}</th>
                            <th scope="col" className="px-4 py-3 text-right">{t("restaurantReports.amountReceived")}</th>
                            <th scope="col" className="px-4 py-3 text-right">{t("restaurantReports.balanceDue")}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {report.orders?.map((order) => (
                            <tr key={order.id} className="border-t border-border/70 transition-colors hover:bg-muted/30">
                              <td className="px-4 py-3.5 font-semibold">{orderName(order, t)}</td>
                              <td className="px-4 py-3.5"><StatusPill status={order.status} t={t} /></td>
                              <td className="px-4 py-3.5 tabular-nums">{order.itemCount}</td>
                              <td className="px-4 py-3.5 text-right tabular-nums">{money(order.billTotal)}</td>
                              <td className="px-4 py-3.5 text-right tabular-nums">{money(order.amountReceived)}</td>
                              <td className="px-4 py-3.5 text-right font-semibold tabular-nums">{money(order.balanceDue)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <div className="grid gap-3 p-3 lg:hidden">
                      {report.orders?.map((order) => (
                        <article key={order.id} className="min-w-0 rounded-2xl border border-border bg-background p-4">
                          <div className="flex min-w-0 items-start justify-between gap-3">
                            <h3 className="min-w-0 break-words font-semibold">{orderName(order, t)}</h3>
                            <StatusPill status={order.status} t={t} />
                          </div>
                          <p className="mt-1 text-xs text-muted-foreground">
                            {t("restaurantReports.quantity")}: <span className="font-semibold tabular-nums text-foreground">{order.itemCount}</span>
                          </p>
                          <div className="mt-4 grid grid-cols-2 gap-3 border-t border-border pt-3">
                            <MobileAmount label={t("restaurantReports.billedTotal")} value={money(order.billTotal)} />
                            <MobileAmount label={t("restaurantReports.amountReceived")} value={money(order.amountReceived)} />
                            <MobileAmount label={t("restaurantReports.balanceDue")} value={money(order.balanceDue)} emphasize />
                          </div>
                        </article>
                      ))}
                    </div>
                    {!report.orders?.length && <Empty icon={Utensils} text={t("restaurantReports.noRows")} />}
                  </ReportCard>
                </>
              )}

              {report.type === "service-charges" && (
                <>
                  <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 2xl:grid-cols-3">
                    <Summary icon={Banknote} tone="emerald" label={t("restaurantReports.serviceChargeTotal")} value={money(report.totalServiceCharge)} />
                    <Summary icon={ReceiptText} tone="blue" label={t("restaurantReports.serviceChargeTax")} value={money(report.totalServiceChargeTax)} />
                    <Summary icon={CircleAlert} tone="amber" label={t("restaurantReports.serviceChargeOverrides")} value={String(report.overrideCount || 0)} />
                  </div>
                  <ReportCard title={t("restaurantReports.serviceChargeOverrides")} icon={CircleAlert}>
                    <div className="hidden overflow-x-auto sm:block">
                      <table className="w-full min-w-[52rem] text-left text-sm">
                        <thead className="bg-muted/70 text-xs uppercase tracking-wide text-muted-foreground">
                          <tr>
                            <th scope="col" className="px-4 py-3">{t("restaurantReports.order")}</th>
                            <th scope="col" className="px-4 py-3">{t("restaurantReports.staff")}</th>
                            <th scope="col" className="px-4 py-3">{t("restaurantReports.serviceChargeRate")}</th>
                            <th scope="col" className="px-4 py-3 text-right">{t("restaurantReports.serviceChargeAmount")}</th>
                            <th scope="col" className="px-4 py-3">{t("restaurantReports.reason")}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {report.overrides?.map((override) => (
                            <tr key={override.id} className="border-t border-border/70">
                              <td className="px-4 py-3.5 font-semibold">{override.orderId.slice(-6)} · {override.checkNumber}</td>
                              <td className="px-4 py-3.5">{override.managerName || override.managerId || "—"}</td>
                              <td className="px-4 py-3.5">{override.ratePct == null ? "—" : `${override.ratePct}%`}</td>
                              <td className="px-4 py-3.5 text-right tabular-nums">{money(override.amount)}</td>
                              <td className="max-w-72 break-words px-4 py-3.5">{override.reason}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <div className="grid gap-3 p-3 sm:hidden">
                      {report.overrides?.map((override) => (
                        <article key={override.id} className="rounded-2xl border border-border bg-background p-4">
                          <h3 className="font-semibold">{override.orderId.slice(-6)} · {override.checkNumber}</h3>
                          <dl className="mt-3 grid gap-2 text-sm">
                            <Detail label={t("restaurantReports.staff")} value={override.managerName || override.managerId} />
                            <Detail label={t("restaurantReports.serviceChargeRate")} value={override.ratePct == null ? "—" : `${override.ratePct}%`} />
                            <Detail label={t("restaurantReports.serviceChargeAmount")} value={money(override.amount)} />
                            <Detail label={t("restaurantReports.reason")} value={override.reason} />
                          </dl>
                        </article>
                      ))}
                    </div>
                    {!report.overrides?.length && <Empty icon={CircleAlert} text={t("restaurantReports.noRows")} />}
                  </ReportCard>
                </>
              )}

              {report.type === "tips" && (
                <>
                  <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 2xl:grid-cols-4">
                    <Summary icon={Banknote} tone="emerald" label={t("restaurantReports.tipsCollected")} value={money(report.totalTips)} />
                    <Summary icon={CircleAlert} tone="amber" label={t("restaurantReports.tipsReversed")} value={money(report.totalReversals)} />
                    <Summary icon={Users} tone="blue" label={t("restaurantReports.tipsPaidOut")} value={money(report.totalPayouts)} />
                    <Summary icon={CircleDollarSign} tone="violet" label={t("restaurantReports.tipsNetCash")} value={money(report.netCashEffect)} />
                  </div>
                  {can("pos.payment.reconcile") && (
                    <ReportCard title={t("restaurantReports.tipPayout")} icon={Banknote}>
                      {tipActionError && <p role="alert" className="mb-3 rounded-xl bg-rose-50 p-3 text-sm text-rose-800 dark:bg-rose-300/10 dark:text-rose-100">{tipActionError}</p>}
                      {tipActionMessage && <p role="status" className="mb-3 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800 dark:bg-emerald-300/10 dark:text-emerald-100">{tipActionMessage}</p>}
                      <p className="mb-3 text-sm text-muted-foreground">{t("restaurantReports.tipPayoutHelp")}</p>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <label className="grid gap-1 text-sm font-semibold">
                          {t("restaurantReports.staff")}
                          <select
                            value={tipPayoutWaiterId}
                            onChange={(event) => setTipPayoutWaiterId(event.target.value)}
                            className="h-11 rounded-xl border border-input bg-background px-3"
                          >
                            <option value="">{t("restaurantReports.selectWaiter")}</option>
                            {waiterTipBalances.map((balance) => (
                              <option key={balance.waiterId} value={balance.waiterId} disabled={balance.available <= 0 || balance.postingPending}>
                                {balance.waiterName} — {money(balance.available)}{balance.postingPending ? ` · ${t("restaurantReports.tipPostingPendingShort")}` : ""}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="grid gap-1 text-sm font-semibold">
                          {t("restaurantReports.payoutAmount")}
                          <input
                            type="number"
                            min={1}
                            max={waiterTipBalances.find((balance) => balance.waiterId === tipPayoutWaiterId)?.available || 0}
                            step={1}
                            value={tipPayoutAmount}
                            onChange={(event) => setTipPayoutAmount(event.target.value)}
                            className="h-11 rounded-xl border border-input bg-background px-3 text-right"
                          />
                        </label>
                        <label className="grid gap-1 text-sm font-semibold sm:col-span-2">
                          {t("restaurantReports.reason")}
                          <textarea
                            value={tipPayoutReason}
                            onChange={(event) => setTipPayoutReason(event.target.value)}
                            minLength={10}
                            maxLength={500}
                            className="min-h-20 rounded-xl border border-input bg-background p-3"
                          />
                        </label>
                      </div>
                      <Button
                        type="button"
                        disabled={!networkAvailable
                          || tipPayoutBusy
                          || !tipPayoutWaiterId
                          || Number(tipPayoutAmount) <= 0
                          || tipPayoutReason.trim().length < 10
                          || waiterTipBalances.find((balance) => balance.waiterId === tipPayoutWaiterId)?.postingPending === true}
                        onClick={() => void submitTipPayout()}
                        permission="pos.payment.reconcile"
                        className="mt-3 min-h-11 w-full rounded-xl sm:w-auto"
                      >
                        {tipPayoutBusy && <LoaderCircle className="mr-2 size-4 animate-spin" />}
                        {t("restaurantReports.payOutTips")}
                      </Button>
                    </ReportCard>
                  )}
                  {advancedColumns && (
                    <ReportCard title={t("restaurantReports.tipsByWaiter")} icon={Users}>
                      {advancedRows.length ? (
                        <div className="grid gap-3 p-3 sm:grid-cols-2 2xl:grid-cols-3">
                          {advancedRows.map((row) => (
                            <article key={String(row.waiterId)} className="min-w-0 rounded-2xl border border-border bg-background p-4">
                              <h3 className="break-words font-semibold">{String(row.name || row.waiterId)}</h3>
                              <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
                                {advancedColumns.map((column) => (
                                  <div key={column.key}>
                                    <dt className="text-xs text-muted-foreground">{t(`restaurantReports.${column.label}`)}</dt>
                                    <dd className="mt-0.5 font-semibold tabular-nums">{money(Number(row[column.key] || 0))}</dd>
                                  </div>
                                ))}
                              </dl>
                              {row.postingPending === true && <p className="mt-3 text-xs font-semibold text-amber-800 dark:text-amber-200">{t("restaurantReports.tipPostingPendingShort")}</p>}
                            </article>
                          ))}
                        </div>
                      ) : <Empty icon={Users} text={t("restaurantReports.noRows")} />}
                    </ReportCard>
                  )}
                  <ReportCard title={t("restaurantReports.tipCaptures")} icon={CircleDollarSign}>
                    <div className="grid gap-3 p-3 sm:grid-cols-2 2xl:grid-cols-3">
                      {report.tips?.map((tip) => (
                        <article key={tip.id} className="rounded-2xl border border-border bg-background p-4">
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <h3 className="font-semibold">{tip.waiterName || tip.waiterId}</h3>
                              <p className="mt-1 text-xs text-muted-foreground">{tip.captureMode === "keep_change" ? t("restaurantReports.keepChange") : t("restaurantReports.separateCashTip")} · {new Date(tip.createdAt).toLocaleString()}</p>
                            </div>
                            <strong className="whitespace-nowrap tabular-nums">{money(tip.amount)}</strong>
                          </div>
                          {tip.postingStatus !== "posted" && <p className="mt-2 text-xs font-semibold text-amber-800 dark:text-amber-200">{t("restaurantReports.tipPostingPendingShort")}</p>}
                          {can("pos.payment.reconcile") && tip.availableToReverse > 0 && tip.postingStatus === "posted" && (
                            <div className="mt-3 grid gap-2 border-t border-border pt-3">
                              <label className="grid gap-1 text-xs font-semibold">
                                {t("restaurantReports.reversalAmount")}
                                <input
                                  type="number"
                                  min={1}
                                  max={tip.availableToReverse}
                                  step={1}
                                  value={tipReversalAmounts[tip.id] ?? String(tip.availableToReverse)}
                                  onChange={(event) => setTipReversalAmounts((current) => ({ ...current, [tip.id]: event.target.value }))}
                                  className="h-10 rounded-lg border border-input bg-background px-3 text-right text-sm"
                                />
                              </label>
                              <label className="grid gap-1 text-xs font-semibold">
                                {t("restaurantReports.reason")}
                                <textarea
                                  value={tipReversalReasons[tip.id] || ""}
                                  onChange={(event) => setTipReversalReasons((current) => ({ ...current, [tip.id]: event.target.value }))}
                                  minLength={10}
                                  maxLength={500}
                                  className="min-h-16 rounded-lg border border-input bg-background p-2 text-sm"
                                />
                              </label>
                              <Button
                                type="button"
                                variant="outline"
                                disabled={!networkAvailable || tipPayoutBusy || Number(tipReversalAmounts[tip.id] ?? tip.availableToReverse) <= 0 || (tipReversalReasons[tip.id] || "").trim().length < 10}
                                onClick={() => void submitTipReversal(tip.id)}
                                permission="pos.payment.reconcile"
                                className="min-h-10 rounded-lg"
                              >
                                {t("restaurantReports.reverseTip")}
                              </Button>
                            </div>
                          )}
                        </article>
                      ))}
                    </div>
                    {!report.tips?.length && <Empty icon={CircleDollarSign} text={t("restaurantReports.noRows")} />}
                  </ReportCard>
                </>
              )}

              {report.type === "voids" && (
                <ReportCard title={t("restaurantReports.voids")} icon={CircleAlert}>
                  <div className="hidden overflow-x-auto xl:block">
                    <table className="w-full min-w-[58rem] text-left text-sm">
                      <thead className="bg-muted/70 text-xs uppercase tracking-wide text-muted-foreground">
                        <tr>
                          <th scope="col" className="px-4 py-3">{t("restaurantReports.item")}</th>
                          <th scope="col" className="px-4 py-3">{t("restaurantReports.quantity")}</th>
                          <th scope="col" className="px-4 py-3">{t("restaurantReports.voidReason")}</th>
                          <th scope="col" className="px-4 py-3">{t("restaurantReports.decision")}</th>
                          <th scope="col" className="px-4 py-3">{t("restaurantReports.staff")}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {report.voids?.map((item) => (
                          <tr key={item.id} className="border-t border-border/70 transition-colors hover:bg-muted/30">
                            <td className="px-4 py-3.5 font-semibold">{item.itemName}</td>
                            <td className="px-4 py-3.5 tabular-nums">{item.quantity}</td>
                            <td className="max-w-64 break-words px-4 py-3.5">{item.reason || "—"}</td>
                            <td className="px-4 py-3.5">{item.decision || "—"}</td>
                            <td className="px-4 py-3.5">{item.actorName || item.actorId}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="grid gap-3 p-3 xl:hidden">
                    {report.voids?.map((item) => (
                      <article key={item.id} className="min-w-0 rounded-2xl border border-border bg-background p-4">
                        <div className="flex items-start justify-between gap-3">
                          <h3 className="break-words font-semibold">{item.itemName}</h3>
                          <span className="shrink-0 rounded-full bg-muted px-2.5 py-1 text-xs font-semibold">
                            {t("restaurantReports.quantity")}: {item.quantity}
                          </span>
                        </div>
                        <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
                          <Detail label={t("restaurantReports.voidReason")} value={item.reason} />
                          <Detail label={t("restaurantReports.decision")} value={item.decision} />
                          <Detail label={t("restaurantReports.staff")} value={item.actorName || item.actorId} />
                        </dl>
                      </article>
                    ))}
                  </div>
                  {!report.voids?.length && <Empty icon={CircleAlert} text={t("restaurantReports.noRows")} />}
                </ReportCard>
              )}

              {report.type === "shifts" && (
                <ReportCard title={t("restaurantReports.shifts")} icon={CalendarDays}>
                  <div className="grid gap-3 p-3 sm:grid-cols-2 2xl:grid-cols-3">
                    {report.shifts?.map((shift) => (
                      <article key={shift.id} className="min-w-0 rounded-2xl border border-border bg-background p-4 sm:p-5">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <h2 className="truncate font-bold">{t("restaurantReports.shift", { number: shift.shiftNumber })}</h2>
                            <p className="mt-1 text-xs text-muted-foreground">
                              {shift.closedAt ? new Date(shift.closedAt).toLocaleString() : t("restaurantReports.closed")}
                            </p>
                          </div>
                          <span className="shrink-0 rounded-full bg-muted px-2.5 py-1 text-xs font-semibold capitalize">
                            {shift.status}
                          </span>
                        </div>
                        <div className="mt-4 grid grid-cols-2 gap-3 border-t border-border pt-3">
                          <MobileAmount label={t("restaurantReports.zReport")} value={shift.zReport?.zNumber == null ? "—" : String(shift.zReport.zNumber)} />
                          <MobileAmount label={t("restaurantReports.paidSales")} value={money(shift.zReport?.sales?.total)} />
                          <MobileAmount label={t("restaurantReports.expectedCash")} value={money(shift.expectedCash)} />
                          <MobileAmount label={t("restaurantReports.countedCash")} value={money(shift.countedCash)} />
                          <MobileAmount label={t("restaurantReports.variance")} value={money(shift.difference)} emphasize />
                        </div>
                      </article>
                    ))}
                  </div>
                  {!report.shifts?.length && <Empty icon={CalendarDays} text={t("restaurantReports.noRows")} />}
                </ReportCard>
              )}
            </section>
          ) : null}
        </>
      )}
    </main>
  );
}

function orderName(order: NonNullable<RestaurantReport["orders"]>[number], t: (key: string) => string) {
  return order.tableName || order.tabName || t(`posShift.restaurantKinds.${order.orderKind}`);
}

function exportRows(report: RestaurantReport): Array<Record<string, unknown>> {
  if (report.type === "sales-by-item") return report.items || [];
  if (report.type === "open-orders") return (report.orders || []).map((row) => ({ ...row }));
  if (report.type === "service-charges") return report.overrides || [];
  if (report.type === "tips") {
    return [
      ...(report.tips || []).map((row) => ({ recordType: "capture", ...row })),
      ...(report.payouts || []).map((row) => ({ recordType: "payout", ...row })),
      ...(report.reversals || []).map((row) => ({ recordType: "reversal", ...row })),
    ];
  }
  if (report.type === "voids") return report.voids || [];
  if (report.type === "shifts") {
    return (report.shifts || []).map((shift) => ({
      id: shift.id,
      shiftNumber: shift.shiftNumber,
      status: shift.status,
      openedAt: shift.openedAt,
      closedAt: shift.closedAt,
      expectedCash: shift.expectedCash,
      countedCash: shift.countedCash,
      difference: shift.difference,
      zNumber: shift.zReport?.zNumber,
      sales: shift.zReport?.sales?.total,
      tenderTotals: shift.zReport?.tenderTotals,
    }));
  }
  if (report.type === "sales-by-hour") return report.hours || [];
  return report.rows || [];
}

function exportColumnLabel(
  type: RestaurantReportType,
  key: string,
  t: (key: string) => string,
): string {
  if (key === "name") {
    const label = type === "sales-by-category"
      ? "category"
      : type === "sales-by-payment-method"
        ? "paymentMethod"
        : "item";
    return t(`restaurantReports.${label}`);
  }
  const labelByKey: Record<string, string> = {
    approvedByName: "approvedBy",
    requestedByName: "requestedBy",
    waivedSubtotal: "compValue",
    margin: "grossMargin",
    marginPct: "grossMarginPct",
  };
  return t(`restaurantReports.${labelByKey[key] || key}`);
}

function excelCell(value: unknown): string | number | boolean | null {
  if (value == null) return null;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return value;
  return JSON.stringify(value) ?? String(value);
}

function Summary({
  icon: Icon,
  tone,
  label,
  value,
}: {
  icon: LucideIcon;
  tone: "amber" | "blue" | "emerald" | "violet";
  label: string;
  value: string;
}) {
  const toneClasses = {
    amber: "bg-amber-500/10 text-amber-600 dark:text-amber-300",
    blue: "bg-sky-500/10 text-sky-600 dark:text-sky-300",
    emerald: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-300",
    violet: "bg-violet-500/10 text-violet-600 dark:text-violet-300",
  };
  return (
    <article className="flex min-w-0 items-start gap-3 rounded-2xl border border-border bg-card p-4 shadow-sm sm:gap-4 sm:p-5">
      <span className={`grid size-10 shrink-0 place-items-center rounded-xl ${toneClasses[tone]}`}>
        <Icon className="size-5" aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <p className="text-xs font-semibold leading-5 text-muted-foreground sm:text-sm">{label}</p>
        <p className="mt-1 break-words text-xl font-bold tracking-tight tabular-nums sm:text-2xl">{value}</p>
      </div>
    </article>
  );
}

function ReportCard({ title, icon: Icon, children }: { title: string; icon: LucideIcon; children: ReactNode }) {
  return (
    <section className="min-w-0 overflow-hidden rounded-3xl border border-border bg-card shadow-sm">
      <div className="flex items-center gap-3 border-b border-border px-4 py-4 sm:px-5">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-300">
          <Icon className="size-4" aria-hidden="true" />
        </span>
        <h2 className="text-base font-bold tracking-tight sm:text-lg">{title}</h2>
      </div>
      {children}
    </section>
  );
}

function MobileAmount({ label, value, emphasize = false }: { label: string; value: string; emphasize?: boolean }) {
  return (
    <div className="min-w-0">
      <p className="text-[0.68rem] font-medium leading-4 text-muted-foreground">{label}</p>
      <p className={`mt-1 break-words text-sm tabular-nums ${emphasize ? "font-bold text-foreground" : "font-semibold"}`}>{value}</p>
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 break-words font-medium">{value || "—"}</dd>
    </div>
  );
}

function StatusPill({ status, t }: { status: "open" | "billed"; t: (key: string) => string }) {
  return (
    <span className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-xs font-bold ${
      status === "billed"
        ? "bg-amber-500/10 text-amber-700 dark:text-amber-200"
        : "bg-sky-500/10 text-sky-700 dark:text-sky-200"
    }`}>
      {t(`posShift.restaurantOrderStatus.${status}`)}
    </span>
  );
}

function Empty({ icon: Icon, text }: { icon: LucideIcon; text: string }) {
  return (
    <div className="grid justify-items-center gap-2 px-5 py-10 text-center sm:py-12">
      <span className="grid size-11 place-items-center rounded-2xl bg-muted text-muted-foreground">
        <Icon className="size-5" aria-hidden="true" />
      </span>
      <p className="max-w-md text-sm leading-6 text-muted-foreground">{text}</p>
    </div>
  );
}

function StateMessage({
  icon: Icon,
  text,
  tone = "neutral",
  role,
}: {
  icon: LucideIcon;
  text: string;
  tone?: "error" | "neutral";
  role?: "alert";
}) {
  return (
    <div
      role={role}
      className={`flex items-start gap-3 rounded-2xl border p-4 text-sm leading-6 ${
        tone === "error"
          ? "border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-400/30 dark:bg-rose-400/10 dark:text-rose-100"
          : "border-dashed border-border bg-card text-muted-foreground"
      }`}
    >
      <Icon className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
      <p>{text}</p>
    </div>
  );
}

function ReportLoading({ text }: { text: string }) {
  return (
    <div className="grid gap-4" role="status" aria-label={text}>
      <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-4">
        {[0, 1, 2, 3].map((item) => <div key={item} className="h-24 animate-pulse rounded-2xl border border-border bg-muted/60" />)}
      </div>
      <div className="h-64 animate-pulse rounded-3xl border border-border bg-muted/60" />
      <span className="sr-only">{text}</span>
    </div>
  );
}
