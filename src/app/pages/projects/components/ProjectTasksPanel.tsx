import { useTranslation } from "react-i18next";
import { useEffect, useState } from "react";
import { projectsApi, type Project, type ProjectSetupOptions } from "@/lib/api";
import { Button } from "@/app/components/ui/button";
import { Input } from "@/app/components/ui/input";
import { Label } from "@/app/components/ui/label";
import { Textarea } from "@/app/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/app/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/app/components/ui/dialog";
import { Badge } from "@/app/components/ui/badge";
import { toast } from "sonner";
import { Plus, Pencil, RefreshCw, CheckCircle2 } from "lucide-react";
import { ProjectTaskCompletionDialog } from "./ProjectTaskCompletionDialog";

type TaskDraft = {
  name: string;
  description: string;
  manager_id: string;
  status: Project["status"];
  priority: Project["priority"];
  start_date: string;
  end_date: string;
  estimated_hours: number;
  actual_hours: number;
  progress_percent: number;
  acceptance_criteria: string;
  depends_on_ids: string[];
};

const blankTask = (): TaskDraft => ({
  name: "", description: "", manager_id: "", status: "planned", priority: "medium",
  start_date: "", end_date: "", estimated_hours: 0, actual_hours: 0,
  progress_percent: 0, acceptance_criteria: "", depends_on_ids: [],
});

const dateInput = (value?: string) => value ? new Date(value).toISOString().slice(0, 10) : "";

