import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router';
import { journalEntriesApi, JournalEntry } from '@/lib/api';
import { Layout } from '../../layout/Layout';
import {
  ArrowLeft,
  Loader2,
  CheckCircle,
  XCircle,
  RotateCcw,
  BookOpen
} from 'lucide-react';
import { Button } from '@/app/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/app/components/ui/card';
import { Badge } from '@/app/components/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableFooter,
} from '@/app/components/ui/table';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/app/components/ui/dialog';
import { Textarea } from '@/app/components/ui/textarea';
import { Label } from '@/app/components/ui/label';
import { toast } from 'sonner';
import { format } from 'date-fns';
import { useTranslation } from 'react-i18next';

export default function JournalEntryDetailPage() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [entry, setEntry] = useState<JournalEntry | null>(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);

  const [postDialogOpen, setPostDialogOpen] = useState(false);
  const [voidDialogOpen, setVoidDialogOpen] = useState(false);
  const [reverseDialogOpen, setReverseDialogOpen] = useState(false);
  const [reverseReason, setReverseReason] = useState('');

  useEffect(() => {
    if (id) fetchEntry();
  }, [id]);

  const fetchEntry = async () => {
    setLoading(true);
    try {
      const response = await journalEntriesApi.getById(id!);
      if (response.success) setEntry(response.data);
    } catch (error: any) {
      toast.error(error.message || t('journalPage.fetchError', 'Failed to load journal entries'));
    } finally {
      setLoading(false);
    }
  };

  const handlePost = async () => {
    if (!entry) return;
    setActionLoading(true);
    try {
      await journalEntriesApi.post(entry._id);
      toast.success(t('journalPage.postSuccess', 'Journal entry posted successfully'));
      setPostDialogOpen(false);
      fetchEntry();
    } catch (error: any) {
      toast.error(error.message || t('journalPage.postError', 'Failed to post journal entry'));
    } finally {
      setActionLoading(false);
    }
  };

  const handleVoid = async () => {
    if (!entry) return;
    setActionLoading(true);
    try {
      await journalEntriesApi.void(entry._id);
      toast.success(t('journalPage.voidSuccess', 'Journal entry voided'));
      setVoidDialogOpen(false);
      fetchEntry();
    } catch (error: any) {
      toast.error(error.message || t('journalPage.voidDetailError', 'Failed to void journal entry'));
    } finally {
      setActionLoading(false);
    }
  };

  const handleReverse = async () => {
    if (!entry) return;
    setActionLoading(true);
    try {
      const response = await journalEntriesApi.reverse(entry._id, reverseReason);
      toast.success(t('journalPage.reverseSuccess', 'Reversal journal entry created'));
      setReverseDialogOpen(false);
      if (response.data?._id) {
        navigate(`/journal/${response.data._id}`);
      } else {
        fetchEntry();
      }
    } catch (error: any) {
      toast.error(error.message || t('journalPage.reverseError', 'Failed to reverse journal entry'));
    } finally {
      setActionLoading(false);
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'posted': return <Badge className="bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400">{t('journalPage.statuses.posted', 'Posted')}</Badge>;
      case 'draft': return <Badge className="bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400">{t('journalPage.statuses.draft', 'Draft')}</Badge>;
      case 'voided': return <Badge className="bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400">{t('journalPage.statuses.voided', 'Voided')}</Badge>;
      case 'reversed': return <Badge className="bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-300">{t('journalPage.statuses.reversed', 'Reversed')}</Badge>;
      default: return <Badge>{t(`journalPage.statuses.${status}`, status)}</Badge>;
    }
  };

  if (loading) {
    return (
      <Layout>
        <div className="flex justify-center py-24">
          <Loader2 className="h-8 w-8 animate-spin text-slate-400" />
        </div>
      </Layout>
    );
  }

  if (!entry) {
    return (
      <Layout>
        <div className="text-center py-24 dark:bg-slate-900 min-h-screen">
          <p className="text-slate-500 dark:text-slate-400">{t('journalPage.detailNotFound', 'Journal entry not found')}</p>
          <Button variant="outline" className="mt-4 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-700" onClick={() => navigate('/journal')}>
            <ArrowLeft className="h-4 w-4 mr-2" /> {t('journalPage.backToJournal', 'Back to journal entries')}
          </Button>
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="space-y-6 bg-gray-50 dark:bg-slate-900 min-h-screen p-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <Button variant="outline" size="sm" onClick={() => navigate('/journal')} className="dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-700">
              <ArrowLeft className="h-4 w-4" />
            </Button>
            <div>
              <h1 className="text-2xl font-bold flex items-center gap-2 dark:text-white">
                <BookOpen className="h-6 w-6 text-indigo-600 dark:text-indigo-400" />
                {entry.entryNumber}
              </h1>
              <p className="text-muted-foreground dark:text-slate-400">{entry.description}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {getStatusBadge(entry.status)}
            {entry.status === 'draft' && (
              <Button onClick={() => setPostDialogOpen(true)} className="dark:bg-primary dark:text-primary-foreground">
                <CheckCircle className="h-4 w-4 mr-2" />
                {t('journalPage.postAction', 'Post entry')}
              </Button>
            )}
            {entry.status === 'posted' && (
              <>
                <Button variant="outline" onClick={() => setReverseDialogOpen(true)} className="dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-700">
                  <RotateCcw className="h-4 w-4 mr-2" />
                  {t('journalPage.reverseAction', 'Reverse entry')}
                </Button>
                <Button variant="destructive" onClick={() => setVoidDialogOpen(true)}>
                  <XCircle className="h-4 w-4 mr-2" />
                  {t('journalPage.voidAction', 'Void entry')}
                </Button>
              </>
            )}
          </div>
        </div>

        {/* Entry Details */}
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4 xl:gap-4">
          <Card className="dark:bg-slate-800">
            <CardContent className="pt-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">{t('journalPage.entryNumberLabel', 'Entry number')}</p>
              <p className="font-mono font-semibold dark:text-white">{entry.entryNumber}</p>
            </CardContent>
          </Card>
          <Card className="dark:bg-slate-800">
            <CardContent className="pt-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">{t('journalPage.date', 'Date')}</p>
              <p className="font-semibold dark:text-white">{format(new Date(entry.date), 'dd MMM yyyy')}</p>
            </CardContent>
          </Card>
          <Card className="dark:bg-slate-800">
            <CardContent className="pt-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">{t('journalPage.sourceLabel', 'Source')}</p>
              <p className="font-semibold dark:text-white">{t(`journalPage.sources.${(entry as any).sourceType || 'manual'}`, (entry as any).sourceType || 'manual')}</p>
              {(entry as any).sourceReference && (
                <p className="text-xs text-slate-400 dark:text-slate-500">{(entry as any).sourceReference}</p>
              )}
            </CardContent>
          </Card>
          <Card className="dark:bg-slate-800">
            <CardContent className="pt-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">{t('journalPage.statusLabel', 'Status')}</p>
              <p>{getStatusBadge(entry.status)}</p>
            </CardContent>
          </Card>
        </div>

        {/* Journal Lines */}
        <Card className="dark:bg-slate-800">
          <CardHeader>
            <CardTitle className="dark:text-white">{t('journalPage.journalLinesLabel', 'Journal lines')}</CardTitle>
            <CardDescription className="dark:text-slate-400">
              {t('journalPage.totalDebitText', 'Total debit')}: {entry.totalDebit.toLocaleString()} | {t('journalPage.totalCreditText', 'Total credit')}: {entry.totalCredit.toLocaleString()}
              {Math.abs(entry.totalDebit - entry.totalCredit) < 0.01 && (
                <Badge className="ml-2 bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400">{t('journalPage.balancedBadge', 'Balanced')}</Badge>
              )}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-3 xl:hidden">
              {entry.lines.map((line, idx) => (
                <div key={idx} className="rounded-xl border border-slate-200 p-3 dark:border-slate-700">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0"><p className="font-mono text-xs text-slate-500">{line.accountCode}</p><p className="mt-1 text-sm font-semibold dark:text-white">{line.accountName}</p><p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{line.description || "—"}</p></div>
                    <div className="shrink-0 text-right text-sm"><p className="text-slate-500">{t('journalPage.debit', 'Debit')}</p><p className="font-mono font-medium dark:text-white">{line.debit > 0 ? line.debit.toLocaleString() : "—"}</p><p className="mt-2 text-slate-500">{t('journalPage.credit', 'Credit')}</p><p className="font-mono font-medium dark:text-white">{line.credit > 0 ? line.credit.toLocaleString() : "—"}</p></div>
                  </div>
                </div>
              ))}
              <div className="flex justify-between rounded-lg bg-slate-50 p-3 text-sm font-semibold dark:bg-slate-900"><span>{t('journalPage.totalLabel', 'Total')}</span><span className="text-right">{t('journalPage.debit', 'Debit')} {entry.totalDebit.toLocaleString()}<br/>{t('journalPage.credit', 'Credit')} {entry.totalCredit.toLocaleString()}</span></div>
            </div>
            <div className="hidden overflow-x-auto xl:block">
            <Table>
              <TableHeader>
                <TableRow className="dark:bg-slate-700/50 dark:border-slate-600">
                  <TableHead className="dark:text-slate-200">{t('journalPage.accountCode', 'Account code')}</TableHead>
                  <TableHead className="dark:text-slate-200">{t('journalPage.accountName', 'Account name')}</TableHead>
                  <TableHead className="dark:text-slate-200">{t('journalPage.description', 'Description')}</TableHead>
                  <TableHead className="text-right dark:text-slate-200">{t('journalPage.debit', 'Debit')}</TableHead>
                  <TableHead className="text-right dark:text-slate-200">{t('journalPage.credit', 'Credit')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {entry.lines.map((line, idx) => (
                  <TableRow key={idx} className="dark:border-slate-600">
                    <TableCell className="font-mono dark:text-white">{line.accountCode}</TableCell>
                    <TableCell className="dark:text-slate-300">{line.accountName}</TableCell>
                    <TableCell className="text-slate-500 dark:text-slate-400">{line.description}</TableCell>
                    <TableCell className="text-right font-mono dark:text-slate-300">
                      {line.debit > 0 ? line.debit.toLocaleString() : ''}
                    </TableCell>
                    <TableCell className="text-right font-mono dark:text-slate-300">
                      {line.credit > 0 ? line.credit.toLocaleString() : ''}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
              <TableFooter>
                <TableRow className="font-bold bg-slate-50 dark:bg-slate-700/50 dark:border-slate-600">
                  <TableCell colSpan={3} className="dark:text-white">{t('journalPage.totalLabel', 'Total')}</TableCell>
                  <TableCell className="text-right font-mono dark:text-white">{entry.totalDebit.toLocaleString()}</TableCell>
                  <TableCell className="text-right font-mono dark:text-white">{entry.totalCredit.toLocaleString()}</TableCell>
                </TableRow>
              </TableFooter>
            </Table>
            </div>
          </CardContent>
        </Card>

        {/* Metadata */}
        {entry.notes && (
          <Card className="dark:bg-slate-800">
            <CardHeader><CardTitle className="dark:text-white">{t('journalPage.notesLabel', 'Notes')}</CardTitle></CardHeader>
            <CardContent><p className="text-sm dark:text-slate-300">{entry.notes}</p></CardContent>
          </Card>
        )}

        {/* Post Dialog */}
        <Dialog open={postDialogOpen} onOpenChange={setPostDialogOpen}>
          <DialogContent className="dark:bg-slate-800">
            <DialogHeader>
              <DialogTitle className="dark:text-white">{t('journalPage.postTitle', 'Post journal entry')}</DialogTitle>
              <DialogDescription className="dark:text-slate-400">
                {t('journalPage.postDescription', 'Posting will finalize this entry and update all account balances. This cannot be undone (use Reverse instead).')}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" onClick={() => setPostDialogOpen(false)} className="dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-700">{t('journalPage.cancel', 'Cancel')}</Button>
              <Button onClick={handlePost} disabled={actionLoading} className="dark:bg-primary dark:text-primary-foreground">
                {actionLoading ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <CheckCircle className="h-4 w-4 mr-2" />}
                {t('journalPage.postAction', 'Post entry')}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Void Dialog */}
        <Dialog open={voidDialogOpen} onOpenChange={setVoidDialogOpen}>
          <DialogContent className="dark:bg-slate-800">
            <DialogHeader>
              <DialogTitle className="dark:text-white">{t('journalPage.voidDetailTitle', 'Void journal entry')}</DialogTitle>
              <DialogDescription className="dark:text-slate-400">
                {t('journalPage.voidDetailDescription', 'Voiding will reverse all account balance adjustments for this entry.')}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" onClick={() => setVoidDialogOpen(false)} className="dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-700">{t('journalPage.cancel', 'Cancel')}</Button>
              <Button variant="destructive" onClick={handleVoid} disabled={actionLoading}>
                {actionLoading ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <XCircle className="h-4 w-4 mr-2" />}
                {t('journalPage.voidAction', 'Void entry')}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Reverse Dialog */}
        <Dialog open={reverseDialogOpen} onOpenChange={setReverseDialogOpen}>
          <DialogContent className="dark:bg-slate-800">
            <DialogHeader>
              <DialogTitle className="dark:text-white">{t('journalPage.reverseTitle', 'Reverse journal entry')}</DialogTitle>
              <DialogDescription className="dark:text-slate-400">
                {t('journalPage.reverseDescription', 'This will create a new entry that reverses all debits and credits.')}
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-2">
              <Label htmlFor="reason" className="dark:text-slate-200">{t('journalPage.reason', 'Reason for reversal')}</Label>
              <Textarea
                id="reason"
                value={reverseReason}
                onChange={(e) => setReverseReason(e.target.value)}
                placeholder={t('journalPage.optionalReason', 'Optional reason...')}
                className="dark:bg-slate-700 dark:text-white dark:border-slate-600"
              />
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setReverseDialogOpen(false)} className="dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-700">{t('journalPage.cancel', 'Cancel')}</Button>
              <Button onClick={handleReverse} disabled={actionLoading} className="dark:bg-primary dark:text-primary-foreground">
                {actionLoading ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <RotateCcw className="h-4 w-4 mr-2" />}
                {t('journalPage.reverseAction', 'Reverse entry')}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </Layout>
  );
}
