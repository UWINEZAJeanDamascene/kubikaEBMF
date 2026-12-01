import { useState } from "react";
import { useParams, useNavigate } from "react-router";
import { Layout } from "../../layout/Layout";
import { Button } from "@/app/components/ui/button";
import { Input } from "@/app/components/ui/input";
import { Label } from "@/app/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/app/components/ui/card";
import { Badge } from "@/app/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/app/components/ui/select";
import { projectsApi, timesheetsApi } from "@/lib/api";
import { useAuthStore } from "@/store/authStore";
import { toast } from "sonner";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ArrowLeft, CheckCircle, XCircle, Pencil, Loader2, Calendar, Send, PencilLine } from "lucide-react";

const INTERNAL_TIME_CODES = [
  { value: "leave", key: "internal_leave" },
  { value: "administration", key: "internal_administration" },
  { value: "training", key: "internal_training" },
  { value: "other", key: "internal_other" },
];

function allocationLabel(allocation: { projectTaskId?: string | null; internalCode?: string | null } | undefined, tasks: any[], t: (key: string, options?: any) => string) {
  if (allocation?.projectTaskId) {
    return tasks.find((task) => task._id === allocation.projectTaskId)?.name || t("timesheets.task_with_id", { id: allocation.projectTaskId });
  }
  if (allocation?.internalCode) {
    const code = INTERNAL_TIME_CODES.find((item) => item.value === allocation.internalCode);
    return code ? t(`timesheets.${code.key}`) : allocation.internalCode;
  }
  return t("timesheets.unallocated");
}