export default function ProjectTasksPanel({ project }: { project: Project }) {
  const { t } = useTranslation();
  const [tasks, setTasks] = useState<Project[]>([]);
  const [setup, setSetup] = useState<ProjectSetupOptions | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Project | null>(null);
  const [draft, setDraft] = useState<TaskDraft>(blankTask());
  const [completionTask, setCompletionTask] = useState<Project | null>(null);
  const [hoursDialogMode, setHoursDialogMode] = useState<"complete" | "record">("complete");
  const hourBasedProgress = draft.estimated_hours > 0 && draft.actual_hours > 0;
  const displayedProgress = hourBasedProgress
    ? Math.min(100, Math.round(draft.actual_hours / draft.estimated_hours * 10000) / 100)
    : draft.progress_percent;

  const refresh = async () => {
    try {
      setLoading(true);
      const [taskResponse, setupResponse] = await Promise.all([projectsApi.getTasks(project._id), projectsApi.getSetupOptions()]);
      setTasks(taskResponse.data || []);
      setSetup(setupResponse.data);
    } catch (error: any) {
      toast.error(error?.message || "Could not load project tasks");
    } finally { setLoading(false); }
  };

  useEffect(() => { void refresh(); }, [project._id]);

  const openCreate = () => { setEditing(null); setDraft(blankTask()); setOpen(true); };
  const openEdit = (task: Project) => {
    setEditing(task);
    setDraft({
      name: task.name, description: task.description || "", manager_id: typeof task.manager_id === "string" ? task.manager_id : task.manager_id?._id || "",
      status: task.status, priority: task.priority, start_date: dateInput(task.start_date), end_date: dateInput(task.end_date),
      estimated_hours: task.estimated_hours || 0, actual_hours: task.actual_hours || 0, progress_percent: task.progress_percent || 0,
      acceptance_criteria: task.acceptance_criteria || "", depends_on_ids: task.depends_on_ids || [],
    });
    setOpen(true);
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!draft.name.trim()) return toast.error(t("projectUi.task_name_is_required"));
    setSaving(true);
    try {
      const payload = {
        ...draft,
        progress_percent: displayedProgress,
        manager_id: draft.manager_id || undefined,
        start_date: draft.start_date || undefined,
        end_date: draft.end_date || undefined,
        project_category: project.project_category,
        client_id: typeof project.client_id === "string" ? project.client_id : project.client_id?._id,
        currency_code: project.currency_code,
      };
      if (editing) {
        await projectsApi.update(editing._id, payload);
        toast.success(t("projectUi.task_updated"));
      } else {
        await projectsApi.createTask(project._id, payload);
        toast.success(t("projectUi.task_created"));
      }
      setOpen(false);
      await refresh();
    } catch (error: any) { toast.error(error?.response?.data?.error || error?.message || "Could not save task"); }
    finally { setSaving(false); }
  };

  const setStatus = async (task: Project, status: Project["status"], actualHours?: number) => {
    if (status === "completed" && Number(task.timesheet_hours || 0) <= 0 && actualHours === undefined) {
      setHoursDialogMode("complete");
      setCompletionTask(task);
      return;
    }
    setSaving(true);
    try {
      await projectsApi.update(task._id, {
        status,
        progress_percent: status === "completed" ? 100 : task.progress_percent,
        ...(actualHours === undefined ? {} : { actual_hours: actualHours }),
      });
      await refresh();
      toast.success(status === "completed" ? t("projectUi.task_completed") : t("projectUi.task_status_updated"));
      setCompletionTask(null);
    } catch (error: any) { toast.error(error?.response?.data?.error || error?.message || "Could not update task"); }
    finally { setSaving(false); }
  };

  const recordActualHours = async (task: Project, actualHours: number) => {
    setSaving(true);
    try {
      await projectsApi.update(task._id, { actual_hours: actualHours });
      await refresh();
      setCompletionTask(null);
      toast.success(t("projectUi.actual_hours_recorded"));
    } catch (error: any) {
      toast.error(error?.response?.data?.error || error?.message || "Could not record actual hours");
    } finally {
      setSaving(false);
    }
  };

  const ownerName = (task: Project) => {
    if (!task.manager_id) return "Unassigned";
    const id = typeof task.manager_id === "string" ? task.manager_id : task.manager_id._id;
    const user = setup?.users.find((item) => item._id === id);
    return user?.name || (typeof task.manager_id === "string" ? "Assigned user" : `${task.manager_id.firstName} ${task.manager_id.lastName}`);
  };

  return <>
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><h3 className="font-semibold text-slate-950 dark:text-white">{t("projectUi.tasks")}</h3><p className="text-sm text-slate-500 dark:text-slate-400">{t("projectUi.assign_work_track_due_dates_and_estimates_and_record_completion")}</p></div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => void refresh()} permission="projects:update"><RefreshCw className="mr-2 h-4 w-4" />{t("projectUi.refresh")}</Button>
          {project.type !== "task" && <Button size="sm" onClick={openCreate}><Plus className="mr-2 h-4 w-4" />{t("projectUi.add_task")}</Button>}
        </div>
      </div>
      {loading ? <p className="py-8 text-center text-sm text-slate-500">{t("projectUi.loading_generic")}</p> : tasks.length === 0 ? (
        <div className="rounded-lg border border-dashed p-8 text-center text-sm text-slate-500 dark:border-slate-700">{t("projectUi.no_tasks_yet_add_a_task_to_start_tracking_assigned_work")}</div>
      ) : <><div className="space-y-3 xl:hidden">{tasks.map((task) => <article key={task._id} className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="text-sm font-semibold dark:text-white">{task.name}</p><p className="mt-1 font-mono text-xs text-slate-500">{task.wbs_code}</p></div><Badge variant="outline" className="shrink-0 capitalize">{t(`projects.statusValues.${task.status}`, task.status.replaceAll("_", " "))}</Badge></div>{task.depends_on_ids?.length > 0 && <p className="mt-2 text-xs text-slate-500">{t("projectUi.depends_on")} {task.depends_on_ids.length} {t("projectUi.task_s")}</p>}<div className="mt-3 grid grid-cols-2 gap-3 border-t border-slate-100 pt-3 text-xs dark:border-slate-800"><div><p className="text-slate-500">{t("projectUi.owner")}</p><p className="mt-1 text-sm dark:text-slate-200">{ownerName(task)}</p></div><div><p className="text-slate-500">{t("projectUi.due_date")}</p><p className="mt-1 text-sm dark:text-slate-200">{task.end_date ? new Date(task.end_date).toLocaleDateString() : "—"}</p></div><div><p className="text-slate-500">{t("projectUi.actual_estimated_hours")}</p><p className="mt-1 text-sm dark:text-slate-200">{task.actual_hours || 0} / {task.estimated_hours || 0}h</p>{Number(task.timesheet_hours || 0) > 0 && <p className="mt-1 text-xs text-slate-500">{Number(task.timesheet_hours).toFixed(2)}{t("projectUi.h_approved_timesheets")}</p>}</div><div><p className="text-slate-500">{t("projectUi.progress")}</p><div className="mt-2 flex items-center gap-2"><div className="h-2 flex-1 overflow-hidden rounded bg-slate-200 dark:bg-slate-700"><div className="h-full bg-blue-600" style={{width: `${Math.min(100, task.progress_percent || 0)}%`}}/></div><span className="text-xs">{Number(task.progress_percent || 0).toFixed(0)}%</span></div></div></div>{task.timesheet_labor_cost_by_currency && Object.keys(task.timesheet_labor_cost_by_currency).length > 0 && <p className="mt-2 text-xs text-slate-500">{t("projectUi.labor")} {Object.entries(task.timesheet_labor_cost_by_currency).map(([currency, amount]) => `${currency} ${Number(amount).toLocaleString()}`).join(" · ")}</p>}<div className="mt-3 flex flex-wrap gap-2 border-t border-slate-100 pt-2 dark:border-slate-800"><Button variant="outline" size="sm" className="min-h-10 flex-1" onClick={() => openEdit(task)}><Pencil className="mr-2 h-4 w-4"/>{t("projectUi.edit_task")}</Button><Button variant="outline" size="sm" className="min-h-10 flex-1" onClick={() => { setHoursDialogMode("record"); setCompletionTask(task); }} permission="projects:create">{Number(task.actual_hours || task.timesheet_hours || 0) > 0 ? t("projectUi.update_hours") : t("projectUi.record_hours")}</Button>{task.status !== "completed" && <Button variant="outline" size="sm" className="min-h-10 flex-1" onClick={() => void setStatus(task, "completed")} permission="projects:update"><CheckCircle2 className="mr-2 h-4 w-4"/>{t("projectUi.complete")}</Button>}</div></article>)}</div><div className="hidden overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800 xl:block"><table className="w-full min-w-[900px] text-sm">
        <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500 dark:bg-slate-900"><tr><th className="p-3">{t("projectUi.task")}</th><th className="p-3">{t("projectUi.owner")}</th><th className="p-3">{t("projectUi.status")}</th><th className="p-3">{t("projectUi.due")}</th><th className="p-3">{t("projectUi.hours")}</th><th className="p-3">{t("projectUi.progress")}</th><th className="p-3">{t("projectUi.actions")}</th></tr></thead>
        <tbody>{tasks.map((task) => <tr key={task._id} className="border-t border-slate-200 dark:border-slate-800">
          <td className="p-3"><div className="font-medium text-slate-950 dark:text-white">{task.name}</div><div className="font-mono text-xs text-slate-500">{task.wbs_code}</div>{task.depends_on_ids?.length > 0 && <div className="mt-1 text-xs text-slate-500">{t("projectUi.depends_on")} {task.depends_on_ids.length} {t("projectUi.task_s")}</div>}</td>
          <td className="p-3">{ownerName(task)}</td>
          <td className="p-3"><Badge variant="outline">{t(`projects.statusValues.${task.status}`, task.status.replaceAll("_", " "))}</Badge></td>
          <td className="p-3">{task.end_date ? new Date(task.end_date).toLocaleDateString() : "—"}</td>
          <td className="p-3">{task.actual_hours || 0} / {task.estimated_hours || 0}h{Number(task.timesheet_hours || 0) > 0 && <div className="mt-1 text-xs text-slate-500">{Number(task.timesheet_hours).toFixed(2)}{t("projectUi.h_approved_timesheets")}</div>}{task.timesheet_labor_cost_by_currency && Object.keys(task.timesheet_labor_cost_by_currency).length > 0 && <div className="mt-1 text-xs text-slate-500">{Object.entries(task.timesheet_labor_cost_by_currency).map(([currency, amount]) => `${currency} ${Number(amount).toLocaleString()}`).join(" · ")}</div>}</td>
          <td className="p-3"><div className="flex items-center gap-2"><div className="h-2 w-20 overflow-hidden rounded bg-slate-200 dark:bg-slate-700"><div className="h-full bg-blue-600" style={{ width: `${Math.min(100, task.progress_percent || 0)}%` }} /></div>{Number(task.progress_percent || 0).toFixed(0)}%</div></td>
          <td className="p-3"><div className="flex gap-1"><Button variant="outline" size="sm" onClick={() => openEdit(task)}><Pencil className="h-3.5 w-3.5" /></Button><Button variant="outline" size="sm" onClick={() => { setHoursDialogMode("record"); setCompletionTask(task); }} title={t("projectUi.record_actual_hours")} permission="projects:create">{Number(task.actual_hours || task.timesheet_hours || 0) > 0 ? t("projectUi.update_hours") : t("projectUi.record_hours")}</Button>{task.status !== "completed" && <Button variant="outline" size="sm" onClick={() => void setStatus(task, "completed")} title={t("projectUi.complete_task")} permission="projects:update"><CheckCircle2 className="h-3.5 w-3.5" /></Button>}</div></td>
        </tr>)}</tbody>
      </table></div></>}
    </div>

    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader><DialogTitle>{editing ? "Edit Task" : "Create Task"}</DialogTitle><DialogDescription>{t("projectUi.set_ownership_schedule_dependencies_and_completion_criteria_for_this_task")}</DialogDescription></DialogHeader>
        <form onSubmit={save} className="space-y-4">
          <div className="space-y-2"><Label>{t("projectUi.task_name")}</Label><Input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} required /></div>
          <div className="space-y-2"><Label>{t("projectUi.description")}</Label><Textarea value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} rows={2} /></div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2"><Label>{t("projectUi.assignee")}</Label><Select value={draft.manager_id || "__none__"} onValueChange={(value) => setDraft({ ...draft, manager_id: value === "__none__" ? "" : value })}><SelectTrigger><SelectValue placeholder={t("projectUi.unassigned")} /></SelectTrigger><SelectContent><SelectItem value="__none__">{t("projectUi.unassigned")}</SelectItem>{(setup?.users || []).map((user) => <SelectItem key={user._id} value={user._id}>{user.name} · {user.email}</SelectItem>)}</SelectContent></Select></div>
            <div className="space-y-2"><Label>{t("projectUi.priority")}</Label><Select value={draft.priority} onValueChange={(value: Project["priority"]) => setDraft({ ...draft, priority: value })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{["low", "medium", "high", "critical"].map((value) => <SelectItem key={value} value={value}>{value}</SelectItem>)}</SelectContent></Select></div>
            <div className="space-y-2"><Label>{t("projectUi.status")}</Label><Select value={draft.status} onValueChange={(value: Project["status"]) => setDraft({ ...draft, status: value })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{["draft", "planned", "planning", "active", "blocked", "on_hold", ...(draft.status === "completed" ? ["completed"] : []), "cancelled"].map((value) => <SelectItem key={value} value={value}>{value.replaceAll("_", " ")}</SelectItem>)}</SelectContent></Select></div>
            <div className="space-y-2">
              <Label>{t("projectUi.progress")}</Label>
              <div className="flex items-center gap-3">
                <Input
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={displayedProgress}
                  disabled={hourBasedProgress}
                  onChange={(e) => setDraft({ ...draft, progress_percent: Number(e.target.value) })}
                  aria-label={t("projectUi.task_progress_slider")}
                  className="px-0"
                />
                <Input
                  type="number"
                  min={0}
                  max={100}
                  step={1}
                  value={displayedProgress}
                  disabled={hourBasedProgress}
                  onChange={(e) => setDraft({ ...draft, progress_percent: Number(e.target.value) })}
                  aria-label={t("projectUi.task_progress_percentage")}
                  className="w-24"
                />
              </div>
              <p className="text-xs text-slate-500">
                {hourBasedProgress
                  ? "Calculated from actual hours ÷ estimated hours."
                  : "Enter actual and estimated hours to calculate progress automatically, or set it manually."}
              </p>
            </div>
            <div className="space-y-2"><Label>{t("projectUi.start_date")}</Label><Input type="date" value={draft.start_date} onChange={(e) => setDraft({ ...draft, start_date: e.target.value })} /></div>
            <div className="space-y-2"><Label>{t("projectUi.due_date")}</Label><Input type="date" min={draft.start_date || undefined} value={draft.end_date} onChange={(e) => setDraft({ ...draft, end_date: e.target.value })} /></div>
            <div className="space-y-2"><Label>{t("projectUi.estimated_hours")}</Label><Input type="number" min={0} step="0.25" value={draft.estimated_hours} onChange={(e) => setDraft({ ...draft, estimated_hours: Number(e.target.value) })} /></div>
            <div className="space-y-2"><Label>{t("projectUi.actual_hours")}</Label><Input type="number" min={0} step="0.25" value={draft.actual_hours} onChange={(e) => setDraft({ ...draft, actual_hours: Number(e.target.value) })} /></div>
          </div>
          <div className="space-y-2"><Label>{t("projectUi.depends_on")}</Label><select multiple value={draft.depends_on_ids} onChange={(e) => setDraft({ ...draft, depends_on_ids: Array.from(e.target.selectedOptions, (option) => option.value) })} className="min-h-24 w-full rounded-md border bg-background px-3 py-2 text-sm">{tasks.filter((task) => task._id !== editing?._id).map((task) => <option key={task._id} value={task._id}>{task.wbs_code} · {task.name} ({task.status})</option>)}</select><p className="text-xs text-slate-500">{t("projectUi.use_ctrl_or_command_to_select_multiple_tasks_a_task_cannot_be_completed_until_its_dependencies_are_complete")}</p></div>
          <div className="space-y-2"><Label>{t("projectUi.acceptance_criteria")}</Label><Textarea value={draft.acceptance_criteria} onChange={(e) => setDraft({ ...draft, acceptance_criteria: e.target.value })} rows={3} /></div>
          <DialogFooter><Button type="button" variant="outline" onClick={() => setOpen(false)}>{t("projectUi.cancel")}</Button><Button type="submit" disabled={saving} permission="projects:update">{saving ? "Saving…" : editing ? "Save Changes" : "Create Task"}</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
    <ProjectTaskCompletionDialog
      task={completionTask}
      saving={saving}
      mode={hoursDialogMode}
      onCancel={() => setCompletionTask(null)}
      onConfirm={(actualHours) => {
        if (!completionTask) return;
        if (hoursDialogMode === "record") void recordActualHours(completionTask, actualHours);
        else void setStatus(completionTask, "completed", actualHours);
      }}
    />
  </>;
}
