import { useState } from "react";
import { useNavigate } from "react-router";
import { Layout } from "../../layout/Layout";
import { Button } from "@/app/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/app/components/ui/card";
import { Input } from "@/app/components/ui/input";
import { Badge } from "@/app/components/ui/badge";
import { Loader2, Plus, Search, ClipboardList, Send, CheckCircle, XCircle, Pencil } from "lucide-react";
import { timesheetsApi } from "@/lib/api";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useTranslation } from "react-i18next";

export default function TimesheetsListPage() {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [period, setPeriod] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  });

  const { data, isLoading } = useQuery({
    queryKey: ["timesheets", period],
    queryFn: async () => {
      const res = await timesheetsApi.getAll({ period });
      return res.data || [];
    },
  });

  const submitMutation = useMutation({
    mutationFn: (id: string) => timesheetsApi.submit(id),
    onSuccess: () => {
      toast.success(t("timesheets.submitted_success"));
      queryClient.invalidateQueries({ queryKey: ["timesheets", period] });
    },
    onError: (err: any) => toast.error(err.message || t("timesheets.submit_failed")),
  });

  const approveMutation = useMutation({
    mutationFn: (id: string) => timesheetsApi.approve(id),
    onSuccess: () => {
      toast.success(t("timesheets.approved_success"));
      queryClient.invalidateQueries({ queryKey: ["timesheets", period] });
    },
    onError: (err: any) => toast.error(err.message || t("timesheets.approval_failed")),
  });

  const rejectMutation = useMutation({
    mutationFn: (id: string) => timesheetsApi.reject(id),
    onSuccess: () => {
      toast.success(t("timesheets.rejected_success"));
      queryClient.invalidateQueries({ queryKey: ["timesheets", period] });
    },
    onError: (err: any) => toast.error(err.message || t("timesheets.rejection_failed")),
  });

  const timesheets = (data || []).filter((t: any) =>
    t.employeeName?.toLowerCase().includes(search.toLowerCase())
  );

  const statusColors: Record<string, string> = {
    draft: "bg-slate-100 text-slate-700",
    submitted: "bg-blue-50 text-blue-700",
    approved: "bg-emerald-50 text-emerald-700",
    rejected: "bg-red-50 text-red-700",
  };

  return (
    <Layout>
      <div className="mx-auto max-w-6xl space-y-6 p-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-slate-950 dark:text-white">{t("timesheets.title")}</h1>
            <p className="text-sm text-slate-500">{t("timesheets.subtitle")}</p>
          </div>
          <Button onClick={() => navigate("/timesheets/new")} permission="timesheets:correct">
            <Plus className="mr-2 h-4 w-4" /> {t("timesheets.new_timesheet")}
          </Button>
        </div>

        <div className="flex gap-3">
          <Input
            type="month"
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
            className="w-44"
          />
          <div className="relative flex-1 max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <Input
              placeholder={t("timesheets.search_employee")}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
        </div>

        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">{t("timesheets.all_timesheets")}</CardTitle></CardHeader>
          <CardContent>
            {isLoading ? (
              <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin text-slate-400" /></div>
            ) : timesheets.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-10 text-slate-400">
                <ClipboardList className="h-10 w-10 mb-2" />
                <p>{t("timesheets.no_timesheets_for_period")}</p>
              </div>
            ) : (
              <div className="divide-y">
                {timesheets.map((sheet: any) => {
                  const unallocatedCount = (sheet.lines || []).filter((line: any) =>
                    !line.projectTaskId && !line.internalCode,
                  ).length;
                  return (
                    <div key={sheet._id} className="flex items-center justify-between py-3 px-4 -mx-4 hover:bg-slate-50 dark:hover:bg-slate-900">
                      <div className="flex-1 cursor-pointer min-w-0" onClick={() => navigate(`/timesheets/${sheet._id}`)}>
                        <p className="font-medium text-slate-900 dark:text-white">{sheet.employeeName}</p>
                        <p className="text-xs text-slate-500">{sheet.period?.monthName} {sheet.period?.year} ? {t("timesheets.hours_total", { count: sheet.totalHours })}</p>
                        {unallocatedCount > 0 && <p className="text-xs text-amber-700">{t("timesheets.entries_need_allocation", { count: unallocatedCount })}</p>}
                      </div>
                      <div className="flex items-center gap-2 ml-2">
                        <span className="text-xs text-slate-500 hidden sm:inline">{t("timesheets.direct_indirect_summary", { direct: sheet.directHours || 0, indirect: sheet.indirectHours || 0 })}</span>
                        <Badge className={statusColors[sheet.status] || "bg-slate-100"}>{t(`timesheets.status_${sheet.status}`, sheet.status)}</Badge>
                        {sheet.status === "draft" && (
                          <>
                            <Button variant="ghost" size="icon" className="h-7 w-7" title={t("timesheets.edit")} onClick={(e) => { e.stopPropagation(); navigate(`/timesheets/${sheet._id}/edit`); }} permission="timesheets:correct">
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                            <Button variant="ghost" size="icon" className="h-7 w-7 text-blue-600" title={t("timesheets.submit")} onClick={(e) => { e.stopPropagation(); submitMutation.mutate(sheet._id); }} disabled={submitMutation.isPending || unallocatedCount > 0} permission="timesheets:correct">
                              <Send className="h-3.5 w-3.5" />
                            </Button>
                          </>
                        )}
                        {sheet.status === "submitted" && (
                          <>
                            <Button variant="ghost" size="icon" className="h-7 w-7 text-red-500" title={t("timesheets.reject")} onClick={(e) => { e.stopPropagation(); rejectMutation.mutate(sheet._id); }} disabled={rejectMutation.isPending} permission="timesheets:correct">
                              <XCircle className="h-3.5 w-3.5" />
                            </Button>
                            <Button variant="ghost" size="icon" className="h-7 w-7 text-emerald-600" title={t("timesheets.approve")} onClick={(e) => { e.stopPropagation(); approveMutation.mutate(sheet._id); }} disabled={approveMutation.isPending || unallocatedCount > 0} permission="timesheets:correct">
                              <CheckCircle className="h-3.5 w-3.5" />
                            </Button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </Layout>
  );
}
