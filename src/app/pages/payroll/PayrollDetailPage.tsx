import { useState, useEffect } from 'react';
import { useParams, useNavigate, useLocation, Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { payrollApi, PayrollRecord, bankAccountsApi, BankAccount } from '@/lib/api';
import { Layout } from '../../layout/Layout';
import {
  ArrowLeft,
  Loader2,
  Edit,
  Trash2,
  Save,
  X,
  Calculator,
  FileText,
  AlertCircle,
  User,
  DollarSign,
  TrendingDown,
  Banknote,
  History,
} from 'lucide-react';
import { Button } from '@/app/components/ui/button';
import { Badge } from '@/app/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/app/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/app/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/app/components/ui/select';
import { Input } from '@/app/components/ui/input';
import { Label } from '@/app/components/ui/label';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { PayrollAuditHistoryDialog } from '@/app/components/payroll/PayrollAuditHistoryDialog';

const MONTHS = [
  { value: 1, label: 'January' }, { value: 2, label: 'February' },
  { value: 3, label: 'March' }, { value: 4, label: 'April' },
  { value: 5, label: 'May' }, { value: 6, label: 'June' },
  { value: 7, label: 'July' }, { value: 8, label: 'August' },
  { value: 9, label: 'September' }, { value: 10, label: 'October' },
  { value: 11, label: 'November' }, { value: 12, label: 'December' },
];

export default function PayrollDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user, hasPermission } = useAuth();
  const location = useLocation();
  const isEditRoute = location.pathname.endsWith('/edit');
  const [loading, setLoading] = useState(true);
  const [record, setRecord] = useState<PayrollRecord | null>(null);
  const [editing, setEditing] = useState(isEditRoute);
  const [submitting, setSubmitting] = useState(false);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [showPaymentDialog, setShowPaymentDialog] = useState(false);
  const [showAudit, setShowAudit] = useState(false);
  const [paymentBusy, setPaymentBusy] = useState(false);
  const [paymentAccounts, setPaymentAccounts] = useState<BankAccount[]>([]);
  const [paymentForm, setPaymentForm] = useState({ paymentMethod: 'bank_transfer', bankAccountId: '', reference: '', notes: '' });
  const pensionRateLabels = {
    employee: ((record?.contributions?.rates?.pensionEmployeeRate ?? (record && record.period.year < 2025 ? 0.03 : record && record.period.year < 2027 ? 0.06 : record && record.period.year < 2028 ? 0.07 : record && record.period.year < 2029 ? 0.08 : record && record.period.year < 2030 ? 0.09 : 0.1)) * 100).toFixed(0),
    employer: ((record?.contributions?.rates?.pensionEmployerRate ?? (record && record.period.year < 2025 ? 0.03 : record && record.period.year < 2027 ? 0.06 : record && record.period.year < 2028 ? 0.07 : record && record.period.year < 2029 ? 0.08 : record && record.period.year < 2030 ? 0.09 : 0.1)) * 100).toFixed(0),
  };

  // Edit form
  const [editForm, setEditForm] = useState({
    firstName: '',
    lastName: '',
    employeeId: '',
    email: '',
    phone: '',
    department: '',
    position: '',
    nationalId: '',
    bankName: '',
    bankAccount: '',
    basicSalary: 0,
    transportAllowance: 0,
    housingAllowance: 0,
    otherAllowances: 0,
    overtime: 0,
    bonuses: 0,
    commissions: 0,
    benefitsInKind: 0,
    healthInsurance: 0,
    loanDeductions: 0,
    otherDeductions: 0,
    occupationalHazardRate: 2.0,
    month: 1,
    year: new Date().getFullYear(),
    notes: '',
  });

  // Live calculations for edit form
  const [calculations, setCalculations] = useState({
    grossSalary: 0,
    paye: 0,
    rssbEmployeePension: 0,
    rssbEmployeeMaternity: 0,
    rssbEmployerPension: 0,
    rssbEmployerMaternity: 0,
    occupationalHazard: 0,
    occupationalHazardRate: 2.0,
    totalDeductions: 0,
    netPay: 0,
    totalEmployerCost: 0,
  });

  useEffect(() => {
    fetchRecord();
  }, [id]);

  useEffect(() => {
    bankAccountsApi.getAll({ isActive: true }).then((response) => setPaymentAccounts(response.data || [])).catch(() => setPaymentAccounts([]));
  }, []);

  useEffect(() => {
    if (!editing || !record) return;
    let active = true;
    const timer = window.setTimeout(async () => {
      try {
        const response = await payrollApi.calculate({
          salary: {
            basicSalary: editForm.basicSalary,
            transportAllowance: editForm.transportAllowance,
            housingAllowance: editForm.housingAllowance,
            otherAllowances: editForm.otherAllowances,
          },
          additionalIncome: {
            overtime: editForm.overtime,
            bonuses: editForm.bonuses,
            commissions: editForm.commissions,
            benefitsInKind: editForm.benefitsInKind,
          },
          deductions: {
            healthInsurance: editForm.healthInsurance,
            loanDeductions: editForm.loanDeductions,
            otherDeductions: editForm.otherDeductions,
          },
          employee: { isPrimaryEmployer: record.employee.isPrimaryEmployer ?? true, employmentType: record.employee.employmentType },
          period: { month: editForm.month, year: editForm.year },
        });
        if (!active || !response.success) return;
        const result = response.data;
        setCalculations({
          grossSalary: result.cashGrossSalary,
          paye: result.deductions.paye,
          rssbEmployeePension: result.deductions.rssbEmployeePension,
          rssbEmployeeMaternity: result.deductions.rssbEmployeeMaternity,
          rssbEmployerPension: result.contributions.rssbEmployerPension,
          rssbEmployerMaternity: result.contributions.rssbEmployerMaternity,
          occupationalHazard: result.contributions.occupationalHazard,
          occupationalHazardRate: result.contributions.occupationalHazardRate,
          totalDeductions: result.deductions.totalDeductions,
          netPay: result.netPay,
          totalEmployerCost: result.employerCost,
        });
      } catch (error) {
        console.error('[PayrollDetailPage] Payroll preview failed:', error);
      }
    }, 250);
    return () => { active = false; window.clearTimeout(timer); };
  }, [editing, record, editForm]);

  const fetchRecord = async () => {
    if (!id) return;
    setLoading(true);
    try {
      const response = await payrollApi.getById(id);
      if (response.success) {
        setRecord(response.data);
        populateEditForm(response.data);
      }
    } catch (error) {
      console.error('[PayrollDetailPage] Failed to fetch:', error);
      toast.error(t('payroll.messages.loadFailed'));
    } finally {
      setLoading(false);
    }
  };

  const populateEditForm = (r: PayrollRecord) => {
    setEditForm({
      firstName: r.employee.firstName,
      lastName: r.employee.lastName,
      employeeId: r.employee.employeeId,
      email: r.employee.email || '',
      phone: r.employee.phone || '',
      department: r.employee.department || '',
      position: r.employee.position || '',
      nationalId: r.employee.nationalId || '',
      bankName: r.employee.bankName || '',
      bankAccount: r.employee.bankAccount || '',
      basicSalary: r.salary.basicSalary,
      transportAllowance: r.salary.transportAllowance,
      housingAllowance: r.salary.housingAllowance,
      otherAllowances: r.salary.otherAllowances,
      overtime: r.additionalIncome?.overtime || 0,
      bonuses: r.additionalIncome?.bonuses || 0,
      commissions: r.additionalIncome?.commissions || 0,
      benefitsInKind: r.additionalIncome?.benefitsInKind || 0,
      healthInsurance: r.deductions?.healthInsurance || 0,
      loanDeductions: r.deductions?.loanDeductions || 0,
      otherDeductions: r.deductions?.otherDeductions || 0,
      occupationalHazardRate: r.contributions?.occupationalHazardRate || 2.0,
      month: r.period.month,
      year: r.period.year,
      notes: r.notes || '',
    });
  };

  const handleUpdate = async () => {
    if (!record) return;

    // If linked to Employee Master, only allow period/notes/overrides updates
    if (record.employee_id) {
      setSubmitting(true);
      try {
        const overrides: any = {};
        if (editForm.basicSalary > 0) overrides.basicSalary = editForm.basicSalary;
        if (editForm.transportAllowance > 0) overrides.transportAllowance = editForm.transportAllowance;
        if (editForm.housingAllowance > 0) overrides.housingAllowance = editForm.housingAllowance;
        if (editForm.otherAllowances > 0) overrides.otherAllowances = editForm.otherAllowances;
        if (editForm.overtime > 0) overrides.overtime = editForm.overtime;
        if (editForm.bonuses > 0) overrides.bonuses = editForm.bonuses;
        if (editForm.commissions > 0) overrides.commissions = editForm.commissions;
        if (editForm.benefitsInKind > 0) overrides.benefitsInKind = editForm.benefitsInKind;
        if (editForm.healthInsurance > 0) overrides.healthInsurance = editForm.healthInsurance;
        if (editForm.loanDeductions > 0) overrides.loanDeductions = editForm.loanDeductions;
        if (editForm.otherDeductions > 0) overrides.otherDeductions = editForm.otherDeductions;

        const response = await payrollApi.update(record._id, {
          period: { month: editForm.month, year: editForm.year },
          notes: editForm.notes || undefined,
          ...(Object.keys(overrides).length > 0 ? { salaryOverrides: overrides } : {}),
        });
        if (response.success) {
          toast.success(t('payroll.messages.updated') || 'Payroll record updated');
          setEditing(false);
          setRecord(response.data);
        }
      } catch (error: any) {
        console.error('[PayrollDetailPage] Update error:', error);
        toast.error(error?.message || t('payroll.messages.updateFailed') || 'Update failed');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!editForm.firstName || !editForm.lastName || !editForm.employeeId) {
      toast.error('Please fill in all required employee fields');
      return;
    }
    if (editForm.basicSalary <= 0) {
      toast.error('Basic salary must be greater than 0');
      return;
    }

    setSubmitting(true);
    try {
      const response = await payrollApi.update(record._id, {
        employee: {
          employeeId: editForm.employeeId,
          firstName: editForm.firstName,
          lastName: editForm.lastName,
          email: editForm.email || undefined,
          phone: editForm.phone || undefined,
          department: editForm.department || undefined,
          position: editForm.position || undefined,
          nationalId: editForm.nationalId || undefined,
          bankName: editForm.bankName || undefined,
          bankAccount: editForm.bankAccount || undefined,
        },
        salary: {
          basicSalary: editForm.basicSalary,
          transportAllowance: editForm.transportAllowance,
          housingAllowance: editForm.housingAllowance,
          otherAllowances: editForm.otherAllowances,
          overtime: editForm.overtime,
          bonuses: editForm.bonuses,
          commissions: editForm.commissions,
          benefitsInKind: editForm.benefitsInKind,
        },
        deductions: {
          healthInsurance: editForm.healthInsurance,
          loanDeductions: editForm.loanDeductions,
          otherDeductions: editForm.otherDeductions,
        },
        period: { month: editForm.month, year: editForm.year },
        notes: editForm.notes || undefined,
      });

      if (response.success) {
        toast.success(t('payroll.messages.updated') || 'Payroll record updated');
        setEditing(false);
        setRecord(response.data);
      }
    } catch (error: any) {
      console.error('[PayrollDetailPage] Update error:', error);
      toast.error(error?.message || t('payroll.messages.updateFailed') || 'Update failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!record) return;
    setSubmitting(true);
    try {
      const response = await payrollApi.delete(record._id);
      if (response.success) {
        toast.success(t('payroll.messages.deleted'));
        navigate('/payroll');
      }
    } catch (error: any) {
      toast.error(error?.message || t('payroll.messages.deleteFailed'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleFinalise = async () => {
    if (!record) return;
    setSubmitting(true);
    try {
      const response = await payrollApi.finalise(record._id);
      if (response.success) {
        toast.success(t('payroll.messages.finalised') || 'Payroll record finalised');
        fetchRecord();
      }
    } catch (error: any) {
      toast.error(error?.message || t('payroll.messages.finaliseFailed') || 'Finalise failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleProcessPayment = async () => {
    if (!record) return;
    setPaymentBusy(true);
    try {
      const response = await payrollApi.processPayment(record._id, {
        paymentMethod: paymentForm.paymentMethod,
        bankAccountId: paymentForm.paymentMethod === 'bank_transfer' ? paymentForm.bankAccountId : undefined,
        reference: paymentForm.reference,
        notes: paymentForm.notes,
      });
      toast.success(response.message || 'Payroll payment recorded');
      setShowPaymentDialog(false);
      fetchRecord();
    } catch (error: any) { toast.error(error?.message || 'Could not process payroll payment'); }
    finally { setPaymentBusy(false); }
  };

  const handleDownloadPayslip = async () => {
    if (!record) return;
    try {
      const response = await payrollApi.getPayslip(record._id);
      const slip = response.data;
      const escapeHtml = (value: unknown) => String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);
      const money = (value: number) => formatCurrency(Number(value) || 0);
      const earningRows = ([ ["Basic salary", slip.earnings.basicSalary], ["Transport allowance", slip.earnings.transportAllowance], ["Housing allowance", slip.earnings.housingAllowance], ["Other allowances", slip.earnings.otherAllowances], ["Overtime", slip.earnings.overtime], ["Bonus", slip.earnings.bonuses], ["Commission", slip.earnings.commissions], ["Benefits in kind", slip.earnings.benefitsInKind] ] as Array<[string, number | undefined]>).filter(([, value]) => Number(value) > 0);
      const deductionRows = ([ ["PAYE", slip.deductions.paye], ["RSSB pension", slip.deductions.rssbPension], ["RSSB maternity", slip.deductions.rssbMaternity], ["Health insurance", slip.deductions.healthInsurance], ["Loan deductions", slip.deductions.loanDeductions], ["Other deductions", slip.deductions.otherDeductions] ] as Array<[string, number | undefined]>).filter(([, value]) => Number(value) > 0);
      const renderRows = (rows: Array<[string, number | undefined]>) => rows.map(([label, value]) => `<div class="row"><span>${label}</span><span>${money(Number(value))}</span></div>`).join("");
      const html = `<!doctype html><html><head><meta charset="utf-8"><title>Payslip ${escapeHtml(slip.period.monthName)} ${escapeHtml(slip.period.year)}</title><style>body{font:14px Arial,sans-serif;max-width:760px;margin:40px auto;color:#172033}h1{margin-bottom:4px}.muted{color:#596579}.row{display:flex;justify-content:space-between;padding:9px 0;border-bottom:1px solid #d7deea}.total{font-weight:bold;font-size:18px;margin-top:14px}@media print{body{margin:0 auto}}</style></head><body><h1>${escapeHtml(t("payroll.payslip.title"))}</h1><p class="muted">${escapeHtml(slip.employee.firstName)} ${escapeHtml(slip.employee.lastName)} · ${escapeHtml(slip.employee.employeeId)}</p><p>${escapeHtml(slip.period.monthName)} ${escapeHtml(slip.period.year)} · Status: ${escapeHtml(slip.status)}</p><h2>${escapeHtml(t("payroll.recordDetail.earnings"))}</h2>${renderRows(earningRows)}<div class="row"><strong>${escapeHtml(t("payroll.recordDetail.grossRemuneration"))}</strong><strong>${money(slip.earnings.grossSalary)}</strong></div><h2>${escapeHtml(t("payroll.recordDetail.deductions"))}</h2>${renderRows(deductionRows)}<div class="row"><strong>${escapeHtml(t("payroll.recordDetail.totalDeductions"))}</strong><strong>${money(slip.deductions.totalDeductions)}</strong></div><p class="total">${escapeHtml(t("payroll.recordDetail.netPay"))}: ${money(slip.netPay)} RWF</p><p class="muted">${escapeHtml(t("payroll.recordDetail.employerContributions"))}: ${money((slip.employerContributions?.rssbEmployerPension || 0) + (slip.employerContributions?.rssbEmployerMaternity || 0) + (slip.employerContributions?.occupationalHazard || 0))} RWF</p><script>window.onload=()=>window.print()</script></body></html>`;
      const url = URL.createObjectURL(new Blob([html], { type: "text/html;charset=utf-8" }));
      const anchor = document.createElement("a"); anchor.href = url; anchor.download = `payslip-${record.employee.employeeId}-${slip.period.year}-${String(slip.period.month).padStart(2, "0")}.html`; anchor.click(); URL.revokeObjectURL(url);
    } catch (error: any) { toast.error(error?.message || t("payroll.payslip.downloadFailed")); }
  };

  const formatCurrency = (amount: number) =>
    new Intl.NumberFormat('en-US', { style: 'currency', currency: 'RWF', minimumFractionDigits: 0 }).format(amount || 0);

  const getStatusBadge = (r: PayrollRecord) => {
    const status = r.record_status || r.payment?.status || 'draft';
    const config: Record<string, { className: string }> = {
      draft: { className: 'bg-gray-100 text-gray-700 border-gray-300 dark:bg-slate-700 dark:text-slate-300 dark:border-slate-500' },
      pending: { className: 'bg-yellow-100 text-yellow-700 border-yellow-300 dark:bg-yellow-900/30 dark:text-yellow-400 dark:border-yellow-700' },
      finalised: { className: 'bg-blue-100 text-blue-700 border-blue-300 dark:bg-blue-900/30 dark:text-blue-400 dark:border-blue-700' },
      paid: { className: 'bg-green-100 text-green-700 border-green-300 dark:bg-green-900/30 dark:text-green-400 dark:border-green-700' },
    };
    const { className } = config[status] || config.draft;
    return <Badge variant="outline" className={className}>{status}</Badge>;
  };

  const canEdit = (r: PayrollRecord) => r.record_status === 'draft';
  const canDelete = (r: PayrollRecord) => r.record_status === 'draft';
  const canFinalise = (r: PayrollRecord) => r.record_status === 'draft';

  const currentYear = new Date().getFullYear();
  const yearOptions = Array.from({ length: 5 }, (_, i) => currentYear - 2 + i);

  if (loading) {
    return (
      <Layout>
        <div className="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-slate-950">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground dark:text-slate-400" />
        </div>
      </Layout>
    );
  }

  if (!record) {
    return (
      <Layout>
        <div className="min-h-screen bg-slate-50 px-4 py-6 dark:bg-slate-950">
          <div className="mx-auto flex max-w-3xl 2xl:max-w-[1400px] flex-col items-center rounded-xl border border-slate-200 bg-white py-12 shadow-sm dark:border-slate-800 dark:bg-slate-950">
            <AlertCircle className="h-12 w-12 mb-4 text-muted-foreground dark:text-slate-400" />
            <p className="text-muted-foreground dark:text-slate-400">{t("payroll.recordDetail.notFound")}</p>
            <Button variant="outline" className="mt-4 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-700" onClick={() => navigate('/payroll')}>
              <ArrowLeft className="mr-2 h-4 w-4" /> Back to Payroll
            </Button>
          </div>
        </div>
      </Layout>
    );
  }

  const employeeName = `${record.employee.firstName} ${record.employee.lastName}`;
  const isPreparer = String(record.createdBy?._id || '') === String(user?._id || '');
  const rssbEmployerTotal =
    (record.contributions?.rssbEmployerPension || 0) +
    (record.contributions?.rssbEmployerMaternity || 0) +
    (record.contributions?.occupationalHazard || 0);
  const employerCost = record.salary.grossSalary + rssbEmployerTotal;
  const netPayRate =
    record.salary.grossSalary > 0
      ? Math.round((record.netPay / record.salary.grossSalary) * 100)
      : 0;
  const deductionRate =
    record.salary.grossSalary > 0
      ? Math.round(
          (record.deductions.totalDeductions / record.salary.grossSalary) * 100,
        )
      : 0;

  return (
    <Layout>
      <div className="min-h-screen bg-slate-50 px-4 py-5 dark:bg-slate-950 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-[1400px] 2xl:max-w-[2200px] space-y-6">
        {/* Header */}
        <div className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900/70 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 items-center gap-4">
            <Button variant="outline" size="icon" onClick={() => navigate('/payroll')} className="h-10 w-10 dark:border-slate-700 dark:text-slate-200">
              <ArrowLeft className="h-4 w-4" />
            </Button>
            <div className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-lg bg-blue-50 text-lg font-bold text-blue-700 ring-1 ring-blue-100 dark:bg-blue-950/40 dark:text-blue-300 dark:ring-blue-900/60">
              {record.employee.firstName?.charAt(0) || ''}
              {record.employee.lastName?.charAt(0) || ''}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-3">
                <h1 className="truncate text-2xl font-bold tracking-tight text-slate-950 dark:text-white sm:text-3xl">
                  {employeeName}
                </h1>
                {getStatusBadge(record)}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
                <span>{record.employee.employeeId}</span>
                <span>-</span>
                <span>{record.period.monthName} {record.period.year}</span>
                {record.employee_id ? (
                  <Link to={`/employees/${record.employee_id}`}>
                    <Badge variant="outline" className="cursor-pointer gap-1 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800">
                      <User className="h-3 w-3" />
                      Employee Master
                    </Badge>
                  </Link>
                ) : (
                  <Badge variant="secondary" className="text-xs dark:bg-slate-700 dark:text-slate-400">
                    Legacy record — no employee master link
                  </Badge>
                )}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setShowAudit(true)} className="h-10 gap-2 dark:border-slate-700 dark:text-slate-200"><History className="h-4 w-4" />{t("payroll.recordDetail.audit")}</Button>
            <Button variant="outline" onClick={handleDownloadPayslip} className="h-10 gap-2 dark:border-slate-700 dark:text-slate-200"><FileText className="h-4 w-4" />{t("payroll.recordDetail.downloadPayslip")}</Button>
            {!editing && canEdit(record) && hasPermission('payroll:update') && (
              <Button variant="outline" onClick={() => setEditing(true)} className="h-10 gap-2 dark:border-slate-700 dark:text-slate-200" permission="payroll:update">
                <Edit className="h-4 w-4" />
                {t('common.edit')}
              </Button>
            )}
            {canFinalise(record) && hasPermission('payroll:approve') && !isPreparer && (
              <Button variant="outline" onClick={handleFinalise} disabled={submitting} className="h-10 gap-2 dark:border-slate-700 dark:text-slate-200" permission="payroll:post">
                {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />}
                {t('payroll.finaliseSelected') || 'Finalise'}
              </Button>
            )}
            {canDelete(record) && hasPermission('payroll:delete') && (
              <Button variant="destructive" onClick={() => setShowDeleteDialog(true)} className="h-10 gap-2" permission="payroll:delete">
                <Trash2 className="h-4 w-4" />
                {t('common.delete')}
              </Button>
            )}
            {canFinalise(record) && hasPermission('payroll:approve') && isPreparer && <p className="basis-full text-sm text-amber-700 dark:text-amber-300">{t("payroll.recordDetail.preparerWarning")}</p>}
            {record.record_status === 'finalised' && !record.payroll_run_id && record.payment?.status !== 'paid' && hasPermission('payroll:pay') && !isPreparer && (
              <Button onClick={() => setShowPaymentDialog(true)} className="h-10 gap-2 bg-emerald-600 hover:bg-emerald-700"><Banknote className="h-4 w-4" />{t("payroll.recordDetail.processPayment")}</Button>
            )}
            {record.record_status === 'finalised' && !record.payroll_run_id && record.payment?.status !== 'paid' && hasPermission('payroll:pay') && isPreparer && <p className="basis-full text-sm text-amber-700 dark:text-amber-300">{t("payroll.recordDetail.paymentApproverWarning")}</p>}
          </div>
        </div>

        {record.payment?.status === 'paid' && <Card className="border-emerald-200 bg-emerald-50/60 dark:border-emerald-900/60 dark:bg-emerald-950/20"><CardContent className="flex flex-wrap items-center justify-between gap-2 p-4"><div><p className="font-semibold text-emerald-800 dark:text-emerald-300">{t("payroll.recordDetail.paymentRecorded")}</p><p className="text-sm text-slate-600 dark:text-slate-400">{record.payment.paymentMethod || t('payroll.recordDetail.processPayment')} · {record.payment.paymentDate ? new Date(record.payment.paymentDate).toLocaleDateString() : t("payroll.recordDetail.dateUnavailable")} · Ref: {record.payment.reference || '—'}</p></div><Badge>{t("payroll.recordDetail.paid")}</Badge></CardContent></Card>}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Card className="overflow-hidden border-slate-200/80 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-950">
            <CardContent className="p-5">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{t("payroll.recordDetail.grossSalary")}</p>
              <p className="mt-3 truncate text-2xl font-bold text-slate-950 dark:text-white">{formatCurrency(record.salary.grossSalary)}</p>
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">{t("payroll.recordDetail.baseValue")}</p>
            </CardContent>
          </Card>
          <Card className="overflow-hidden border-slate-200/80 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-950">
            <CardContent className="p-5">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{t("payroll.recordDetail.netPay")}</p>
              <p className="mt-3 truncate text-2xl font-bold text-emerald-600 dark:text-emerald-400">{formatCurrency(record.netPay)}</p>
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">{netPayRate}% take-home rate</p>
            </CardContent>
          </Card>
          <Card className="overflow-hidden border-slate-200/80 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-950">
            <CardContent className="p-5">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{t("payroll.recordDetail.deductions")}</p>
              <p className="mt-3 truncate text-2xl font-bold text-red-600 dark:text-red-400">{formatCurrency(record.deductions.totalDeductions)}</p>
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">{deductionRate}% of gross salary</p>
            </CardContent>
          </Card>
          <Card className="overflow-hidden border-slate-200/80 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-950">
            <CardContent className="p-5">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{t("payroll.recordDetail.employerCost")}</p>
              <p className="mt-3 truncate text-2xl font-bold text-blue-600 dark:text-blue-400">{formatCurrency(employerCost)}</p>
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">{t("payroll.recordDetail.grossEmployerCharges")}</p>
            </CardContent>
          </Card>
        </div>

        {editing ? (
          /* Edit Mode */
          <div className="space-y-6">
            {record.employee_id && (
              <div className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-950/20 dark:text-amber-300">
                <div className="flex items-center gap-2">
                  <AlertCircle className="h-4 w-4" />
                  <span className="font-medium">{t("payroll.recordDetail.employeeMasterActive")}</span>
                </div>
                <p className="mt-1 text-xs text-amber-700 dark:text-amber-400">
                  This payroll is linked to an Employee Master record. Employee and salary details are auto-populated and should be updated via the Employee Master page. You can still edit period and notes.
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-2 text-xs dark:border-slate-600"
                  onClick={() => navigate(`/employees/${record.employee_id}`)}
                 permission="payroll:create">
                  <User className="mr-1 h-3 w-3" />
                  Open Employee Master
                </Button>
              </div>
            )}
            {/* Employee Information */}
            <Card>
              <CardHeader>
                <CardTitle className="text-sm font-medium flex items-center gap-2">
                  <User className="h-4 w-4" /> {t('payroll.form.employeeInformation')}
                  {record.employee_id && <Badge variant="outline" className="ml-2 text-xs dark:border-slate-600">{t("payroll.recordDetail.readOnly")}</Badge>}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                  <div className="space-y-1">
                    <Label>{t('payroll.form.firstName')} *</Label>
                    <Input value={editForm.firstName} onChange={(e) => setEditForm({ ...editForm, firstName: e.target.value })} />
                  </div>
                  <div className="space-y-1">
                    <Label>{t('payroll.form.lastName')} *</Label>
                    <Input value={editForm.lastName} onChange={(e) => setEditForm({ ...editForm, lastName: e.target.value })} />
                  </div>
                  <div className="space-y-1">
                    <Label>{t('payroll.form.employeeId')} *</Label>
                    <Input value={editForm.employeeId} onChange={(e) => setEditForm({ ...editForm, employeeId: e.target.value })} />
                  </div>
                  <div className="space-y-1">
                    <Label>{t('payroll.form.email')}</Label>
                    <Input type="email" value={editForm.email} onChange={(e) => setEditForm({ ...editForm, email: e.target.value })} />
                  </div>
                  <div className="space-y-1">
                    <Label>{t('payroll.form.phone')}</Label>
                    <Input value={editForm.phone} onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })} />
                  </div>
                  <div className="space-y-1">
                    <Label>{t('payroll.form.department')}</Label>
                    <Input value={editForm.department} onChange={(e) => setEditForm({ ...editForm, department: e.target.value })} />
                  </div>
                  <div className="space-y-1">
                    <Label>{t('payroll.form.position')}</Label>
                    <Input value={editForm.position} onChange={(e) => setEditForm({ ...editForm, position: e.target.value })} />
                  </div>
                  <div className="space-y-1">
                    <Label>{t('payroll.form.nationalId')}</Label>
                    <Input value={editForm.nationalId} onChange={(e) => setEditForm({ ...editForm, nationalId: e.target.value })} />
                  </div>
                  <div className="space-y-1">
                    <Label>{t('payroll.form.bankName')}</Label>
                    <Input value={editForm.bankName} onChange={(e) => setEditForm({ ...editForm, bankName: e.target.value })} />
                  </div>
                  <div className="space-y-1">
                    <Label>{t('payroll.form.bankAccount')}</Label>
                    <Input value={editForm.bankAccount} onChange={(e) => setEditForm({ ...editForm, bankAccount: e.target.value })} />
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Period */}
            <Card>
              <CardHeader>
                <CardTitle className="text-sm font-medium flex items-center gap-2">
                  <FileText className="h-4 w-4" /> {t('payroll.form.periodInformation')}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <Label>{t('payroll.form.payMonth')} *</Label>
                    <Select value={String(editForm.month)} onValueChange={(v) => setEditForm({ ...editForm, month: parseInt(v) })}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {MONTHS.map((m) => (
                          <SelectItem key={m.value} value={String(m.value)}>{m.label}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label>{t('payroll.form.payYear')} *</Label>
                    <Select value={String(editForm.year)} onValueChange={(v) => setEditForm({ ...editForm, year: parseInt(v) })}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {yearOptions.map((y) => (
                          <SelectItem key={y} value={String(y)}>{y}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Salary */}
            <Card>
              <CardHeader>
                <CardTitle className="text-sm font-medium flex items-center gap-2">
                  <DollarSign className="h-4 w-4" /> {t('payroll.form.salaryInformation')}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                  <div className="space-y-1">
                    <Label>{t('payroll.form.basicSalary')} *</Label>
                    <Input type="number" min="0" value={editForm.basicSalary || ''} onChange={(e) => setEditForm({ ...editForm, basicSalary: parseFloat(e.target.value) || 0 })} />
                  </div>
                  <div className="space-y-1">
                    <Label>{t('payroll.form.transportAllowance')}</Label>
                    <Input type="number" min="0" value={editForm.transportAllowance || ''} onChange={(e) => setEditForm({ ...editForm, transportAllowance: parseFloat(e.target.value) || 0 })} />
                  </div>
                  <div className="space-y-1">
                    <Label>{t('payroll.form.housingAllowance')}</Label>
                    <Input type="number" min="0" value={editForm.housingAllowance || ''} onChange={(e) => setEditForm({ ...editForm, housingAllowance: parseFloat(e.target.value) || 0 })} />
                  </div>
                  <div className="space-y-1">
                    <Label>{t('payroll.form.otherAllowances')}</Label>
                    <Input type="number" min="0" value={editForm.otherAllowances || ''} onChange={(e) => setEditForm({ ...editForm, otherAllowances: parseFloat(e.target.value) || 0 })} />
                  </div>
                  <div className="space-y-1">
                    <Label>{t("payroll.recordDetail.overtime")}</Label>
                    <Input type="number" min="0" value={editForm.overtime || ''} onChange={(e) => setEditForm({ ...editForm, overtime: parseFloat(e.target.value) || 0 })} />
                  </div>
                  <div className="space-y-1">
                    <Label>{t("payroll.recordDetail.bonuses")}</Label>
                    <Input type="number" min="0" value={editForm.bonuses || ''} onChange={(e) => setEditForm({ ...editForm, bonuses: parseFloat(e.target.value) || 0 })} />
                  </div>
                  <div className="space-y-1">
                    <Label>{t("payroll.recordDetail.commissions")}</Label>
                    <Input type="number" min="0" value={editForm.commissions || ''} onChange={(e) => setEditForm({ ...editForm, commissions: parseFloat(e.target.value) || 0 })} />
                  </div>
                  <div className="space-y-1">
                    <Label>{t("payroll.recordDetail.benefitsTaxable")}</Label>
                    <Input type="number" min="0" value={editForm.benefitsInKind || ''} onChange={(e) => setEditForm({ ...editForm, benefitsInKind: parseFloat(e.target.value) || 0 })} />
                  </div>
                  <div className="space-y-1">
                    <Label>{t("payroll.recordDetail.healthInsurance")}</Label>
                    <Input type="number" min="0" value={editForm.healthInsurance || ''} onChange={(e) => setEditForm({ ...editForm, healthInsurance: parseFloat(e.target.value) || 0 })} />
                  </div>
                  <div className="space-y-1">
                    <Label>{t("payroll.recordDetail.loanRepayments")}</Label>
                    <Input type="number" min="0" value={editForm.loanDeductions || ''} onChange={(e) => setEditForm({ ...editForm, loanDeductions: parseFloat(e.target.value) || 0 })} />
                  </div>
                  <div className="space-y-1">
                    <Label>{t("payroll.recordDetail.otherDeductions")}</Label>
                    <Input type="number" min="0" value={editForm.otherDeductions || ''} onChange={(e) => setEditForm({ ...editForm, otherDeductions: parseFloat(e.target.value) || 0 })} />
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Calculated Fields */}
            <Card>
              <CardHeader>
                <CardTitle className="text-sm font-medium flex items-center gap-2">
                  <Calculator className="h-4 w-4" /> {t('payroll.form.calculatedFields')}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                  <div className="space-y-0.5">
                    <p className="text-xs text-muted-foreground">{t('payroll.form.grossSalaryCalc')}</p>
                    <p className="text-lg font-bold">{formatCurrency(calculations.grossSalary)}</p>
                  </div>
                  <div className="space-y-0.5">
                    <p className="text-xs text-muted-foreground">{t('payroll.form.payeCalc')}</p>
                    <p className="text-lg font-bold text-red-600">{formatCurrency(calculations.paye)}</p>
                  </div>
                  <div className="space-y-0.5">
                    <p className="text-xs text-muted-foreground">{t('payroll.form.rssbEmployeeCalc')}</p>
                    <p className="text-lg font-bold text-orange-600">{formatCurrency(calculations.rssbEmployeePension)}</p>
                  </div>
                  <div className="space-y-0.5">
                    <p className="text-xs text-muted-foreground">{t('payroll.form.netPayCalc')}</p>
                    <p className="text-lg font-bold text-green-600">{formatCurrency(calculations.netPay)}</p>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Notes */}
            <Card>
              <CardContent className="pt-6">
                <div className="space-y-1">
                  <Label>{t('payroll.form.notes')}</Label>
                  <Input value={editForm.notes} onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })} placeholder={t("payroll.recordDetail.optionalNotes")} />
                </div>
              </CardContent>
            </Card>

            {/* Edit Actions */}
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => { setEditing(false); populateEditForm(record); }} >
                <X className="mr-2 h-4 w-4" />
                {t('common.cancel')}
              </Button>
              <Button onClick={handleUpdate} disabled={submitting} permission="payroll:update">
                {submitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                {t('common.save') || 'Save'}
              </Button>
            </div>
          </div>
        ) : (
          /* View Mode */
          <div className="space-y-6">
            {/* Summary Cards */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
              <Card className="border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-950">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-medium flex items-center gap-2 dark:text-slate-200">
                    <User className="h-4 w-4 text-muted-foreground dark:text-slate-400" /> Employee
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="text-lg font-bold dark:text-white">{record.employee.firstName} {record.employee.lastName}</div>
                  <p className="text-xs text-muted-foreground dark:text-slate-400">{record.employee.employeeId}</p>
                </CardContent>
              </Card>
              <Card className="border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-950">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-medium flex items-center gap-2 dark:text-slate-200">
                    <DollarSign className="h-4 w-4 text-muted-foreground dark:text-slate-400" /> {t("payroll.recordDetail.grossSalary")}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold dark:text-white">{formatCurrency(record.salary.grossSalary)}</div>
                </CardContent>
              </Card>
              <Card className="border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-950">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-medium text-red-600 dark:text-red-400">{t("payroll.recordDetail.totalDeductions")}</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold text-red-600 dark:text-red-400">{formatCurrency(record.deductions.totalDeductions)}</div>
                </CardContent>
              </Card>
              <Card className="border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-950">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-medium text-green-600 dark:text-green-400">{t("payroll.recordDetail.netPay")}</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold text-green-600 dark:text-green-400">{formatCurrency(record.netPay)}</div>
                </CardContent>
              </Card>
              <Card className="dark:bg-slate-800">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-medium dark:text-slate-200">{t("payroll.recordDetail.period")}</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="text-lg font-bold dark:text-white">{record.period.monthName} {record.period.year}</div>
                </CardContent>
              </Card>
            </div>

            {/* Employee Details */}
            <Card className="border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-950">
              <CardHeader>
                <CardTitle className="text-sm font-medium flex items-center gap-2 dark:text-white">
                  <User className="h-4 w-4" /> Employee Details
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                  <div>
                    <p className="text-xs text-muted-foreground dark:text-slate-400">{t("payroll.recordDetail.fullName")}</p>
                    <p className="font-medium dark:text-white">{record.employee.firstName} {record.employee.lastName}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground dark:text-slate-400">{t("payroll.recordDetail.employeeId")}</p>
                    <p className="font-medium dark:text-white">{record.employee.employeeId}</p>
                  </div>
                  {record.employee.email && (
                    <div>
                      <p className="text-xs text-muted-foreground dark:text-slate-400">{t("payroll.recordDetail.email")}</p>
                      <p className="font-medium dark:text-white">{record.employee.email}</p>
                    </div>
                  )}
                  {record.employee.phone && (
                    <div>
                      <p className="text-xs text-muted-foreground dark:text-slate-400">{t("payroll.recordDetail.phone")}</p>
                      <p className="font-medium dark:text-white">{record.employee.phone}</p>
                    </div>
                  )}
                  {record.employee.department && (
                    <div>
                      <p className="text-xs text-muted-foreground dark:text-slate-400">{t("payroll.recordDetail.department")}</p>
                      <p className="font-medium dark:text-white">{record.employee.department}</p>
                    </div>
                  )}
                  {record.employee.position && (
                    <div>
                      <p className="text-xs text-muted-foreground dark:text-slate-400">{t("payroll.recordDetail.position")}</p>
                      <p className="font-medium dark:text-white">{record.employee.position}</p>
                    </div>
                  )}
                  {record.employee.nationalId && (
                    <div>
                      <p className="text-xs text-muted-foreground dark:text-slate-400">{t("payroll.recordDetail.nationalId")}</p>
                      <p className="font-medium dark:text-white">{record.employee.nationalId}</p>
                    </div>
                  )}
                  {record.employee.bankName && (
                    <div>
                      <p className="text-xs text-muted-foreground dark:text-slate-400">{t("payroll.recordDetail.bank")}</p>
                      <p className="font-medium dark:text-white">{record.employee.bankName} - {record.employee.bankAccount}</p>
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>

            {/* Salary Breakdown */}
            <Card className="border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-950">
              <CardHeader>
                <CardTitle className="text-sm font-medium flex items-center gap-2 dark:text-white">
                  <DollarSign className="h-4 w-4" /> Salary Breakdown
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                  <div>
                    <p className="text-xs text-muted-foreground dark:text-slate-400">{t("payroll.recordDetail.basicSalary")}</p>
                    <p className="font-medium dark:text-white">{formatCurrency(record.salary.basicSalary)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground dark:text-slate-400">{t("payroll.recordDetail.transport")}</p>
                    <p className="font-medium dark:text-white">{formatCurrency(record.salary.transportAllowance)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground dark:text-slate-400">{t("payroll.recordDetail.housing")}</p>
                    <p className="font-medium dark:text-white">{formatCurrency(record.salary.housingAllowance)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground dark:text-slate-400">{t("payroll.form.otherAllowances")}</p>
                    <p className="font-medium dark:text-white">{formatCurrency(record.salary.otherAllowances)}</p>
                  </div>
                  {record.additionalIncome && record.additionalIncome.overtime > 0 && (
                    <div>
                      <p className="text-xs text-muted-foreground dark:text-slate-400">{t("payroll.recordDetail.overtime")}</p>
                      <p className="font-medium dark:text-white">{formatCurrency(record.additionalIncome.overtime)}</p>
                    </div>
                  )}
                  {record.additionalIncome && record.additionalIncome.bonuses > 0 && (
                    <div>
                      <p className="text-xs text-muted-foreground dark:text-slate-400">{t("payroll.recordDetail.bonuses")}</p>
                      <p className="font-medium dark:text-white">{formatCurrency(record.additionalIncome.bonuses)}</p>
                    </div>
                  )}
                  {record.additionalIncome && record.additionalIncome.commissions > 0 && (
                    <div>
                      <p className="text-xs text-muted-foreground dark:text-slate-400">{t("payroll.recordDetail.commissions")}</p>
                      <p className="font-medium dark:text-white">{formatCurrency(record.additionalIncome.commissions)}</p>
                    </div>
                  )}
                  {record.additionalIncome && record.additionalIncome.benefitsInKind > 0 && (
                    <div>
                      <p className="text-xs text-muted-foreground dark:text-slate-400">{t("payroll.recordDetail.benefitsTaxable")}</p>
                      <p className="font-medium dark:text-white">{formatCurrency(record.additionalIncome.benefitsInKind)}</p>
                    </div>
                  )}
                  <div className="col-span-2">
                    <p className="text-xs text-muted-foreground dark:text-slate-400">{t("payroll.recordDetail.grossSalary")}</p>
                    <p className="font-bold text-lg dark:text-white">{formatCurrency(record.salary.grossSalary)}</p>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Deductions & Contributions */}
            <Card className="border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-950">
              <CardHeader>
                <CardTitle className="text-sm font-medium flex items-center gap-2 dark:text-white">
                  <TrendingDown className="h-4 w-4" /> Deductions & Contributions
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                  <div>
                    <p className="text-xs text-muted-foreground dark:text-slate-400">{t("payroll.recordDetail.paye")}</p>
                    <p className="font-medium text-red-600 dark:text-red-400">{formatCurrency(record.deductions.paye)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground dark:text-slate-400">RSSB Employee Pension ({pensionRateLabels.employee}%)</p>
                    <p className="font-medium text-orange-600 dark:text-orange-400">{formatCurrency(record.deductions.rssbEmployeePension)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground dark:text-slate-400">RSSB Employee Maternity ({((record.contributions?.rates?.maternityEmployeeRate ?? 0.003) * 100).toFixed(1)}%)</p>
                    <p className="font-medium text-orange-600 dark:text-orange-400">{formatCurrency(record.deductions.rssbEmployeeMaternity)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground dark:text-slate-400">{t("payroll.recordDetail.totalDeductions")}</p>
                    <p className="font-bold text-red-700 dark:text-red-400">{formatCurrency(record.deductions.totalDeductions)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground dark:text-slate-400">RSSB Employer Pension ({pensionRateLabels.employer}%)</p>
                    <p className="font-medium text-blue-600 dark:text-blue-400">{formatCurrency(record.contributions?.rssbEmployerPension || 0)}</p>
                    <Badge variant="outline" className="mt-1 text-[10px] border-blue-200 text-blue-700 dark:border-blue-800 dark:text-blue-400">6150 RSSB Employer Cost</Badge>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground dark:text-slate-400">RSSB Employer Maternity ({((record.contributions?.rates?.maternityEmployerRate ?? 0.003) * 100).toFixed(1)}%)</p>
                    <p className="font-medium text-blue-600 dark:text-blue-400">{formatCurrency(record.contributions?.rssbEmployerMaternity || 0)}</p>
                    <Badge variant="outline" className="mt-1 text-[10px] border-blue-200 text-blue-700 dark:border-blue-800 dark:text-blue-400">6150 RSSB Employer Cost</Badge>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground dark:text-slate-400">Occupational Hazard ({record.contributions?.occupationalHazardRate || 2}%)</p>
                    <p className="font-medium text-blue-600 dark:text-blue-400">{formatCurrency(record.contributions?.occupationalHazard || 0)}</p>
                    <Badge variant="outline" className="mt-1 text-[10px] border-blue-200 text-blue-700 dark:border-blue-800 dark:text-blue-400">2310 Employer Contribution Payable</Badge>
                  </div>
                  {record.deductions.healthInsurance > 0 && (
                    <div>
                      <p className="text-xs text-muted-foreground dark:text-slate-400">{t("payroll.recordDetail.healthInsurance")}</p>
                      <p className="font-medium text-red-600 dark:text-red-400">{formatCurrency(record.deductions.healthInsurance)}</p>
                    </div>
                  )}
                  {record.deductions.loanDeductions > 0 && (
                    <div>
                      <p className="text-xs text-muted-foreground dark:text-slate-400">{t("payroll.recordDetail.loanRepayments")}</p>
                      <p className="font-medium text-red-600 dark:text-red-400">{formatCurrency(record.deductions.loanDeductions)}</p>
                    </div>
                  )}
                  {record.deductions.otherDeductions > 0 && (
                    <div>
                      <p className="text-xs text-muted-foreground dark:text-slate-400">{t("payroll.recordDetail.otherDeductions")}</p>
                      <p className="font-medium text-red-600 dark:text-red-400">{formatCurrency(record.deductions.otherDeductions)}</p>
                    </div>
                  )}
                  <div>
                    <p className="text-xs text-muted-foreground font-bold dark:text-slate-400">{t("payroll.recordDetail.netPay")}</p>
                    <p className="font-bold text-lg text-green-600 dark:text-green-400">{formatCurrency(record.netPay)}</p>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Notes */}
            {record.notes && (
              <Card className="border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-950">
                <CardHeader>
                  <CardTitle className="text-sm font-medium dark:text-white">{t("payroll.recordDetail.notes")}</CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-sm text-muted-foreground dark:text-slate-400">{record.notes}</p>
                </CardContent>
              </Card>
            )}
          </div>
        )}

        {/* Delete Confirmation */}
        <Dialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
          <DialogContent className="dark:bg-slate-800">
            <DialogHeader>
              <DialogTitle className="dark:text-white">{t('common.delete')}</DialogTitle>
              <DialogDescription className="dark:text-slate-400">
                Are you sure you want to delete the payroll record for{' '}
                <strong>{record.employee.firstName} {record.employee.lastName}</strong>?
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" onClick={() => setShowDeleteDialog(false)} className="dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-700">{t('common.cancel')}</Button>
              <Button variant="destructive" onClick={handleDelete} disabled={submitting} permission="payroll:delete">
                {submitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {t('common.delete')}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        <Dialog open={showPaymentDialog} onOpenChange={setShowPaymentDialog}>
          <DialogContent className="bg-white dark:bg-slate-900 dark:border-slate-800">
            <DialogHeader><DialogTitle className="dark:text-white">{t("payroll.recordDetail.processTitle")}</DialogTitle><DialogDescription className="dark:text-slate-400">{t("payroll.recordDetail.payEmployee", { name: employeeName, amount: formatCurrency(record.netPay) })}</DialogDescription></DialogHeader>
            <div className="space-y-3 py-3">
              <div className="space-y-1"><Label>{t("payroll.recordDetail.paymentMethod")}</Label><Select value={paymentForm.paymentMethod} onValueChange={(value) => setPaymentForm({ ...paymentForm, paymentMethod: value, bankAccountId: '' })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="bank_transfer">{t("payroll.recordDetail.bankTransfer")}</SelectItem><SelectItem value="cash">{t("payroll.recordDetail.cash")}</SelectItem><SelectItem value="cheque">{t("payroll.recordDetail.cheque")}</SelectItem><SelectItem value="mobile_money">{t("payroll.recordDetail.mobileMoney")}</SelectItem></SelectContent></Select></div>
              {paymentForm.paymentMethod !== 'cash' && <div className="space-y-1"><Label>{t("payroll.recordDetail.bankMobileAccount")}</Label><Select value={paymentForm.bankAccountId} onValueChange={(value) => setPaymentForm({ ...paymentForm, bankAccountId: value })}><SelectTrigger><SelectValue placeholder={t("payroll.recordDetail.selectAccount")} /></SelectTrigger><SelectContent>{paymentAccounts.map((account) => <SelectItem key={account._id} value={account._id}>{account.name}{account.accountNumber ? ` · ${account.accountNumber}` : ''}</SelectItem>)}</SelectContent></Select></div>}
              <div className="space-y-1"><Label>{t("payroll.recordDetail.paymentReference")}</Label><Input value={paymentForm.reference} onChange={(event) => setPaymentForm({ ...paymentForm, reference: event.target.value })} placeholder={t("payroll.recordDetail.bankTransactionReference")} /></div>
              <div className="space-y-1"><Label>{t("payroll.recordDetail.optionalNotes")}</Label><Input value={paymentForm.notes} onChange={(event) => setPaymentForm({ ...paymentForm, notes: event.target.value })} /></div>
            </div>
            <DialogFooter><Button variant="outline" onClick={() => setShowPaymentDialog(false)}>{t("payroll.recordDetail.cancel")}</Button><Button onClick={handleProcessPayment} disabled={paymentBusy || (paymentForm.paymentMethod !== 'cash' && !paymentForm.bankAccountId)} permission="payroll:approve">{paymentBusy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Confirm payment</Button></DialogFooter>
          </DialogContent>
        </Dialog>
        <PayrollAuditHistoryDialog open={showAudit} onOpenChange={setShowAudit} entityType="payroll" entityId={record._id} title={t("payroll.recordDetail.auditTitle")} />
        </div>
      </div>
    </Layout>
  );
}
