import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  BarChart3,
  CalendarDays,
  CircleDollarSign,
  Download,
  PackageCheck,
  Pill,
  RefreshCw,
  TrendingUp,
} from "lucide-react";
import { useNavigate } from "react-router";
import { useAuth } from "@/contexts/AuthContext";
import { usePosAuth } from "@/app/pos-auth/PosAuthProvider";
import { Button } from "@/app/components/ui/button";
import {
  getPharmacyControlledLedger,
  getPharmacyReports,
  exportPharmacyReports,
  recordPharmacyControlledStockMovement,
  type PharmacyControlledLedgerEntry,
  type PharmacyOperationalReport,
} from "@/services/posAuthService";

type Column<T extends object> = {
  key: keyof T;
  label: string;
  format?: "money" | "percent" | "date" | "status-breakdown" | "tender-breakdown";
};

function dateValue(date: Date) {
  return date.toISOString().slice(0, 10);
}

function money(value: number | null | undefined) {
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency: "RWF",
    maximumFractionDigits: 0,
  }).format(Number.isFinite(value) ? Number(value) : 0);
}

function tenderLabel(method: string) {
  const normalized = method.trim().toLowerCase().replace(/[\s-]+/g, "_");
  const knownLabels: Record<string, string> = {
    cash: "Cash",
    card: "Card",
    credit: "Credit",
    mtn_momo: "MTN MoMo",
    airtel_money: "Airtel Money",
  };
  return knownLabels[normalized]
    || method.replace(/[_-]+/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function tenderBreakdown(value: unknown): string {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return "—";
  const tenders = Object.entries(value).map(([method, amount]) => {
    const numericAmount = Number(amount);
    return `${tenderLabel(method)}: ${Number.isFinite(numericAmount) ? money(numericAmount) : String(amount)}`;
  });
  return tenders.length ? tenders.join(" · ") : "—";
}

function cellValue(value: unknown, format?: Column<object>["format"]): string {
  if (value == null || value === "") return "—";
  if (format === "money") return money(Number(value));
  if (format === "percent") return `${Number(value).toFixed(1)}%`;
  if (format === "date") return new Date(String(value)).toLocaleDateString();
  if (format === "tender-breakdown") return tenderBreakdown(value);
  if (format === "status-breakdown") {
    if (typeof value !== "object" || Array.isArray(value)) return "—";
    const statuses: string[] = Object.entries(value).map(([status, count]) => (
      `${status.replace(/[_-]+/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase())}: ${cellValue(count)}`
    ));
    return statuses.length ? statuses.join(", ") : "—";
  }
  if (typeof value === "object") return JSON.stringify(value);
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return String(value);
}

function ReportTable<T extends object>({
  rows,
  columns,
  empty = "No data for this period.",
}: {
  rows: T[];
  columns: Array<Column<T>>;
  empty?: string;
}) {
  if (!rows.length) return <p className="py-4 text-sm text-muted-foreground">{empty}</p>;
  return (
    <div className="overflow-x-auto overscroll-x-contain rounded-xl border border-border/70">
      <table className="w-full min-w-[32rem] text-left text-sm">
        <thead className="border-b border-border bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
          <tr>{columns.map((column) => <th key={String(column.key)} className="px-3 py-2 font-semibold">{column.label}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rows.map((row, index) => (
            <tr key={String((row as { id?: string }).id || index)} className="transition-colors hover:bg-muted/30">
              {columns.map((column) => (
                <td key={String(column.key)} className="px-3 py-2 align-top">
                  {cellValue(row[column.key], column.format)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function csvCell(value: unknown) {
  const raw = value == null ? "" : typeof value === "object" ? JSON.stringify(value) : String(value);
  const safe = /^[\s]*[=+\-@]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

function downloadReport(report: PharmacyOperationalReport) {
  const rows: Array<[string, string, unknown]> = [
    ["Summary", "Sales", report.summary.sales],
    ["Summary", "Invoice count", report.summary.invoices],
    ["Summary", "Gross margin", report.summary.grossMargin],
    ["Summary", "Prescription fills", report.summary.prescriptionFills],
    ["Summary", "Expiring batches", report.summary.expiringBatches],
    ["Summary", "Reorder items", report.summary.reorderItems],
    ["Sales and margin", "Sales before tax", report.salesAndMargin.netSales],
    ["Sales and margin", "Cost of goods", report.salesAndMargin.costOfGoods],
    ["Sales and margin", "Gross margin", report.salesAndMargin.grossMargin],
    ["Sales and margin", "Margin percent", report.salesAndMargin.marginPercent],
    ["Sales and margin", "Tax", report.salesAndMargin.tax],
    ["Sales and margin", "Invoice total", report.salesAndMargin.invoiceTotal],
    ["Stock turn", "Ratio", report.stockTurn.ratio ?? "not available"],
    ["Stock turn", "Current inventory value", report.stockTurn.currentInventoryValue],
    ["Stock turn", "Basis", report.stockTurn.basis],
    ...report.prescriptionPerformance.statuses.map((row) => ["Prescription status", row.status, row.count] as [string, string, unknown]),
    ...report.prescriptionPerformance.fillsByStatus.map((row) => ["Fill status", row.status, row.count] as [string, string, unknown]),
    ["Prescription performance", "Reviewed fills", report.prescriptionPerformance.reviewedFills],
    ["Prescription performance", "Dispenses", report.prescriptionPerformance.dispenses],
    ["Expiry alert", "Expired stock", report.expiryForecast.expired],
    ...report.expiryForecast.buckets.map((bucket) => ["Expiry alert", bucket.label, bucket.count] as [string, string, unknown]),
    ...report.expiryForecast.batches.map((row) => ["Expiry forecast", row.productName, `${row.batchNo}: ${row.daysToExpiry} days, quantity ${row.quantity}`] as [string, string, unknown]),
    ...report.reorder.items.map((row) => ["Reorder", row.name, `On hand ${row.currentStock}; reorder point ${row.reorderPoint}; suggested ${row.suggestedQuantity}`] as [string, string, unknown]),
    ["Batch safety", "On-hand batch count", report.batchReport.onHandBatchCount],
    ["Batch safety", "On-hand quantity", report.batchReport.onHandQuantity],
    ...report.batchReport.dispositions.map((row) => ["Batch disposition", `${row.recallStatus} / quarantined: ${row.isQuarantined}`, `${row.count} batches; ${row.quantity} units`] as [string, string, unknown]),
    ...report.insuranceAgeing.statuses.map((row) => ["Insurance status", row.status, `${row.count} claims; claimed ${row.claimAmount}; settled ${row.settledAmount}`] as [string, string, unknown]),
    ...report.insuranceAgeing.buckets.map((row) => ["Insurance ageing", row.bucket, `${row.claimCount} claims; outstanding ${row.outstandingAmount}`] as [string, string, unknown]),
    ...report.controlledMedicines.map((row) => ["Controlled medicine", row.medicine, `${row.dispensedQuantity} dispensed across ${row.lineCount} lines`] as [string, string, unknown]),
    ...report.fiscalReconciliation.invoices.map((row) => ["Fiscal reconciliation", `${row.fiscalStatus} / ${row.postingStatus}`, `${row.count} invoices; amount ${row.amount}`] as [string, string, unknown]),
    ...report.fiscalReconciliation.ebmSubmissions.map((row) => ["Fiscal submission", row.status, row.count] as [string, string, unknown]),
    ["Journal reconciliation", "Invoice total", report.fiscalReconciliation.invoiceTotal],
    ["Journal reconciliation", "Cost of goods", report.fiscalReconciliation.costOfGoods],
    ["Journal reconciliation", "Expected total", report.fiscalReconciliation.expectedJournalTotal],
    ["Journal reconciliation", "Debit / credit", `${report.fiscalReconciliation.journal.debit} / ${report.fiscalReconciliation.journal.credit}`],
    ["Journal reconciliation", "Debit difference", report.fiscalReconciliation.debitDifference],
    ["Journal reconciliation", "Credit difference", report.fiscalReconciliation.creditDifference],
    ["Journal reconciliation", "Matched", report.fiscalReconciliation.matched],
    ["Stock ledger reconciliation", "Product quantity", report.stockLedgerReconciliation.productQuantity],
    ["Stock ledger reconciliation", "Stock-level quantity", report.stockLedgerReconciliation.stockLevelQuantity],
    ["Stock ledger reconciliation", "Difference", report.stockLedgerReconciliation.difference],
    ["Stock ledger reconciliation", "Matched", report.stockLedgerReconciliation.matched],
    ...report.zReports.recent.map((row) => ["Z report", row.registerName, `Z${row.zNumber}; sales ${row.salesTotal}; generated ${row.generatedAt}`] as [string, string, unknown]),
    ...report.pharmacistWorkload.map((row) => ["Pharmacist workload", row.name, `${row.reviewedFills} reviewed fills`] as [string, string, unknown]),
    ...report.salesBreakdown.products.map((row) => ["Product sales", row.name, `quantity ${row.quantity}; sales ${row.sales}; tax ${row.tax}; cost ${row.costOfGoods}; margin ${row.grossMargin}`] as [string, string, unknown]),
    ...report.salesBreakdown.categories.map((row) => ["Category sales", row.name, `quantity ${row.quantity}; sales ${row.sales}; margin ${row.grossMargin}`] as [string, string, unknown]),
    ...report.salesBreakdown.users.map((row) => ["Cashier sales", row.name, `${row.invoices} invoices; sales ${row.sales}; tax ${row.tax}`] as [string, string, unknown]),
    ...report.salesBreakdown.paymentMethods.map((row) => ["Payment method", row.method, `${row.transactions} transactions; amount ${row.amount}`] as [string, string, unknown]),
    ...report.shiftReconciliation.shifts.map((row) => ["Shift reconciliation", `Shift ${row.shiftNumber} / ${row.registerName}`, `status ${row.status}; cashier ${row.cashierName}; expected ${row.expectedCash}; counted ${row.countedCash}; variance ${row.variance}; tenders ${tenderBreakdown(row.paymentBreakdown)}`] as [string, string, unknown]),
    ...report.shrinkageAndLoss.map((row) => ["Shrinkage and loss", row.reason, `${row.quantity} units; value ${row.value}`] as [string, string, unknown]),
    ...report.branchComparison.map((row) => ["Branch comparison", row.branchName, `${row.invoices} invoices; sales ${row.sales}`] as [string, string, unknown]),
  ];
  const csv = [
    ["Report", "Item", "Value"].map(csvCell).join(","),
    ...rows.map((row) => row.map(csvCell).join(",")),
  ].join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `pharmacy-operations-${report.period.from}-to-${report.period.to}.csv`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function MetricCard({
  label,
  value,
  detail,
  icon,
  tone,
}: {
  label: string;
  value: string;
  detail?: string;
  icon: React.ReactNode;
  tone: "cyan" | "emerald" | "violet" | "amber";
}) {
  const toneStyles = {
    cyan: "bg-cyan-50 text-cyan-700 ring-cyan-100 dark:bg-cyan-950/50 dark:text-cyan-300 dark:ring-cyan-900",
    emerald: "bg-emerald-50 text-emerald-700 ring-emerald-100 dark:bg-emerald-950/50 dark:text-emerald-300 dark:ring-emerald-900",
    violet: "bg-violet-50 text-violet-700 ring-violet-100 dark:bg-violet-950/50 dark:text-violet-300 dark:ring-violet-900",
    amber: "bg-amber-50 text-amber-700 ring-amber-100 dark:bg-amber-950/50 dark:text-amber-300 dark:ring-amber-900",
  };

  return (
    <article className="min-w-0 rounded-2xl border border-border/70 bg-card p-4 shadow-sm transition-shadow hover:shadow-md sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium text-muted-foreground">{label}</p>
          <p className="mt-2 break-words text-xl font-bold tracking-tight tabular-nums text-foreground sm:text-2xl">{value}</p>
        </div>
        <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ring-1 ${toneStyles[tone]}`}>
          {icon}
        </span>
      </div>
      {detail && <p className="mt-3 min-h-8 text-xs leading-5 text-muted-foreground">{detail}</p>}
    </article>
  );
}

function ReportSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="min-w-0 rounded-2xl border border-border/70 bg-card p-4 shadow-sm sm:p-5">
      <h2 className="mb-4 border-b border-border/70 pb-3 text-base font-bold tracking-tight">{title}</h2>
      {children}
    </section>
  );
}

export default function PharmacyReportsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { accessToken, companyId } = useAuth();
  const { binding, sessionToken, session } = usePosAuth();
  const [to, setTo] = useState(() => dateValue(new Date()));
  const [from, setFrom] = useState(() => dateValue(new Date(Date.now() - 29 * 24 * 60 * 60 * 1000)));
  const [ledgerOptionKey, setLedgerOptionKey] = useState("");
  const [ledgerMovementType, setLedgerMovementType] = useState<"OPENING" | "RECEIPT" | "ADJUSTMENT">("RECEIPT");
  const [ledgerQuantity, setLedgerQuantity] = useState("");
  const [ledgerBatchNo, setLedgerBatchNo] = useState("");
  const [ledgerReason, setLedgerReason] = useState("");
  const [exportError, setExportError] = useState("");
  const canLoadReports = Boolean(accessToken && companyId);
  const hasActivePharmacySession = Boolean(
    binding
      && binding.register.systemTillType === "pharmacy"
      && sessionToken
      && session?.status === "active",
  );
  const reportQuery = useQuery({
    queryKey: ["pharmacy-operations-report", companyId, from, to],
    queryFn: async () => {
      const result = await getPharmacyReports(from, to, accessToken!, companyId!);
      if (!result?.report) {
        throw new Error("The Pharmacy report response did not contain report data. Refresh to try again.");
      }
      return result;
    },
    enabled: canLoadReports,
  });
  const ledgerQuery = useQuery({
    queryKey: ["pharmacy-controlled-ledger", binding?.companyId, binding?.register?.id],
    queryFn: () => getPharmacyControlledLedger(binding!, sessionToken!),
    enabled: hasActivePharmacySession,
    retry: false,
  });
  const ledgerMovement = useMutation({
    mutationFn: async () => {
      const option = ledgerQuery.data?.stockOptions.find((row) => `${row.warehouseId}:${row.productId}` === ledgerOptionKey);
      if (!option) throw new Error("Select a controlled medicine and warehouse with stock.");
      const amount = Number(ledgerQuantity);
      if (!Number.isFinite(amount) || amount === 0) throw new Error("Enter a non-zero quantity.");
      if (ledgerMovementType !== "ADJUSTMENT" && amount < 0) throw new Error("Opening balances and receipts must be positive.");
      if (ledgerReason.trim().length < 3) throw new Error("Enter a reason of at least 3 characters.");
      return recordPharmacyControlledStockMovement({
        productId: option.productId,
        warehouseId: option.warehouseId,
        movementType: ledgerMovementType,
        quantity: amount,
        batchNo: ledgerBatchNo.trim() || undefined,
        reason: ledgerReason.trim(),
      }, binding!, sessionToken!);
    },
    onSuccess: () => {
      setLedgerQuantity("");
      setLedgerBatchNo("");
      setLedgerReason("");
      void queryClient.invalidateQueries({ queryKey: ["pharmacy-controlled-ledger", binding?.companyId, binding?.register?.id] });
    },
  });
  const exportMutation = useMutation({
    mutationFn: (format: "xlsx" | "pdf") => exportPharmacyReports(from, to, format, accessToken!, companyId!),
    onSuccess: (blob, format) => {
      setExportError("");
      downloadBlob(blob, `pharmacy-operations-${from}-to-${to}.${format}`);
    },
    onError: (error) => setExportError((error as Error).message),
  });
  const report = reportQuery.data?.report;
  const latestSnapshot = reportQuery.data?.latestDailySnapshot;
  const controlledLedgerRows = (ledgerQuery.data?.entries || []).map((entry: PharmacyControlledLedgerEntry) => ({
    ...entry,
    productName: entry.product?.name || "Medicine",
    quantityDisplay: Number(entry.quantity),
    balanceDisplay: Number(entry.balanceAfter),
    patientDisplay: entry.patientName ? `${entry.patientName}${entry.patientCode ? ` (${entry.patientCode})` : ""}` : "—",
    prescriberDisplay: entry.prescriberName ? `${entry.prescriberName}${entry.prescriberLicense ? ` · ${entry.prescriberLicense}` : ""}` : "—",
    referenceDisplay: [entry.prescriptionNumber, entry.controlledReference].filter(Boolean).join(" · ") || "—",
  }));
  const selectedLedgerOption = ledgerQuery.data?.stockOptions.find((row) => `${row.warehouseId}:${row.productId}` === ledgerOptionKey);

  return (
    <main className="min-h-0 flex-1 overflow-y-auto bg-muted/30">
      <div className="mx-auto flex w-full max-w-[2200px] flex-col gap-5 p-3 sm:gap-6 sm:p-5 lg:p-8 2xl:p-10">
        <header className="app-theme-banner relative isolate overflow-hidden rounded-3xl border border-cyan-200 bg-gradient-to-br from-white via-cyan-50 to-slate-50 p-5 text-slate-950 shadow-sm sm:p-7 lg:p-8 dark:border-cyan-900/10 dark:from-slate-950 dark:via-cyan-950 dark:to-slate-900 dark:text-white">
          <div aria-hidden="true" className="absolute -right-12 -top-20 -z-10 h-64 w-64 rounded-full bg-cyan-400/10 blur-3xl" />
          <div aria-hidden="true" className="absolute -bottom-28 right-1/4 -z-10 h-56 w-56 rounded-full bg-blue-400/10 blur-3xl" />
          <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
            <div className="flex min-w-0 items-start gap-4">
              <span className="app-theme-banner-icon grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-cyan-100 text-cyan-700 ring-1 ring-cyan-200 sm:h-14 sm:w-14 dark:bg-cyan-400/15 dark:text-cyan-200 dark:ring-cyan-300/20">
                <BarChart3 className="h-6 w-6 sm:h-7 sm:w-7" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="app-theme-banner-eyebrow text-xs font-bold uppercase tracking-[0.16em] text-cyan-800 dark:text-cyan-200">Pharmacy operations</p>
                <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">Reports and daily overview</h1>
                <p className="app-theme-banner-description mt-2 max-w-2xl text-sm leading-6 text-slate-600 dark:text-slate-300">
                  Monitor sales, dispensing activity, stock, and financial controls in one place.
                </p>
                <p className="app-theme-banner-note mt-3 inline-flex items-center gap-2 rounded-full bg-cyan-100 px-3 py-1 text-xs text-cyan-900 ring-1 ring-cyan-200 dark:bg-white/10 dark:text-cyan-100 dark:ring-white/10">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
                  Patient and prescription details require registered pharmacist access
                </p>
              </div>
            </div>
            <Button
              type="button"
              variant="outline"
              className="w-full border-slate-300 bg-white text-slate-800 hover:bg-slate-100 hover:text-slate-950 dark:border-white/25 dark:bg-white/10 dark:text-white dark:hover:bg-white/20 dark:hover:text-white md:w-auto"
              onClick={() => navigate("/pos/pharmacy/checkout")}
            >
              <ArrowLeft className="mr-2 h-4 w-4" aria-hidden="true" />
              Back to Pharmacy checkout
            </Button>
          </div>
        </header>

        <section aria-label="Report filters" className="rounded-2xl border border-border/70 bg-card p-4 shadow-sm sm:p-5">
          <div className="mb-4 flex items-start gap-3">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-cyan-50 text-cyan-700 ring-1 ring-cyan-100 dark:bg-cyan-950/50 dark:text-cyan-300 dark:ring-cyan-900">
              <CalendarDays className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-sm font-bold">Report period</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">Choose a date range to refresh the report data.</p>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto_auto] lg:items-end">
            <label className="grid min-w-0 gap-1.5 text-sm font-medium">
              From
              <input aria-label="Report start date" type="date" value={from} max={to} disabled={!canLoadReports} onChange={(event) => setFrom(event.target.value)} className="h-11 w-full min-w-0 rounded-xl border border-border bg-background px-3 text-sm shadow-sm outline-none transition focus-visible:ring-2 focus-visible:ring-cyan-600 disabled:cursor-not-allowed disabled:opacity-50" />
            </label>
            <label className="grid min-w-0 gap-1.5 text-sm font-medium">
              To
              <input aria-label="Report end date" type="date" value={to} min={from} max={dateValue(new Date())} disabled={!canLoadReports} onChange={(event) => setTo(event.target.value)} className="h-11 w-full min-w-0 rounded-xl border border-border bg-background px-3 text-sm shadow-sm outline-none transition focus-visible:ring-2 focus-visible:ring-cyan-600 disabled:cursor-not-allowed disabled:opacity-50" />
            </label>
            <Button type="button" variant="outline" className="h-11 w-full rounded-xl sm:w-full lg:w-auto" onClick={() => void reportQuery.refetch()} disabled={!canLoadReports || reportQuery.isFetching}>
              <RefreshCw className={`mr-2 h-4 w-4 ${reportQuery.isFetching ? "animate-spin" : ""}`} aria-hidden="true" />
              Refresh
            </Button>
            <Button type="button" variant="outline" className="h-11 w-full rounded-xl sm:w-full lg:w-auto" onClick={() => report && downloadReport(report)} disabled={!report}>
              <Download className="mr-2 h-4 w-4" aria-hidden="true" />
              Export CSV
            </Button>
            <Button type="button" variant="outline" className="h-11 w-full rounded-xl sm:w-full lg:w-auto" onClick={() => exportMutation.mutate("xlsx")} disabled={!report || exportMutation.isPending}>
              <Download className="mr-2 h-4 w-4" aria-hidden="true" />
              Export Excel
            </Button>
            <Button type="button" variant="outline" className="h-11 w-full rounded-xl sm:w-full lg:w-auto" onClick={() => exportMutation.mutate("pdf")} disabled={!report || exportMutation.isPending}>
              <Download className="mr-2 h-4 w-4" aria-hidden="true" />
              Export PDF
            </Button>
          </div>
          {exportError && <p role="alert" className="mt-3 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">Could not export report: {exportError}</p>}
          <p className="mt-4 border-t border-border/70 pt-3 text-xs leading-5 text-muted-foreground">
            Daily snapshot is generated automatically at 23:59 UTC.
          </p>
        </section>

        {latestSnapshot && (
          <section className="flex flex-col gap-1 rounded-2xl border border-cyan-200 bg-cyan-50 px-4 py-3 text-sm text-cyan-950 dark:border-cyan-900 dark:bg-cyan-950/40 dark:text-cyan-100 sm:flex-row sm:items-center sm:justify-between">
            <span className="font-semibold">Latest saved daily snapshot</span>
            <span>{new Date(latestSnapshot.periodStart).toLocaleDateString()} · generated {new Date(latestSnapshot.generatedAt).toLocaleString()}.</span>
          </section>
        )}
        {reportQuery.isError && (
          <section role="alert" className="rounded-2xl border border-rose-300 bg-rose-50 p-4 text-sm text-rose-950 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-100">
            Could not load Pharmacy reports: {(reportQuery.error as Error).message}
          </section>
        )}
        {reportQuery.isLoading && (
          <section role="status" className="rounded-2xl border border-border/70 bg-card p-5 shadow-sm">
            <p className="mb-4 text-sm font-medium text-muted-foreground">Loading Pharmacy reports…</p>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {[0, 1, 2, 3].map((item) => <div key={item} className="h-24 animate-pulse rounded-2xl bg-muted" />)}
            </div>
          </section>
        )}
        {report && (
          <>
            <section aria-labelledby="report-summary-heading">
              <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
                <div>
                  <h2 id="report-summary-heading" className="text-lg font-bold tracking-tight">At a glance</h2>
                  <p className="text-sm text-muted-foreground">A quick summary for the selected period.</p>
                </div>
                <p className="text-xs font-medium text-muted-foreground">{report.period.from} – {report.period.to}</p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <MetricCard label="Sales" value={money(report.summary.sales)} detail={`${report.summary.invoices} completed invoices`} icon={<CircleDollarSign className="h-5 w-5" aria-hidden="true" />} tone="cyan" />
                <MetricCard label="Gross margin" value={money(report.summary.grossMargin)} detail={`${report.salesAndMargin.marginPercent.toFixed(1)}% of sales before tax`} icon={<TrendingUp className="h-5 w-5" aria-hidden="true" />} tone="emerald" />
                <MetricCard label="Prescription fills" value={String(report.summary.prescriptionFills)} detail={`${report.prescriptionPerformance.dispenses} dispenses recorded`} icon={<Pill className="h-5 w-5" aria-hidden="true" />} tone="violet" />
                <MetricCard label="Stock actions" value={String(report.summary.expiringBatches + report.summary.reorderItems)} detail={`${report.summary.expiringBatches} batches due · ${report.summary.reorderItems} reorder items`} icon={<PackageCheck className="h-5 w-5" aria-hidden="true" />} tone="amber" />
              </div>
            </section>

            {report.alerts.length > 0 && (
              <section className="rounded-xl border border-amber-300 bg-amber-50 p-4 dark:border-amber-900 dark:bg-amber-950/30">
                <h2 className="font-bold">Needs attention</h2>
                <ul className="mt-2 grid gap-2 sm:grid-cols-2">
                  {report.alerts.map((alert) => (
                    <li key={alert.code} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-background/80 p-3 text-sm dark:border-amber-900">
                      <span><strong>{alert.severity === "critical" ? "Urgent" : "Follow-up"}:</strong> {alert.message}</span>
                      <Button type="button" size="sm" variant="outline" onClick={() => navigate(alert.actionPath)}>{alert.actionLabel}</Button>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <div className="grid gap-4 xl:grid-cols-2 2xl:grid-cols-3">
              <ReportSection title="Sales and margin">
                <dl className="grid gap-2 text-sm sm:grid-cols-2">
                  <div><dt className="text-muted-foreground">Sales before tax</dt><dd className="font-semibold">{money(report.salesAndMargin.netSales)}</dd></div>
                  <div><dt className="text-muted-foreground">Cost of goods</dt><dd className="font-semibold">{money(report.salesAndMargin.costOfGoods)}</dd></div>
                  <div><dt className="text-muted-foreground">Tax</dt><dd className="font-semibold">{money(report.salesAndMargin.tax)}</dd></div>
                  <div><dt className="text-muted-foreground">Invoice total</dt><dd className="font-semibold">{money(report.salesAndMargin.invoiceTotal)}</dd></div>
                </dl>
                <p className="mt-3 text-xs text-muted-foreground">Stock turn proxy: {report.stockTurn.ratio == null ? "not available" : report.stockTurn.ratio.toFixed(2)} · {report.stockTurn.basis}</p>
              </ReportSection>
              <ReportSection title="Sales by product">
                <ReportTable rows={report.salesBreakdown.products} columns={[
                  { key: "name", label: "Medicine" }, { key: "quantity", label: "Quantity" },
                  { key: "sales", label: "Sales", format: "money" }, { key: "tax", label: "Tax", format: "money" },
                  { key: "costOfGoods", label: "Cost", format: "money" }, { key: "grossMargin", label: "Margin", format: "money" },
                ]} />
              </ReportSection>
              <ReportSection title="Sales by category">
                <ReportTable rows={report.salesBreakdown.categories} columns={[
                  { key: "name", label: "Category" }, { key: "quantity", label: "Quantity" },
                  { key: "sales", label: "Sales", format: "money" }, { key: "tax", label: "Tax", format: "money" },
                  { key: "grossMargin", label: "Margin", format: "money" },
                ]} />
              </ReportSection>
              <ReportSection title="Sales by cashier">
                <ReportTable rows={report.salesBreakdown.users} columns={[
                  { key: "name", label: "Cashier" }, { key: "invoices", label: "Invoices" },
                  { key: "sales", label: "Sales", format: "money" }, { key: "tax", label: "Tax", format: "money" },
                ]} />
              </ReportSection>
              <ReportSection title="Sales by payment method">
                <ReportTable rows={report.salesBreakdown.paymentMethods} columns={[
                  { key: "method", label: "Payment" }, { key: "transactions", label: "Transactions" }, { key: "amount", label: "Amount", format: "money" },
                ]} />
              </ReportSection>
              <ReportSection title="Shift reconciliation">
                <p className="mb-2 text-sm text-muted-foreground">{report.shiftReconciliation.count} shifts opened or closed during this report period.</p>
                <ReportTable rows={report.shiftReconciliation.shifts} columns={[
                  { key: "shiftNumber", label: "Shift" }, { key: "registerName", label: "Register" },
                  { key: "cashierName", label: "Cashier" }, { key: "status", label: "Status" },
                  { key: "openedAt", label: "Opened", format: "date" }, { key: "closedAt", label: "Closed", format: "date" },
                  { key: "expectedCash", label: "Expected cash", format: "money" }, { key: "countedCash", label: "Counted cash", format: "money" },
                  { key: "variance", label: "Variance", format: "money" }, { key: "paymentBreakdown", label: "Tender totals", format: "tender-breakdown" },
                ]} />
              </ReportSection>
              <ReportSection title="Journal reconciliation">
                <p className={`text-sm font-semibold ${report.fiscalReconciliation.matched ? "text-emerald-700 dark:text-emerald-300" : "text-rose-700 dark:text-rose-300"}`}>
                  {report.fiscalReconciliation.matched ? "Invoice totals and cost of goods match posted sale journals." : "Invoice totals and cost of goods do not fully match posted sale journals."}
                </p>
                <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
                  <div><dt className="text-muted-foreground">Invoice total</dt><dd>{money(report.fiscalReconciliation.invoiceTotal)}</dd></div>
                  <div><dt className="text-muted-foreground">Cost of goods</dt><dd>{money(report.fiscalReconciliation.costOfGoods)}</dd></div>
                  <div><dt className="text-muted-foreground">Expected journal total</dt><dd>{money(report.fiscalReconciliation.expectedJournalTotal)}</dd></div>
                  <div><dt className="text-muted-foreground">Journal debits / credits</dt><dd>{money(report.fiscalReconciliation.journal.debit)} / {money(report.fiscalReconciliation.journal.credit)}</dd></div>
                  <div><dt className="text-muted-foreground">Debit difference</dt><dd>{money(report.fiscalReconciliation.debitDifference)}</dd></div>
                  <div><dt className="text-muted-foreground">Credit difference</dt><dd>{money(report.fiscalReconciliation.creditDifference)}</dd></div>
                </dl>
              </ReportSection>
              <ReportSection title="Stock ledger reconciliation">
                <p className={`text-sm font-semibold ${report.stockLedgerReconciliation.matched ? "text-emerald-700 dark:text-emerald-300" : "text-rose-700 dark:text-rose-300"}`}>
                  {report.stockLedgerReconciliation.matched ? "Product quantities match the stock-level ledger." : "Product quantities differ from the stock-level ledger."}
                </p>
                <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-3">
                  <div><dt className="text-muted-foreground">Product quantity</dt><dd>{report.stockLedgerReconciliation.productQuantity}</dd></div>
                  <div><dt className="text-muted-foreground">Stock ledger quantity</dt><dd>{report.stockLedgerReconciliation.stockLevelQuantity}</dd></div>
                  <div><dt className="text-muted-foreground">Difference</dt><dd>{report.stockLedgerReconciliation.difference}</dd></div>
                </dl>
              </ReportSection>
              <ReportSection title="Prescription performance">
                <p className="mb-2 text-sm text-muted-foreground">{report.prescriptionPerformance.reviewedFills} reviews · {report.prescriptionPerformance.dispenses} dispenses</p>
                <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Prescriptions</h3>
                <ReportTable rows={report.prescriptionPerformance.statuses} columns={[
                  { key: "status", label: "Status" },
                  { key: "count", label: "Count" },
                ]} />
                <h3 className="mb-1 mt-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Fills</h3>
                <ReportTable rows={report.prescriptionPerformance.fillsByStatus} columns={[
                  { key: "status", label: "Status" },
                  { key: "count", label: "Count" },
                ]} />
              </ReportSection>
              <ReportSection title="Expiry forecast · next 90 days">
                <p className="mb-2 text-sm text-muted-foreground">{report.expiryForecast.expired} expired · {report.expiryForecast.dueWithin90Days} due within 90 days{report.expiryForecast.complete === false ? " · showing first 100 batches" : ""}</p>
                <div className="mb-3 grid gap-2 sm:grid-cols-3" aria-label="Expiry alert windows">
                  {report.expiryForecast.buckets.map((bucket) => (
                    <div key={bucket.label} className={`rounded-lg border px-3 py-2 ${bucket.label === "0–30 days" && bucket.count > 0 ? "border-rose-300 bg-rose-50 dark:border-rose-900 dark:bg-rose-950/30" : "border-border bg-muted/20"}`}>
                      <p className="text-xs font-semibold text-muted-foreground">Expires in {bucket.label}</p>
                      <p className="text-lg font-bold">{bucket.count} batches</p>
                    </div>
                  ))}
                </div>
                <ReportTable rows={report.expiryForecast.batches} columns={[
                  { key: "productName", label: "Medicine" },
                  { key: "batchNo", label: "Batch" },
                  { key: "expiryDate", label: "Expiry", format: "date" },
                  { key: "quantity", label: "On hand" },
                  { key: "recallStatus", label: "Recall" },
                ]} />
              </ReportSection>
              <ReportSection title="Reorder suggestions">
                <p className="mb-2 text-sm text-muted-foreground">{report.reorder.total} medicines at or below reorder point{report.reorder.total > report.reorder.items.length ? " · showing first 100" : ""}</p>
                <ReportTable rows={report.reorder.items} columns={[
                  { key: "name", label: "Medicine" },
                  { key: "currentStock", label: "On hand" },
                  { key: "reorderPoint", label: "Reorder point" },
                  { key: "suggestedQuantity", label: "Suggested" },
                  { key: "estimatedValue", label: "Est. value", format: "money" },
                ]} />
              </ReportSection>
              <ReportSection title="Batch safety">
                <p className="mb-2 text-sm text-muted-foreground">{report.batchReport.onHandBatchCount} batches · {report.batchReport.onHandQuantity} units on hand</p>
                <ReportTable rows={report.batchReport.dispositions} columns={[
                  { key: "recallStatus", label: "Recall status" },
                  { key: "isQuarantined", label: "Quarantined" },
                  { key: "count", label: "Batches" },
                  { key: "quantity", label: "Quantity" },
                ]} />
              </ReportSection>
              <ReportSection title="Insurance ageing">
                <ReportTable rows={report.insuranceAgeing.buckets} columns={[
                  { key: "bucket", label: "Age" },
                  { key: "claimCount", label: "Claims" },
                  { key: "outstandingAmount", label: "Outstanding", format: "money" },
                ]} />
              </ReportSection>
              <ReportSection title="Controlled medicine totals">
                <p className="mb-2 text-xs text-muted-foreground">Summary quantities for the selected reporting period.</p>
                <ReportTable rows={report.controlledMedicines} columns={[
                  { key: "medicine", label: "Medicine" },
                  { key: "dispensedQuantity", label: "Quantity dispensed" },
                  { key: "lineCount", label: "Lines" },
                ]} />
                {!hasActivePharmacySession && <p className="mt-3 text-xs text-muted-foreground">The detailed controlled substances ledger is available after opening a Pharmacy POS session and signing in as a registered pharmacist.</p>}
              </ReportSection>
              {ledgerQuery.data && (
                <ReportSection title="Controlled substances running ledger">
                  <p className="mb-4 text-sm text-muted-foreground">
                    Controlled dispenses record the patient, prescription, prescriber and register reference. Record receipts after stock has been received into the selected warehouse.
                  </p>
                  <form
                    className="mb-5 grid grid-cols-1 gap-3 rounded-xl border border-border/70 bg-muted/20 p-3 sm:grid-cols-2 xl:grid-cols-6"
                    onSubmit={(event) => { event.preventDefault(); ledgerMovement.mutate(); }}
                  >
                    <label className="text-xs font-medium text-muted-foreground sm:col-span-2 xl:col-span-2">
                      Medicine and warehouse
                      <select className="mt-1 h-10 w-full rounded-md border border-border bg-background px-2 text-sm text-foreground" value={ledgerOptionKey} onChange={(event) => setLedgerOptionKey(event.target.value)} required>
                        <option value="">Select stocked controlled medicine</option>
                        {(ledgerQuery.data.stockOptions || []).map((option) => (
                          <option key={`${option.warehouseId}:${option.productId}`} value={`${option.warehouseId}:${option.productId}`}>
                            {option.productName} · {option.warehouseName} · {option.onHand} {option.unit}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="text-xs font-medium text-muted-foreground">
                      Movement
                      <select className="mt-1 h-10 w-full rounded-md border border-border bg-background px-2 text-sm text-foreground" value={ledgerMovementType} onChange={(event) => setLedgerMovementType(event.target.value as typeof ledgerMovementType)}>
                        <option value="OPENING">Opening balance</option>
                        <option value="RECEIPT">Receipt</option>
                        <option value="ADJUSTMENT">Adjustment</option>
                      </select>
                    </label>
                    <label className="text-xs font-medium text-muted-foreground">
                      Quantity {ledgerMovementType === "ADJUSTMENT" ? "(signed)" : `(${selectedLedgerOption?.unit || "units"})`}
                      <input className="mt-1 h-10 w-full rounded-md border border-border bg-background px-2 text-sm text-foreground" type="number" step="0.0001" value={ledgerQuantity} onChange={(event) => setLedgerQuantity(event.target.value)} required />
                    </label>
                    <label className="text-xs font-medium text-muted-foreground">
                      Batch number (optional)
                      <input className="mt-1 h-10 w-full rounded-md border border-border bg-background px-2 text-sm text-foreground" value={ledgerBatchNo} onChange={(event) => setLedgerBatchNo(event.target.value)} maxLength={120} />
                    </label>
                    <label className="text-xs font-medium text-muted-foreground sm:col-span-2 xl:col-span-4">
                      Reason
                      <input className="mt-1 h-10 w-full rounded-md border border-border bg-background px-2 text-sm text-foreground" value={ledgerReason} onChange={(event) => setLedgerReason(event.target.value)} minLength={3} maxLength={500} required />
                    </label>
                    <div className="flex items-end">
                      <Button className="w-full" type="submit" permission="pharmacy.dispensing.review" disabled={ledgerMovement.isPending || !ledgerOptionKey}>
                        {ledgerMovement.isPending ? "Saving…" : "Record movement"}
                      </Button>
                    </div>
                    {ledgerMovement.isError && <p className="text-sm text-destructive sm:col-span-2 xl:col-span-6">{ledgerMovement.error instanceof Error ? ledgerMovement.error.message : "Could not save the stock movement."}</p>}
                  </form>
                  <ReportTable rows={controlledLedgerRows} columns={[
                    { key: "occurredAt", label: "Date", format: "date" },
                    { key: "productName", label: "Medicine" },
                    { key: "movementType", label: "Movement" },
                    { key: "batchNo", label: "Batch" },
                    { key: "quantityDisplay", label: "Change" },
                    { key: "balanceDisplay", label: "Balance after" },
                    { key: "patientDisplay", label: "Patient" },
                    { key: "prescriberDisplay", label: "Prescriber" },
                    { key: "referenceDisplay", label: "Prescription / control reference" },
                    { key: "reason", label: "Reason" },
                  ]} empty="No controlled stock movements are recorded yet." />
                </ReportSection>
              )}
              {ledgerQuery.isError && (
                <ReportSection title="Controlled substances ledger">
                  <p className="text-sm text-muted-foreground">Ledger details are available to an active registered pharmacist with dispensing review access.</p>
                </ReportSection>
              )}
              <ReportSection title="Fiscal reconciliation">
                <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Invoices</h3>
                <ReportTable rows={report.fiscalReconciliation.invoices} columns={[
                  { key: "fiscalStatus", label: "Fiscal status" },
                  { key: "postingStatus", label: "Posting status" },
                  { key: "count", label: "Invoices" },
                  { key: "amount", label: "Amount", format: "money" },
                ]} />
                <h3 className="mb-1 mt-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Fiscal submissions</h3>
                <ReportTable rows={report.fiscalReconciliation.ebmSubmissions} columns={[
                  { key: "status", label: "Submission status" },
                  { key: "count", label: "Count" },
                ]} />
              </ReportSection>
              <ReportSection title="Z reports">
                <p className="mb-2 text-sm text-muted-foreground">{report.zReports.count} Z reports in this period</p>
                <ReportTable rows={report.zReports.recent} columns={[
                  { key: "registerName", label: "Register" },
                  { key: "branchName", label: "Branch" },
                  { key: "zNumber", label: "Z number" },
                  { key: "salesTotal", label: "Sales", format: "money" },
                  { key: "generatedAt", label: "Generated", format: "date" },
                ]} />
              </ReportSection>
              <ReportSection title="Pharmacist workload">
                <ReportTable rows={report.pharmacistWorkload} columns={[
                  { key: "name", label: "Staff member" },
                  { key: "reviewedFills", label: "Reviewed fills" },
                  { key: "statuses", label: "Status breakdown", format: "status-breakdown" },
                ]} />
              </ReportSection>
              <ReportSection title="Shrinkage and loss">
                <ReportTable rows={report.shrinkageAndLoss} columns={[
                  { key: "reason", label: "Reason" },
                  { key: "count", label: "Movements" },
                  { key: "quantity", label: "Quantity" },
                  { key: "value", label: "Value", format: "money" },
                ]} />
              </ReportSection>
              <ReportSection title="Branch comparison">
                <ReportTable rows={report.branchComparison} columns={[
                  { key: "branchName", label: "Branch" },
                  { key: "registerCount", label: "Registers" },
                  { key: "invoices", label: "Invoices" },
                  { key: "sales", label: "Sales", format: "money" },
                ]} />
              </ReportSection>
            </div>
            <p className="text-xs text-muted-foreground">Report period: {report.period.from} to {report.period.to}. Stock turn uses current inventory as a directional proxy because historical daily stock valuation is not stored for this report.</p>
          </>
        )}
      </div>
    </main>
  );
}
