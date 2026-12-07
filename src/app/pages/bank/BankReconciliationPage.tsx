import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "react-router";
import { Layout } from "@/app/layout/Layout";
import { bankAccountsApi, bankReconciliationApi } from "@/lib/api";
import { Button } from "@/app/components/ui/button";
import { Input } from "@/app/components/ui/input";
import { Badge } from "@/app/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/app/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/app/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/app/components/ui/select";
import { Check, ChevronLeft, ChevronRight, FileDown, Link as LinkIcon, Loader2, Lock, Upload } from "lucide-react";
import { toast } from "sonner";
import { useCurrency } from "@/contexts/CurrencyContext";
import { useTranslation } from "react-i18next";

type Props = { embedded?: boolean; accountId?: string; accountData?: any };

const statusClass: Record<string, string> = {
  in_progress: "bg-amber-50 text-amber-700 ring-amber-200",
  completed: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  locked: "bg-slate-100 text-slate-700 ring-slate-200",
};

function StatusBadge({ status }: { status: string }) {
  const { t } = useTranslation();
  const label = status === "in_progress"
    ? t("bankAccounts.reconciliationStatus.inProgress", "In progress")
    : status === "completed"
      ? t("bankAccounts.reconciliationStatus.completed", "Completed")
      : status === "locked"
        ? t("bankAccounts.reconciliationStatus.locked", "Locked")
        : status.replace("_", " ");
  return (
    <Badge className={`whitespace-nowrap ring-1 ${statusClass[status] || statusClass.in_progress}`}>
      {label}
    </Badge>
  );
}

