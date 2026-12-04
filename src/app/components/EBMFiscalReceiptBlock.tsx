import { ShieldCheck } from "lucide-react";
import { useTranslation } from "react-i18next";

export interface EBMFiscalReceiptData {
  rcptNo?: string | number | null;
  rcptDt?: string | null;
  submittedAt?: string | null;
  rcptSign?: string | null;
  intrlData?: string | null;
  qrPayload?: string | null;
  qrCode?: string | null;
  qrCodeDataUrl?: string | null;
  sdcId?: string | null;
  mrcNo?: string | null;
  curRcptNo?: string | number | null;
  totRcptNo?: string | number | null;
  rptNo?: string | number | null;
  orgRcptNo?: string | number | null;
  rfdRsnCd?: string | null;
  ebmStatus?: string | null;
  mode?: string | null;
  environment?: string | null;
  fiscalEnvironment?: string | null;
  lastError?: string | null;
}

function formatVsdcDateTime(value?: string | null) {
  if (!value) return "-";
  const raw = String(value);
  if (/^\d{14}$/.test(raw)) {
    return `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6, 8)} ${raw.slice(8, 10)}:${raw.slice(10, 12)}:${raw.slice(12, 14)}`;
  }
  if (/^\d{8}$/.test(raw)) return `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6, 8)}`;
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? raw : parsed.toLocaleString();
}

function getQrImageSource(payload?: string | null) {
  if (!payload) return null;
  return /^data:image\//i.test(payload) ? payload : null;
}

export function hasFiscalReceipt(receipt?: EBMFiscalReceiptData | null) {
  return Boolean(receipt?.rcptNo || receipt?.rcptSign || receipt?.intrlData || receipt?.qrCode);
}