export default function TimesheetDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const user = useAuthStore((state) => state.user);
  const [correction, setCorrection] = useState<{
    lineIndex: number;
    projectTaskId: string;
    internalCode: string;
    reason: string;
  } | null>(null);

  const { data, isLoading, refetch } = useQuery({
    queryKey: ["timesheet", id],
    queryFn: async () => {
      const res = await timesheetsApi.getById(id!);
      return res.data;
    },
  });

  const { data: projectTasks } = useQuery({
    queryKey: ["project-tasks", "timesheet"],
    queryFn: async () => (await projectsApi.getAll({ type: "task" })).data || [],
  });

  const { data: allocationAudit, refetch: refetchAllocationAudit } = useQuery({
    queryKey: ["timesheet-allocation-audit", id],
    queryFn: async () => (await timesheetsApi.getAllocationAudit(id!)).data,
    enabled: Boolean(id),
  });

  const roleNames = [user?.role, ...(user?.roles || [])]
    .map((role) => typeof role === "string" ? role : role?.name || "")
    .map((role) => role.toLowerCase());
  const canCorrectAllocation = roleNames.some((role) =>
    ["admin", "accountant", "finance", "finance_manager", "project_controller"].includes(role),
  ) || (user?.permissions || []).some((permission) =>
    ["timesheets.correct", "timesheets:correct"].includes(permission),
  );
  const canViewCostingFormula = roleNames.some((role) =>
    ["admin", "accountant", "finance", "finance_manager"].includes(role),
  );

  const { data: costingFormula } = useQuery({
    queryKey: ["timesheet-costing-formula", id],
    queryFn: async () => (await timesheetsApi.getCostingFormula(id!)).data,
    enabled: Boolean(id && data?.status === "approved" && canViewCostingFormula),
  });

  const approveMutation = useMutation({
    mutationFn: () => timesheetsApi.approve(id!),
    onSuccess: () => { toast.success(t("timesheets.approved_success")); refetch(); },
    onError: (err: any) => toast.error(err.message || t("timesheets.approval_failed")),
  });

  const rejectMutation = useMutation({
    mutationFn: () => timesheetsApi.reject(id!),
    onSuccess: () => { toast.success(t("timesheets.rejected_success")); refetch(); },
    onError: (err: any) => toast.error(err.message || t("timesheets.rejection_failed")),
  });

  const submitMutation = useMutation({
    mutationFn: () => timesheetsApi.submit(id!),
    onSuccess: () => { toast.success(t("timesheets.submitted_success")); refetch(); },
    onError: (err: any) => toast.error(err.message || t("timesheets.submit_failed")),
  });

  const correctMutation = useMutation({
    mutationFn: () => timesheetsApi.correctAllocation(id!, {
      lineIndex: correction!.lineIndex,
      projectTaskId: correction!.projectTaskId || undefined,
      internalCode: correction!.projectTaskId ? undefined : correction!.internalCode as "leave" | "administration" | "training" | "other",
      reason: correction!.reason.trim(),
    }),
    onSuccess: () => {
      toast.success(t("timesheets.allocation_corrected_success"));
      setCorrection(null);
      refetch();
      refetchAllocationAudit();
    },
    onError: (err: any) => toast.error(err.message || t("timesheets.allocation_correction_failed")),
  });

  if (isLoading) {
    return (
      <Layout>
        <div className="flex justify-center py-20"><Loader2 className="h-8 w-8 animate-spin text-slate-400" /></div>
      </Layout>
    );
  }

  if (!data) {
    return (
      <Layout>
        <div className="p-6 text-center text-slate-500">{t("timesheets.not_found")}</div>
      </Layout>
    );
  }

  const statusColors: Record<string, string> = {
    draft: "bg-slate-100 text-slate-700",
    submitted: "bg-blue-50 text-blue-700",
    approved: "bg-emerald-50 text-emerald-700",
    rejected: "bg-red-50 text-red-700",
  };
  const unallocatedCount = (data.lines || []).filter((line: any) =>
    !line.projectTaskId && !line.internalCode,
  ).length;

  return (
    <Layout>
      <div className="mx-auto max-w-4xl space-y-6 p-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="icon" onClick={() => navigate("/timesheets")}><ArrowLeft className="h-5 w-5" /></Button>
            <div>
              <h1 className="text-2xl font-bold text-slate-950 dark:text-white">{data.employeeName}</h1>
              <p className="text-sm text-slate-500">{data.period?.monthName} {data.period?.year}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
              <Badge className={statusColors[data.status] || "bg-slate-100"}>{t(`timesheets.status_${data.status}`, data.status)}</Badge>
            {data.status === "submitted" && (
              <>
                <Button size="sm" variant="outline" onClick={() => rejectMutation.mutate()} disabled={rejectMutation.isPending} permission="timesheets:correct"><XCircle className="mr-1 h-4 w-4" /> {t("timesheets.reject")}</Button>
                <Button size="sm" onClick={() => approveMutation.mutate()} disabled={approveMutation.isPending || unallocatedCount > 0} permission="timesheets:correct"><CheckCircle className="mr-1 h-4 w-4" /> {t("timesheets.approve")}</Button>
              </>
            )}
            {data.status === "draft" && (
              <>
                <Button size="sm" variant="outline" onClick={() => navigate(`/timesheets/${id}/edit`)} permission="timesheets:correct"><Pencil className="mr-1 h-4 w-4" /> {t("timesheets.edit")}</Button>
                <Button size="sm" onClick={() => submitMutation.mutate()} disabled={submitMutation.isPending || unallocatedCount > 0} permission="timesheets:correct"><Send className="mr-1 h-4 w-4" /> {t("timesheets.submit")}</Button>
              </>
            )}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <Card><CardContent className="pt-6"><p className="text-sm text-slate-500">{t("timesheets.total_hours")}</p><p className="text-2xl font-bold">{data.totalHours || 0}</p></CardContent></Card>
          <Card><CardContent className="pt-6"><p className="text-sm text-slate-500">{t("timesheets.direct_hours")}</p><p className="text-2xl font-bold text-emerald-600">{data.directHours || 0}</p></CardContent></Card>
          <Card><CardContent className="pt-6"><p className="text-sm text-slate-500">{t("timesheets.indirect_hours")}</p><p className="text-2xl font-bold text-blue-600">{data.indirectHours || 0}</p></CardContent></Card>
        </div>

        {unallocatedCount > 0 && (
          <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
            {t("timesheets.unallocated_detail_warning", { count: unallocatedCount })}
          </div>
        )}

        <Card>
          <CardHeader><CardTitle className="text-base">{t("timesheets.work_entries")}</CardTitle></CardHeader>
          <CardContent>
            <div className="divide-y">
              {(data.lines || []).map((line: any, i: number) => (
                <div key={i} className="space-y-3 py-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-3">
                      <Calendar className="h-4 w-4 text-slate-400" />
                      <span className="font-medium">{line.date ? new Date(line.date).toLocaleDateString() : "—"}</span>
                      <Badge variant="outline" className="capitalize text-xs">{line.activityType ? t(`timesheets.activity_${line.activityType}`, line.activityType.replaceAll("_", " ")) : ""}</Badge>
                      {line.projectTaskId && <span className="text-xs text-slate-500">{t("timesheets.task_labor_cost", { task: (projectTasks || []).find((task: any) => task._id === line.projectTaskId)?.name || line.projectTaskId, cost: line.laborCost != null ? `${line.currencyCode || "RWF"} ${Number(line.laborCost).toLocaleString()}` : t("timesheets.labor_cost_set_on_approval") })}</span>}
                      {!line.projectTaskId && line.internalCode && <span className="text-xs text-slate-500">{t("timesheets.internal_allocation", { code: t(`timesheets.internal_${line.internalCode}`, line.internalCode) })}</span>}
                    </div>
                    <span className="font-semibold">{t("timesheets.total_hours_value", { count: line.hoursWorked })}</span>
                  </div>
                  {data.status === "approved" && canCorrectAllocation && (
                    correction?.lineIndex === i ? (
                      <div className="space-y-3 rounded-md border bg-slate-50 p-3 dark:bg-slate-900">
                        <p className="text-sm font-medium">{t("timesheets.approved_entry_locked_notice")}</p>
                        <p className="text-xs text-slate-500">{t("timesheets.allocation_correction_limits")}</p>
                        <div className="grid gap-3 sm:grid-cols-2">
                          <div className="space-y-1">
                            <Label className="text-xs">{t("timesheets.project_task")}</Label>
                            <Select
                              value={correction.projectTaskId || "__none__"}
                              onValueChange={(value) => setCorrection({ ...correction, projectTaskId: value === "__none__" ? "" : value, internalCode: "" })}
                            >
                              <SelectTrigger><SelectValue placeholder={t("timesheets.choose_project_task")} /></SelectTrigger>
                              <SelectContent>
                                <SelectItem value="__none__">{t("timesheets.no_project_task")}</SelectItem>
                                {(projectTasks || []).map((task: any) => <SelectItem key={task._id} value={task._id}>{task.wbs_code} · {task.name}</SelectItem>)}
                              </SelectContent>
                            </Select>
                          </div>
                          <div className="space-y-1">
                            <Label className="text-xs">{t("timesheets.internal_code")}</Label>
                            <Select
                              value={correction.internalCode || "__none__"}
                              onValueChange={(value) => setCorrection({ ...correction, internalCode: value === "__none__" ? "" : value, projectTaskId: "" })}
                            >
                              <SelectTrigger><SelectValue placeholder={t("timesheets.choose_internal_code")} /></SelectTrigger>
                              <SelectContent>
                                <SelectItem value="__none__">{t("timesheets.not_internal_time")}</SelectItem>
                                {INTERNAL_TIME_CODES.map((code) => <SelectItem key={code.value} value={code.value}>{t(`timesheets.${code.key}`)}</SelectItem>)}
                              </SelectContent>
                            </Select>
                          </div>
                        </div>
                        <div className="space-y-1">
                          <Label className="text-xs">{t("timesheets.correction_reason_required")}</Label>
                          <Input value={correction.reason} onChange={(event) => setCorrection({ ...correction, reason: event.target.value })} maxLength={500} />
                        </div>
                        <div className="flex gap-2">
                          <Button
                            size="sm"
                            onClick={() => correctMutation.mutate()}
                            disabled={correctMutation.isPending || !correction.reason.trim() || (!correction.projectTaskId && !correction.internalCode)}
                           permission="timesheets:correct">
                            {correctMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} {t("timesheets.save_correction")}
                          </Button>
                          <Button size="sm" variant="outline" onClick={() => setCorrection(null)}>{t("timesheets.cancel")}</Button>
                        </div>
                      </div>
                    ) : (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setCorrection({ lineIndex: i, projectTaskId: line.projectTaskId || "", internalCode: line.internalCode || "", reason: "" })}
                      >
                        <PencilLine className="mr-2 h-4 w-4" /> {t("timesheets.correct_allocation")}
                      </Button>
                    )
                  )}
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        {canViewCostingFormula && (costingFormula || []).length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">{t("timesheets.project_labor_cost_calculation")}</CardTitle>
              <p className="text-sm text-slate-500">{t("timesheets.costing_visibility_notice")}</p>
            </CardHeader>
            <CardContent className="divide-y">
              {costingFormula!.map((formula) => {
                const snapshot = formula.costingSnapshot;
                const basis = typeof snapshot?.basis === "string" ? snapshot.basis : "";
                const isManual = basis.startsWith("manual_");
                const hasFormulaDetails = isManual || (
                  basis !== "" &&
                  Number.isFinite(snapshot?.monthlyGross) &&
                  Number.isFinite(snapshot?.monthlyEmployerContributions) &&
                  Number.isFinite(snapshot?.monthlyHours) &&
                  Number.isFinite(snapshot?.agreedWeeklyHours) &&
                  typeof snapshot?.effectiveDate === "string"
                );
                return (
                  <div key={formula.lineIndex} className="space-y-1 py-3 text-sm">
                    <p className="font-medium">
                      {t("timesheets.costing_entry_summary", { entry: formula.lineIndex + 1, hours: formula.hours, currency: formula.currencyCode, amount: formula.laborCost.toLocaleString() })}
                    </p>
                    {!hasFormulaDetails ? (
                      <p className="text-slate-600 dark:text-slate-300">
                          {basis === "gross_plus_employer_contributions" ? t("timesheets.gross_plus_contributions_formula", { currency: formula.currencyCode, gross: snapshot!.monthlyGross!.toLocaleString(), contributions: snapshot!.monthlyEmployerContributions!.toLocaleString(), hours: snapshot!.monthlyHours!.toLocaleString(), rate: formula.hourlyRate.toLocaleString() }) : t("timesheets.gross_only_formula", { currency: formula.currencyCode, gross: snapshot!.monthlyGross!.toLocaleString(), hours: snapshot!.monthlyHours!.toLocaleString(), rate: formula.hourlyRate.toLocaleString() })}
                        {t("timesheets.saved_hourly_rate_unavailable", { currency: formula.currencyCode, rate: formula.hourlyRate.toLocaleString() })}
                      </p>
                    ) : isManual ? (
                      <p className="text-slate-600 dark:text-slate-300">
                        {t("timesheets.manual_hourly_rate", { basis: t("timesheets.basis_manual_employee_or_role"), currency: formula.currencyCode, rate: formula.hourlyRate.toLocaleString() })}
                      </p>
                    ) : (
                      <>
                        <p className="text-slate-600 dark:text-slate-300">
                          {basis === "gross_plus_employer_contributions" ? t("timesheets.gross_plus_contributions_formula", { currency: formula.currencyCode, gross: snapshot!.monthlyGross!.toLocaleString(), contributions: snapshot!.monthlyEmployerContributions!.toLocaleString(), hours: snapshot!.monthlyHours!.toLocaleString(), rate: formula.hourlyRate.toLocaleString() }) : t("timesheets.gross_only_formula", { currency: formula.currencyCode, gross: snapshot!.monthlyGross!.toLocaleString(), hours: snapshot!.monthlyHours!.toLocaleString(), rate: formula.hourlyRate.toLocaleString() })}
                        </p>
                        <p className="text-xs text-slate-500">
                          {t("timesheets.weekly_hours_formula", { hours: snapshot!.agreedWeeklyHours, date: snapshot!.effectiveDate })}
                        </p>
                      </>
                    )}
                    {snapshot?.salaryInputs && (
                      <p className="text-xs text-slate-500">
                        {t("timesheets.salary_inputs", { currency: formula.currencyCode, base: Number(snapshot.salaryInputs.basicSalary || 0).toLocaleString(), transport: Number(snapshot.salaryInputs.transportAllowance || 0).toLocaleString(), housing: Number(snapshot.salaryInputs.housingAllowance || 0).toLocaleString(), other: Number(snapshot.salaryInputs.otherAllowances || 0).toLocaleString(), date: snapshot.salaryInputs.salaryEffectiveDate || t("timesheets.date_unavailable") })}
                      </p>
                    )}
                    {snapshot?.employerContributionDetails && (
                      <p className="text-xs text-slate-500">
                        {t("timesheets.employer_contributions", { currency: formula.currencyCode, pension: Number(snapshot.employerContributionDetails.rssbEmployerPension || 0).toLocaleString(), pensionRate: Number((snapshot.employerContributionDetails.rates?.pensionEmployerRate || 0) * 100).toLocaleString(), maternity: Number(snapshot.employerContributionDetails.rssbEmployerMaternity || 0).toLocaleString(), maternityRate: Number((snapshot.employerContributionDetails.rates?.maternityEmployerRate || 0) * 100).toLocaleString(), hazard: Number(snapshot.employerContributionDetails.occupationalHazard || 0).toLocaleString(), hazardRate: Number((snapshot.employerContributionDetails.rates?.occupationalHazardEmployerRate || 0) * 100).toLocaleString(), date: snapshot.employerContributionDetails.ruleEffectiveDate || t("timesheets.date_unavailable") })}
                      </p>
                    )}
                    {snapshot?.policy?.effectiveDate && (
                      <p className="text-xs text-slate-500">
                        {t("timesheets.costing_policy", { id: snapshot.policy.id || t("timesheets.legacy_policy"), date: snapshot.policy.effectiveDate })}
                      </p>
                    )}
                  </div>
                );
              })}
            </CardContent>
          </Card>
        )}

        {(allocationAudit || []).length > 0 && (
          <Card>
            <CardHeader><CardTitle className="text-base">{t("timesheets.allocation_correction_history")}</CardTitle></CardHeader>
            <CardContent>
              <div className="divide-y">
                {allocationAudit!.map((event) => (
                  <div key={event.id} className="space-y-1 py-3 text-sm">
                    <p className="font-medium">
                      {t("timesheets.correction_audit_entry", { entry: Number(event.changes.lineIndex ?? 0) + 1, date: event.changes.date ? new Date(event.changes.date).toLocaleDateString() : t("timesheets.date_unavailable"), hours: event.changes.hoursWorked ?? "?" })}
                    </p>
                    <p className="text-slate-600 dark:text-slate-300">
                      {allocationLabel(event.changes.before, projectTasks || [], t)}
                      {" → "}
                      {allocationLabel(event.changes.after, projectTasks || [], t)}
                    </p>
                    <p className="text-slate-600 dark:text-slate-300">{t("timesheets.reason_value", { reason: event.changes.reason || t("timesheets.not_recorded") })}</p>
                    <p className="text-xs text-slate-500">
                      {t("timesheets.audit_changed_by", { actor: event.actorName || event.actorUserId || t("timesheets.unknown_user"), date: new Date(event.changes.correctedAt || event.createdAt).toLocaleString() })}
                    </p>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </Layout>
  );
}
