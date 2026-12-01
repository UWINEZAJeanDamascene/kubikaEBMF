import { useTranslation } from 'react-i18next';
import { useState, useEffect, useCallback } from 'react';
import { prepaidExpenseApi } from '@/lib/api';
import type { PrepaidExpense } from '@/lib/api';
import { Card, CardContent } from '@/app/components/ui/card';
import { Button } from '@/app/components/ui/button';
import { Badge } from '@/app/components/ui/badge';
import { Input } from '@/app/components/ui/input';
import { Label } from '@/app/components/ui/label';
import { Textarea } from '@/app/components/ui/textarea';
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow
} from '@/app/components/ui/table';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle
} from '@/app/components/ui/dialog';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue
} from '@/app/components/ui/select';
import {
  Plus, Loader2, Calendar, Wallet, CheckCircle2,
  Clock, AlertCircle, Search, RefreshCcw, Receipt, Trash2, FileCheck,
  ChevronDown, ChevronUp
} from 'lucide-react';
import { toast } from 'sonner';

interface AmortizationEntry {
  _id: string;
  amount: number;
  date: string;
  description: string;
  status: 'pending' | 'posted' | 'reversed';
  journalEntryId?: { _id: string; entryNumber: string; date: string; status: string } | null;
}

const EXPENSE_ACCOUNTS = [
  { code: '5400', name: 'Salaries & Wages' },
  { code: '5500', name: 'Rent' },
  { code: '5600', name: 'Utilities' },
  { code: '5650', name: 'Travel & Local Transport' },
  { code: '5700', name: 'Transport' },
  { code: '5710', name: 'Repairs & Maintenance' },
  { code: '5800', name: 'Depreciation' },
  { code: '5850', name: 'Marketing' },
  { code: '5910', name: 'Miscellaneous Expenses' },
  { code: '5930', name: 'Staff Welfare & Entertainment' },
  { code: '6000', name: 'Interest Expense' },
  { code: '6100', name: 'Other Expenses' },
  { code: '6200', name: 'Bank Charges' },
  { code: '5610', name: 'Office Supplies' },
  { code: '5550', name: 'Communication' },
];