export default function EBMFiscalReceiptBlock({
  receipt,
  title,
  documentLabel,
  compact = false,
  className = "",
}: {
  receipt?: EBMFiscalReceiptData | null;
  title?: string;
  documentLabel?: string;
  compact?: boolean;
  className?: string;
}) {
  const { t } = useTranslation();
  if (!receipt) return null;
  const receiptTitle = title || t("invoice.fiscalReceipt.title");
  const receiptDocumentLabel = documentLabel || t("invoice.invoiceDocumentLabel");
  const mode = String(receipt?.mode || receipt?.environment || receipt?.fiscalEnvironment || "").toLowerCase();
  const accepted = String(receipt?.ebmStatus || "").toLowerCase() === "submitted";
  const certified = accepted && mode === "production" && hasFiscalReceipt(receipt);
  const qrImageSrc = getQrImageSource(receipt?.qrCodeDataUrl || receipt?.qrCode || null);
  const qrPayload = receipt?.qrPayload || receipt?.qrCode || null;
  const fiscalLabel = mode === "mock"
    ? t("invoice.fiscalReceipt.mock")
    : mode === "sandbox"
      ? t("invoice.fiscalReceipt.sandbox")
      : certified
        ? t("invoice.fiscalReceipt.accepted")
        : accepted
          ? t("invoice.fiscalReceipt.unverified")
          : t("invoice.fiscalReceipt.noAcceptedResponse");
  const rows = [
    [t("invoice.fiscalReceipt.receiptNumber"), receipt?.rcptNo || "-"],
    [t("invoice.fiscalReceipt.receiptDate"), formatVsdcDateTime(receipt?.rcptDt || receipt?.submittedAt)],
    [t("invoice.fiscalReceipt.sdcId"), receipt?.sdcId || "-"],
    [t("invoice.fiscalReceipt.mrcNumber"), receipt?.mrcNo || "-"],
    [t("invoice.fiscalReceipt.currentReceiptNumber"), receipt?.curRcptNo || "-"],
    [t("invoice.fiscalReceipt.totalReceiptNumber"), receipt?.totRcptNo || "-"],
    [t("invoice.fiscalReceipt.reportNumber"), receipt?.rptNo || "-"],
    [t("invoice.fiscalReceipt.originalReceipt"), receipt?.orgRcptNo || "-"],
    [t("invoice.fiscalReceipt.refundReason"), receipt?.rfdRsnCd || "-"],
  ].filter(([, value]) => value !== "-" || !compact);

  return (
    <section
      aria-label={t("invoice.fiscalReceipt.ariaLabel", { document: receiptDocumentLabel })}
      className={`rounded-lg border border-emerald-200 bg-white p-4 text-slate-900 shadow-sm print:border-slate-900 print:shadow-none ${className}`}
    >
      <div className="mb-3 flex items-start justify-between gap-3 border-b border-emerald-100 pb-3 print:border-slate-300">
        <div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-700 print:text-black" />
            <h3 className="text-sm font-bold uppercase tracking-wide text-slate-900">{receiptTitle}</h3>
          </div>
          <p className="mt-1 text-xs text-slate-500 print:text-slate-700">
            {fiscalLabel}
          </p>
        </div>
        <span className={`rounded-full border px-2 py-1 text-[10px] font-bold uppercase ${certified ? "border-emerald-300 bg-emerald-50 text-emerald-700" : "border-amber-300 bg-amber-50 text-amber-700"}`}>
            {certified
              ? t("invoice.fiscalReceipt.acceptedBadge")
              : mode === "mock"
                ? t("invoice.fiscalReceipt.mockBadge")
                : mode === "sandbox"
                  ? t("invoice.fiscalReceipt.sandboxBadge")
                  : receipt?.ebmStatus
                    ? t(`invoice.fiscalReceipt.status.${receipt.ebmStatus}`, receipt.ebmStatus)
                    : t("invoice.fiscalReceipt.pending")}
        </span>
      </div>

      <div className="grid gap-4 sm:grid-cols-[1fr_172px]">
        <div className="space-y-3">
          <div className="grid gap-2 sm:grid-cols-2">
            {rows.map(([label, value]) => (
              <div key={label} className="rounded-md border border-slate-200 p-2 print:border-slate-300">
                <p className="text-[10px] font-semibold uppercase text-slate-500 print:text-slate-700">{label}</p>
                <p className="mt-0.5 break-words font-mono text-xs text-slate-900">{String(value)}</p>
              </div>
            ))}
          </div>

          <div className="rounded-md border border-slate-200 p-2 print:border-slate-300">
            <p className="text-[10px] font-semibold uppercase text-slate-500 print:text-slate-700">{t("invoice.fiscalReceipt.internalData")}</p>
            <p className="mt-1 break-all font-mono text-xs text-slate-900">{receipt?.intrlData || "-"}</p>
          </div>
          <div className="rounded-md border border-slate-200 p-2 print:border-slate-300">
            <p className="text-[10px] font-semibold uppercase text-slate-500 print:text-slate-700">{t("invoice.fiscalReceipt.receiptSignature")}</p>
            <p className="mt-1 break-all font-mono text-xs text-slate-900">{receipt?.rcptSign || "-"}</p>
          </div>
        </div>

        <div className="flex flex-col items-center justify-start gap-2">
          <div className="flex h-[172px] w-[172px] items-center justify-center rounded-md border border-slate-300 bg-white p-2 print:border-slate-900">
            {qrImageSrc ? (
              <img src={qrImageSrc} alt={t("invoice.fiscalReceipt.qrCodeAlt")} className="h-full w-full object-contain" crossOrigin="anonymous" />
            ) : (
              <span className="text-center text-xs font-semibold text-slate-500">{t("invoice.fiscalReceipt.qrPending")}</span>
            )}
          </div>
          <p className="text-center text-[10px] font-semibold uppercase text-slate-500 print:text-slate-700">
            {qrImageSrc ? t("invoice.fiscalReceipt.rraReceiptQr") : t("invoice.fiscalReceipt.officialQrUnavailable")}
          </p>
        </div>
      </div>

      <div className="mt-3 rounded-md border border-slate-200 bg-slate-50 p-2 print:border-slate-300 print:bg-white">
        <p className="text-[10px] font-semibold uppercase text-slate-500 print:text-slate-700">{t("invoice.fiscalReceipt.qrPayload")}</p>
        <p className="mt-1 break-all font-mono text-[11px] text-slate-900">{qrPayload || "-"}</p>
      </div>

      {receipt?.lastError && (
        <div className="mt-3 rounded-md border border-red-200 bg-red-50 p-2 text-xs text-red-700 print:border-red-700 print:bg-white print:text-red-900">
          {receipt.lastError}
        </div>
      )}
    </section>
  );
}
