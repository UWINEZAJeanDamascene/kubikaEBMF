import { useState, useEffect, useCallback } from 'react';
import { useNavigate, useParams } from 'react-router';
import { bankAccountsApi, creditNotesApi, ebmApi } from '@/lib/api';
import { Layout } from '../../layout/Layout';
import { useCompany } from '@/hooks/useCompany';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft,
  Edit,
  CheckCircle,
  X,
  Printer,
  FileText,
  Package,
  Receipt,
  ArrowRightLeft,
  Calendar,
  User,
  AlertTriangle,
  Wallet,
  TrendingUp,
  Ban,
  Loader2,
  ReceiptText,
  RotateCcw,
} from 'lucide-react';
import { Skeleton } from '@/app/components/ui/skeleton';
import { Button } from '@/app/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/app/components/ui/card';
import { Badge } from '@/app/components/ui/badge';
import { Label } from '@/app/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/app/components/ui/select';
import { 
  Table, 
  TableBody, 
  TableCell, 
  TableHead, 
  TableHeader, 
  TableRow 
} from '@/app/components/ui/table';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/app/components/ui/dialog';
import { Separator } from '@/app/components/ui/separator';
import { toast } from 'sonner';
import { EBMStatusBadge } from '@/app/components/EBMStatusBadge';
import EBMFiscalReceiptBlock from '@/app/components/EBMFiscalReceiptBlock';
import { isModuleEnabled, useEffectiveCapabilities } from '@/contexts/CapabilityContext';

interface CreditNoteLine {
  _id: string;
  product: {
    _id: string;
    name: string;
    sku?: string;
  };
  productName: string;
  productCode: string;
  quantity: number;
  unitPrice: number;
  unitCost: number;
  taxRate: number;
  lineSubtotal: number;
  lineTax: number;
  lineTotal: number;
  returnDisposition?: 'restock' | 'write_off';
  writeOffReason?: string | null;
  nonStockWriteOff?: boolean;
  returnToWarehouse?: {
    _id: string;
    name: string;
    code: string;
  };
  cogsAmount?: number;
}

interface JournalEntry {
  _id: string;
  entryNumber: string;
  date: string;
  description: string;
  totalDebit: number;
  totalCredit: number;
}

interface RefundReasonCode {
  code: string;
  name?: string | null;
  description?: string | null;
}

interface CreditNote {
  _id: string;
  referenceNo: string;
  creditNoteNumber?: string;
  creditDate: string;
  type: 'goods_return' | 'price_adjustment' | 'cancelled_order';
  status: 'draft' | 'confirmed' | 'cancelled' | 'issued' | 'applied' | 'refunded' | 'partially_refunded';
  postingStatus?: 'pending' | 'posted' | 'failed' | null;
  posOrigin?: boolean;
  currencyCode: string;
  fiscalMode?: 'none' | 'ebm';
  subtotal: number;
  taxAmount: number;
  totalAmount: number;
  grandTotal?: number;
  amountRefunded?: number;
  amountAppliedToAR?: number;
  amountAvailableAsCredit?: number;
  reason: string;
  notes?: string;
  lines: CreditNoteLine[];
  stockReversed?: boolean;
  confirmedBy?: {
    _id: string;
    name: string;
  };
  confirmedAt?: string;
  revenueReversalEntry?: JournalEntry;
  cogsReversalEntry?: JournalEntry;
  writeOffReversalEntry?: JournalEntry;
  createdBy?: {
    _id: string;
    name: string;
  };
  createdAt: string;
  invoice?: {
    _id: string;
    referenceNo: string;
    invoiceNumber?: string;
    status: string;
  };
  client?: {
    _id: string;
    name: string;
    code?: string;
    taxId?: string;
  };
  ebm?: {
    ebmStatus?: string;
    rcptNo?: string | null;
    rcptDt?: string | null;
    sdcId?: string | null;
    mrcNo?: string | null;
    curRcptNo?: string | number | null;
    totRcptNo?: string | number | null;
    rptNo?: string | number | null;
    rcptSign?: string | null;
    intrlData?: string | null;
    qrCode?: string | null;
    orgRcptNo?: string | null;
    rfdRsnCd?: string | null;
    salesPayload?: Record<string, unknown> | null;
    submittedAt?: string | null;
    lastError?: string | null;
    retryCount?: number;
  };
}

// Helper to convert Decimal values
const toNumber = (val: any): number => {
  if (typeof val === 'object' && val?.$numberDecimal) {
    return parseFloat(val.$numberDecimal);
  }
  return Number(val) || 0;
};