export default function PrepaidExpensesTab() {
  const { t } = useTranslation();
  const [prepaids, setPrepaids] = useState<PrepaidExpense[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  // Create dialog
  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    vendor: '',
    description: '',
    totalAmount: '',
    expenseAccountCode: '5500',
    paymentMethod: 'cash',
    startDate: new Date().toISOString().split('T')[0],
    endDate: '',
    frequency: 'monthly',
    notes: '',
  });

  const fetchPrepaids = useCallback(async () => {
    setLoading(true);
    try {
      const params: any = {};
      if (statusFilter !== 'all') params.status = statusFilter;
      if (searchTerm) params.search = searchTerm;
      const response: any = await prepaidExpenseApi.getAll(params);
      if (response.success) {
        setPrepaids(response.data || []);
      }
    } catch (error) {
      console.error('Failed to fetch prepaid expenses:', error);
      toast.error(t("expenses.page.failedLoadPrepaid", "Failed to load prepaid expenses"));
    } finally {
      setLoading(false);
    }
  }, [statusFilter, searchTerm]);

  useEffect(() => {
    fetchPrepaids();
  }, [fetchPrepaids]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.description || !form.totalAmount || parseFloat(form.totalAmount) <= 0 || !form.endDate) {
      toast.error(t("expenses.page.formRequiredError", "Please fill in all required fields with valid values"));
      return;
    }
    setSubmitting(true);
    try {
      const response: any = await prepaidExpenseApi.create({
        vendor: form.vendor,
        description: form.description,
        totalAmount: parseFloat(form.totalAmount),
        expenseAccountCode: form.expenseAccountCode,
        paymentMethod: form.paymentMethod,
        startDate: form.startDate,
        endDate: form.endDate,
        frequency: form.frequency,
        notes: form.notes,
      });
      if (response.success) {
        toast.success(response.message || t('expenses.page.recordedPrepaid', 'Prepaid expense recorded'));
        setShowCreateDialog(false);
        setForm({
          vendor: '',
          description: '',
          totalAmount: '',
          expenseAccountCode: '5500',
          paymentMethod: 'cash',
          startDate: new Date().toISOString().split('T')[0],
          endDate: '',
          frequency: 'monthly',
          notes: '',
        });
        fetchPrepaids();
      }
    } catch (error: any) {
      toast.error(error?.message || t('expenses.page.failedRecordPrepaid', 'Failed to record prepaid expense'));
    } finally {
      setSubmitting(false);
    }
  };

  const handlePostAmortization = async (prepaidId: string, amortizationId: string) => {
    try {
      const response: any = await prepaidExpenseApi.postAmortization(prepaidId, amortizationId);
      if (response.success) {
        toast.success(t("expenses.page.amortizedSuccess", "Amortization posted successfully"));
        fetchPrepaids();
      }
    } catch (error: any) {
      toast.error(error?.message || t('expenses.page.failedAmortize', 'Failed to post amortization'));
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm(t('expenses.page.deletePrepaidConfirm', 'Are you sure you want to delete this prepaid expense?'))) return;
    try {
      const response: any = await prepaidExpenseApi.delete(id);
      if (response.success) {
        toast.success(t("expenses.page.deletedPrepaid", "Prepaid expense deleted"));
        fetchPrepaids();
      }
    } catch (error: any) {
      toast.error(error?.message || t('expenses.page.failedDelete', 'Failed to delete'));
    }
  };

  const totalActive = prepaids
    .filter((p) => p.status === 'active')
    .reduce((sum, p) => sum + p.remainingBalance, 0);
  const totalAmortized = prepaids.reduce((sum, p) => sum + p.totalAmortized, 0);
  const totalPrepaid = prepaids.reduce((sum, p) => sum + p.totalAmount, 0);

  const getStatusBadge = (status: string) => {
    const config: Record<string, { className: string; icon: any }> = {
      active: { className: 'bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300', icon: Clock },
      fully_amortized: { className: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300', icon: CheckCircle2 },
      cancelled: { className: 'bg-red-100 text-red-700 dark:bg-red-950/40 dark:text-red-300', icon: AlertCircle },
    };
    const cfg = config[status] || config.active;
    const Icon = cfg.icon;
    return (
      <Badge variant="outline" className={`flex items-center gap-1 font-medium border-0 ${cfg.className}`}>
        <Icon className="h-3 w-3" />
        {t(`expenses.page.prepaidStatus.${status}`, status.replace('_', ' '))}
      </Badge>
    );
  };

  const formatRWF = (amount: number) =>
    new Intl.NumberFormat('en-RW', { style: 'currency', currency: 'RWF', minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(amount || 0);

  return (
    <div className="space-y-4">
      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="bg-gradient-to-br from-indigo-50 to-white dark:from-indigo-950/30 dark:to-background border-indigo-100">
          <CardContent className="p-4">
            <p className="text-xs font-medium text-muted-foreground uppercase">{t("expenses.page.totalPrepaid", "Total Prepaid")}</p>
            <p className="text-xl font-bold text-indigo-600 mt-1">{formatRWF(totalPrepaid)}</p>
          </CardContent>
        </Card>
        <Card className="bg-gradient-to-br from-amber-50 to-white dark:from-amber-950/30 dark:to-background border-amber-100">
          <CardContent className="p-4">
            <p className="text-xs font-medium text-muted-foreground uppercase">{t("expenses.page.remainingBalance", "Remaining Balance")}</p>
            <p className="text-xl font-bold text-amber-600 mt-1">{formatRWF(totalActive)}</p>
          </CardContent>
        </Card>
        <Card className="bg-gradient-to-br from-emerald-50 to-white dark:from-emerald-950/30 dark:to-background border-emerald-100">
          <CardContent className="p-4">
            <p className="text-xs font-medium text-muted-foreground uppercase">{t("expenses.page.totalAmortized", "Total Amortized")}</p>
            <p className="text-xl font-bold text-emerald-600 mt-1">{formatRWF(totalAmortized)}</p>
          </CardContent>
        </Card>
      </div>

      {/* Filters & Actions */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div className="flex gap-2 flex-wrap">
          {['all', 'active', 'fully_amortized'].map((status) => (
            <Button
              key={status}
              variant={statusFilter === status ? 'default' : 'outline'}
              size="sm"
              onClick={() => setStatusFilter(status)}
            >
              {status === 'all' ? t('expenses.page.all', 'All') : t(`expenses.page.prepaidStatus.${status}`, status.replace('_', ' '))}
            </Button>
          ))}
        </div>
        <div className="mobile-action-row grid w-full grid-cols-1 gap-2 sm:flex sm:w-auto sm:items-center">
          <div className="relative min-w-0 sm:w-48">
            <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder={t("expenses.page.search", "Search...")}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9"
            />
          </div>
          <Button variant="outline" size="sm" onClick={fetchPrepaids} disabled={loading}>
            <RefreshCcw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </Button>
          <Button size="sm" onClick={() => setShowCreateDialog(true)} permission="expenses:create">
            <Plus className="h-4 w-4 mr-1" />
            {t("expenses.page.recordPrepayment", "Record Prepayment")}
          </Button>
        </div>
      </div>

      {/* Table */}
      <Card>
        <CardContent className="p-0">
          {loading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
              <span className="ml-2 text-muted-foreground">{t("expenses.page.loading", "Loading...")}</span>
            </div>
          ) : prepaids.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
              <Wallet className="h-10 w-10 mb-3 opacity-30" />
              <p className="text-sm font-medium">{t("expenses.page.noPrepaids", "No prepaid expenses found")}</p>
            </div>
          ) : (
            <>
            <div className="space-y-3 p-3 xl:hidden">
              {prepaids.map((prepaid) => (
                <div key={prepaid._id} className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
                  <div className="flex items-start justify-between gap-3"><button type="button" className="min-w-0 flex-1 text-left" onClick={() => setExpandedId(expandedId === prepaid._id ? null : prepaid._id)}><p className="font-mono text-xs font-semibold text-indigo-600 dark:text-indigo-300">{prepaid.referenceNo}</p><p className="mt-1 text-sm font-semibold dark:text-white">{prepaid.vendor || '-'}</p><p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{prepaid.description}</p></button><div className="flex shrink-0 items-center gap-2">{getStatusBadge(prepaid.status)}{prepaid.status === 'active' && <Button type="button" variant="outline" size="icon" className="h-10 w-10 text-red-600" onClick={() => handleDelete(prepaid._id)} aria-label={t("expenses.page.deletePrepaid", "Delete prepaid expense")} permission="expenses:delete"><Trash2 className="h-4 w-4"/></Button>}</div></div>
                  <div className="mt-3 grid grid-cols-2 gap-3 border-t border-slate-100 pt-3 dark:border-slate-800"><div><p className="text-xs text-slate-500">{t("expenses.page.prepaidAmount", "Prepaid amount")}</p><p className="mt-1 text-sm font-semibold dark:text-white">{formatRWF(prepaid.totalAmount)}</p></div><div><p className="text-xs text-slate-500">{t("expenses.page.remaining", "Remaining")}</p><p className="mt-1 text-sm font-semibold text-amber-600">{formatRWF(prepaid.remainingBalance)}</p></div><div className="col-span-2"><p className="text-xs text-slate-500">{t("expenses.page.period", "Period")}</p><p className="mt-1 text-xs dark:text-slate-300">{new Date(prepaid.startDate).toLocaleDateString()} – {new Date(prepaid.endDate).toLocaleDateString()}</p></div></div>
                  <Button type="button" variant="ghost" size="sm" className="mt-2 min-h-10 w-full" onClick={() => setExpandedId(expandedId === prepaid._id ? null : prepaid._id)}><Calendar className="mr-2 h-4 w-4"/>{expandedId === prepaid._id ? t('expenses.page.hideSchedule', 'Hide amortization schedule') : t('expenses.page.viewSchedule', { frequency: t(`expenses.page.frequencyValue.${prepaid.frequency}`, prepaid.frequency) })}</Button>
                  {expandedId === prepaid._id && <div className="mt-2 space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800"><p className="text-xs text-slate-500">{t('expenses.page.expenseAccountPrefix', 'Expense account:')} {t(`expenses.page.accountTypes.${prepaid.expenseAccountCode}`, EXPENSE_ACCOUNTS.find(a => a.code === prepaid.expenseAccountCode)?.name || prepaid.expenseAccountCode)}</p>{prepaid.amortizations.map((amort: AmortizationEntry, idx: number) => {const isDue = new Date(amort.date).getTime() <= Date.now();return <div key={amort._id} className="rounded-lg border border-slate-200 p-3 dark:border-slate-700"><div className="flex items-start justify-between gap-2"><div><p className="text-xs text-slate-500">{t('expenses.page.installment', { number: idx + 1, date: new Date(amort.date).toLocaleDateString() })}</p><p className="mt-1 text-sm font-medium dark:text-white">{amort.description}</p></div><p className="shrink-0 text-sm font-semibold dark:text-white">{formatRWF(amort.amount)}</p></div><div className="mt-2 flex items-center justify-between gap-2">{amort.status === 'posted' ? <Badge variant="outline" className="border-0 bg-emerald-100 text-emerald-700"><CheckCircle2 className="mr-1 h-3 w-3"/>{t("expenses.page.posted", "Posted")}</Badge> : isDue ? <Badge variant="outline" className="border-0 bg-amber-100 text-amber-700"><Clock className="mr-1 h-3 w-3"/>{t("expenses.page.due", "Due")}</Badge> : <Badge variant="outline" className="border-0 bg-slate-100 text-slate-600"><Clock className="mr-1 h-3 w-3"/>{t("expenses.page.scheduled", "Scheduled")}</Badge>}{amort.status === 'pending' && prepaid.status === 'active' && isDue && <Button type="button" size="sm" variant="outline" className="min-h-10" onClick={() => handlePostAmortization(prepaid._id, amort._id)} permission="expenses:post"><FileCheck className="mr-2 h-4 w-4"/>{t("expenses.page.post", "Post")}</Button>}</div></div>})}</div>}
                </div>
              ))}
            </div>
            <div className="hidden overflow-x-auto xl:block">
              <Table className="min-w-[980px]">
                <TableHeader>
                  <TableRow className="bg-muted/40">
                    <TableHead className="text-xs font-semibold w-8"></TableHead>
                    <TableHead className="text-xs font-semibold">{t("expenses.page.referenceShort", "Ref")}</TableHead>
                    <TableHead className="text-xs font-semibold">{t("expenses.page.vendor", "Vendor")}</TableHead>
                    <TableHead className="text-xs font-semibold">{t("expenses.page.description", "Description")}</TableHead>
                    <TableHead className="text-xs font-semibold">{t("expenses.page.amount", "Amount")}</TableHead>
                    <TableHead className="text-xs font-semibold">{t("expenses.page.remaining", "Remaining")}</TableHead>
                    <TableHead className="text-xs font-semibold">{t("expenses.page.period", "Period")}</TableHead>
                    <TableHead className="text-xs font-semibold">{t("expenses.page.statusLabel", "Status")}</TableHead>
                    <TableHead className="text-xs font-semibold text-right">{t("expenses.page.actions", "Actions")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {prepaids.map((prepaid) => (
                    <>
                      <TableRow
                        key={prepaid._id}
                        className="hover:bg-muted/30 cursor-pointer"
                        onClick={() => setExpandedId(expandedId === prepaid._id ? null : prepaid._id)}
                      >
                        <TableCell>
                          {expandedId === prepaid._id ? (
                            <ChevronUp className="h-4 w-4 text-muted-foreground" />
                          ) : (
                            <ChevronDown className="h-4 w-4 text-muted-foreground" />
                          )}
                        </TableCell>
                        <TableCell className="font-medium text-sm">{prepaid.referenceNo}</TableCell>
                        <TableCell className="text-sm">{prepaid.vendor || '-'}</TableCell>
                        <TableCell className="text-sm max-w-[200px] truncate">{prepaid.description}</TableCell>
                        <TableCell className="text-sm font-medium">{formatRWF(prepaid.totalAmount)}</TableCell>
                        <TableCell className="text-sm font-semibold text-amber-600">{formatRWF(prepaid.remainingBalance)}</TableCell>
                        <TableCell className="text-sm whitespace-nowrap">
                          {new Date(prepaid.startDate).toLocaleDateString()} → {new Date(prepaid.endDate).toLocaleDateString()}
                        </TableCell>
                        <TableCell>{getStatusBadge(prepaid.status)}</TableCell>
                        <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-2">
                            {prepaid.status === 'active' && (
                              <Button
                                variant="ghost"
                                size="sm"
                                className="text-red-600 hover:text-red-700"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleDelete(prepaid._id);
                                }}
                               permission="expenses:delete">
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                      {expandedId === prepaid._id && (
                        <TableRow className="bg-muted/20">
                          <TableCell colSpan={9} className="p-4">
                            <div className="space-y-3">
                              <div className="flex items-center justify-between">
                                <h4 className="text-sm font-semibold flex items-center gap-2">
                                  <Calendar className="h-4 w-4 text-indigo-500" />
                                  {t("expenses.page.amortizationSchedule", "Amortization Schedule")}
                                </h4>
                                <div className="text-xs text-muted-foreground">
                                  {prepaid.frequency} · {EXPENSE_ACCOUNTS.find(a => a.code === prepaid.expenseAccountCode)?.name || prepaid.expenseAccountCode}
                                </div>
                              </div>
                              <div className="rounded-md border overflow-hidden">
                                <Table className="min-w-[760px]">
                                  <TableHeader>
                                    <TableRow className="bg-muted/40">
                                      <TableHead className="text-xs">#</TableHead>
                                      <TableHead className="text-xs">{t("expenses.page.date", "Date")}</TableHead>
                                      <TableHead className="text-xs">{t("expenses.page.description", "Description")}</TableHead>
                                      <TableHead className="text-xs">{t("expenses.page.amount", "Amount")}</TableHead>
                                      <TableHead className="text-xs">{t("expenses.page.statusLabel", "Status")}</TableHead>
                                      <TableHead className="text-xs text-right">{t("expenses.page.action", "Action")}</TableHead>
                                    </TableRow>
                                  </TableHeader>
                                  <TableBody>
                                    {prepaid.amortizations.map((amort: AmortizationEntry, idx: number) => {
                                      const isDue = new Date(amort.date).getTime() <= Date.now();
                                      return (
                                      <TableRow key={amort._id} className="hover:bg-muted/30">
                                        <TableCell className="text-sm">{idx + 1}</TableCell>
                                        <TableCell className="text-sm">{new Date(amort.date).toLocaleDateString()}</TableCell>
                                        <TableCell className="text-sm">{amort.description}</TableCell>
                                        <TableCell className="text-sm font-medium">{formatRWF(amort.amount)}</TableCell>
                                        <TableCell>
                                          {amort.status === 'posted' ? (
                                            <Badge variant="outline" className="bg-emerald-100 text-emerald-700 border-0 font-medium">
                                              <CheckCircle2 className="h-3 w-3 mr-1" /> {t("expenses.page.posted", "Posted")}
                                            </Badge>
                                          ) : isDue ? (
                                            <Badge variant="outline" className="bg-amber-100 text-amber-700 border-0 font-medium">
                                              <Clock className="h-3 w-3 mr-1" /> {t("expenses.page.due", "Due")}
                                            </Badge>
                                          ) : (
                                            <Badge variant="outline" className="bg-slate-100 text-slate-600 border-0 font-medium">
                                              <Clock className="h-3 w-3 mr-1" /> {t("expenses.page.scheduled", "Scheduled")}
                                            </Badge>
                                          )}
                                        </TableCell>
                                        <TableCell className="text-right">
                                          {amort.status === 'pending' && prepaid.status === 'active' && isDue && (
                                            <Button
                                              size="sm"
                                              variant="outline"
                                              onClick={() => handlePostAmortization(prepaid._id, amort._id)}
                                             permission="expenses:post">
                                              <FileCheck className="h-3 w-3 mr-1" />
                                              {t("expenses.page.post", "Post")}
                                            </Button>
                                          )}
                                        </TableCell>
                                      </TableRow>
                                      );
                                    })}
                                  </TableBody>
                                </Table>
                              </div>
                            </div>
                          </TableCell>
                        </TableRow>
                      )}
                    </>
                  ))}
                </TableBody>
              </Table>
            </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Create Dialog */}
      <Dialog open={showCreateDialog} onOpenChange={setShowCreateDialog}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Receipt className="h-5 w-5 text-indigo-500" />
              {t("expenses.page.recordPrepaidTitle", "Record Prepaid Expense")}
            </DialogTitle>
            <DialogDescription>
              {t("expenses.page.recordPrepaidDescription", "Record a payment made in advance for future expenses.")}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreate} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="vendor">{t("expenses.page.vendor", "Vendor")}</Label>
              <Input
                id="vendor"
                placeholder={t("expenses.page.vendorPlaceholder", "e.g. Kigali Office Park Ltd")}
                value={form.vendor}
                onChange={(e) => setForm({ ...form, vendor: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="description">{t("expenses.page.descriptionRequired", "Description *")}</Label>
              <Input
                id="description"
                placeholder={t("expenses.page.annualRentPlaceholder", "e.g. Annual office rent")}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="totalAmount">{t("expenses.page.totalAmountRequired", "Total Amount *")}</Label>
                <Input
                  id="totalAmount"
                  type="number"
                  step="0.01"
                  min="0.01"
                  placeholder="0"
                  value={form.totalAmount}
                  onChange={(e) => setForm({ ...form, totalAmount: e.target.value })}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="expenseAccountCode">{t("expenses.page.expenseAccountRequired", "Expense Account *")}</Label>
                <Select value={form.expenseAccountCode} onValueChange={(v) => setForm({ ...form, expenseAccountCode: v })}>
                  <SelectTrigger id="expenseAccountCode">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {EXPENSE_ACCOUNTS.map((a) => (
                      <SelectItem key={a.code} value={a.code}>{a.code} - {t(`expenses.page.accountTypes.${a.code}`, a.name)}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="startDate">{t("expenses.page.startDateRequired", "Start Date *")}</Label>
                <Input
                  id="startDate"
                  type="date"
                  value={form.startDate}
                  onChange={(e) => setForm({ ...form, startDate: e.target.value })}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="endDate">{t("expenses.page.endDateRequired", "End Date *")}</Label>
                <Input
                  id="endDate"
                  type="date"
                  value={form.endDate}
                  onChange={(e) => setForm({ ...form, endDate: e.target.value })}
                  required
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="frequency">{t("expenses.page.frequencyRequired", "Frequency *")}</Label>
                <Select value={form.frequency} onValueChange={(v) => setForm({ ...form, frequency: v })}>
                  <SelectTrigger id="frequency">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="monthly">{t("expenses.page.monthly", "Monthly")}</SelectItem>
                    <SelectItem value="quarterly">{t("expenses.page.quarterly", "Quarterly")}</SelectItem>
                    <SelectItem value="annually">{t("expenses.page.annually", "Annually")}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="paymentMethod">{t("expenses.page.paymentMethodRequired", "Payment Method *")}</Label>
                <Select value={form.paymentMethod} onValueChange={(v) => setForm({ ...form, paymentMethod: v })}>
                  <SelectTrigger id="paymentMethod">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="cash">{t("expenses.page.cash", "Cash")}</SelectItem>
                    <SelectItem value="bank_transfer">{t("expenses.page.bankTransfer", "Bank Transfer")}</SelectItem>
                    <SelectItem value="mobile_money">{t("expenses.page.mobileMoney", "Mobile Money")}</SelectItem>
                    <SelectItem value="cheque">{t("expenses.page.cheque", "Cheque")}</SelectItem>
                    <SelectItem value="petty_cash">{t("expenses.page.pettyCash", "Petty Cash")}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="notes">{t("expenses.page.notes", "Notes")}</Label>
              <Textarea
                id="notes"
                placeholder={t("expenses.page.optionalNotes", "Optional notes...")}
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                rows={2}
              />
            </div>
            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" onClick={() => setShowCreateDialog(false)}>
                {t("expenses.page.cancel", "Cancel")}
              </Button>
              <Button type="submit" disabled={submitting} permission="expenses:create">
                {submitting && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
                Record Prepayment
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