export default function BankReconciliationPage({ embedded = false, accountId, accountData }: Props) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || i18n.language;
  const { formatCurrency: formatDisplayCurrency } = useCurrency();
  const formatCurrency = (value: number | string | undefined, currency: string) =>
    formatDisplayCurrency(Number(value || 0), currency, locale);
  const params = useParams<{ id: string }>();
  const bankAccountId = accountId || params.id || "";
  const [account, setAccount] = useState<any>(accountData || null);
  const money = (value: number | string | undefined) =>
    formatCurrency(Number(value || 0), account?.currencyCode || "RWF");
  const [sessions, setSessions] = useState<any[]>([]);
  const [sessionPage, setSessionPage] = useState(1);
  const [sessionPages, setSessionPages] = useState(1);
  const [activeSessionId, setActiveSessionId] = useState("");
  const [summary, setSummary] = useState<any>(null);
  const [statementTx, setStatementTx] = useState<any[]>([]);
  const [statementPage, setStatementPage] = useState(1);
  const [statementPages, setStatementPages] = useState(1);
  const [bookTx, setBookTx] = useState<any[]>([]);
  const [bookPage, setBookPage] = useState(1);
  const [bookPages, setBookPages] = useState(1);
  const [selectedStatement, setSelectedStatement] = useState("");
  const [selectedBook, setSelectedBook] = useState("");
  const [filter, setFilter] = useState("all");
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({
    periodStart: new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().slice(0, 10),
    periodEnd: new Date().toISOString().slice(0, 10),
    openingStatementBalance: "0",
    closingStatementBalance: "0",
  });

  const activeSession = useMemo(
    () => sessions.find((session) => session._id === activeSessionId),
    [sessions, activeSessionId],
  );

  const loadSessions = useCallback(async () => {
    setLoading(true);
    try {
      const [accountRes, sessionsRes] = await Promise.all([
        bankAccountId
          ? (accountData ? Promise.resolve({ data: accountData }) : bankAccountsApi.getById(bankAccountId))
          : Promise.resolve({ data: null }),
        bankReconciliationApi.listSessions(bankAccountId ? { bankAccountId, page: sessionPage, limit: 50 } : { page: sessionPage, limit: 50 }),
      ]);
      setAccount(accountRes.data || null);
      setSessions(sessionsRes.data || []);
      setSessionPages(sessionsRes.pagination?.pages || 1);
      if (!activeSessionId && sessionsRes.data?.[0]?._id) setActiveSessionId(sessionsRes.data[0]._id);
    } catch (error: any) {
      toast.error(error.message || t("bankAccounts.reconciliation.loadSessionsFailed", "Failed to load reconciliation sessions"));
    } finally {
      setLoading(false);
    }
  }, [accountData, activeSessionId, bankAccountId, sessionPage]);

  const loadWorkspace = useCallback(async () => {
    if (!activeSessionId) return;
    const matchStatus = filter === "all" ? undefined : filter;
    setLoading(true);
    try {
      const [summaryRes, statementRes, bookRes] = await Promise.all([
        bankReconciliationApi.summary(activeSessionId),
        bankReconciliationApi.listTransactions(activeSessionId, { matchStatus, page: statementPage, limit: 100 }),
        bankReconciliationApi.listBookTransactions(activeSessionId, { matchStatus, page: bookPage, limit: 100 }),
      ]);
      setSummary(summaryRes.data);
      setStatementTx(statementRes.data || []);
      setStatementPages(statementRes.pagination?.pages || 1);
      setBookTx(bookRes.data || []);
      setBookPages(bookRes.pagination?.pages || 1);
    } catch (error: any) {
      toast.error(error.message || t("bankAccounts.reconciliation.loadWorkspaceFailed", "Failed to load reconciliation workspace"));
    } finally {
      setLoading(false);
    }
  }, [activeSessionId, filter, statementPage, bookPage]);

  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  useEffect(() => {
    loadWorkspace();
  }, [loadWorkspace]);

  const createSession = async () => {
    setCreating(true);
    try {
      const response = await bankReconciliationApi.createSession({
        bankAccountId,
        periodStart: form.periodStart,
        periodEnd: form.periodEnd,
        openingStatementBalance: Number(form.openingStatementBalance || 0),
        closingStatementBalance: Number(form.closingStatementBalance || 0),
      });
      toast.success(t("bankAccounts.reconciliation.sessionCreated", "Reconciliation session created"));
      setSessions((items) => [response.data, ...items]);
      setActiveSessionId(response.data._id);
    } catch (error: any) {
      toast.error(error.message || t("bankAccounts.reconciliation.createFailed", "Failed to create reconciliation session"));
    } finally {
      setCreating(false);
    }
  };

  const importCsv = async (file?: File) => {
    if (!file || !activeSessionId) return;
    try {
      const response = await bankReconciliationApi.importTransactions(activeSessionId, file);
      toast.success(t("bankAccounts.reconciliation.imported", "Imported {{count}} statement transactions", { count: response.data.imported }));
      if (response.data.errors?.length) toast.warning(t("bankAccounts.reconciliation.rowsNeedAttention", "{{count}} rows need attention", { count: response.data.errors.length }));
      loadWorkspace();
    } catch (error: any) {
      toast.error(error.message || t("bankAccounts.reconciliation.importFailed", "Import failed"));
    }
  };

  const matchSelected = async () => {
    if (!activeSessionId || !selectedBook || !selectedStatement) return;
    try {
      await bankReconciliationApi.match(activeSessionId, {
        bookTransactionId: selectedBook,
        statementTransactionId: selectedStatement,
      });
      setSelectedBook("");
      setSelectedStatement("");
      toast.success(t("bankAccounts.reconciliation.transactionsMatched", "Transactions matched"));
      loadWorkspace();
    } catch (error: any) {
      toast.error(error.message || t("bankAccounts.reconciliation.matchFailed", "Failed to match transactions"));
    }
  };

  const autoMatch = async () => {
    if (!activeSessionId) return;
    try {
      const response = await bankReconciliationApi.autoMatch(activeSessionId);
      toast.success(t("bankAccounts.reconciliation.autoMatched", "Auto-matched {{count}} transaction pairs", { count: response.data.matched }));
      loadWorkspace();
    } catch (error: any) {
      toast.error(error.message || t("bankAccounts.reconciliation.autoMatchFailed", "Auto-match failed"));
    }
  };

  const complete = async () => {
    if (!activeSessionId) return;
    try {
      await bankReconciliationApi.completeSession(activeSessionId);
      toast.success(t("bankAccounts.reconciliation.completed", "Reconciliation completed"));
      loadSessions();
      loadWorkspace();
    } catch (error: any) {
      toast.error(error.message || t("bankAccounts.reconciliation.completeFailed", "Failed to complete reconciliation"));
    }
  };

  const lock = async () => {
    if (!activeSessionId) return;
    try {
      await bankReconciliationApi.lockSession(activeSessionId);
      toast.success(t("bankAccounts.reconciliation.locked", "Reconciliation locked"));
      loadSessions();
    } catch (error: any) {
      toast.error(error.message || t("bankAccounts.reconciliation.lockFailed", "Failed to lock reconciliation"));
    }
  };

  const content = (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 dark:text-slate-50">{t("bankAccounts.reconciliation.title", "Bank reconciliation")}</h1>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            {account?.name || t("bankAccount.details", "Bank account")} {account?.accountNumber ? `- ${account.accountNumber}` : ""}
          </p>
        </div>
        {loading && <Loader2 className="h-5 w-5 animate-spin text-slate-500" />}
      </div>

      <Card className="border-slate-200 bg-white text-slate-900 shadow-sm dark:border-slate-800 dark:bg-slate-950 dark:text-slate-50">
        <CardHeader>
          <CardTitle className="text-base">{t("bankAccounts.reconciliation.createSession", "Create session")}</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
          <Input className="bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-50" type="date" value={form.periodStart} onChange={(e) => setForm({ ...form, periodStart: e.target.value })} />
          <Input className="bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-50" type="date" value={form.periodEnd} onChange={(e) => setForm({ ...form, periodEnd: e.target.value })} />
          <Input className="bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-50" type="number" placeholder={t("bankAccounts.reconciliation.openingStatementBalance", "Opening statement balance")} value={form.openingStatementBalance} onChange={(e) => setForm({ ...form, openingStatementBalance: e.target.value })} />
          <Input className="bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-50" type="number" placeholder={t("bankAccounts.reconciliation.closingStatementBalance", "Closing statement balance")} value={form.closingStatementBalance} onChange={(e) => setForm({ ...form, closingStatementBalance: e.target.value })} />
          <Button onClick={createSession} disabled={creating || !bankAccountId} permission="bank_accounts:create">
            {creating ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            {t("bankAccounts.reconciliation.newSession", "New session")}
          </Button>
        </CardContent>
      </Card>

      <div className="grid gap-4 xl:grid-cols-[260px_1fr_320px]">
        <Card className="border-slate-200 bg-white text-slate-900 shadow-sm dark:border-slate-800 dark:bg-slate-950 dark:text-slate-50">
          <CardHeader>
            <CardTitle className="text-base">{t("bankAccounts.reconciliation.sessions", "Sessions")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {sessions.map((session) => (
              <button
                key={session._id}
                onClick={() => setActiveSessionId(session._id)}
                className={`w-full rounded border p-3 text-left text-sm ${activeSessionId === session._id ? "border-blue-500 bg-blue-50 text-blue-950 dark:bg-blue-950/50 dark:text-blue-50" : "border-slate-200 bg-white text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-50"}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span>{new Date(session.periodStart).toLocaleDateString(locale)} - {new Date(session.periodEnd).toLocaleDateString(locale)}</span>
                  <StatusBadge status={session.status} />
                </div>
                {!bankAccountId && (
                  <div className="mt-1 text-slate-500">
                    {session.bankAccountId?.name || session.bankAccountId?.bankName || t("bankAccount.details", "Bank account")}
                  </div>
                )}
                <div className="mt-2 text-slate-500">{t("bankAccounts.reconciliation.difference", "Difference")} {money(session.adjustedBookBalance - session.adjustedBankBalance)}</div>
              </button>
            ))}
            {!sessions.length && <p className="text-sm text-slate-500">{t("bankAccounts.reconciliation.noSessions", "No reconciliation sessions yet.")}</p>}
            {sessionPages > 1 && (
              <PaginationControls page={sessionPage} pages={sessionPages} onPageChange={(nextPage) => {
                setSessionPage(nextPage);
                setActiveSessionId("");
              }} label="Session pagination" />
            )}
          </CardContent>
        </Card>

        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <Select value={filter} onValueChange={(value) => { setFilter(value); setStatementPage(1); setBookPage(1); setSelectedStatement(""); setSelectedBook(""); }}>
              <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t("common.all", "All")}</SelectItem>
                <SelectItem value="unmatched">{t("bankAccounts.reconciliation.unmatched", "Unmatched")}</SelectItem>
                <SelectItem value="matched">{t("bankAccounts.reconciliation.matched", "Matched")}</SelectItem>
              </SelectContent>
            </Select>
            <Button variant="outline" onClick={autoMatch} disabled={!activeSessionId || activeSession?.status === "locked"} permission="bank_accounts:update">{t("bankAccounts.reconciliation.autoMatch", "Auto-match")}</Button>
            <Button onClick={matchSelected} disabled={!selectedBook || !selectedStatement || activeSession?.status === "locked"} permission="bank_accounts:update">
              <LinkIcon className="mr-2 h-4 w-4" /> {t("bankAccounts.reconciliation.match", "Match")}
            </Button>
            <label className="inline-flex cursor-pointer items-center rounded-md border px-3 py-2 text-sm">
              <Upload className="mr-2 h-4 w-4" />
              {t("bankAccounts.actions.importCSV", "Import CSV")}
              <input className="hidden" type="file" accept=".csv,text/csv" onChange={(event) => importCsv(event.target.files?.[0])} />
            </label>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <TransactionPanel
              title={t("bankAccounts.reconciliation.bankStatementTransactions", "Bank statement transactions")}
              currencyCode={account?.currencyCode || "RWF"}
              items={statementTx}
              selected={selectedStatement}
              onSelect={setSelectedStatement}
              side="statement"
              page={statementPage}
              pages={statementPages}
              onPageChange={(nextPage) => { setSelectedStatement(""); setStatementPage(nextPage); }}
            />
            <TransactionPanel
              title={t("bankAccounts.reconciliation.bookTransactions", "Book transactions")}
              currencyCode={account?.currencyCode || "RWF"}
              items={bookTx}
              selected={selectedBook}
              onSelect={setSelectedBook}
              side="book"
              page={bookPage}
              pages={bookPages}
              onPageChange={(nextPage) => { setSelectedBook(""); setBookPage(nextPage); }}
            />
          </div>
        </div>

        <Card className="border-slate-200 bg-white text-slate-900 shadow-sm dark:border-slate-800 dark:bg-slate-950 dark:text-slate-50">
          <CardHeader>
            <CardTitle className="text-base">{t("bankAccounts.reconciliation.summary", "Summary")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <SummaryLine currencyCode={account?.currencyCode || "RWF"} label={t("bankAccounts.reconciliation.closingBookBalance", "Closing book balance")} value={summary?.closingBookBalance} />
            <SummaryLine currencyCode={account?.currencyCode || "RWF"} label={t("bankAccounts.reconciliation.unrecordedCredits", "Add: unrecorded bank credits")} value={summary?.unrecordedBankCredits} />
            <SummaryLine currencyCode={account?.currencyCode || "RWF"} label={t("bankAccounts.reconciliation.unrecordedCharges", "Less: unrecorded bank charges")} value={-Number(summary?.unrecordedBankCharges || 0)} />
            <SummaryLine currencyCode={account?.currencyCode || "RWF"} label={t("bankAccounts.reconciliation.adjustedBookBalance", "Adjusted book balance")} value={summary?.adjustedBookBalance} strong />
            <div className="border-t pt-3" />
            <SummaryLine currencyCode={account?.currencyCode || "RWF"} label={t("bankAccounts.reconciliation.closingStatementBalance", "Closing statement balance")} value={summary?.closingStatementBalance} />
            <SummaryLine currencyCode={account?.currencyCode || "RWF"} label={t("bankAccounts.reconciliation.depositsInTransit", "Add: deposits in transit")} value={summary?.outstandingDeposits} />
            <SummaryLine currencyCode={account?.currencyCode || "RWF"} label={t("bankAccounts.reconciliation.outstandingChecks", "Less: outstanding checks")} value={-Number(summary?.outstandingChecks || 0)} />
            <SummaryLine currencyCode={account?.currencyCode || "RWF"} label={t("bankAccounts.reconciliation.adjustedBankBalance", "Adjusted bank balance")} value={summary?.adjustedBankBalance} strong />
            <div className="border-t pt-3" />
            <SummaryLine currencyCode={account?.currencyCode || "RWF"} label={t("bankAccounts.reconciliation.difference", "Difference")} value={summary?.difference} strong />
            {summary?.isBalanced ? (
              <Badge className="bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200"><Check className="mr-1 h-3 w-3" /> {t("bankAccounts.reconciliation.balanced", "Balanced")}</Badge>
            ) : (
              <Badge className="bg-amber-50 text-amber-700 ring-1 ring-amber-200">{t("bankAccounts.reconciliation.notBalanced", "Not balanced")}</Badge>
            )}
            <div className="flex flex-col gap-2 pt-2">
              <Button onClick={complete} disabled={!summary?.isBalanced || activeSession?.status !== "in_progress"} permission="bank_accounts:update">{t("bankAccounts.reconciliation.complete", "Complete reconciliation")}</Button>
              <Button variant="outline" onClick={lock} disabled={activeSession?.status !== "completed"} permission="bank_accounts:update"><Lock className="mr-2 h-4 w-4" /> {t("bankAccounts.reconciliation.lockSession", "Lock session")}</Button>
              <Button variant="outline" onClick={() => window.print()} disabled={!activeSessionId}><FileDown className="mr-2 h-4 w-4" /> {t("bankAccounts.reconciliation.printReport", "Print report")}</Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );

  return embedded ? content : <Layout>{content}</Layout>;
}

function PaginationControls({ page, pages, onPageChange, label }: { page: number; pages: number; onPageChange: (page: number) => void; label: string }) {
  const { t } = useTranslation();
  return (
    <div className="flex items-center justify-between gap-2 pt-2" aria-label={label}>
      <Button variant="outline" size="sm" aria-label={t("common.previous", "Previous page")}  onClick={() => onPageChange(Math.max(1, page - 1))} disabled={page <= 1}>
        <ChevronLeft className="mr-1 h-4 w-4" />
      </Button>
      <span className="text-xs text-slate-500">{page} / {pages}</span>
      <Button variant="outline" size="sm" aria-label={t("common.next", "Next page")}  onClick={() => onPageChange(Math.min(pages, page + 1))} disabled={page >= pages}>
        <ChevronRight className="ml-1 h-4 w-4" />
      </Button>
    </div>
  );
}

function SummaryLine({ label, value, strong = false, currencyCode }: { label: string; value: any; strong?: boolean; currencyCode: string }) {
  const { i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || i18n.language;
  const { formatCurrency: formatDisplayCurrency } = useCurrency();
  const formatCurrency = (amount: number, currency: string) => formatDisplayCurrency(amount, currency, locale);
  return (
    <div className={`flex items-center justify-between gap-3 ${strong ? "font-semibold" : ""}`}>
      <span>{label}</span>
      <span>{formatCurrency(Number(value || 0), currencyCode)}</span>
    </div>
  );
}

function TransactionPanel({
  title,
  currencyCode,
  items,
  selected,
  onSelect,
  side,
  page,
  pages,
  onPageChange,
}: {
  title: string;
  currencyCode: string;
  items: any[];
  selected: string;
  onSelect: (id: string) => void;
  side: "statement" | "book";
  page: number;
  pages: number;
  onPageChange: (page: number) => void;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || i18n.language;
  const { formatCurrency: formatDisplayCurrency } = useCurrency();
  const formatCurrency = (amount: number, currency: string) => formatDisplayCurrency(amount, currency, locale);
  return (
    <Card className="border-slate-200 bg-white text-slate-900 shadow-sm dark:border-slate-800 dark:bg-slate-950 dark:text-slate-50">
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
      </CardHeader>
      <CardContent className="max-h-[560px] overflow-auto p-0">
        <div className="space-y-2 p-3 lg:hidden">
          {items.map((item) => {
            const id = item._id;
            const amount = side === "statement" ? Number(item.credit || item.debit || 0) : Number(item.amount || 0);
            const status = side === "statement" ? item.matchStatus : item.reconciliationStatus === "reconciled" ? "matched" : "unmatched";
            return (
              <button key={id} type="button" onClick={() => status === "matched" ? undefined : onSelect(id)} disabled={status === "matched"}
                className={`w-full rounded-xl border p-3 text-left transition ${selected === id ? "border-blue-400 bg-blue-50 dark:bg-blue-950/30" : "border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"} ${status === "matched" ? "opacity-70" : "active:scale-[.99]"}`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs text-slate-500">{new Date(item.date).toLocaleDateString(locale)}</p>
                    <p className="mt-1 truncate text-sm font-medium">{item.description || "—"}</p>
                    <p className="mt-1 truncate text-xs text-slate-500">{item.reference || item.referenceNumber || item.sourceReference || t("bankAccounts.reconciliation.noReference", "No reference")}</p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-sm font-semibold">{formatCurrency(amount, currencyCode)}</p>
                    <Badge variant="outline" className="mt-1">{status === "matched" ? t("bankAccounts.reconciliation.matched", "Matched") : t("bankAccounts.reconciliation.unmatched", "Unmatched")}</Badge>
                  </div>
                </div>
              </button>
            );
          })}
          {!items.length && <p className="py-8 text-center text-sm text-slate-500">{t("bankAccounts.noTransactions", "No transactions found")}</p>}
        </div>
        <div className="hidden lg:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("bankAccount.date", "Date")}</TableHead>
              <TableHead>{t("bankAccount.description", "Description")}</TableHead>
              <TableHead className="text-right">{t("bankAccount.amount", "Amount")}</TableHead>
              <TableHead>{t("bankAccounts.table.status", "Status")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((item) => {
              const id = item._id;
              const amount = side === "statement" ? Number(item.credit || item.debit || 0) : Number(item.amount || 0);
              const status = side === "statement" ? item.matchStatus : item.reconciliationStatus === "reconciled" ? "matched" : "unmatched";
              return (
                <TableRow
                  key={id}
                  onClick={() => status === "matched" ? undefined : onSelect(id)}
                  className={`${selected === id ? "bg-blue-50" : ""} ${status !== "matched" ? "cursor-pointer" : "opacity-70"}`}
                >
                  <TableCell className="whitespace-nowrap">{new Date(item.date).toLocaleDateString(locale)}</TableCell>
                  <TableCell>
                    <div className="max-w-[280px] truncate">{item.description}</div>
                    <div className="text-xs text-slate-500">{item.reference || item.referenceNumber || item.sourceReference}</div>
                  </TableCell>
                  <TableCell className="text-right">{formatCurrency(amount, currencyCode)}</TableCell>
                  <TableCell>
                    <Badge variant="outline">{status === "matched" ? t("bankAccounts.reconciliation.matched", "Matched") : t("bankAccounts.reconciliation.unmatched", "Unmatched")}</Badge>
                  </TableCell>
                </TableRow>
              );
            })}
            {!items.length && (
              <TableRow>
                <TableCell colSpan={4} className="py-8 text-center text-slate-500">No transactions found.</TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
        </div>
        {pages > 1 && <div className="px-4 pb-3"><PaginationControls page={page} pages={pages} onPageChange={onPageChange} label={`${title} pagination`} /></div>}
      </CardContent>
    </Card>
  );
}