export default function CreditNoteDetailPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { id } = useParams();
  const { currency: companyCurrency } = useCompany();
  const { data: capabilities, isLoading: capabilitiesLoading } = useEffectiveCapabilities();
  const ebmEnabled = isModuleEnabled(capabilities, 'fiscal.ebm');

  const [loading, setLoading] = useState(true);
  const [creditNote, setCreditNote] = useState<CreditNote | null>(null);
  const [confirmDialogOpen, setConfirmDialogOpen] = useState(false);
  const [cancelDialogOpen, setCancelDialogOpen] = useState(false);
  const [refundDialogOpen, setRefundDialogOpen] = useState(false);
  const [refundAmount, setRefundAmount] = useState('');
  const [refundMethod, setRefundMethod] = useState('cash');
  const [refundReference, setRefundReference] = useState('');
  const [refundBankAccountId, setRefundBankAccountId] = useState('');
  const [refundAccounts, setRefundAccounts] = useState<Array<{ _id: string; name: string; accountCode?: string }>>([]);
  const [processing, setProcessing] = useState(false);
  const [sendEmail, setSendEmail] = useState(false);
  const [refundReasons, setRefundReasons] = useState<RefundReasonCode[]>([]);
  const [refundReasonError, setRefundReasonError] = useState('');
  const [selectedRefundReason, setSelectedRefundReason] = useState('');
  const [submitEbmDialogOpen, setSubmitEbmDialogOpen] = useState(false);
  const ebmStatus = String(creditNote?.ebm?.ebmStatus || 'not_submitted').toLowerCase();
  const hasFiscalReceipt = Boolean(creditNote?.ebm?.rcptNo || creditNote?.ebm?.rcptSign || creditNote?.ebm?.qrCode);
  const hasFiscalHistoryData = Boolean(
    hasFiscalReceipt
    || creditNote?.ebm?.orgRcptNo
    || creditNote?.ebm?.rfdRsnCd
    || creditNote?.ebm?.salesPayload
    || ['submitted', 'failed'].includes(ebmStatus),
  );
  const ebmEnabledForDocument = Boolean(ebmEnabled && creditNote && creditNote.fiscalMode !== 'none');
  const showFiscalHistory = Boolean(
    creditNote && (
      creditNote.fiscalMode === 'ebm'
      || hasFiscalHistoryData
      || (ebmEnabled && creditNote.fiscalMode !== 'none')
    ),
  );
  const canSubmitEbm = Boolean(
    ebmEnabledForDocument
    && creditNote
    && ['confirmed', 'issued'].includes(creditNote.status)
    && ['not_submitted', 'failed'].includes(ebmStatus)
    && !hasFiscalReceipt,
  );

  const fetchCreditNote = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    try {
      const response = await creditNotesApi.getById(id);
      if (response.success && response.data) {
        setCreditNote(response.data as CreditNote);
      } else {
        toast.error(t('creditNotes.loadFailed'));
      }
    } catch (error) {
      console.error('Failed to fetch credit note:', error);
      toast.error(t('creditNotes.loadFailed'));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    fetchCreditNote();
  }, [fetchCreditNote]);

  useEffect(() => {
    bankAccountsApi.getAll({ isActive: true }).then((response) => {
      if (response.success) setRefundAccounts(response.data || []);
    }).catch(() => undefined);
  }, []);

  useEffect(() => {
    let cancelled = false;
    if (!ebmEnabledForDocument) {
      setRefundReasons([]);
      setRefundReasonError('');
      return () => {
        cancelled = true;
      };
    }

    ebmApi.getCodes().then((response) => {
      if (!response.success) throw new Error(t('creditNotes.rraReasonCodesLoadError'));
      const group = Object.values(response.data || {}).find((entry) => String(entry.codeClass) === '32');
      if (!cancelled) setRefundReasons(group?.codes || []);
    }).catch((error) => {
      console.error('Failed to load RRA refund reason codes:', error);
      if (!cancelled) {
        setRefundReasonError(error instanceof Error ? error.message : t('creditNotes.rraReasonCodesLoadError'));
        toast.error(t('creditNotes.rraReasonCodesLoadFailed'));
      }
    });

    return () => {
      cancelled = true;
    };
  }, [ebmEnabledForDocument]);

  const openConfirmDialog = () => {
    setSelectedRefundReason(creditNote?.ebm?.rfdRsnCd || '');
    setConfirmDialogOpen(true);
  };

  const openEbmSubmitDialog = () => {
    setSelectedRefundReason(creditNote?.ebm?.rfdRsnCd || '');
    setSubmitEbmDialogOpen(true);
  };

  const handleConfirm = async () => {
    if (!id) return;
    if (capabilitiesLoading) return;
    if (ebmEnabledForDocument && !selectedRefundReason) {
      toast.error(t('creditNotes.selectRraReasonConfirm'));
      return;
    }
    setProcessing(true);
    try {
      const response = await creditNotesApi.confirm(id, {
        sendEmail,
        ...(ebmEnabledForDocument ? { refundRsnCd: selectedRefundReason } : {}),
      });
      if (response.success) {
        toast.success(t('creditNotes.confirmSuccess'));
        setConfirmDialogOpen(false);
        fetchCreditNote();
      } else {
        toast.error((response as any).message || t('creditNotes.confirmFailed'));
      }
    } catch (error: any) {
      console.error('Failed to confirm credit note:', error);
      toast.error(error?.message || t('creditNotes.confirmFailed'));
    } finally {
      setProcessing(false);
    }
  };

  const handleSubmitEbm = async () => {
    if (!id || !ebmEnabledForDocument) return;
    if (!selectedRefundReason) {
      toast.error(t('creditNotes.selectRraReasonSubmit'));
      return;
    }
    setProcessing(true);
    try {
      const response = await creditNotesApi.submitEbm(id, { refundRsnCd: selectedRefundReason });
      if (!response.success) throw new Error(response.message || t('creditNotes.submitFailed'));
      toast.success(t('creditNotes.submitSuccess'));
      setSubmitEbmDialogOpen(false);
      await fetchCreditNote();
    } catch (error: any) {
      console.error('Failed to submit credit note to EBM:', error);
      toast.error(error?.message || 'Failed to submit credit note to EBM');
      await fetchCreditNote();
    } finally {
      setProcessing(false);
    }
  };

  const handleRefund = async () => {
    if (!id || !creditNote) return;
    const amount = Number(refundAmount);
    const total = toNumber(creditNote.totalAmount || creditNote.grandTotal);
    const remaining = Math.max(0, total - toNumber(creditNote.amountRefunded));
    if (!Number.isFinite(amount) || amount <= 0 || amount > remaining) {
      toast.error(t('creditNotes.refundAmountInvalid', { amount: formatCurrency(remaining, creditNote.currencyCode) }));
      return;
    }
    if (refundMethod !== 'cash' && !refundBankAccountId) {
      toast.error(t('creditNotes.refundAccountRequired'));
      return;
    }
    setProcessing(true);
    try {
      const response = await creditNotesApi.refund(id, {
        amount,
        paymentMethod: refundMethod,
        reference: refundReference || undefined,
        bankAccountId: refundBankAccountId || undefined,
      });
      if (!response.success) throw new Error(response.message || t('creditNotes.refundFailed'));
      toast.success(t('creditNotes.refundSuccess'));
      setRefundDialogOpen(false);
      setRefundAmount('');
      setRefundReference('');
      await fetchCreditNote();
    } catch (error: any) {
      toast.error(error?.message || t('creditNotes.refundFailed'));
    } finally {
      setProcessing(false);
    }
  };

  const handleCancel = async () => {
    if (!id || !creditNote) return;
    setProcessing(true);
    try {
      // Delete draft credit notes, or update status for confirmed ones
      if (creditNote.status === 'draft') {
        const response = await creditNotesApi.delete(id);
        if (response.success) {
          toast.success(t('creditNotes.deleteSuccess'));
          navigate('/credit-notes');
        } else {
          toast.error(response.message || t('creditNotes.deleteFailed'));
        }
      } else {
        // For confirmed notes, we'd need a cancel endpoint
        toast.info(t('creditNotes.cancelUnavailable'));
      }
    } catch (error: any) {
      console.error('Failed to cancel credit note:', error);
      toast.error(error?.message || t('creditNotes.cancelFailed'));
    } finally {
      setProcessing(false);
      setCancelDialogOpen(false);
    }
  };

  const formatCurrency = (amount: number | any, currency?: string) => {
    const num = toNumber(amount);
    const curr = currency || companyCurrency || 'RWF';
    return new Intl.NumberFormat(i18n.resolvedLanguage || i18n.language, { style: 'currency', currency: curr }).format(num);
  };

  const formatDate = (dateStr: string) => {
    if (!dateStr) return '-';
    return new Date(dateStr).toLocaleDateString(i18n.resolvedLanguage || i18n.language);
  };

  const getStatusStyle = (status: string) => {
    const map: Record<string, string> = {
      draft: 'bg-slate-50 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
      confirmed: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-900/60',
      issued: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900/60',
      applied: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900/60',
      partially_refunded: 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/40 dark:text-violet-300 dark:border-violet-900/60',
      refunded: 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/40 dark:text-violet-300 dark:border-violet-900/60',
      cancelled: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-900/60',
    };
    return map[status] || map.draft;
  };

  const getStatusLabel = (status: string) => {
    return t(`creditNotes.statusList.${status}`, status);
  };

  const getTypeStyle = (type: string) => {
    const map: Record<string, string> = {
      goods_return: 'bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-950/40 dark:text-orange-300 dark:border-orange-900/60',
      price_adjustment: 'bg-cyan-50 text-cyan-700 border-cyan-200 dark:bg-cyan-950/40 dark:text-cyan-300 dark:border-cyan-900/60',
      cancelled_order: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-900/60',
    };
    return map[type] || 'bg-slate-50 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';
  };

  const getTypeLabel = (type: string) => {
    return t(`creditNotes.typeList.${type}`, type);
  };

  const handlePrint = () => {
    window.print();
  };

  if (loading) {
    return (
      <Layout>
        <div className="min-h-screen bg-slate-50 px-4 py-5 dark:bg-slate-950 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-[1400px] 2xl:max-w-[2200px] space-y-6">
            <Skeleton className="h-40 w-full rounded-xl" />
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} className="h-24 w-full rounded-xl" />
              ))}
            </div>
            <Skeleton className="h-12 w-full rounded-xl" />
            <Skeleton className="h-96 w-full rounded-xl" />
          </div>
        </div>
      </Layout>
    );
  }

  if (!creditNote) {
    return (
      <Layout>
        <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 dark:bg-slate-950">
          <div className="text-center">
            <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-slate-100 dark:bg-slate-800">
              <AlertTriangle className="h-8 w-8 text-slate-400 dark:text-slate-500" />
            </div>
            <h2 className="text-xl font-semibold text-slate-900 dark:text-white">{t('creditNotes.notFound')}</h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{t('creditNotes.notFoundDescription')}</p>
            <Button onClick={() => navigate('/credit-notes')} className="mt-4 gap-1.5 bg-violet-600 hover:bg-violet-700">
              <ArrowLeft className="h-4 w-4" />
              {t('creditNotes.backToList')}
            </Button>
          </div>
        </div>
      </Layout>
    );
  }

  const lineSums = creditNote.lines.reduce((acc, line) => ({
    subtotal: acc.subtotal + toNumber(line.lineSubtotal),
    taxAmount: acc.taxAmount + toNumber(line.lineTax),
    totalAmount: acc.totalAmount + toNumber(line.lineTotal),
  }), { subtotal: 0, taxAmount: 0, totalAmount: 0 });

  const displaySubtotal = (creditNote.subtotal ?? creditNote.totalAmount ?? creditNote.grandTotal) ? (creditNote.subtotal ?? lineSums.subtotal) : lineSums.subtotal;
  const displayTax = typeof creditNote.taxAmount === 'number' && !isNaN(creditNote.taxAmount) ? creditNote.taxAmount : lineSums.taxAmount;
  const displayTotal = typeof creditNote.totalAmount === 'number' && !isNaN(creditNote.totalAmount) ? creditNote.totalAmount : (typeof creditNote.grandTotal === 'number' && !isNaN(creditNote.grandTotal) ? creditNote.grandTotal : lineSums.totalAmount);

  return (
    <Layout>
      <div className="min-h-screen bg-slate-50 px-4 py-5 dark:bg-slate-950 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-[1400px] 2xl:max-w-[2200px] space-y-6">
          {/* Hero Header */}
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900/70">
            <div className="p-5">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex items-start gap-3">
                  <Button aria-label={t('creditNotes.backToList')} variant="ghost" size="sm" onClick={() => navigate('/credit-notes')} className="h-8 w-8 p-0 dark:text-slate-300">
                    <ArrowLeft className="h-4 w-4" />
                  </Button>
                  <div>
                    <h1 className="text-xl font-bold tracking-tight text-slate-950 dark:text-white sm:text-2xl">{creditNote.referenceNo || creditNote.creditNoteNumber}</h1>
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${getStatusStyle(creditNote.status)}`}>{getStatusLabel(creditNote.status)}</span>
                      {creditNote.posOrigin && creditNote.postingStatus && (
                        <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                          creditNote.postingStatus === 'posted'
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300'
                            : creditNote.postingStatus === 'failed'
                              ? 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300'
                              : 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300'
                        }`}>
                          {creditNote.postingStatus === 'posted' ? t('creditNotes.accountingPosted') : creditNote.postingStatus === 'failed' ? t('creditNotes.accountingFailed') : t('creditNotes.accountingPending')}
                        </span>
                      )}
                      <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${getTypeStyle(creditNote.type)}`}>{getTypeLabel(creditNote.type)}</span>
                      <span className="text-sm text-slate-500 dark:text-slate-400">{formatDate(creditNote.creditDate)}</span>
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button variant="outline" size="sm" onClick={handlePrint} className="gap-1.5 dark:border-slate-700 dark:text-slate-200">
                    <Printer className="h-4 w-4" /> {t('creditNotes.print')}
                  </Button>
                  {creditNote.status === 'draft' && (
                    <>
                      <Button permission="credit_notes:update" variant="outline" size="sm" onClick={() => navigate(`/credit-notes/${id}/edit`)} className="gap-1.5 dark:border-slate-700 dark:text-slate-200">
                        <Edit className="h-4 w-4" /> {t('creditNotes.editTitle')}
                      </Button>
                      <Button permission="credit_notes:delete" variant="destructive" size="sm" onClick={() => setCancelDialogOpen(true)} className="gap-1.5">
                        <Ban className="h-4 w-4" /> {t('creditNotes.delete')}
                      </Button>
                      <Button permission="credit_notes:approve" size="sm" onClick={openConfirmDialog} disabled={capabilitiesLoading} className="gap-1.5 bg-emerald-600 hover:bg-emerald-700">
                        <CheckCircle className="h-4 w-4" /> {t('creditNotes.confirm')}
                      </Button>
                    </>
                  )}
                  {!creditNote.posOrigin && ['confirmed', 'issued', 'applied', 'partially_refunded'].includes(creditNote.status) && toNumber(creditNote.totalAmount || creditNote.grandTotal) > toNumber(creditNote.amountRefunded) && (
                    <Button permission="credit_notes:approve" size="sm" onClick={() => setRefundDialogOpen(true)} className="gap-1.5 bg-emerald-600 hover:bg-emerald-700">
                      <Wallet className="h-4 w-4" /> {t('creditNotes.recordRefund')}
                    </Button>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Metric Cards */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
            <Card className="overflow-hidden border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-950">
              <CardContent className="p-4">
                <div className="flex items-center gap-3">
                  <div className="rounded-lg bg-violet-50 p-2 text-violet-600 dark:bg-violet-950/40 dark:text-violet-300">
                    <Receipt className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{t('creditNotes.lines')}</p>
                    <p className="text-lg font-bold text-slate-900 dark:text-white">{creditNote.lines.length}</p>
                  </div>
                </div>
              </CardContent>
            </Card>
            <Card className="overflow-hidden border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-950">
              <CardContent className="p-4">
                <div className="flex items-center gap-3">
                  <div className="rounded-lg bg-blue-50 p-2 text-blue-600 dark:bg-blue-950/40 dark:text-blue-300">
                    <Wallet className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{t('creditNotes.subtotal')}</p>
                    <p className="text-lg font-bold text-slate-900 dark:text-white">{formatCurrency(displaySubtotal, creditNote.currencyCode)}</p>
                  </div>
                </div>
              </CardContent>
            </Card>
            <Card className="overflow-hidden border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-950">
              <CardContent className="p-4">
                <div className="flex items-center gap-3">
                  <div className="rounded-lg bg-amber-50 p-2 text-amber-600 dark:bg-amber-950/40 dark:text-amber-300">
                    <TrendingUp className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{t('creditNotes.tax')}</p>
                    <p className="text-lg font-bold text-slate-900 dark:text-white">{formatCurrency(displayTax, creditNote.currencyCode)}</p>
                  </div>
                </div>
              </CardContent>
            </Card>
            <Card className="overflow-hidden border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-950">
              <CardContent className="p-4">
                <div className="flex items-center gap-3">
                  <div className="rounded-lg bg-emerald-50 p-2 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-300">
                    <Wallet className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{t('creditNotes.total')}</p>
                    <p className="text-lg font-bold text-slate-900 dark:text-white">{formatCurrency(displayTotal, creditNote.currencyCode)}</p>
                  </div>
                </div>
              </CardContent>
            </Card>
            <Card className="overflow-hidden border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-950">
              <CardContent className="p-4">
                <div className="flex items-center gap-3">
                  <div className="rounded-lg bg-slate-50 p-2 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    <Package className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{t('creditNotes.stockReversed')}</p>
                    <p className="text-lg font-bold text-slate-900 dark:text-white">{creditNote.stockReversed ? t('creditNotes.yes') : t('creditNotes.no')}</p>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
            {/* Main Content */}
            <div className="space-y-6 xl:col-span-2">
              {/* Details */}
              <Card className="overflow-hidden border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-950">
                <CardHeader className="pb-3">
                  <div className="flex items-center gap-2">
                    <div className="rounded-lg bg-slate-50 p-1.5 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      <FileText className="h-4 w-4" />
                    </div>
                    <CardTitle className="text-base text-slate-900 dark:text-white">{t('creditNotes.creditNoteDetails')}</CardTitle>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="space-y-1">
                      <p className="text-xs text-slate-500 dark:text-slate-400">{t('creditNotes.invoice')}</p>
                      <p className="text-sm font-medium text-slate-900 dark:text-white">
                        {creditNote.invoice?.referenceNo || '-'}
                        {creditNote.invoice && (
                          <Button variant="link" size="sm" className="h-auto px-1 py-0 text-blue-600 dark:text-blue-400" onClick={() => navigate(`/invoices/${creditNote.invoice?._id}`)}>{t('creditNotes.viewInvoice')}</Button>
                        )}
                      </p>
                    </div>
                    <div className="space-y-1">
                      <p className="text-xs text-slate-500 dark:text-slate-400">{t('creditNotes.client')}</p>
                      <p className="text-sm font-medium text-slate-900 dark:text-white">{creditNote.client?.name || '-'}</p>
                    </div>
                    <div className="space-y-1">
                      <p className="text-xs text-slate-500 dark:text-slate-400">{t('creditNotes.creditDate')}</p>
                      <p className="text-sm font-medium text-slate-900 dark:text-white">{formatDate(creditNote.creditDate)}</p>
                    </div>
                    <div className="space-y-1">
                      <p className="text-xs text-slate-500 dark:text-slate-400">{t('creditNotes.created')}</p>
                      <p className="text-sm font-medium text-slate-900 dark:text-white">{formatDate(creditNote.createdAt)}</p>
                    </div>
                  </div>
                  <Separator />
                  <div className="space-y-1">
                    <p className="text-xs text-slate-500 dark:text-slate-400">{t('creditNotes.reason')}</p>
                    <p className="text-sm font-medium text-slate-900 dark:text-white">{creditNote.reason}</p>
                  </div>
                  {creditNote.notes && (
                    <div className="space-y-1">
                      <p className="text-xs text-slate-500 dark:text-slate-400">{t('creditNotes.notes')}</p>
                      <p className="text-sm text-slate-600 dark:text-slate-300">{creditNote.notes}</p>
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Line Items */}
              <Card className="overflow-hidden border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-950">
                <CardHeader className="pb-3">
                  <div className="flex items-center gap-2">
                    <div className="rounded-lg bg-blue-50 p-1.5 text-blue-600 dark:bg-blue-950/40 dark:text-blue-300">
                      <Package className="h-4 w-4" />
                    </div>
                    <CardTitle className="text-base text-slate-900 dark:text-white">{t('creditNotes.lineItemsHeading')}</CardTitle>
                  </div>
                </CardHeader>
                <CardContent className="p-0">
                  <div className="space-y-3 p-3 xl:hidden">
                    {creditNote.lines.map((line) => <article key={line._id} className="rounded-lg border border-slate-200 p-3 dark:border-slate-700 dark:bg-slate-900"><h3 className="font-medium text-slate-900 dark:text-white">{line.productName}</h3><p className="text-xs text-slate-500">{line.productCode}</p>{creditNote.type === 'goods_return' && <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{line.returnDisposition === 'write_off' ? `${t('creditNotes.writtenOff')}${line.nonStockWriteOff ? ` (${t('creditNotes.notInSellableStock')})` : ''}${line.writeOffReason ? `: ${line.writeOffReason}` : ''}` : t('creditNotes.restock')}</p>}<dl className="mt-3 grid grid-cols-2 gap-2 border-t border-slate-200 pt-3 text-xs dark:border-slate-700"><div><dt className="text-slate-500">{t('creditNotes.quantity')}</dt><dd>{toNumber(line.quantity)}</dd></div><div><dt className="text-slate-500">{t('creditNotes.unitPrice')}</dt><dd>{formatCurrency(line.unitPrice, creditNote.currencyCode)}</dd></div><div><dt className="text-slate-500">{t('creditNotes.taxRateLabel')}</dt><dd>{toNumber(line.taxRate)}%</dd></div><div><dt className="text-slate-500">{t('creditNotes.tax')}</dt><dd>{formatCurrency(line.lineTax, creditNote.currencyCode)}</dd></div></dl><p className="mt-2 text-right text-sm font-semibold">{formatCurrency(line.lineTotal, creditNote.currencyCode)}</p></article>)}
                  </div>
                  <div className="hidden overflow-x-auto xl:block">
                    <Table>
                      <TableHeader>
                        <TableRow className="border-b-slate-200 hover:bg-transparent dark:border-b-slate-800">
                          <TableHead className="text-xs font-semibold text-slate-500 dark:text-slate-400">{t('creditNotes.product')}</TableHead>
                          <TableHead className="text-right text-xs font-semibold text-slate-500 dark:text-slate-400">{t('creditNotes.quantity')}</TableHead>
                          <TableHead className="text-right text-xs font-semibold text-slate-500 dark:text-slate-400">{t('creditNotes.unitPrice')}</TableHead>
                          <TableHead className="text-right text-xs font-semibold text-slate-500 dark:text-slate-400">{t('creditNotes.taxRateLabel')}</TableHead>
                          <TableHead className="text-right text-xs font-semibold text-slate-500 dark:text-slate-400">{t('creditNotes.tax')}</TableHead>
                          <TableHead className="text-right text-xs font-semibold text-slate-500 dark:text-slate-400">{t('creditNotes.total')}</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {creditNote.lines.map((line) => (
                          <TableRow key={line._id} className="border-b-slate-100 transition-colors hover:bg-slate-50 dark:border-b-slate-800/60 dark:hover:bg-slate-800/50">
                            <TableCell>
                              <div className="text-sm font-medium text-slate-900 dark:text-white">{line.productName}</div>
                              <div className="text-xs text-slate-500 dark:text-slate-400">{line.productCode}</div>
                              {creditNote.type === 'goods_return' && (
                                <div className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                                  {line.returnDisposition === 'write_off' ? `${t('creditNotes.writtenOff')}${line.nonStockWriteOff ? ` (${t('creditNotes.notInSellableStock')})` : ''}${line.writeOffReason ? `: ${line.writeOffReason}` : ''}` : t('creditNotes.restock')}
                                </div>
                              )}
                            </TableCell>
                            <TableCell className="text-right text-sm text-slate-900 dark:text-white">{toNumber(line.quantity)}</TableCell>
                            <TableCell className="text-right text-sm text-slate-900 dark:text-white">{formatCurrency(line.unitPrice, creditNote.currencyCode)}</TableCell>
                            <TableCell className="text-right text-sm text-slate-900 dark:text-white">{toNumber(line.taxRate)}%</TableCell>
                            <TableCell className="text-right text-sm text-slate-900 dark:text-white">{formatCurrency(line.lineTax, creditNote.currencyCode)}</TableCell>
                            <TableCell className="text-right text-sm font-semibold text-slate-900 dark:text-white">{formatCurrency(line.lineTotal, creditNote.currencyCode)}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </CardContent>
              </Card>

              {/* Journal Entries */}
              {(creditNote.revenueReversalEntry || creditNote.cogsReversalEntry || creditNote.writeOffReversalEntry) && (
                <Card className="overflow-hidden border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-950">
                  <CardHeader className="pb-3">
                    <div className="flex items-center gap-2">
                      <div className="rounded-lg bg-amber-50 p-1.5 text-amber-600 dark:bg-amber-950/40 dark:text-amber-300">
                        <Receipt className="h-4 w-4" />
                      </div>
                      <CardTitle className="text-base text-slate-900 dark:text-white">{t('creditNotes.journalEntries')}</CardTitle>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {creditNote.revenueReversalEntry && (
                      <div className="rounded-lg border border-slate-100 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-900">
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                          <div>
                            <h4 className="text-sm font-semibold text-slate-900 dark:text-white">{t('creditNotes.revenueReversalEntry')}</h4>
                            <p className="text-xs text-slate-500 dark:text-slate-400">{creditNote.revenueReversalEntry.entryNumber} &middot; {formatDate(creditNote.revenueReversalEntry.date)}</p>
                            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{creditNote.revenueReversalEntry.description}</p>
                          </div>
                          <Badge variant="outline" className="shrink-0 dark:border-slate-700 dark:text-slate-300">{formatCurrency(creditNote.revenueReversalEntry.totalDebit, creditNote.currencyCode)}</Badge>
                        </div>
                      </div>
                    )}
                    {creditNote.cogsReversalEntry && (
                      <div className="rounded-lg border border-slate-100 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-900">
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                          <div>
                            <h4 className="text-sm font-semibold text-slate-900 dark:text-white">{t('creditNotes.cogsReversalEntry')}</h4>
                            <p className="text-xs text-slate-500 dark:text-slate-400">{creditNote.cogsReversalEntry.entryNumber} &middot; {formatDate(creditNote.cogsReversalEntry.date)}</p>
                            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{creditNote.cogsReversalEntry.description}</p>
                          </div>
                          <Badge variant="outline" className="shrink-0 dark:border-slate-700 dark:text-slate-300">{formatCurrency(creditNote.cogsReversalEntry.totalDebit, creditNote.currencyCode)}</Badge>
                        </div>
                      </div>
                    )}
                    {creditNote.writeOffReversalEntry && (
                      <div className="rounded-lg border border-slate-100 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-900">
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                          <div>
                            <h4 className="text-sm font-semibold text-slate-900 dark:text-white">{t('creditNotes.stockWriteOffEntry')}</h4>
                            <p className="text-xs text-slate-500 dark:text-slate-400">{creditNote.writeOffReversalEntry.entryNumber} &middot; {formatDate(creditNote.writeOffReversalEntry.date)}</p>
                            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{creditNote.writeOffReversalEntry.description}</p>
                          </div>
                          <Badge variant="outline" className="shrink-0 dark:border-slate-700 dark:text-slate-300">{formatCurrency(creditNote.writeOffReversalEntry.totalDebit, creditNote.currencyCode)}</Badge>
                        </div>
                      </div>
                    )}
                  </CardContent>
                </Card>
              )}
            </div>

            {/* Sidebar */}
            <div className="space-y-6">
              {/* Summary */}
              <Card className="overflow-hidden border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-950">
                <CardHeader className="pb-3">
                  <div className="flex items-center gap-2">
                    <div className="rounded-lg bg-emerald-50 p-1.5 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-300">
                      <Wallet className="h-4 w-4" />
                    </div>
                    <CardTitle className="text-base text-slate-900 dark:text-white">{t('creditNotes.summary')}</CardTitle>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-slate-500 dark:text-slate-400">{t('creditNotes.subtotal')}</span>
                    <span className="font-medium text-slate-900 dark:text-white">{formatCurrency(displaySubtotal, creditNote.currencyCode)}</span>
                  </div>
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-slate-500 dark:text-slate-400">{t('creditNotes.tax')}</span>
                    <span className="font-medium text-slate-900 dark:text-white">{formatCurrency(displayTax, creditNote.currencyCode)}</span>
                  </div>
                  <Separator className="dark:bg-slate-800" />
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-slate-900 dark:text-white">{t('creditNotes.total')}</span>
                    <span className="text-lg font-bold text-slate-900 dark:text-white">{formatCurrency(displayTotal, creditNote.currencyCode)}</span>
                  </div>
                </CardContent>
              </Card>

              {showFiscalHistory && (
                <Card className="overflow-hidden border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-950">
                  <CardHeader className="pb-3">
                    <div className="flex items-center gap-2">
                      <div className="rounded-lg bg-emerald-50 p-1.5 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-300">
                        <Receipt className="h-4 w-4" />
                      </div>
                      <CardTitle className="text-base text-slate-900 dark:text-white">{t('creditNotes.ebm')}</CardTitle>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-3 text-sm">
                    <div className="flex items-center justify-between"><span className="text-slate-500">{t('creditNotes.status')}</span><EBMStatusBadge status={ebmStatus} /></div>
                    <EBMFiscalReceiptBlock receipt={creditNote.ebm || { ebmStatus: 'not_submitted' }} documentLabel={t('creditNotes.title')} title={t('creditNotes.rraReceiptTitle')} compact />
                    {canSubmitEbm && (
                      <Button permission="credit_notes:approve" size="sm" onClick={openEbmSubmitDialog} disabled={processing || capabilitiesLoading} className="gap-1.5 bg-emerald-600 hover:bg-emerald-700">
                        {ebmStatus === 'failed' ? <RotateCcw className="h-4 w-4" /> : <ReceiptText className="h-4 w-4" />}
                        {ebmStatus === 'failed' ? t('creditNotes.retryRra') : t('creditNotes.submitRra')}
                      </Button>
                    )}
                  </CardContent>
                </Card>
              )}

              {/* Stock Status */}
              {creditNote.type === 'goods_return' && (
                <Card className="overflow-hidden border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-950">
                  <CardHeader className="pb-3">
                    <div className="flex items-center gap-2">
                      <div className="rounded-lg bg-orange-50 p-1.5 text-orange-600 dark:bg-orange-950/40 dark:text-orange-300">
                        <ArrowRightLeft className="h-4 w-4" />
                      </div>
                      <CardTitle className="text-base text-slate-900 dark:text-white">{t('creditNotes.stockStatus')}</CardTitle>
                    </div>
                  </CardHeader>
                  <CardContent>
                    <div className="flex items-center justify-between">
                      <span className="text-sm text-slate-500 dark:text-slate-400">{t('creditNotes.stockReversed')}</span>
                      <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${creditNote.stockReversed ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900/60' : 'bg-slate-50 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'}`}>
                        {creditNote.stockReversed ? t('creditNotes.yes') : t('creditNotes.no')}
                      </span>
                    </div>
                  </CardContent>
                </Card>
              )}

              {/* Confirmation */}
              {creditNote.confirmedBy && (
                <Card className="overflow-hidden border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-950">
                  <CardHeader className="pb-3">
                    <div className="flex items-center gap-2">
                      <div className="rounded-lg bg-blue-50 p-1.5 text-blue-600 dark:bg-blue-950/40 dark:text-blue-300">
                        <Calendar className="h-4 w-4" />
                      </div>
                      <CardTitle className="text-base text-slate-900 dark:text-white">{t('creditNotes.confirmation')}</CardTitle>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-slate-500 dark:text-slate-400">{t('creditNotes.confirmedBy')}</span>
                      <span className="font-medium text-slate-900 dark:text-white">{creditNote.confirmedBy?.name}</span>
                    </div>
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-slate-500 dark:text-slate-400">{t('creditNotes.confirmedAt')}</span>
                      <span className="font-medium text-slate-900 dark:text-white">{formatDate(creditNote.confirmedAt || '')}</span>
                    </div>
                  </CardContent>
                </Card>
              )}

              {/* Created By */}
              <Card className="overflow-hidden border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-950">
                <CardHeader className="pb-3">
                  <div className="flex items-center gap-2">
                    <div className="rounded-lg bg-slate-50 p-1.5 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      <User className="h-4 w-4" />
                    </div>
                    <CardTitle className="text-base text-slate-900 dark:text-white">{t('creditNotes.createdBy')}</CardTitle>
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-slate-500 dark:text-slate-400">{t('creditNotes.user')}</span>
                    <span className="font-medium text-slate-900 dark:text-white">{creditNote.createdBy?.name || '-'}</span>
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        </div>

        <Dialog open={refundDialogOpen} onOpenChange={setRefundDialogOpen}>
          <DialogContent className="sm:max-w-md dark:border-slate-800 dark:bg-slate-950">
            <DialogHeader>
              <DialogTitle className="text-slate-900 dark:text-white">{t('creditNotes.recordRefund')}</DialogTitle>
              <DialogDescription className="text-slate-500 dark:text-slate-400">
                {t('creditNotes.refundDescription', { amount: formatCurrency(Math.max(0, toNumber(creditNote.totalAmount || creditNote.grandTotal) - toNumber(creditNote.amountRefunded)), creditNote.currencyCode)})}
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3">
              <label className="block space-y-1 text-sm text-slate-600 dark:text-slate-300">
                {t('creditNotes.refundAmount')}
                <input type="number" min="0.01" step="0.01" max={Math.max(0, toNumber(creditNote.totalAmount || creditNote.grandTotal) - toNumber(creditNote.amountRefunded))} value={refundAmount} onChange={(event) => setRefundAmount(event.target.value)} className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-900 dark:text-white" />
              </label>
              <label className="block space-y-1 text-sm text-slate-600 dark:text-slate-300">
                {t('creditNotes.paymentMethod')}
                <select value={refundMethod} onChange={(event) => setRefundMethod(event.target.value)} className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-900 dark:text-white">
                  <option value="cash">{t('creditNotes.cash')}</option>
                  <option value="bank_transfer">{t('creditNotes.bankTransfer')}</option>
                  <option value="mobile_money">{t('creditNotes.mobileMoney')}</option>
                  <option value="cheque">{t('creditNotes.cheque')}</option>
                </select>
              </label>
              {refundMethod !== 'cash' && (
                <label className="block space-y-1 text-sm text-slate-600 dark:text-slate-300">
                  {t('creditNotes.payFromAccount')}
                  <select value={refundBankAccountId} onChange={(event) => setRefundBankAccountId(event.target.value)} className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-900 dark:text-white">
                    <option value="">{t('creditNotes.selectAccount')}</option>
                    {refundAccounts.map((account) => <option key={account._id} value={account._id}>{account.name}{account.accountCode ? ` (${account.accountCode})` : ''}</option>)}
                  </select>
                </label>
              )}
              <label className="block space-y-1 text-sm text-slate-600 dark:text-slate-300">
                {t('creditNotes.paymentReference')}
                <input value={refundReference} onChange={(event) => setRefundReference(event.target.value)} className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-900 dark:text-white" />
              </label>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setRefundDialogOpen(false)} disabled={processing}>{t('creditNotes.cancel')}</Button>
              <Button permission="credit_notes:approve" onClick={handleRefund} disabled={processing} className="bg-emerald-600 hover:bg-emerald-700">{processing ? t('creditNotes.processing') : t('creditNotes.postRefund')}</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Confirm Dialog */}
        <Dialog open={confirmDialogOpen} onOpenChange={setConfirmDialogOpen}>
          <DialogContent className="sm:max-w-md dark:border-slate-800 dark:bg-slate-950">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-slate-900 dark:text-white">
                <div className="rounded-lg bg-emerald-50 p-1.5 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-300">
                  <CheckCircle className="h-4 w-4" />
                </div>
                {t('creditNotes.confirmCreditNote')}
              </DialogTitle>
              <DialogDescription className="text-slate-500 dark:text-slate-400">
                {t('creditNotes.confirmDescription')}
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3 rounded-lg border border-slate-100 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between text-sm">
                <span className="text-slate-500 dark:text-slate-400">{t('creditNotes.totalAmountLabel')}</span>
                <span className="font-semibold text-slate-900 dark:text-white">{formatCurrency(displayTotal, creditNote.currencyCode)}</span>
              </div>
              {creditNote.type === 'goods_return' && (
                <div className="flex items-center justify-between text-sm">
                  <span className="text-slate-500 dark:text-slate-400">{t('creditNotes.stockToReturn')}</span>
                  <span className="text-slate-700 dark:text-slate-300">{creditNote.lines.reduce((sum, l) => sum + toNumber(l.quantity), 0)} {t('creditNotes.items')}</span>
                </div>
              )}
              {ebmEnabledForDocument && (
                <div className="space-y-1.5 border-t border-slate-200 pt-3 dark:border-slate-700">
                  <Label className="text-xs text-slate-500 dark:text-slate-400">{t('creditNotes.rraReason')}</Label>
                  <Select value={selectedRefundReason} onValueChange={setSelectedRefundReason}>
                    <SelectTrigger className="bg-white dark:border-slate-700 dark:bg-slate-950">
                      <SelectValue placeholder={t('creditNotes.selectRraCode')} />
                    </SelectTrigger>
                    <SelectContent>
                      {refundReasons.map((reason) => (
                        <SelectItem key={reason.code} value={reason.code}>
                          {reason.code} - {reason.name || reason.description || t('creditNotes.refundReasonDefault')}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {refundReasonError && <p role="alert" className="text-xs text-rose-600">{refundReasonError}</p>}
                </div>
              )}
            </div>
            <DialogFooter>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-end">
                <div className="flex items-center gap-2">
                  <input type="checkbox" id="sendEmailCN" checked={sendEmail} onChange={(e) => setSendEmail(e.target.checked)} className="h-4 w-4" />
                  <label htmlFor="sendEmailCN" className="text-sm text-slate-700 dark:text-slate-300 cursor-pointer">{t('creditNotes.sendEmailCustomer')}</label>
                </div>
                <div className="flex items-center gap-2">
                  <Button variant="outline" size="sm" onClick={() => setConfirmDialogOpen(false)} disabled={processing} className="dark:border-slate-700 dark:text-slate-200">
                    <X className="mr-1.5 h-4 w-4" /> {t('creditNotes.cancel')}
                  </Button>
                  <Button permission="credit_notes:approve" size="sm" onClick={handleConfirm} disabled={processing || capabilitiesLoading || (ebmEnabledForDocument && !selectedRefundReason)} className="bg-emerald-600 hover:bg-emerald-700">
                    {processing ? t('creditNotes.processing') : t('creditNotes.confirm')}
                  </Button>
                </div>
              </div>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog open={submitEbmDialogOpen && ebmEnabledForDocument} onOpenChange={setSubmitEbmDialogOpen}>
          <DialogContent className="sm:max-w-md dark:border-slate-800 dark:bg-slate-950">
            <DialogHeader>
              <DialogTitle className="text-slate-900 dark:text-white">
                {ebmStatus === 'failed' ? t('creditNotes.retryTitle') : t('creditNotes.submitTitle')}
              </DialogTitle>
              <DialogDescription className="text-slate-500 dark:text-slate-400">
                {t('creditNotes.submitDescription')}
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-1.5">
              <Label className="text-xs text-slate-500 dark:text-slate-400">{t('creditNotes.rraReason')}</Label>
              <Select value={selectedRefundReason} onValueChange={setSelectedRefundReason}>
                <SelectTrigger className="bg-white dark:border-slate-700 dark:bg-slate-950">
                  <SelectValue placeholder={t('creditNotes.selectRraCode')} />
                </SelectTrigger>
                <SelectContent>
                  {refundReasons.map((reason) => (
                    <SelectItem key={reason.code} value={reason.code}>
                      {reason.code} - {reason.name || reason.description || t('creditNotes.refundReasonDefault')}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {refundReasonError && <p role="alert" className="text-xs text-rose-600">{refundReasonError}</p>}
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setSubmitEbmDialogOpen(false)} disabled={processing}>{t('creditNotes.cancel')}</Button>
              <Button permission="credit_notes:approve" onClick={handleSubmitEbm} disabled={processing || capabilitiesLoading || !selectedRefundReason} className="gap-1.5 bg-emerald-600 hover:bg-emerald-700">
                {processing ? <Loader2 className="h-4 w-4 animate-spin" /> : <ReceiptText className="h-4 w-4" />}
                {processing ? t('creditNotes.submitting') : ebmStatus === 'failed' ? t('creditNotes.retrySubmission') : t('creditNotes.submit')}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Cancel/Delete Dialog */}
        <Dialog open={cancelDialogOpen} onOpenChange={setCancelDialogOpen}>
          <DialogContent className="sm:max-w-md dark:border-slate-800 dark:bg-slate-950">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-slate-900 dark:text-white">
                <div className="rounded-lg bg-rose-50 p-1.5 text-rose-600 dark:bg-rose-950/40 dark:text-rose-300">
                  <Ban className="h-4 w-4" />
                </div>
                {creditNote.status === 'draft' ? t('creditNotes.deleteTitle') : t('creditNotes.cancelTitle')}
              </DialogTitle>
              <DialogDescription className="text-slate-500 dark:text-slate-400">
                {creditNote.status === 'draft'
                  ? t('creditNotes.deleteConfirm')
                  : t('creditNotes.cancelConfirm')}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" size="sm" onClick={() => setCancelDialogOpen(false)} disabled={processing} className="dark:border-slate-700 dark:text-slate-200">
                <X className="mr-1.5 h-4 w-4" /> {t('creditNotes.cancel')}
              </Button>
              <Button permission="credit_notes:delete" variant="destructive" size="sm" onClick={handleCancel} disabled={processing}>
                {processing ? t('creditNotes.processing') : creditNote.status === 'draft' ? t('creditNotes.delete') : t('creditNotes.cancel')}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </Layout>
  );
}
