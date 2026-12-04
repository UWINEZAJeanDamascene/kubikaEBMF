import { useState, useEffect, useCallback } from 'react';
import { useNavigate, useParams } from 'react-router';
import { invoicesApi, bankAccountsApi, creditNotesApi, deliveryNotesApi, journalEntriesApi, arReceiptsApi } from '@/lib/api';
import { customerTinVerificationMessage } from '@/lib/ebmDisplayUtils';
import { isModuleEnabled, useEffectiveCapabilities } from '@/contexts/CapabilityContext';
import { Layout } from '../../layout/Layout';
import { useCurrency } from '@/contexts/CurrencyContext';
import {
  ArrowLeft,
  CheckCircle,
  FileText,
  Clock,
  Truck,
  CreditCard,
  Download,
  Printer,
  Send,
  DollarSign,
  List,
  BookOpen,
  Mail,
  Phone,
  MapPin,
  Receipt,
  Wallet,
  TrendingUp,
  AlertTriangle,
  CalendarDays,
  Ban,
  ChevronRight,
  ShieldCheck,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { Button } from '@/app/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/app/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/app/components/ui/tabs';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from '@/app/components/ui/table';
import { Skeleton } from '@/app/components/ui/skeleton';
import { Input } from '@/app/components/ui/input';
import { Label } from '@/app/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/app/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/app/components/ui/dialog';
import { useTranslation } from 'react-i18next';
import { EBMStatusBadge } from '@/app/components/EBMStatusBadge';
import EBMFiscalReceiptBlock from '@/app/components/EBMFiscalReceiptBlock';
import { toast } from 'sonner';
import { formatRraErrorMessage } from '@/lib/ebmErrors';

interface Invoice {
  _id: string;
  posOrigin?: boolean;
  fiscalMode?: 'none' | 'ebm' | null;
  referenceNo: string;
  invoiceNumber?: string;
  client: {
    _id: string;
    name: string;
    code?: string;
    contact?: {
      phone?: string;
      email?: string;
      address?: string;
    };
    taxId?: string;
  };
  customerTin?: string;
  invoiceDate: string;
  dueDate: string;
  status: 'draft' | 'confirmed' | 'partially_paid' | 'fully_paid' | 'cancelled' | 'partial' | 'paid';
  currencyCode: string;
  subtotal: number;
  totalDiscount?: number;
  posPromotion?: {
    name?: string;
    code?: string;
    discountAmount?: number;
  } | null;
  totalTax: number;
  taxAmount?: number;
  grandTotal: number;
  amountPaid: number;
  balance: number;
  amountOutstanding?: number;
  terms?: string;
  notes?: string;
  paymentTerms?: string;
  createdBy?: {
    name: string;
    email: string;
  };
  confirmedBy?: {
    name: string;
    email: string;
  };
  confirmedDate?: string;
  createdAt: string;
  updatedAt?: string;
  lines: Array<{
    _id: string;
    productCode?: string;
    description?: string;
    taxCode?: string;
    product: {
      _id: string;
      name: string;
      sku: string;
      unit?: string;
      trackingType?: 'none' | 'batch' | 'serial';
      isStockable?: boolean;
    };
    qty?: number;
    quantity?: number;
    unitPrice?: number;
    discountPct?: number;
    unitCost?: number;
    taxRate: number;
    taxAmount?: number;
    lineTax?: number;
    lineTotal?: number;
    lineSubtotal?: number;
  }>;
  payments?: Array<{
    _id: string;
    amount: number;
    paymentMethod: string;
    recordedAt?: string;
    paidDate?: string;
    recordedBy?: {
      name: string;
      email?: string;
    } | string;
    reference?: string;
    notes?: string;
  }>;
  revenueJournalEntry?: {
    _id: string;
    entryNumber: string;
  } | string;
  cogsJournalEntry?: {
    _id: string;
    entryNumber: string;
  } | string;
  ebm?: {
    rcptSign?: string | null;
    intrlData?: string | null;
    rcptNo?: string | null;
    rcptDt?: string | null;
    sdcId?: string | null;
    mrcNo?: string | null;
    curRcptNo?: string | number | null;
    totRcptNo?: string | number | null;
    rptNo?: string | number | null;
    submittedAt?: string | null;
    ebmStatus?: string;
    fiscalEnvironment?: string | null;
    qrCodeDataUrl?: string | null;
    salesPayload?: Record<string, any> | null;
    retryCount?: number;
    lastError?: string | null;
    lastErrorCode?: string | null;
    qrCode?: string | null;
    customerTinVerification?: { status?: string; lookupStatus?: string; recordMatched?: boolean; taxpayerName?: string; taxpayerStatusCode?: string | null; taxpayerStatusLabel?: string | null; taxpayerEligibility?: string; verifiedAt?: string; resultMsg?: string; mode?: string; verificationSource?: string } | null;
  };
  ebmCustomerTinVerification?: { status?: string; lookupStatus?: string; recordMatched?: boolean; taxpayerName?: string; taxpayerStatusCode?: string | null; taxpayerStatusLabel?: string | null; taxpayerEligibility?: string; verifiedAt?: string; resultMsg?: string; mode?: string; verificationSource?: string } | null;
}

interface CreditNote {
  _id: string;
  referenceNo: string;
  creditNoteNumber?: string;
  createdAt: string;
  grandTotal: number;
  totalAmount?: number;
  status: string;
}

interface AllocatedReceipt {
  _id: string;
  referenceNo?: string;
  reference?: string;
  receiptDate?: string;
  postedAt?: string;
  status: string;
  paymentMethod: string;
  allocations: Array<{
    invoiceId?: string;
    invoice?: { _id?: string } | string;
    amountAllocated: number;
  }>;
}

interface DeliveryNote {
  _id: string;
  referenceNo: string;
  deliveryNoteNumber?: string;
  createdAt: string;
  grandTotal: number;
  status: string;
  lines?: Array<{
    lineTotal?: number;
    lineTax?: number;
    taxRate?: number;
    lineSubtotal?: number;
    qtyToDeliver?: number;
    deliveredQty?: number;
  }>;
}

interface InvoiceJournalEntry {
  _id: string;
  entryNumber?: string;
  description?: string;
  sourceType?: string;
  sourceId?: string;
  sourceReference?: string;
  status?: string;
  totalDebit?: number;
}

const STATUS_FLOW = [
  { status: 'draft' },
  { status: 'confirmed' },
  { status: 'partially_paid' },
  { status: 'fully_paid' },
];

function getInvoiceOutstandingAmount(invoice: Invoice | null, creditNoteTotal = 0, receiptPaymentTotal = 0): number {
  if (!invoice) return 0;

  const amount = (value: unknown) => {
    if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
    if (typeof value === 'object' && value !== null && '$numberDecimal' in value) {
      const parsed = Number((value as { $numberDecimal?: unknown }).$numberDecimal);
      return Number.isFinite(parsed) ? parsed : 0;
    }
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
  };

  const lineSubtotal = (invoice.lines || []).reduce((sum, line) => {
    const subtotal = amount(line.lineSubtotal);
    return sum + (subtotal || amount(line.qty ?? line.quantity) * amount(line.unitPrice));
  }, 0);
  const lineTax = (invoice.lines || []).reduce(
    (sum, line) => sum + amount(line.lineTax ?? line.taxAmount),
    0,
  );
  const subtotal = amount(invoice.subtotal) || lineSubtotal;
  const tax = amount(invoice.totalTax) || amount(invoice.taxAmount) || lineTax;
  const lineTotal = (invoice.lines || []).reduce((sum, line) => {
    const subtotal = amount(line.lineSubtotal) || amount(line.qty ?? line.quantity) * amount(line.unitPrice);
    return sum + (amount(line.lineTotal) || subtotal + amount(line.lineTax ?? line.taxAmount));
  }, 0);
  const total = amount(invoice.grandTotal) || lineTotal || subtotal + tax;
  const paymentTotal = (invoice.payments || []).reduce((sum, payment) => sum + amount(payment.amount), 0);
  const paid = Math.max(amount(invoice.amountPaid), paymentTotal + receiptPaymentTotal);
  const recordedBalance = invoice.amountOutstanding ?? invoice.balance;
  if (recordedBalance !== undefined && recordedBalance !== null) {
    return Math.max(0, amount(recordedBalance));
  }
  return Math.max(0, total - creditNoteTotal - paid);
}

export default function InvoiceDetailPage() {
  const { data: capabilities } = useEffectiveCapabilities();
  const ebmEnabled = isModuleEnabled(capabilities, 'fiscal.ebm');
  const ebmSetupAvailable = ebmEnabled || capabilities?.sandboxSetupAllowed === true;
  const { t } = useTranslation();
  const { formatCurrency } = useCurrency();
  const navigate = useNavigate();
  const { id } = useParams();

  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [creditNotes, setCreditNotes] = useState<CreditNote[]>([]);
  const [deliveryNotes, setDeliveryNotes] = useState<DeliveryNote[]>([]);
  const [receiptPayments, setReceiptPayments] = useState<AllocatedReceipt[]>([]);
  const [journalEntries, setJournalEntries] = useState<InvoiceJournalEntry[]>([]);
  const [showPaymentDialog, setShowPaymentDialog] = useState(false);
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [paymentReference, setPaymentReference] = useState('');
  const [bankAccountId, setBankAccountId] = useState('');
  const [bankAccounts, setBankAccounts] = useState<Array<{_id: string; name: string; accountType: string}>>([]);
  const [verifyingTin, setVerifyingTin] = useState(false);
  const [ebmSubmitting, setEbmSubmitting] = useState<"sale" | null>(null);
  const [purchaserAcceptance, setPurchaserAcceptance] = useState<"" | "Y" | "N">("");

  const hasTraceabilityTrackedLines = (invoice?.lines || []).some((line) =>
    line.product?.isStockable !== false
    && (line.product?.trackingType === 'batch' || line.product?.trackingType === 'serial'),
  );
  const draftDeliveryNote = deliveryNotes.find((deliveryNote) => deliveryNote.status === 'draft');

  const fetchInvoice = useCallback(async (refresh = false) => {
    if (!id) return;
    setLoading(true);
    try {
      const response = await invoicesApi.getById(id, { refresh });
      if (response.success) {
        const loadedInvoice = response.data as Invoice;
        setInvoice(loadedInvoice);
        const recordedAcceptance = String((loadedInvoice as any)?.ebm?.prchrAcptcYn || '').toUpperCase();
        setPurchaserAcceptance(recordedAcceptance === 'Y' || recordedAcceptance === 'N' ? recordedAcceptance : '');
      }
    } catch (error) {
      console.error('Failed to fetch invoice:', error);
    } finally {
      setLoading(false);
    }
  }, [id]);

  const fetchBankAccounts = useCallback(async () => {
    try {
      const response = await bankAccountsApi.getAll({ isActive: true });
      if (response.success && Array.isArray(response.data)) {
        setBankAccounts(response.data as Array<{_id: string; name: string; accountType: string}>);
      }
    } catch (error) {
      console.error('Failed to fetch bank accounts:', error);
    }
  }, []);

  const fetchRelatedDocuments = useCallback(async () => {
    if (!id) return;
    try {
      const [creditNotesResponse, deliveryNotesResponse] = await Promise.all([
        creditNotesApi.getAll({ invoiceId: id, limit: 100 }),
        deliveryNotesApi.getAll({ invoiceId: id, limit: 100 }),
      ]);
      if (creditNotesResponse.success) {
        const responseData = creditNotesResponse.data as any;
        const data = Array.isArray(responseData) ? responseData : responseData?.data || [];
        setCreditNotes(data as CreditNote[]);
      }
      if (deliveryNotesResponse.success) {
        const responseData = deliveryNotesResponse.data as any;
        const data = Array.isArray(responseData) ? responseData : responseData?.data || [];
        setDeliveryNotes(data as DeliveryNote[]);
      }
    } catch (error) {
      console.error('Failed to fetch invoice related documents:', error);
      setCreditNotes([]);
      setDeliveryNotes([]);
    }
    try {
      const receiptsResponse = await arReceiptsApi.getAll({ invoiceId: id, status: 'posted', limit: 100 });
      if (!receiptsResponse.success) throw new Error('Could not load posted invoice receipts.');
      const responseData = receiptsResponse.data as any;
      const receiptRows = Array.isArray(responseData) ? responseData : responseData?.data || [];
      setReceiptPayments(receiptRows as AllocatedReceipt[]);
    } catch (error) {
      console.error('Failed to fetch invoice receipt allocations:', error);
      setReceiptPayments([]);
    }
  }, [id]);

  const fetchJournalEntries = useCallback(async () => {
    if (!id) return;
    try {
      const [invoiceResponse, correctionResponse] = await Promise.all([
        journalEntriesApi.getAll({ sourceType: 'invoice', search: invoice?.referenceNo, limit: 100 }),
        journalEntriesApi.getAll({ sourceType: 'invoice_tax_correction', search: invoice?.referenceNo, limit: 100 }),
      ]);
      if (invoiceResponse.success && correctionResponse.success) {
        const entries = [
          ...(invoiceResponse.data || []),
          ...(correctionResponse.data || []),
        ] as InvoiceJournalEntry[];
        const reference = invoice?.referenceNo;
        const relatedEntries = entries.filter((entry) => {
          return entry.sourceId === id || (reference && (
            entry.sourceReference === reference || entry.description?.includes(reference)
          ));
        });
        setJournalEntries(relatedEntries.filter((entry, index) =>
          relatedEntries.findIndex((candidate) => candidate._id === entry._id) === index,
        ));
      }
    } catch (error) {
      console.error('Failed to fetch invoice journal entries:', error);
      setJournalEntries([]);
    }
  }, [id, invoice?.referenceNo]);

  useEffect(() => {
    fetchInvoice();
    fetchBankAccounts();
    fetchRelatedDocuments();
    fetchJournalEntries();
  }, [fetchInvoice, fetchBankAccounts, fetchRelatedDocuments, fetchJournalEntries]);

  const handleVerifyCustomerTin = async () => {
    if (!id) return;
    const tin = String(invoice?.customerTin || invoice?.client?.taxId || '').trim();
    if (!/^\d{9}$/.test(tin)) {
      alert(t('invoice.invalidCustomerTin'));
      return;
    }
    setVerifyingTin(true);
    try {
      const response = await invoicesApi.verifyCustomerTin(id, {});
      if (response.success && response.data) setInvoice(response.data as Invoice);
      const verification = (response.verification || (response.data as any)?.ebmCustomerTinVerification) as any;
      alert(customerTinVerificationMessage(verification));
    } catch (error: any) {
      alert(error?.message || t('invoice.customerTinVerificationFailed'));
    } finally {
      setVerifyingTin(false);
    }
  };

  const handleSubmitEbm = async () => {
    if (!id) return;
    if (!purchaserAcceptance) {
      toast.error(t('invoice.buyerReceiptRequired'));
      return;
    }
    setEbmSubmitting("sale");
    try {
      const response = await invoicesApi.submitEbm(id, {
        variant: "sale",
        prchrAcptcYn: purchaserAcceptance,
        sandboxTest: !ebmEnabled,
      });
      if (response.success && response.data) {
        setInvoice(response.data as Invoice);
        toast.success(response.message || t('invoice.submittedToRra'));
      }
    } catch (error: any) {
      const code = error?.resultCd || error?.code || null;
      toast.error(formatRraErrorMessage(code, error?.message || t('invoice.submissionFailed')));
      if (error?.data) setInvoice(error.data as Invoice);
    } finally {
      setEbmSubmitting(null);
    }
  };

  const handleConfirm = async () => {
    if (!id) return;
    setActionLoading(true);
    try {
      await invoicesApi.confirm(id);
      await fetchInvoice();
      toast.success(t('invoice.confirmSuccess'));
    } catch (error: any) {
      console.error('Failed to confirm:', error);
      toast.error(error?.message || t('invoice.confirmFailed'));
    } finally {
      setActionLoading(false);
    }
  };

  const handleDeliveryNoteTaxCorrection = async () => {
    if (!id || !invoice) return;
    if (deliveryNotes.length !== 1) {
      toast.error(t('invoice.taxCorrectionRequiresOneDeliveryNote'));
      return;
    }
    const sourceTax = (deliveryNotes[0].lines || []).reduce((lineSum, line) => {
      const subtotal = money(line.lineSubtotal);
      const lineTax = money(line.lineTax);
      const calculatedTax = Math.round(subtotal * money(line.taxRate) / 100 * 100) / 100;
      return lineSum + (lineTax || calculatedTax);
    }, 0);
    const currentTax = money(invoice.taxAmount ?? invoice.totalTax);
    const correction = sourceTax - currentTax;
    if (correction <= 0) {
      toast.info(t('invoice.noAdditionalTax'));
      return;
    }
    if (!window.confirm(t('invoice.confirmTaxCorrection', { amount: formatCurrency(correction) }))) {
      return;
    }

    setActionLoading(true);
    try {
      const response = await invoicesApi.correctTaxFromDeliveryNote(id);
      const correctedInvoice = response.data as Invoice | undefined;
      if (correctedInvoice) {
        setInvoice(correctedInvoice);
      }

      const [freshInvoice] = await Promise.all([
        invoicesApi.getById(id, { refresh: true }),
        fetchRelatedDocuments(),
        fetchJournalEntries(),
      ]);
      if (!freshInvoice.success || !freshInvoice.data) {
        throw new Error(t('invoice.taxCorrectionReloadFailed'));
      }

      const refreshedInvoice = freshInvoice.data as Invoice;
      const refreshedTax = money(refreshedInvoice.taxAmount ?? refreshedInvoice.totalTax);
      if (refreshedTax + 0.009 < sourceTax) {
        throw new Error(t('invoice.taxCorrectionNotVerified', { amount: formatCurrency(refreshedTax) }));
      }
      setInvoice(refreshedInvoice);
      toast.success(response.message || t('invoice.taxCorrectionSuccess'));
    } catch (error: any) {
      console.error('Failed to apply delivery-note tax correction:', error);
      toast.error(error?.message || t('invoice.taxCorrectionFailed'));
    } finally {
      setActionLoading(false);
    }
  };

  const handleCancel = async () => {
    if (!id) return;
    if (!confirm(t('invoice.cancelConfirm', 'Are you sure you want to cancel this invoice?'))) {
      return;
    }
    setActionLoading(true);
    try {
      await invoicesApi.cancel(id);
      await fetchInvoice();
      toast.success(t('invoice.cancelSuccess'));
    } catch (error: any) {
      console.error('Failed to cancel:', error);
      toast.error(error?.message || t('invoice.cancelFailed'));
    } finally {
      setActionLoading(false);
    }
  };

  const handleRecordPayment = () => {
    const outstanding = outstandingAmount;
    if (outstanding <= 0) {
      toast.info(t('invoice.alreadyPaid'));
      return;
    }
    setPaymentAmount(outstanding.toFixed(2));
    setPaymentReference('');
    setPaymentMethod('cash');
    setBankAccountId('');
    setShowPaymentDialog(true);
  };

  const handlePaymentSubmit = async () => {
    if (!paymentAmount || !id) return;
    const outstanding = outstandingAmount;
    const payAmount = parseFloat(paymentAmount);
    if (!Number.isFinite(payAmount) || payAmount <= 0) {
      toast.error(t('invoice.invalidPaymentAmount'));
      return;
    }
    if (payAmount > outstanding + 0.009) {
      toast.error(t('invoice.paymentExceedsBalance', { amount: outstanding.toFixed(2) }));
      return;
    }
    setActionLoading(true);
    try {
      const data: { amount: number; paymentMethod: any; reference?: string; bankAccountId?: string } = {
        amount: payAmount,
        paymentMethod: paymentMethod as any,
        reference: paymentReference || undefined
      };
      if (
        (paymentMethod === 'bank_transfer' || paymentMethod === 'cheque' || paymentMethod === 'mobile_money') &&
        bankAccountId
      ) {
        data.bankAccountId = bankAccountId;
      }
      await invoicesApi.recordPayment(id, data);
      toast.success(t('invoice.paymentSuccess'));
      setShowPaymentDialog(false);
      setBankAccountId('');
      await Promise.all([fetchInvoice(true), fetchRelatedDocuments()]);
    } catch (error: any) {
      console.error('Failed to record payment:', error);
      toast.error(error?.message || t('invoice.paymentFailed'));
    } finally {
      setActionLoading(false);
    }
  };

  const handleDownloadPDF = async () => {
    if (!id) return;
    try {
      const blob = await invoicesApi.getPDF(id);
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `invoice-${invoice?.referenceNo || invoice?.invoiceNumber || id}.pdf`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
    } catch (error) {
      console.error('Failed to download PDF:', error);
    }
  };

  const handlePrintReceipt = () => {
    if (!invoice || !id) return;
    navigate(`/pos/receipt/${encodeURIComponent(id)}?print=1`);
  };

  const handleSendEmail = async () => {
    if (!id) return;
    try {
      await invoicesApi.sendEmail(id);
      alert(t('invoice.emailSent'));
    } catch (error) {
      console.error('Failed to send email:', error);
    }
  };

  const getStatusStep = (status: string) => {
    if (status === 'cancelled') return -1;
    const normalized =
      status === 'paid' ? 'fully_paid' : status === 'partial' ? 'partially_paid' : status;
    const stepIndex = STATUS_FLOW.findIndex(s => s.status === normalized);
    return stepIndex;
  };


  const formatDate = (dateStr: string) => {
    if (!dateStr) return '-';
    return new Date(dateStr).toLocaleDateString();
  };

  const money = (value: unknown) => {
    const n = typeof value === 'number'
      ? value
      : typeof value === 'object' && value !== null && '$numberDecimal' in value
        ? Number((value as { $numberDecimal?: unknown }).$numberDecimal)
        : parseFloat(String(value ?? '0'));
    return Number.isFinite(n) ? n : 0;
  };

  if (loading) {
    return (
      <Layout>
        <div className="min-h-screen bg-slate-50 px-4 py-5 dark:bg-slate-950 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-[1400px] 2xl:max-w-[2200px] space-y-6">
            <Skeleton className="h-40 w-full rounded-xl" />
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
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

  if (!invoice) {
    return (
      <Layout>
        <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 dark:bg-slate-950">
          <div className="text-center">
            <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-slate-100 dark:bg-slate-800">
              <FileText className="h-8 w-8 text-slate-400 dark:text-slate-500" />
            </div>
            <h2 className="text-xl font-semibold text-slate-900 dark:text-white">{t('invoice.invoiceNotFound')}</h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{t('invoice.invoiceNotFoundDescription')}</p>
            <Button onClick={() => navigate('/invoices')} className="mt-4 gap-1.5 bg-blue-600 hover:bg-blue-700">
              <ArrowLeft className="h-4 w-4" />
              {t('invoice.backToInvoices')}
            </Button>
          </div>
        </div>
      </Layout>
    );
  }

  const currentStatusStep = getStatusStep(invoice.status);
  const lineSubtotal = (invoice.lines || []).reduce((sum, line) => {
    const quantity = money(line.qty ?? line.quantity);
    const subtotal = money(line.lineSubtotal);
    return sum + (subtotal || quantity * money(line.unitPrice));
  }, 0);
  const lineTax = (invoice.lines || []).reduce((sum, line) => {
    return sum + money(line.lineTax ?? line.taxAmount);
  }, 0);
  const lineTotal = (invoice.lines || []).reduce((sum, line) => {
    const total = money(line.lineTotal);
    const subtotal = money(line.lineSubtotal) || money(line.qty ?? line.quantity) * money(line.unitPrice);
    return sum + (total || subtotal + money(line.lineTax ?? line.taxAmount));
  }, 0);
  const paymentTotal = (invoice.payments || []).reduce((sum, payment) => sum + money(payment.amount), 0);
  const invoiceReceiptPayments = receiptPayments.flatMap((receipt) =>
    receipt.allocations
      .filter((allocation) => {
        const allocatedInvoiceId = typeof allocation.invoice === 'object' && allocation.invoice
          ? allocation.invoice._id
          : allocation.invoice || allocation.invoiceId;
        return allocatedInvoiceId === id;
      })
      .map((allocation, index) => ({
        _id: `${receipt._id}-${index}`,
        amount: money(allocation.amountAllocated),
        paymentMethod: receipt.paymentMethod,
        paidDate: receipt.receiptDate || receipt.postedAt || '',
        recordedAt: receipt.postedAt,
        reference: receipt.referenceNo || receipt.reference,
        recordedBy: null,
      })),
  );
  const receiptPaymentTotal = invoiceReceiptPayments.reduce((sum, payment) => sum + payment.amount, 0);
  const subtotalAmount = money(invoice.subtotal) || lineSubtotal;
  const lineDiscountAmount = (invoice.lines || []).reduce((sum, line) => (
    sum + money(line.lineSubtotal) * money(line.discountPct) / 100
  ), 0);
  const totalDiscountAmount = money(invoice.totalDiscount)
    || money(invoice.posPromotion?.discountAmount)
    || Math.round((lineDiscountAmount + Number.EPSILON) * 100) / 100;
  const taxAmount = money(invoice.totalTax) || money(invoice.taxAmount) || lineTax;
  const totalAmount = money(invoice.grandTotal) || lineTotal || subtotalAmount + taxAmount;
  const confirmedCreditNotes = creditNotes.filter((note) =>
    ['confirmed', 'issued', 'applied', 'partially_refunded'].includes(note.status),
  );
  const creditNoteTotal = confirmedCreditNotes.reduce(
    (sum, note) => sum + money(note.totalAmount ?? note.grandTotal),
    0,
  );
  const netTotalAmount = Math.max(0, totalAmount - creditNoteTotal);
  const deliveryGrossTotals = deliveryNotes.map((note) => {
    const linesTotal = (note.lines || []).reduce((sum, line) => {
      const lineTotal = money(line.lineTotal);
      return sum + (lineTotal || money(line.lineSubtotal) + money(line.lineTax));
    }, 0);
    return { id: note._id, total: money(note.grandTotal) || linesTotal };
  });
  const totalDeliveryValue = deliveryGrossTotals.reduce((sum, delivery) => sum + delivery.total, 0);
  const deliveryNetTotals = new Map(deliveryGrossTotals.map((delivery) => {
    const allocatedCredit = totalDeliveryValue > 0
      ? Math.min(delivery.total, creditNoteTotal * delivery.total / totalDeliveryValue)
      : 0;
    return [delivery.id, Math.max(0, delivery.total - allocatedCredit)];
  }));
  const paidAmount = Math.max(money(invoice.amountPaid), paymentTotal + receiptPaymentTotal);
  const outstandingAmount = getInvoiceOutstandingAmount(invoice, creditNoteTotal, receiptPaymentTotal);
  const paymentHistory = [
    ...(invoice.payments || []),
    ...invoiceReceiptPayments,
  ];
  const linkedJournalEntries: InvoiceJournalEntry[] = [
    ...journalEntries,
    ...(invoice.revenueJournalEntry ? [{
      _id: typeof invoice.revenueJournalEntry === 'string' ? invoice.revenueJournalEntry : invoice.revenueJournalEntry._id,
      entryNumber: typeof invoice.revenueJournalEntry === 'string' ? invoice.revenueJournalEntry : invoice.revenueJournalEntry.entryNumber,
      description: t('invoice.revenueRecognition'),
    }] : []),
    ...(invoice.cogsJournalEntry ? [{
      _id: typeof invoice.cogsJournalEntry === 'string' ? invoice.cogsJournalEntry : invoice.cogsJournalEntry._id,
      entryNumber: typeof invoice.cogsJournalEntry === 'string' ? invoice.cogsJournalEntry : invoice.cogsJournalEntry.entryNumber,
      description: t('invoice.cogsRecognition'),
    }] : []),
  ].filter((entry, index, entries) => entries.findIndex((candidate) => candidate._id === entry._id) === index);
  const canRecordPayment =
    outstandingAmount > 0 &&
    ['confirmed', 'partially_paid', 'partial'].includes(invoice.status);

  const getStatusStyle = (status: string) => {
    const map: Record<string, string> = {
      draft: 'bg-slate-50 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
      confirmed: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-900/60',
      partially_paid: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900/60',
      partial: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900/60',
      fully_paid: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900/60',
      paid: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900/60',
      cancelled: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-900/60',
    };
    return map[status] || map.draft;
  };

  const getStatusLabel = (status: string) => t(`invoice.status.${status === 'partial' ? 'partially_paid' : status}`, status);
  const getPaymentMethodLabel = (method?: string) => {
    if (!method) return '-';
    const keys: Record<string, string> = {
      cash: 'cash', card: 'card', bank_transfer: 'bankTransfer', cheque: 'cheque', mobile_money: 'mobileMoney',
    };
    return keys[method] ? t(`invoice.${keys[method]}`) : method.replace('_', ' ');
  };
  const customerTin = invoice.customerTin || invoice.client?.taxId || '';
  const customerTinVerification = invoice.ebmCustomerTinVerification || invoice.ebm?.customerTinVerification;
  const hasInvalidCustomerTin = Boolean(customerTin) && !/^\d{9}$/.test(customerTin);
  const deliveryNoteTax = deliveryNotes.length === 1 ? (deliveryNotes[0].lines || []).reduce((lineSum, line) => {
    const subtotal = money(line.lineSubtotal);
    return lineSum + (money(line.lineTax) || Math.round(subtotal * money(line.taxRate) / 100 * 100) / 100);
  }, 0) : 0;
  const canCorrectTaxFromDeliveryNote = invoice.status === 'confirmed'
    && deliveryNotes.length === 1
    && money(invoice.amountPaid) === 0
    && money(invoice.taxAmount ?? invoice.totalTax) + 0.009 < deliveryNoteTax
    && !['submitted', 'pending'].includes(invoice.ebm?.ebmStatus || '');

  return (
    <Layout>
      <div className="min-h-screen bg-slate-50 px-4 py-5 dark:bg-slate-950 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-[1400px] 2xl:max-w-[2200px] space-y-6">
          {/* Hero Header */}
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900/70">
            <div className="p-5">
              {hasInvalidCustomerTin && (
                <div className="mb-4 flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
                  <AlertTriangle className="h-4 w-4 flex-shrink-0" />
                  {t('invoice.invalidCustomerTinWarning')}
                </div>
              )}
              <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                <div className="flex-1">
                  <div className="flex items-center gap-3">
                    <Button variant="ghost" size="sm" onClick={() => navigate('/invoices')} className="h-8 w-8 p-0 dark:text-slate-300">
                      <ArrowLeft className="h-4 w-4" />
                    </Button>
                    <div className="rounded-lg bg-blue-50 p-2.5 text-blue-700 ring-1 ring-blue-100 dark:bg-blue-950/40 dark:text-blue-300 dark:ring-blue-900/60">
                      <Receipt className="h-5 w-5" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h1 className="text-xl font-bold tracking-tight text-slate-950 dark:text-white sm:text-2xl">
                          {invoice.referenceNo || invoice.invoiceNumber || 'N/A'}
                        </h1>
                        <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium ${getStatusStyle(invoice.status)}`}>
                          {invoice.status === 'draft' && <Clock className="h-3 w-3" />}
                          {invoice.status === 'fully_paid' || invoice.status === 'paid' ? <CheckCircle className="h-3 w-3" /> : null}
                          {invoice.status === 'cancelled' && <Ban className="h-3 w-3" />}
                          {getStatusLabel(invoice.status)}
                        </span>
                      </div>
                      <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
                        {invoice.client?.name || t('invoice.unknownClient')} &middot; {formatDate(invoice.invoiceDate)} &middot; {t('invoice.dueLabel')} {formatDate(invoice.dueDate)}
                      </p>
                    </div>
                  </div>

                  {/* Client Info */}
                  <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    {invoice.client?.contact?.email && (
                      <div className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-400">
                        <Mail className="h-3.5 w-3.5 text-slate-400" />
                        {invoice.client.contact.email}
                      </div>
                    )}
                    {invoice.client?.contact?.phone && (
                      <div className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-400">
                        <Phone className="h-3.5 w-3.5 text-slate-400" />
                        {invoice.client.contact.phone}
                      </div>
                    )}
                    {invoice.client?.contact?.address && (
                      <div className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-400">
                        <MapPin className="h-3.5 w-3.5 text-slate-400" />
                        {invoice.client.contact.address}
                      </div>
                    )}
                    {customerTin && (
                      <div className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-400">
                        <ShieldCheck className="h-3.5 w-3.5 text-slate-400" />
                        TIN: {ebmSetupAvailable && customerTinVerification?.status === 'valid'
                          ? t('invoice.customerTinVerified', {
                            tin: customerTin,
                            source: t(customerTinVerification.mode === 'mock'
                              ? 'invoice.customerTinVerifiedMock'
                              : customerTinVerification.mode === 'sandbox'
                                ? 'invoice.customerTinVerifiedSandbox'
                                : 'invoice.customerTinVerifiedRra'),
                            status: customerTinVerification.taxpayerStatusLabel || t('invoice.unknownTaxpayerStatus', {
                              code: customerTinVerification.taxpayerStatusCode || 'missing',
                            }),
                          })
                          : customerTin}
                      </div>
                    )}
                    {invoice.paymentTerms && (
                      <div className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-400">
                        <CalendarDays className="h-3.5 w-3.5 text-slate-400" />
                        {t('invoice.termsLabel')}: {t(`invoice.terms.${invoice.paymentTerms}`, invoice.paymentTerms)}
                      </div>
                    )}
                  </div>
                </div>

                {/* Total */}
                <div className="rounded-lg bg-slate-50 p-4 text-right dark:bg-slate-800/60 lg:min-w-[200px]">
                  <p className="text-xs text-slate-500 dark:text-slate-400">{creditNoteTotal > 0 ? t('invoice.netAfterCredits') : t('invoice.grandTotal')}</p>
                  <p className="text-2xl font-bold text-slate-900 dark:text-white">{formatCurrency(netTotalAmount)}</p>
                  {creditNoteTotal > 0 && (
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      {t('invoice.original')}: {formatCurrency(totalAmount)} - {t('invoice.credits')}: {formatCurrency(creditNoteTotal)}
                    </p>
                  )}
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{t('invoice.currencyLabel')}: {invoice.currencyCode}</p>
                </div>
              </div>

              {/* Status Timeline */}
              <div className="mt-5 border-t border-slate-100 pt-5 dark:border-slate-800">
                <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{t('invoice.statusTimeline')}</p>
                <div className="flex items-center gap-1 overflow-x-auto pb-2">
                  {STATUS_FLOW.map((step, index) => {
                    const isActive = index <= currentStatusStep;
                    const isCurrent = index === currentStatusStep;
                    return (
                      <div key={step.status} className="flex items-center flex-shrink-0">
                        <div className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
                          isActive
                            ? isCurrent
                              ? 'bg-blue-600 text-white dark:bg-blue-600'
                              : 'bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300'
                            : 'bg-slate-100 text-slate-400 dark:bg-slate-800 dark:text-slate-500'
                        }`}>
                          {isActive && index < currentStatusStep ? (
                            <CheckCircle className="h-3 w-3" />
                          ) : isCurrent ? (
                            <Clock className="h-3 w-3" />
                          ) : (
                            <div className="h-3 w-3 rounded-full border border-current opacity-40" />
                          )}
                          <span className="hidden sm:inline">{t(`invoice.status.${step.status}`)}</span>
                          <span className="sm:hidden">{t(`invoice.status.${step.status}`).split(' ')[0]}</span>
                        </div>
                        {index < STATUS_FLOW.length - 1 && (
                          <ChevronRight className={`mx-1 h-3.5 w-3.5 flex-shrink-0 ${
                            index < currentStatusStep ? 'text-blue-400 dark:text-blue-600' : 'text-slate-200 dark:text-slate-700'
                          }`} />
                        )}
                      </div>
                    );
                  })}
                  {invoice.status === 'cancelled' && (
                    <span className="ml-2 inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
                      <Ban className="h-3 w-3" />
                      {t('invoice.cancelledLabel')}
                    </span>
                  )}
                </div>
              </div>

              {/* Action Buttons */}
              <div className="mt-5 flex flex-wrap gap-2 border-t border-slate-100 pt-5 dark:border-slate-800">
                {canCorrectTaxFromDeliveryNote && (
                  <Button permission="sales_invoices:update" size="sm" variant="outline" onClick={handleDeliveryNoteTaxCorrection} disabled={actionLoading} className="gap-1.5 border-amber-300 text-amber-800 hover:bg-amber-50 dark:border-amber-800 dark:text-amber-300 dark:hover:bg-amber-950/30">
                    {actionLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                    {t('invoice.applyDeliveryTax')}
                  </Button>
                )}
                {invoice.status === 'draft' && (
                  <>
                    {hasTraceabilityTrackedLines && (
                      <Button
                        permission="delivery_notes:create"
                        size="sm"
                        variant="outline"
                        onClick={() => navigate(draftDeliveryNote
                          ? `/delivery-notes/${draftDeliveryNote._id}/edit?prepareForInvoiceConfirmation=true`
                          : `/delivery-notes/new?invoice=${id}&prepareForInvoiceConfirmation=true`)}
                        disabled={actionLoading}
                        className="gap-1.5 border-amber-300 text-amber-800 hover:bg-amber-50 dark:border-amber-800 dark:text-amber-300 dark:hover:bg-amber-950/30"
                      >
                        <Truck className="h-4 w-4" />
                        {draftDeliveryNote ? t('invoice.continuePicking') : t('invoice.assignTraceability')}
                      </Button>
                    )}
                    <Button permission="sales_invoices:approve" size="sm" onClick={handleConfirm} disabled={actionLoading} className="gap-1.5 bg-emerald-600 hover:bg-emerald-700">
                      <CheckCircle className="h-4 w-4" />
                      {t('invoice.confirm')}
                    </Button>
                    <Button permission={invoice.posOrigin ? "sales_invoices:create" : "sales_invoices:delete"} size="sm" variant="outline" onClick={handleCancel} disabled={actionLoading} className="gap-1.5 border-rose-200 text-rose-700 hover:bg-rose-50 dark:border-rose-900/60 dark:text-rose-300 dark:hover:bg-rose-950/30">
                      <Ban className="h-4 w-4" />
                      {t('invoice.cancelAction')}
                    </Button>
                  </>
                )}
                {(invoice.status === 'confirmed' || invoice.status === 'partially_paid' || invoice.status === 'partial') && canRecordPayment && (
                  <Button permission="ar_receipts:create" size="sm" onClick={handleRecordPayment} disabled={actionLoading} className="gap-1.5 bg-blue-600 hover:bg-blue-700">
                    <DollarSign className="h-4 w-4" />
                    {t('invoice.recordPayment')}
                  </Button>
                )}
                {ebmEnabled && <Button permission="sales_invoices:update" size="sm" variant="outline" onClick={handleVerifyCustomerTin} disabled={verifyingTin || !/^\d{9}$/.test(customerTin)} className="gap-1.5 dark:border-slate-700 dark:text-slate-200">
                  <ShieldCheck className="h-4 w-4" />
                  {verifyingTin ? t('invoice.verifyingTin') : t('invoice.verifyTin')}
                </Button>}
                <Button size="sm" variant="outline" onClick={handleDownloadPDF} className="gap-1.5 dark:border-slate-700 dark:text-slate-200">
                  <Download className="h-4 w-4" />
                  PDF
                </Button>
                <Button size="sm" variant="outline" onClick={handlePrintReceipt} className="gap-1.5 dark:border-slate-700 dark:text-slate-200">
                  <Printer className="h-4 w-4" />
                  {t('invoice.printReceipt')}
                </Button>
                {invoice.status !== 'draft' && invoice.status !== 'cancelled' && (
                  <Button permission="sales_invoices:send" size="sm" variant="outline" onClick={handleSendEmail} className="gap-1.5 dark:border-slate-700 dark:text-slate-200">
                    <Send className="h-4 w-4" />
                  {t('invoice.sendEmail')}
                  </Button>
                )}
              </div>
            </div>
          </div>

          {/* Metric Cards */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            <Card className="overflow-hidden border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-950">
              <CardContent className="flex items-center gap-3 p-4">
                <div className="rounded-lg bg-slate-50 p-2.5 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  <Receipt className="h-5 w-5" />
                </div>
                <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">{t('invoice.subtotal')}</p>
                  <p className="text-base font-bold text-slate-900 dark:text-white">{formatCurrency(subtotalAmount)}</p>
                </div>
              </CardContent>
            </Card>
            <Card className="overflow-hidden border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-950">
              <CardContent className="flex items-center gap-3 p-4">
                <div className="rounded-lg bg-violet-50 p-2.5 text-violet-600 dark:bg-violet-950/40 dark:text-violet-300">
                  <Wallet className="h-5 w-5" />
                </div>
                <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">{t('invoice.tax')}</p>
                  <p className="text-base font-bold text-slate-900 dark:text-white">
                    {formatCurrency(taxAmount)}
                  </p>
                </div>
              </CardContent>
            </Card>
            <Card className="overflow-hidden border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-950">
              <CardContent className="flex items-center gap-3 p-4">
                <div className="rounded-lg bg-blue-50 p-2.5 text-blue-600 dark:bg-blue-950/40 dark:text-blue-300">
                  <TrendingUp className="h-5 w-5" />
                </div>
                <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">{t('invoice.netTotal')}</p>
                  <p className="text-base font-bold text-slate-900 dark:text-white">{formatCurrency(netTotalAmount)}</p>
                </div>
              </CardContent>
            </Card>
            <Card className="overflow-hidden border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-950">
              <CardContent className="flex items-center gap-3 p-4">
                <div className="rounded-lg bg-emerald-50 p-2.5 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-300">
                  <DollarSign className="h-5 w-5" />
                </div>
                <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">{t('invoice.paid')}</p>
                  <p className="text-base font-bold text-slate-900 dark:text-white">{formatCurrency(paidAmount)}</p>
                </div>
              </CardContent>
            </Card>
            <Card className="overflow-hidden border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-950">
              <CardContent className="flex items-center gap-3 p-4">
                <div className={`rounded-lg p-2.5 ${outstandingAmount > 0 ? 'bg-amber-50 text-amber-600 dark:bg-amber-950/40 dark:text-amber-300' : 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-300'}`}>
                  <AlertTriangle className="h-5 w-5" />
                </div>
                <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">{t('invoice.outstanding')}</p>
                  <p className="text-base font-bold text-slate-900 dark:text-white">{formatCurrency(outstandingAmount)}</p>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Tabs */}
          <Tabs key={ebmSetupAvailable ? 'ebm-enabled' : 'ebm-disabled'} defaultValue="details" className="w-full">
            <TabsList className="flex h-auto w-full justify-start gap-1 overflow-x-auto border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-950 [&>[data-slot=tabs-trigger]]:flex-none">
              <TabsTrigger value="details" className="gap-1.5 text-xs data-[state=active]:bg-blue-50 data-[state=active]:text-blue-700 dark:data-[state=active]:bg-blue-950/40 dark:data-[state=active]:text-blue-300 dark:text-slate-400">
                <List className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{t('invoice.details')}</span>
              </TabsTrigger>
              <TabsTrigger value="payments" className="gap-1.5 text-xs data-[state=active]:bg-emerald-50 data-[state=active]:text-emerald-700 dark:data-[state=active]:bg-emerald-950/40 dark:data-[state=active]:text-emerald-300 dark:text-slate-400">
                <DollarSign className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{t('invoice.paymentsTab')}</span>
                {paymentHistory.length > 0 && (
                  <span className="ml-1 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-slate-100 px-1 text-[10px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    {paymentHistory.length}
                  </span>
                )}
              </TabsTrigger>
              <TabsTrigger value="creditNotes" className="gap-1.5 text-xs data-[state=active]:bg-violet-50 data-[state=active]:text-violet-700 dark:data-[state=active]:bg-violet-950/40 dark:data-[state=active]:text-violet-300 dark:text-slate-400">
                <CreditCard className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{t('invoice.creditNotesTab')}</span>
              </TabsTrigger>
              <TabsTrigger value="deliveries" className="gap-1.5 text-xs data-[state=active]:bg-amber-50 data-[state=active]:text-amber-700 dark:data-[state=active]:bg-amber-950/40 dark:data-[state=active]:text-amber-300 dark:text-slate-400">
                <Truck className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{t('invoice.deliveriesTab')}</span>
              </TabsTrigger>
              <TabsTrigger value="journal" className="gap-1.5 text-xs data-[state=active]:bg-slate-50 data-[state=active]:text-slate-700 dark:data-[state=active]:bg-slate-800 dark:data-[state=active]:text-slate-300 dark:text-slate-400">
                <BookOpen className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{t('invoice.journalTab')}</span>
              </TabsTrigger>
              {ebmSetupAvailable && (
                <TabsTrigger value="ebm" className="gap-1.5 text-xs data-[state=active]:bg-emerald-50 data-[state=active]:text-emerald-700 dark:data-[state=active]:bg-emerald-950/40 dark:data-[state=active]:text-emerald-300 dark:text-slate-400">
                  <Receipt className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">{t('invoice.ebmTab')}</span>
                </TabsTrigger>
              )}
            </TabsList>

            {/* Details Tab */}
            <TabsContent value="details" className="mt-4">
              <Card className="overflow-hidden border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-950">
                <CardHeader className="pb-3">
                  <div className="flex items-center gap-2">
                    <div className="rounded-lg bg-blue-50 p-1.5 text-blue-600 dark:bg-blue-950/40 dark:text-blue-300">
                      <List className="h-4 w-4" />
                    </div>
                    <CardTitle className="text-base text-slate-900 dark:text-white">{t('invoice.lineItems')}</CardTitle>
                  </div>
                </CardHeader>
                <CardContent className="p-0">
                  <div className="space-y-3 p-3 xl:hidden">
                    {invoice.lines?.map((line) => <article key={line._id} className="rounded-lg border border-slate-200 p-3 dark:border-slate-700 dark:bg-slate-900"><h3 className="font-medium text-slate-900 dark:text-white">{line.product?.name || '-'}</h3><p className="text-xs text-slate-500">{line.product?.sku}</p><dl className="mt-3 grid grid-cols-2 gap-3 border-t border-slate-200 pt-3 text-xs dark:border-slate-700"><div><dt className="text-slate-500">{t('invoice.qty')}</dt><dd>{line.qty || line.quantity || 0}</dd></div><div><dt className="text-slate-500">{t('invoice.unitPrice')}</dt><dd>{formatCurrency(line.unitPrice || 0)}</dd></div><div><dt className="text-slate-500">{t('invoice.tax')}</dt><dd>{formatCurrency(line.lineTax || line.taxAmount || 0)}</dd></div><div><dt className="text-slate-500">{t('invoice.total')}</dt><dd className="font-semibold">{formatCurrency(line.lineTotal || 0)}</dd></div></dl></article>)}
                  </div>
                  <div className="hidden overflow-x-auto xl:block">
                    <Table>
                      <TableHeader>
                        <TableRow className="border-b-slate-200 hover:bg-transparent dark:border-b-slate-800">
                          <TableHead className="text-xs font-semibold text-slate-500 dark:text-slate-400">{t('invoice.product')}</TableHead>
                          <TableHead className="text-right text-xs font-semibold text-slate-500 dark:text-slate-400">{t('invoice.qty')}</TableHead>
                          <TableHead className="text-right text-xs font-semibold text-slate-500 dark:text-slate-400">{t('invoice.unitPrice')}</TableHead>
                          <TableHead className="text-right text-xs font-semibold text-slate-500 dark:text-slate-400">{t('invoice.tax')}</TableHead>
                          <TableHead className="text-right text-xs font-semibold text-slate-500 dark:text-slate-400">{t('invoice.total')}</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {invoice.lines?.map((line) => (
                          <TableRow key={line._id} className="border-b-slate-100 transition-colors hover:bg-slate-50 dark:border-b-slate-800/60 dark:hover:bg-slate-800/50">
                            <TableCell>
                              <div className="font-medium text-slate-900 dark:text-white">{line.product?.name || '-'}</div>
                              <div className="text-xs text-slate-500 dark:text-slate-400">{line.product?.sku}</div>
                            </TableCell>
                            <TableCell className="text-right text-slate-700 dark:text-slate-300">{line.qty || line.quantity || 0}</TableCell>
                            <TableCell className="text-right text-slate-700 dark:text-slate-300">{formatCurrency(line.unitPrice || 0)}</TableCell>
                            <TableCell className="text-right text-slate-700 dark:text-slate-300">{formatCurrency(line.lineTax || line.taxAmount || 0)}</TableCell>
                            <TableCell className="text-right font-semibold text-slate-900 dark:text-white">{formatCurrency(line.lineTotal || 0)}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>

                  {/* Financial Summary */}
                  <div className="border-t border-slate-100 p-4 dark:border-slate-800">
                    <div className="ml-auto max-w-sm space-y-2">
                      <div className="flex justify-between text-sm">
                        <span className="text-slate-500 dark:text-slate-400">{t('invoice.subtotal')}</span>
                        <span className="font-medium text-slate-900 dark:text-white">{formatCurrency(subtotalAmount)}</span>
                      </div>
                      {totalDiscountAmount > 0 && (
                        <div className="flex justify-between text-sm">
                          <span className="text-emerald-700 dark:text-emerald-300">
                            {invoice.posPromotion?.name || invoice.posPromotion?.code
                              ? `${t('invoice.promotion')}${invoice.posPromotion?.name ? `: ${invoice.posPromotion.name}` : ` (${invoice.posPromotion?.code})`}`
                              : t('invoice.discountAmount')}
                          </span>
                          <span className="font-medium text-emerald-700 dark:text-emerald-300">-{formatCurrency(totalDiscountAmount)}</span>
                        </div>
                      )}
                      <div className="flex justify-between text-sm">
                        <span className="text-slate-500 dark:text-slate-400">{t('invoice.tax')}</span>
                        <span className="font-medium text-slate-900 dark:text-white">{formatCurrency(taxAmount)}</span>
                      </div>
                      {creditNoteTotal > 0 && (
                        <>
                          <div className="flex justify-between text-sm">
                            <span className="text-slate-500 dark:text-slate-400">{t('invoice.originalInvoiceTotal')}</span>
                            <span className="font-medium text-slate-900 dark:text-white">{formatCurrency(totalAmount)}</span>
                          </div>
                          <div className="flex justify-between text-sm">
                            <span className="text-slate-500 dark:text-slate-400">{t('invoice.confirmedCreditNotes')}</span>
                            <span className="font-medium text-rose-600 dark:text-rose-400">-{formatCurrency(creditNoteTotal)}</span>
                          </div>
                        </>
                      )}
                      <div className="flex justify-between border-t border-slate-100 pt-2 dark:border-slate-800">
                        <span className="font-semibold text-slate-900 dark:text-white">{t('invoice.netTotal')}</span>
                        <span className="text-lg font-bold text-slate-900 dark:text-white">{formatCurrency(netTotalAmount)}</span>
                      </div>
                      <div className="flex justify-between text-sm">
                        <span className="text-slate-500 dark:text-slate-400">{t('invoice.amountPaid')}</span>
                        <span className="font-medium text-emerald-600 dark:text-emerald-400">{formatCurrency(paidAmount)}</span>
                      </div>
                      <div className="flex justify-between border-t border-slate-100 pt-2 dark:border-slate-800">
                        <span className="font-semibold text-slate-900 dark:text-white">{t('invoice.outstanding')}</span>
                        <span className="font-bold text-slate-900 dark:text-white">{formatCurrency(outstandingAmount)}</span>
                      </div>
                    </div>
                  </div>

                  {invoice.terms && (
                    <div className="border-t border-slate-100 p-4 dark:border-slate-800">
                      <div className="flex items-center gap-2">
                        <div className="rounded-lg bg-blue-50 p-1.5 text-blue-600 dark:bg-blue-950/40 dark:text-blue-300">
                          <FileText className="h-4 w-4" />
                        </div>
                        <span className="text-sm font-semibold text-slate-700 dark:text-slate-300">{t('invoice.termsConditions')}</span>
                      </div>
                      <p className="mt-2 whitespace-pre-wrap text-sm text-slate-600 dark:text-slate-400">{invoice.terms}</p>
                    </div>
                  )}
                  {invoice.notes && (
                    <div className="border-t border-slate-100 p-4 dark:border-slate-800">
                      <div className="flex items-center gap-2">
                        <div className="rounded-lg bg-amber-50 p-1.5 text-amber-600 dark:bg-amber-950/40 dark:text-amber-300">
                          <FileText className="h-4 w-4" />
                        </div>
                        <span className="text-sm font-semibold text-slate-700 dark:text-slate-300">{t('invoice.notes')}</span>
                      </div>
                      <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">{invoice.notes}</p>
                    </div>
                  )}
                </CardContent>
              </Card>
            </TabsContent>

            {/* Payments Tab */}
            <TabsContent value="payments" className="mt-4">
              <Card className="overflow-hidden border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-950">
                <CardHeader className="pb-3">
                  <div className="flex items-center gap-2">
                    <div className="rounded-lg bg-emerald-50 p-1.5 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-300">
                      <DollarSign className="h-4 w-4" />
                    </div>
                    <CardTitle className="text-base text-slate-900 dark:text-white">{t('invoice.paymentHistory')}</CardTitle>
                  </div>
                </CardHeader>
                <CardContent className="p-0">
                  {paymentHistory.length > 0 ? (
                    <>
                    <div className="space-y-3 p-3 xl:hidden">
                      {paymentHistory.map((payment, idx) => <article key={payment._id || `pay-card-${idx}`} className="rounded-lg border border-slate-200 p-3 dark:border-slate-700 dark:bg-slate-900"><div className="flex items-center justify-between gap-2"><span className="text-sm text-slate-500">{formatDate(payment.paidDate || payment.recordedAt || '')}</span><span className="text-xs capitalize text-slate-600 dark:text-slate-300">{getPaymentMethodLabel(payment.paymentMethod)}</span></div><p className="mt-2 text-lg font-semibold">{formatCurrency(money(payment.amount))}</p><p className="mt-1 text-xs text-slate-500">{payment.reference || '-'} · {typeof payment.recordedBy === 'object' && payment.recordedBy ? payment.recordedBy.name : '-'}</p></article>)}
                    </div>
                    <div className="hidden overflow-x-auto xl:block">
                      <Table className="table-fixed">
                        <TableHeader>
                          <TableRow className="border-b-slate-200 hover:bg-transparent dark:border-b-slate-800">
                            <TableHead className="w-[18%] text-xs font-semibold text-slate-500 dark:text-slate-400">{t('invoice.date')}</TableHead>
                            <TableHead className="w-[18%] text-xs font-semibold text-slate-500 dark:text-slate-400">{t('invoice.method')}</TableHead>
                            <TableHead className="w-[22%] text-xs font-semibold text-slate-500 dark:text-slate-400">{t('invoice.reference')}</TableHead>
                            <TableHead className="w-[24%] text-xs font-semibold text-slate-500 dark:text-slate-400">{t('invoice.recordedBy')}</TableHead>
                            <TableHead className="w-[18%] text-right text-xs font-semibold text-slate-500 dark:text-slate-400">{t('invoice.amount')}</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {paymentHistory.map((payment, idx) => {
                            const recordedByName =
                              typeof payment.recordedBy === 'object' && payment.recordedBy
                                ? payment.recordedBy.name
                                : null;
                            return (
                              <TableRow key={payment._id || `pay-${idx}`} className="border-b-slate-100 transition-colors hover:bg-slate-50 dark:border-b-slate-800/60 dark:hover:bg-slate-800/50">
                                <TableCell className="text-slate-700 dark:text-slate-300">{formatDate(payment.paidDate || payment.recordedAt || '')}</TableCell>
                                <TableCell className="capitalize text-slate-700 dark:text-slate-300">{getPaymentMethodLabel(payment.paymentMethod)}</TableCell>
                                <TableCell className="text-slate-700 dark:text-slate-300">{payment.reference || '-'}</TableCell>
                                <TableCell className="text-slate-700 dark:text-slate-300">{recordedByName || '-'}</TableCell>
                                <TableCell className="text-right font-semibold text-slate-900 dark:text-white">{formatCurrency(money(payment.amount))}</TableCell>
                              </TableRow>
                            );
                          })}
                        </TableBody>
                      </Table>
                    </div>
                    </>
                  ) : (
                    <div className="flex flex-col items-center justify-center py-12">
                      <div className="mb-3 rounded-full bg-slate-100 p-4 dark:bg-slate-800">
                        <DollarSign className="h-8 w-8 text-slate-400 dark:text-slate-500" />
                      </div>
                      <h3 className="text-base font-semibold text-slate-900 dark:text-white">{t('invoice.noPayments')}</h3>
                      <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{t('invoice.noPaymentsDescription')}</p>
                    </div>
                  )}
                </CardContent>
              </Card>
            </TabsContent>

            {ebmSetupAvailable && <TabsContent value="ebm" className="mt-4">
              <Card className="overflow-hidden border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-950">
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between gap-3">
                    <CardTitle className="text-base text-slate-900 dark:text-white">{t('invoice.ebmSubmission')}</CardTitle>
                    <EBMStatusBadge status={invoice.ebm?.ebmStatus} />
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <EBMFiscalReceiptBlock receipt={invoice.ebm} documentLabel={t('invoice.invoiceDocumentLabel')} />
                  {ebmSetupAvailable && <label className="block max-w-md space-y-1.5 text-sm">
                    <span className="font-medium text-slate-700 dark:text-slate-200">{t('invoice.buyerReceivedGoods')}</span>
                    <select
                      value={purchaserAcceptance}
                      onChange={(event) => setPurchaserAcceptance(event.target.value as "" | "Y" | "N")}
                      disabled={!!ebmSubmitting || invoice.ebm?.ebmStatus === "submitted"}
                      className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    >
                      <option value="">{t('invoice.handoverStatus')}</option>
                      <option value="Y">{t('invoice.goodsReceived')}</option>
                      <option value="N">{t('invoice.goodsNotReceived')}</option>
                    </select>
                    <span className="block text-xs text-slate-500">{t('invoice.handoverHelp')}</span>
                  </label>}
                  {ebmSetupAvailable && invoice.status !== "draft" && invoice.status !== "cancelled" && (
                    <div className="flex flex-wrap gap-2">
                      <Button
                        permission="sales_invoices:update"
                        size="sm"
                        onClick={handleSubmitEbm}
                        disabled={!!ebmSubmitting || invoice.ebm?.ebmStatus === "submitted"}
                        className="gap-1.5 bg-emerald-600 hover:bg-emerald-700"
                      >
                        {ebmSubmitting === "sale" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Receipt className="h-4 w-4" />}
                        {ebmEnabled ? t('invoice.submitFiscalSale') : t('invoice.submitSandboxSale')}
                      </Button>
                    </div>
                  )}
                  {(invoice.ebm?.lastError || invoice.ebm?.lastErrorCode) && (
                    <div className="rounded-md border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-200">
                      <p className="font-semibold">{t('invoice.lastRraError')}</p>
                      <p className="mt-1 break-words">
                        {formatRraErrorMessage(invoice.ebm?.lastErrorCode, invoice.ebm?.lastError)}
                      </p>
                    </div>
                  )}
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div className="rounded-md border border-slate-200 p-3 dark:border-slate-800">
                      <p className="text-xs font-semibold uppercase text-slate-500">{t('invoice.submittedAt')}</p>
                      <p className="mt-1 break-words text-sm text-slate-900 dark:text-slate-100">{invoice.ebm?.submittedAt ? new Date(invoice.ebm.submittedAt).toLocaleString() : "-"}</p>
                    </div>
                    <div className="rounded-md border border-slate-200 p-3 dark:border-slate-800">
                      <p className="text-xs font-semibold uppercase text-slate-500">{t('invoice.retryCount')}</p>
                      <p className="mt-1 break-words text-sm text-slate-900 dark:text-slate-100">{String(invoice.ebm?.retryCount || 0)}</p>
                    </div>
                    <div className="rounded-md border border-slate-200 p-3 dark:border-slate-800">
                      <p className="text-xs font-semibold uppercase text-slate-500">{t('invoice.qrSource')}</p>
                      <p className="mt-1 break-words text-sm text-slate-900 dark:text-slate-100">{invoice.ebm?.qrCode ? t('invoice.rraPayload') : t('invoice.pending')}</p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </TabsContent>}

            {/* Credit Notes Tab */}
            <TabsContent value="creditNotes" className="mt-4">
              <Card className="overflow-hidden border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-950">
                <CardHeader className="pb-3">
                  <div className="flex items-center gap-2">
                    <div className="rounded-lg bg-violet-50 p-1.5 text-violet-600 dark:bg-violet-950/40 dark:text-violet-300">
                      <CreditCard className="h-4 w-4" />
                    </div>
                    <CardTitle className="text-base text-slate-900 dark:text-white">{t('invoice.creditNotes')}</CardTitle>
                  </div>
                </CardHeader>
                <CardContent className="p-0">
                  {creditNotes.length > 0 ? (
                    <>
                    <div className="space-y-3 p-3 xl:hidden">
                      {creditNotes.map((cn) => <article key={cn._id} className="rounded-lg border border-slate-200 p-3 dark:border-slate-700 dark:bg-slate-900"><div className="flex items-center justify-between gap-2"><h3 className="font-medium">{cn.referenceNo || cn.creditNoteNumber}</h3><span className="text-xs capitalize text-slate-500">{cn.status}</span></div><p className="mt-1 text-xs text-slate-500">{formatDate(cn.createdAt)}</p><p className="mt-2 text-right font-semibold">{formatCurrency(cn.grandTotal)}</p></article>)}
                    </div>
                    <div className="hidden overflow-x-auto xl:block">
                      <Table>
                        <TableHeader>
                          <TableRow className="border-b-slate-200 hover:bg-transparent dark:border-b-slate-800">
                            <TableHead className="text-xs font-semibold text-slate-500 dark:text-slate-400">{t('invoice.reference')}</TableHead>
                            <TableHead className="text-xs font-semibold text-slate-500 dark:text-slate-400">{t('invoice.date')}</TableHead>
                            <TableHead className="text-xs font-semibold text-slate-500 dark:text-slate-400">{t('invoice.statusLabel')}</TableHead>
                            <TableHead className="text-right text-xs font-semibold text-slate-500 dark:text-slate-400">{t('invoice.amount')}</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {creditNotes.map((cn) => (
                            <TableRow key={cn._id} className="border-b-slate-100 transition-colors hover:bg-slate-50 dark:border-b-slate-800/60 dark:hover:bg-slate-800/50">
                              <TableCell className="font-medium text-slate-900 dark:text-white">{cn.referenceNo || cn.creditNoteNumber}</TableCell>
                              <TableCell className="text-slate-700 dark:text-slate-300">{formatDate(cn.createdAt)}</TableCell>
                              <TableCell className="text-slate-700 dark:text-slate-300">{t(`creditNote.status.${cn.status}`, cn.status)}</TableCell>
                              <TableCell className="text-right font-semibold text-slate-900 dark:text-white">{formatCurrency(cn.grandTotal)}</TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                    </>
                  ) : (
                    <div className="flex flex-col items-center justify-center py-12">
                      <div className="mb-3 rounded-full bg-slate-100 p-4 dark:bg-slate-800">
                        <CreditCard className="h-8 w-8 text-slate-400 dark:text-slate-500" />
                      </div>
                      <h3 className="text-base font-semibold text-slate-900 dark:text-white">{t('invoice.noCreditNotes')}</h3>
                      <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{t('invoice.noCreditNotesDescription')}</p>
                    </div>
                  )}
                </CardContent>
              </Card>
            </TabsContent>

            {/* Deliveries Tab */}
            <TabsContent value="deliveries" className="mt-4">
              <Card className="overflow-hidden border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-950">
                <CardHeader className="flex flex-row items-center justify-between pb-3">
                  <div className="flex items-center gap-2">
                    <div className="rounded-lg bg-amber-50 p-1.5 text-amber-600 dark:bg-amber-950/40 dark:text-amber-300">
                      <Truck className="h-4 w-4" />
                    </div>
                    <CardTitle className="text-base text-slate-900 dark:text-white">{t('invoice.deliveryNotes')}</CardTitle>
                  </div>
                  <Button permission="delivery_notes:create" variant="outline" size="sm" onClick={() => navigate(`/delivery-notes/new?invoice=${id}`)} className="gap-1.5 dark:border-slate-700 dark:text-slate-200">
                    <Truck className="h-3.5 w-3.5" />
                    {t('invoice.newDelivery')}
                  </Button>
                </CardHeader>
                <CardContent className="p-0">
                  {deliveryNotes.length > 0 ? (
                    <>
                    <div className="space-y-3 p-3 xl:hidden">
                      {deliveryNotes.map((dn) => <article key={dn._id} className="rounded-lg border border-slate-200 p-3 dark:border-slate-700 dark:bg-slate-900"><div className="flex items-center justify-between gap-2"><h3 className="font-medium">{dn.referenceNo || dn.deliveryNoteNumber}</h3><span className="text-xs capitalize text-slate-500">{t(`deliveryNote.status.${dn.status}`, dn.status)}</span></div><p className="mt-1 text-xs text-slate-500">{formatDate(dn.createdAt)}</p><p className="mt-2 text-right text-xs text-slate-500">{t('invoice.original')}: {formatCurrency(money(dn.grandTotal))}</p><p className="text-right font-semibold">{t('invoice.netAfterCredits')}: {formatCurrency(deliveryNetTotals.get(dn._id) ?? money(dn.grandTotal))}</p></article>)}
                    </div>
                    <div className="hidden overflow-x-auto xl:block">
                      <Table>
                        <TableHeader>
                          <TableRow className="border-b-slate-200 hover:bg-transparent dark:border-b-slate-800">
                            <TableHead className="text-xs font-semibold text-slate-500 dark:text-slate-400">{t('invoice.reference')}</TableHead>
                            <TableHead className="text-xs font-semibold text-slate-500 dark:text-slate-400">{t('invoice.date')}</TableHead>
                            <TableHead className="text-xs font-semibold text-slate-500 dark:text-slate-400">{t('invoice.statusLabel')}</TableHead>
                            <TableHead className="text-right text-xs font-semibold text-slate-500 dark:text-slate-400">{t('invoice.amount')}</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {deliveryNotes.map((dn) => (
                            <TableRow key={dn._id} className="border-b-slate-100 transition-colors hover:bg-slate-50 dark:border-b-slate-800/60 dark:hover:bg-slate-800/50">
                              <TableCell className="font-medium text-slate-900 dark:text-white">{dn.referenceNo || dn.deliveryNoteNumber}</TableCell>
                              <TableCell className="text-slate-700 dark:text-slate-300">{formatDate(dn.createdAt)}</TableCell>
                              <TableCell className="text-slate-700 dark:text-slate-300">{t(`deliveryNote.status.${dn.status}`, dn.status)}</TableCell>
                              <TableCell className="text-right text-slate-900 dark:text-white">
                                <div className="text-xs text-slate-500 dark:text-slate-400">{t('invoice.original')}: {formatCurrency(money(dn.grandTotal))}</div>
                                <div className="font-semibold">{t('invoice.netAfterCredits')}: {formatCurrency(deliveryNetTotals.get(dn._id) ?? money(dn.grandTotal))}</div>
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                    </>
                  ) : (
                    <div className="flex flex-col items-center justify-center py-12">
                      <div className="mb-3 rounded-full bg-slate-100 p-4 dark:bg-slate-800">
                        <Truck className="h-8 w-8 text-slate-400 dark:text-slate-500" />
                      </div>
                      <h3 className="text-base font-semibold text-slate-900 dark:text-white">{t('invoice.noDeliveries')}</h3>
                      <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{t('invoice.noDeliveriesDescription')}</p>
                    </div>
                  )}
                </CardContent>
              </Card>
            </TabsContent>

            {/* Journal Tab */}
            <TabsContent value="journal" className="mt-4">
              <Card className="overflow-hidden border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-950">
                <CardHeader className="pb-3">
                  <div className="flex items-center gap-2">
                    <div className="rounded-lg bg-slate-50 p-1.5 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      <BookOpen className="h-4 w-4" />
                    </div>
                    <CardTitle className="text-base text-slate-900 dark:text-white">{t('invoice.journalEntries')}</CardTitle>
                  </div>
                </CardHeader>
                <CardContent className="p-4">
                  {linkedJournalEntries.length > 0 ? (
                    <div className="space-y-3">
                      {linkedJournalEntries.map((entry) => {
                        const isCogs = entry.description?.toLowerCase().includes('cogs');
                        const isTaxCorrection = entry.sourceType === 'invoice_tax_correction';
                        const entryLabel = isTaxCorrection
                          ? t('invoice.taxCorrection')
                          : isCogs ? t('invoice.cogsEntry') : t('invoice.revenueEntry');
                        return (
                        <div key={entry._id} className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-900/50">
                          <div className="flex items-center gap-3">
                            <div className={`rounded-lg p-2 ${isCogs ? 'bg-blue-50 text-blue-600 dark:bg-blue-950/40 dark:text-blue-300' : isTaxCorrection ? 'bg-amber-50 text-amber-600 dark:bg-amber-950/40 dark:text-amber-300' : 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-300'}`}>
                              {isCogs ? <BookOpen className="h-4 w-4" /> : <Receipt className="h-4 w-4" />}
                            </div>
                            <div>
                              <p className="text-sm font-medium text-slate-900 dark:text-white">{entryLabel}</p>
                              <p className="text-xs text-slate-500 dark:text-slate-400">{t('invoice.entryNumber')}: {entry.entryNumber || entry._id}</p>
                              {isTaxCorrection && entry.totalDebit != null && (
                                <p className="text-xs text-slate-500 dark:text-slate-400">{t('invoice.adjustment')}: {formatCurrency(entry.totalDebit)}</p>
                              )}
                            </div>
                          </div>
                          <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">{entry.status ? t(`accounting.journal.status.${entry.status}`, entry.status) : t('invoice.posted')}</span>
                        </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="flex flex-col items-center justify-center py-12">
                      <div className="mb-3 rounded-full bg-slate-100 p-4 dark:bg-slate-800">
                        <BookOpen className="h-8 w-8 text-slate-400 dark:text-slate-500" />
                      </div>
                      <h3 className="text-base font-semibold text-slate-900 dark:text-white">{t('invoice.noJournalEntries')}</h3>
                      <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{t('invoice.noJournalEntriesDescription')}</p>
                    </div>
                  )}
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>

          {/* Payment Dialog */}
          <Dialog open={showPaymentDialog} onOpenChange={setShowPaymentDialog}>
            <DialogContent className="dark:border-slate-800 dark:bg-slate-950">
              <DialogHeader>
                <div className="flex items-center gap-2">
                  <div className="rounded-lg bg-emerald-50 p-2 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-300">
                    <DollarSign className="h-4 w-4" />
                  </div>
                  <DialogTitle className="text-base text-slate-900 dark:text-white">{t('invoice.recordPaymentTitle')}</DialogTitle>
                </div>
              </DialogHeader>
              <div className="space-y-4 py-4">
                <div className="space-y-1.5">
                  <Label htmlFor="amount" className="text-sm text-slate-700 dark:text-slate-300">{t('invoice.amount')}</Label>
                  <Input id="amount" type="number" value={paymentAmount} onChange={(e) => setPaymentAmount(e.target.value)} placeholder={t('invoice.enterAmount')} className="bg-white dark:border-slate-800 dark:bg-slate-900 dark:text-white" />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="method" className="text-sm text-slate-700 dark:text-slate-300">{t('invoice.paymentMethod')}</Label>
                  <select id="method" value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)} className="h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm dark:border-slate-800 dark:bg-slate-900 dark:text-white">
                    <option value="cash">{t('invoice.cash')}</option>
                    <option value="card">{t('invoice.card')}</option>
                    <option value="bank_transfer">{t('invoice.bankTransfer')}</option>
                    <option value="cheque">{t('invoice.cheque')}</option>
                    <option value="mobile_money">{t('invoice.mobileMoney')}</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="reference" className="text-sm text-slate-700 dark:text-slate-300">{t('invoice.paymentReference')}</Label>
                  <Input id="reference" value={paymentReference} onChange={(e) => setPaymentReference(e.target.value)} placeholder={t('invoice.optionalReference')} className="bg-white dark:border-slate-800 dark:bg-slate-900 dark:text-white" />
                </div>
                {(paymentMethod === 'bank_transfer' || paymentMethod === 'cheque' || paymentMethod === 'mobile_money') && (
                  <div className="space-y-1.5">
                    <Label htmlFor="bankAccount" className="text-sm text-slate-700 dark:text-slate-300">{t('invoice.bankAccount')}</Label>
                    <Select value={bankAccountId} onValueChange={setBankAccountId}>
                      <SelectTrigger className="bg-white dark:border-slate-800 dark:bg-slate-900 dark:text-white">
                        <SelectValue placeholder={t('invoice.selectBankAccount')} />
                      </SelectTrigger>
                      <SelectContent className="dark:border-slate-800 dark:bg-slate-950">
                        {bankAccounts.map((acc) => (
                          <SelectItem key={acc._id} value={acc._id} className="dark:text-slate-200">{acc.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setShowPaymentDialog(false)} className="dark:border-slate-700 dark:text-slate-200">{t('invoice.cancelAction')}</Button>
                <Button permission="ar_receipts:create" onClick={handlePaymentSubmit} disabled={actionLoading || !paymentAmount} className="bg-emerald-600 hover:bg-emerald-700">
                  {actionLoading ? t('invoice.processing') : t('invoice.recordPayment')}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>
      </div>
    </Layout>
  );
}
