import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router';
import { employeeAdvanceApi } from '@/lib/api';
import { Card, CardContent } from '../../components/ui/card';
import { Button } from '../../components/ui/button';
import { Badge } from '../../components/ui/badge';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Textarea } from '../../components/ui/textarea';
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow
} from '../../components/ui/table';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle
} from '../../components/ui/dialog';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue
} from '../../components/ui/select';
import {
  Plus, Eye, RefreshCcw, Wallet, ArrowRight, Loader2,
  CheckCircle2, Clock, User, FileCheck,
  Receipt, Banknote, XCircle
} from 'lucide-react';
import { toast } from 'sonner';
import { useTranslation } from 'react-i18next';

interface EmployeeAdvance {
  _id: string;
  employee: { _id: string; firstName: string; lastName: string; employeeId: string };
  referenceNo: string;
  description: string;
  amount: number;
  amountRepaid: number;
  balance: number;
  issueDate: string;
  status: 'issued' | 'partially_repaid' | 'fully_repaid' | 'written_off';
}

export default function PayrollAdvancesTab() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [advances, setAdvances] = useState<EmployeeAdvance[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');

  // Settlement dialog state
  const [showSettleDialog, setShowSettleDialog] = useState(false);
  const [settleAdvance, setSettleAdvance] = useState<EmployeeAdvance | null>(null);
  const [settleExpenseAmount, setSettleExpenseAmount] = useState('');
  const [settleExpenseAccount, setSettleExpenseAccount] = useState('5650');
  const [settleExpenseDesc, setSettleExpenseDesc] = useState('');
  const [settleRefundAmount, setSettleRefundAmount] = useState('');
  const [settleRefundMethod, setSettleRefundMethod] = useState('cash');
  const [settleNotes, setSettleNotes] = useState('');
  const [settleDate, setSettleDate] = useState(new Date().toISOString().split('T')[0]);
  const [settleSubmitting, setSettleSubmitting] = useState(false);

  const fetchAdvances = useCallback(async () => {
    setLoading(true);
    try {
      const params: any = {};
      if (statusFilter !== 'all') params.status = statusFilter;
      const response: any = await employeeAdvanceApi.getAll(params);
      if (response.success) {
        setAdvances(response.data || []);
      }
    } catch (error) {
      console.error('Failed to fetch advances:', error);
      toast.error(t("payroll.employeeAdvances.loadFailed"));
    } finally {
      setLoading(false);
    }
  }, [statusFilter, t]);

  useEffect(() => {
    fetchAdvances();
  }, [fetchAdvances]);

  const getStatusBadge = (status: string) => {
    const config: Record<string, { icon: any; className: string; label: string }> = {
      issued: { icon: Clock, className: 'bg-amber-100 text-amber-700', label: t("payroll.employeeAdvances.issued") },
      partially_repaid: { icon: ArrowRight, className: 'bg-blue-100 text-blue-700', label: t("payroll.employeeAdvances.partiallyRepaid") },
      fully_repaid: { icon: CheckCircle2, className: 'bg-emerald-100 text-emerald-700', label: t("payroll.employeeAdvances.fullyRepaid") },
      written_off: { icon: XCircle, className: 'bg-red-100 text-red-700', label: t("payroll.employeeAdvances.writtenOff") },
    };
    const cfg = config[status] || config.issued;
    const Icon = cfg.icon;
    return (
      <Badge variant="outline" className={`flex items-center gap-1.5 font-medium border-0 ${cfg.className}`}>
        {Icon && <Icon className="h-3 w-3" />}
        {cfg.label}
      </Badge>
    );
  };

  const openSettleDialog = (advance: EmployeeAdvance) => {
    setSettleAdvance(advance);
    setSettleExpenseAmount('');
    setSettleExpenseAccount('5650');
    setSettleExpenseDesc('');
    setSettleRefundAmount(advance.balance.toString());
    setSettleRefundMethod('cash');
    setSettleNotes('');
    setSettleDate(new Date().toISOString().split('T')[0]);
    setShowSettleDialog(true);
  };

  const handleSettleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settleAdvance) return;

    const expAmt = parseFloat(settleExpenseAmount) || 0;
    const refAmt = parseFloat(settleRefundAmount) || 0;
    const total = expAmt + refAmt;

    if (Math.abs(total - settleAdvance.balance) > 0.01) {
      toast.error(t("payroll.employeeAdvances.mismatch", { expense: expAmt, refund: refAmt, balance: settleAdvance.balance }));
      return;
    }

    setSettleSubmitting(true);
    try {
      const response: any = await employeeAdvanceApi.settle(settleAdvance._id, {
        expenseAmount: expAmt,
        expenseAccountCode: settleExpenseAccount,
        expenseDescription: settleExpenseDesc,
        refundAmount: refAmt,
        refundMethod: settleRefundMethod,
        notes: settleNotes,
        date: settleDate,
      });
      if (response.success) {
        toast.success(response.message || t("payroll.employeeAdvances.settled"));
        setShowSettleDialog(false);
        fetchAdvances();
      }
    } catch (error: any) {
      toast.error(error?.message || t("payroll.employeeAdvances.settleFailed"));
    } finally {
      setSettleSubmitting(false);
    }
  };

  const filteredAdvances = advances.filter((a) => {
    if (!searchTerm) return true;
    const term = searchTerm.toLowerCase();
    return (
      a.referenceNo.toLowerCase().includes(term) ||
      a.employee?.firstName?.toLowerCase().includes(term) ||
      a.employee?.lastName?.toLowerCase().includes(term)
    );
  });

  const totalOutstanding = advances
    .filter((a) => a.status === 'issued' || a.status === 'partially_repaid')
    .reduce((sum, a) => sum + a.balance, 0);

  return (
    <div className="space-y-4">
      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="bg-gradient-to-br from-indigo-50 to-white dark:from-indigo-950/30 dark:to-background border-indigo-100">
          <CardContent className="p-4">
            <p className="text-xs font-medium text-muted-foreground uppercase">{t("payroll.employeeAdvances.totalIssued")}</p>
            <p className="text-xl font-bold text-indigo-600 mt-1">
              {advances.reduce((s, a) => s + a.amount, 0).toLocaleString()}
            </p>
          </CardContent>
        </Card>
        <Card className="bg-gradient-to-br from-emerald-50 to-white dark:from-emerald-950/30 dark:to-background border-emerald-100">
          <CardContent className="p-4">
            <p className="text-xs font-medium text-muted-foreground uppercase">{t("payroll.employeeAdvances.totalRepaid")}</p>
            <p className="text-xl font-bold text-emerald-600 mt-1">
              {advances.reduce((s, a) => s + a.amountRepaid, 0).toLocaleString()}
            </p>
          </CardContent>
        </Card>
        <Card className="bg-gradient-to-br from-amber-50 to-white dark:from-amber-950/30 dark:to-background border-amber-100">
          <CardContent className="p-4">
            <p className="text-xs font-medium text-muted-foreground uppercase">{t("payroll.employeeAdvances.outstanding")}</p>
            <p className="text-xl font-bold text-amber-600 mt-1">
              {totalOutstanding.toLocaleString()}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div className="flex gap-2 flex-wrap">
          {['all', 'issued', 'partially_repaid', 'fully_repaid'].map((status) => (
            <Button
              key={status}
              variant={statusFilter === status ? 'default' : 'outline'}
              size="sm"
              onClick={() => setStatusFilter(status)}
            >
              {t(`payroll.employeeAdvances.${status === 'all' ? 'all' : status === 'partially_repaid' ? 'partiallyRepaid' : status === 'fully_repaid' ? 'fullyRepaid' : status}`)}
            </Button>
          ))}
        </div>
        <div className="flex gap-2">
          <Input
            placeholder={t("payroll.employeeAdvances.search")}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-48"
          />
          <Button variant="outline" size="sm" onClick={fetchAdvances} disabled={loading}>
            <RefreshCcw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </Button>
          <Button size="sm" onClick={() => navigate('/employee-advances/new')} permission="payroll:create">
            <Plus className="h-4 w-4 mr-1" />
            {t("payroll.employeeAdvances.new")}
          </Button>
        </div>
      </div>

      {/* Table */}
      <Card>
        <CardContent className="p-0">
          {loading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
              <span className="ml-2 text-muted-foreground">{t("payroll.employeeAdvances.loading")}</span>
            </div>
          ) : filteredAdvances.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
              <Wallet className="h-10 w-10 mb-3 opacity-30" />
              <p className="text-sm font-medium">{t("payroll.employeeAdvances.none")}</p>
            </div>
          ) : (
            <>
            <div className="space-y-3 p-3 xl:hidden">{filteredAdvances.map((advance) => <article key={advance._id} className="rounded-xl border p-3"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="break-all font-mono text-sm font-semibold">{advance.referenceNo}</p><p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground"><User className="h-3.5 w-3.5 shrink-0"/>{advance.employee?.firstName} {advance.employee?.lastName}</p></div>{getStatusBadge(advance.status)}</div><div className="mt-3 grid grid-cols-2 gap-3 border-t pt-3 text-xs"><div className="text-muted-foreground">{t("payroll.employeeAdvances.originalAmount")}<p className="mt-1 text-sm text-foreground">{advance.amount.toLocaleString()}</p></div><div className="text-muted-foreground">{t("payroll.employeeAdvances.outstandingBalance")}<p className="mt-1 text-sm font-semibold text-amber-600">{advance.balance.toLocaleString()}</p></div></div><div className="mt-3 flex flex-wrap gap-2 border-t pt-3"><Button variant="outline" size="sm" onClick={() => navigate(`/employee-advances/${advance._id}`)}><Eye className="mr-1.5 h-4 w-4"/>{t("payroll.employeeAdvances.view")}</Button>{(advance.status === 'issued' || advance.status === 'partially_repaid') && <><Button variant="outline" size="sm" onClick={() => navigate(`/employee-advances/${advance._id}/repayment`)}><ArrowRight className="mr-1.5 h-4 w-4"/>{t("payroll.employeeAdvances.repay")}</Button><Button variant="outline" size="sm" onClick={() => openSettleDialog(advance)}><FileCheck className="mr-1.5 h-4 w-4"/>{t("payroll.employeeAdvances.settle")}</Button></>}</div></article>)}</div>
            <div className="hidden overflow-x-auto xl:block">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/40">
                    <TableHead className="text-xs font-semibold">{t("payroll.employeeAdvances.ref")}</TableHead>
                    <TableHead className="text-xs font-semibold">{t("payroll.employeeAdvances.employee")}</TableHead>
                    <TableHead className="text-xs font-semibold">{t("payroll.employeeAdvances.amount")}</TableHead>
                    <TableHead className="text-xs font-semibold">{t("payroll.employeeAdvances.balance")}</TableHead>
                    <TableHead className="text-xs font-semibold">{t("payroll.employeeAdvances.status")}</TableHead>
                    <TableHead className="text-xs font-semibold text-right">{t("payroll.employeeAdvances.actions")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredAdvances.map((advance) => (
                    <TableRow key={advance._id} className="hover:bg-muted/30">
                      <TableCell className="font-medium text-sm">{advance.referenceNo}</TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <User className="h-4 w-4 text-muted-foreground" />
                          <span className="text-sm">{advance.employee?.firstName} {advance.employee?.lastName}</span>
                        </div>
                      </TableCell>
                      <TableCell className="text-sm">{advance.amount.toLocaleString()}</TableCell>
                      <TableCell className="text-sm font-semibold text-amber-600">{advance.balance.toLocaleString()}</TableCell>
                      <TableCell>{getStatusBadge(advance.status)}</TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-2">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => navigate(`/employee-advances/${advance._id}`)}
                          >
                            <Eye className="h-4 w-4" />
                          </Button>
                          {(advance.status === 'issued' || advance.status === 'partially_repaid') && (
                            <>
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => navigate(`/employee-advances/${advance._id}/repayment`)}
                              >
                                <ArrowRight className="h-3 w-3 mr-1" />
                                {t("payroll.employeeAdvances.repay")}
                              </Button>
                              <Button
                                variant="outline"
                                size="sm"
                                className="text-indigo-600 border-indigo-200 hover:bg-indigo-50"
                                onClick={() => openSettleDialog(advance)}
                              >
                                <FileCheck className="h-3 w-3 mr-1" />
                                {t("payroll.employeeAdvances.settle")}
                              </Button>
                            </>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Settlement Dialog */}
      <Dialog open={showSettleDialog} onOpenChange={setShowSettleDialog}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileCheck className="h-5 w-5 text-indigo-500" />
              {t("payroll.employeeAdvances.dialogTitle")} — {settleAdvance?.referenceNo}
            </DialogTitle>
            <DialogDescription>
              {t("payroll.employeeAdvances.balanceToClear")}: <strong>{settleAdvance?.balance.toLocaleString()}</strong>
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSettleSubmit} className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="expenseAmount">
                  <Receipt className="h-3 w-3 inline mr-1" />
                  {t("payroll.employeeAdvances.expenseClaim")}
                </Label>
                <Input
                  id="expenseAmount"
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="0"
                  value={settleExpenseAmount}
                  onChange={(e) => setSettleExpenseAmount(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="refundAmount">
                  <Banknote className="h-3 w-3 inline mr-1" />
                  {t("payroll.employeeAdvances.refundAmount")}
                </Label>
                <Input
                  id="refundAmount"
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="0"
                  value={settleRefundAmount}
                  onChange={(e) => setSettleRefundAmount(e.target.value)}
                />
              </div>
            </div>

            <div className="text-xs text-muted-foreground bg-muted/40 p-2 rounded">
              {t("payroll.employeeAdvances.sum")} ({parseFloat(settleExpenseAmount) || 0}) ={' '}
              <span className={Math.abs((parseFloat(settleExpenseAmount) || 0) + (parseFloat(settleRefundAmount) || 0) - (settleAdvance?.balance || 0)) > 0.01 ? 'text-red-500 font-semibold' : 'text-emerald-600 font-semibold'}>
                {(parseFloat(settleExpenseAmount) || 0) + (parseFloat(settleRefundAmount) || 0)}
              </span>{' '}
              ({t("payroll.employeeAdvances.mustEqual")} {settleAdvance?.balance})
            </div>

            <div className="space-y-2">
              <Label htmlFor="expenseAccount">{t("payroll.employeeAdvances.expenseAccount")}</Label>
              <Select value={settleExpenseAccount} onValueChange={setSettleExpenseAccount}>
                <SelectTrigger id="expenseAccount">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="5650">5650 {t("payroll.employeeAdvances.travel")}</SelectItem>
                  <SelectItem value="5600">5600 {t("payroll.employeeAdvances.fuel")}</SelectItem>
                  <SelectItem value="5450">5450 {t("payroll.employeeAdvances.meals")}</SelectItem>
                  <SelectItem value="5500">5500 {t("payroll.employeeAdvances.office")}</SelectItem>
                  <SelectItem value="5550">5550 {t("payroll.employeeAdvances.communication")}</SelectItem>
                  <SelectItem value="5700">5700 {t("payroll.employeeAdvances.misc")}</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="expenseDesc">{t("payroll.employeeAdvances.expenseDescription")}</Label>
              <Input
                id="expenseDesc"
                placeholder={t("payroll.employeeAdvances.expenseExample")}
                value={settleExpenseDesc}
                onChange={(e) => setSettleExpenseDesc(e.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="refundMethod">{t("payroll.employeeAdvances.refundMethod")}</Label>
              <Select value={settleRefundMethod} onValueChange={setSettleRefundMethod}>
                <SelectTrigger id="refundMethod">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="cash">{t("payroll.employeeAdvances.cash")}</SelectItem>
                  <SelectItem value="bank_transfer">{t("payroll.employeeAdvances.bankTransfer")}</SelectItem>
                  <SelectItem value="mobile_money">{t("payroll.employeeAdvances.mobileMoney")}</SelectItem>
                  <SelectItem value="cheque">{t("payroll.employeeAdvances.cheque")}</SelectItem>
                  <SelectItem value="petty_cash">{t("payroll.employeeAdvances.pettyCash")}</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="settleDate">{t("payroll.employeeAdvances.settlementDate")}</Label>
              <Input
                id="settleDate"
                type="date"
                value={settleDate}
                onChange={(e) => setSettleDate(e.target.value)}
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="settleNotes">{t("payroll.employeeAdvances.notes")}</Label>
              <Textarea
                id="settleNotes"
                placeholder={t("payroll.employeeAdvances.optionalNotes")}
                value={settleNotes}
                onChange={(e) => setSettleNotes(e.target.value)}
                rows={2}
              />
            </div>

            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" onClick={() => setShowSettleDialog(false)}>
                {t("payroll.employeeAdvances.cancel")}
              </Button>
              <Button type="submit" disabled={settleSubmitting} permission="payroll:approve">
                {settleSubmitting && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
                {t("payroll.employeeAdvances.confirm")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
