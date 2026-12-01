import { useTranslation } from "react-i18next";
import { useEffect, useState } from "react";
import { projectsApi, type Project, type ProjectMilestone, type ProjectMilestoneInput, type ProjectSetupOptions } from "@/lib/api";
import { Button } from "@/app/components/ui/button";
import { Badge } from "@/app/components/ui/badge";
import { Input } from "@/app/components/ui/input";
import { Label } from "@/app/components/ui/label";
import { Textarea } from "@/app/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/app/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/app/components/ui/dialog";
import { toast } from "sonner";
import { Plus, Pencil, RefreshCw } from "lucide-react";

const empty = (): ProjectMilestoneInput => ({
  name: "",
  description: "",
  status: "planned",
  priority: "medium",
  progress_percent: 0,
  depends_on_ids: [],
  task_ids: [],
});
const dateInput = (value?: string | null) => value ? new Date(value).toISOString().slice(0, 10) : "";

export default function ProjectMilestonesPanel({ project }: { project: Project }) {
  const { t } = useTranslation();
  const [rows, setRows] = useState<ProjectMilestone[]>([]);
  const [tasks, setTasks] = useState<Project[]>([]);
  const [setup, setSetup] = useState<ProjectSetupOptions | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<ProjectMilestone | null>(null);
  const [draft, setDraft] = useState<ProjectMilestoneInput>(empty());

  const refresh = async () => {
    setLoading(true);
    try {
      const [milestones, options, taskResponse] = await Promise.all([
        projectsApi.getMilestones(project._id),
        projectsApi.getSetupOptions(),
        projectsApi.getTasks(project._id),
      ]);
      setRows(milestones.data || []);
      setSetup(options.data);
      setTasks(taskResponse.data || []);
    } catch (error: any) {
      toast.error(error?.response?.data?.error || error?.message || "Could not load milestones");
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { void refresh(); }, [project._id]);

  const openNew = () => { setEditing(null); setDraft(empty()); setOpen(true); };
  const openExisting = (row: ProjectMilestone) => {
    setEditing(row);
    setDraft({
      name: row.name,
      description: row.description,
      assignee_id: row.assignee_id || "",
      status: row.status,
      priority: row.priority,
      due_date: dateInput(row.due_date),
      progress_percent: row.progress_percent,
      depends_on_ids: row.depends_on_ids || [],
      task_ids: row.task_ids || [],
    });
    setOpen(true);
  };

  const selectedTaskIds = draft.task_ids || [];
  const linkedProgress = (() => {
    if (!selectedTaskIds.length) return Number(draft.progress_percent || 0);
    const selectedTasks = selectedTaskIds.map((id) => tasks.find((task) => task._id === id));
    const weights = selectedTasks.map((task) => task && Number(task.estimated_hours) > 0 ? Number(task.estimated_hours) : 1);
    const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
    const earnedWeight = selectedTasks.reduce((sum, task, index) => {
      const progress = task?.status === "completed" ? 100 : task?.status === "cancelled" ? 0 : Number(task?.progress_percent || 0);
      return sum + weights[index] * progress;
    }, 0);
    return totalWeight ? Math.round(earnedWeight / totalWeight * 100) / 100 : 0;
  })();
  const toggleTask = (taskId: string, checked: boolean) => {
    setDraft({
      ...draft,
      task_ids: checked
        ? [...new Set([...selectedTaskIds, taskId])]
        : selectedTaskIds.filter((id) => id !== taskId),
    });
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!draft.name?.trim()) return toast.error(t("projectUi.milestone_name_is_required"));
    setSaving(true);
    try {
      const payload = {
        ...draft,
        progress_percent: selectedTaskIds.length ? undefined : draft.progress_percent,
        task_ids: selectedTaskIds,
        assignee_id: draft.assignee_id || null,
        due_date: draft.due_date || null,
      };
      if (editing) await projectsApi.updateMilestone(project._id, editing._id, payload);
      else await projectsApi.createMilestone(project._id, payload);
      toast.success(editing ? "Milestone updated" : "Milestone created");
      setOpen(false);
      await refresh();
    } catch (error: any) {
      toast.error(error?.response?.data?.error || error?.message || "Could not save milestone");
    } finally {
      setSaving(false);
    }
  };
  const assigneeName = (id?: string | null) => setup?.users.find((user) => user._id === id)?.name || (id ? "Assigned user" : "Unassigned");
  const toggleProgress = (progress: number) => `${Math.min(100, Math.max(0, progress)).toFixed(0)}%`;

  return <>
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-semibold text-slate-950 dark:text-white">{t("projectUi.milestones")}</h3>
          <p className="text-sm text-slate-500 dark:text-slate-400">{t("projectUi.track_key_delivery_points_owners_dependencies_and_progress")}</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => void refresh()} permission="projects:update"><RefreshCw className="mr-2 h-4 w-4" />{t("projectUi.refresh")}</Button>
          <Button size="sm" onClick={openNew}><Plus className="mr-2 h-4 w-4" />{t("projectUi.add_milestone")}</Button>
        </div>
      </div>
      {loading ? <p className="py-8 text-center text-sm text-slate-500">{t("projectUi.loading_generic")}</p> : rows.length === 0 ? (
        <div className="rounded-lg border border-dashed p-8 text-center text-sm text-slate-500 dark:border-slate-700">{t("projectUi.no_milestones_yet_add_a_delivery_point_to_track_project_progress")}</div>
      ) : <>
        <div className="space-y-3 xl:hidden">
          {rows.map((row) => (
            <article key={row._id} className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold dark:text-white">{row.name}</p>
                  {row.depends_on_ids.length > 0 && <p className="mt-1 text-xs text-slate-500">{t("projectUi.depends_on")} {row.depends_on_ids.length} {t("projectUi.milestone_s")}</p>}
                  {!!row.task_ids?.length && <p className="mt-1 text-xs text-slate-500">{t("projectUi.progress_from")} {row.task_ids.length} {t("projectUi.linked_task_s")}</p>}
                </div>
                <Badge variant="outline" className="shrink-0 capitalize">{t(`projects.statusValues.${row.status}`, row.status.replaceAll("_", " "))}</Badge>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-3 border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
                <div><p className="text-slate-500">{t("projectUi.owner")}</p><p className="mt-1 text-sm dark:text-slate-200">{assigneeName(row.assignee_id)}</p></div>
                <div><p className="text-slate-500">{t("projectUi.due_date")}</p><p className="mt-1 text-sm dark:text-slate-200">{row.due_date ? new Date(row.due_date).toLocaleDateString() : "—"}</p></div>
                <div className="col-span-2">
                  <div className="flex justify-between text-slate-500"><span>{t("projectUi.progress")}</span><span>{toggleProgress(Number(row.progress_percent))}</span></div>
                  <div className="mt-1.5 h-2 overflow-hidden rounded bg-slate-200 dark:bg-slate-700"><div className="h-full bg-violet-600" style={{ width: `${Math.min(100, Number(row.progress_percent) || 0)}%` }} /></div>
                </div>
              </div>
              <Button variant="outline" size="sm" className="mt-3 min-h-10 w-full" onClick={() => openExisting(row)}><Pencil className="mr-2 h-4 w-4" />{t("projectUi.edit_milestone")}</Button>
            </article>
          ))}
        </div>
        <div className="hidden overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800 xl:block">
          <table className="w-full min-w-[850px] text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500 dark:bg-slate-900"><tr><th className="p-3">{t("projectUi.milestone")}</th><th className="p-3">{t("projectUi.owner")}</th><th className="p-3">{t("projectUi.status")}</th><th className="p-3">{t("projectUi.due")}</th><th className="p-3">{t("projectUi.progress")}</th><th className="p-3">{t("projectUi.actions")}</th></tr></thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row._id} className="border-t border-slate-200 dark:border-slate-800">
                  <td className="p-3">
                    <div className="font-medium text-slate-950 dark:text-white">{row.name}</div>
                    {row.depends_on_ids.length > 0 && <div className="text-xs text-slate-500">{t("projectUi.depends_on")} {row.depends_on_ids.length} {t("projectUi.milestone_s")}</div>}
                    {!!row.task_ids?.length && <div className="text-xs text-slate-500">{t("projectUi.from")} {row.task_ids.length} {t("projectUi.linked_task_s")}</div>}
                  </td>
                  <td className="p-3">{assigneeName(row.assignee_id)}</td>
                  <td className="p-3 capitalize">{t(`projects.statusValues.${row.status}`, row.status.replaceAll("_", " "))}</td>
                  <td className="p-3">{row.due_date ? new Date(row.due_date).toLocaleDateString() : "—"}</td>
                  <td className="p-3">{toggleProgress(Number(row.progress_percent))}</td>
                  <td className="p-3"><Button variant="outline" size="sm" onClick={() => openExisting(row)}><Pencil className="h-3.5 w-3.5" /></Button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </>}
    </div>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{editing ? "Edit Milestone" : "Create Milestone"}</DialogTitle>
          <DialogDescription>{t("projectUi.link_tasks_to_calculate_effort_weighted_progress_automatically_confirm_completion_manually_after_the_linked_work_reaches_100")}</DialogDescription>
        </DialogHeader>
        <form onSubmit={save} className="space-y-4">
          <div className="space-y-2"><Label>{t("projectUi.name")}</Label><Input value={draft.name || ""} onChange={(e) => setDraft({ ...draft, name: e.target.value })} required /></div>
          <div className="space-y-2"><Label>{t("projectUi.description")}</Label><Textarea value={draft.description || ""} onChange={(e) => setDraft({ ...draft, description: e.target.value })} rows={2} /></div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label>{t("projectUi.assignee")}</Label>
              <Select value={draft.assignee_id || "__none__"} onValueChange={(value) => setDraft({ ...draft, assignee_id: value === "__none__" ? "" : value })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="__none__">{t("projectUi.unassigned")}</SelectItem>{(setup?.users || []).map((user) => <SelectItem key={user._id} value={user._id}>{user.name} · {user.email}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>{t("projectUi.status")}</Label>
              <Select value={draft.status || "planned"} onValueChange={(value: ProjectMilestone["status"]) => setDraft({ ...draft, status: value, progress_percent: value === "completed" ? 100 : draft.progress_percent })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{["planned", "active", "blocked", "completed", "cancelled"].map((value) => <SelectItem key={value} value={value}>{value}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>{t("projectUi.priority")}</Label>
              <Select value={draft.priority || "medium"} onValueChange={(value: ProjectMilestone["priority"]) => setDraft({ ...draft, priority: value })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{["low", "medium", "high", "critical"].map((value) => <SelectItem key={value} value={value}>{value}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-2"><Label>{t("projectUi.due_date")}</Label><Input type="date" value={draft.due_date || ""} onChange={(e) => setDraft({ ...draft, due_date: e.target.value })} /></div>
          </div>
          <div className="space-y-2">
            <Label>{t("projectUi.linked_tasks")}</Label>
            {tasks.length ? (
              <div className="max-h-52 space-y-1 overflow-y-auto rounded-md border p-2">
                {selectedTaskIds.filter((id) => !tasks.some((task) => task._id === id)).map((id) => (
                  <label key={id} className="flex cursor-pointer items-center gap-3 rounded px-2 py-2 text-sm text-amber-800 hover:bg-amber-50 dark:text-amber-300 dark:hover:bg-amber-950/30">
                    <input type="checkbox" checked onChange={(event) => toggleTask(id, event.target.checked)} className="h-4 w-4 rounded border-slate-300" />
                    <span>Unavailable linked task · {id}</span>
                  </label>
                ))}
                {tasks.map((task) => (
                  <label key={task._id} className="flex cursor-pointer items-center gap-3 rounded px-2 py-2 text-sm hover:bg-slate-50 dark:hover:bg-slate-800">
                    <input type="checkbox" checked={selectedTaskIds.includes(task._id)} disabled={task.status === "cancelled" && !selectedTaskIds.includes(task._id)} onChange={(event) => toggleTask(task._id, event.target.checked)} className="h-4 w-4 rounded border-slate-300" />
                    <span className="min-w-0 flex-1">{task.wbs_code} · {task.name}</span>
                    <span className="shrink-0 text-xs text-slate-500">{task.status === "cancelled" ? "Cancelled · " : ""}{Number(task.estimated_hours || 0) > 0 ? `${task.estimated_hours}h · ` : ""}{toggleProgress(task.status === "cancelled" ? 0 : Number(task.progress_percent || 0))}</span>
                  </label>
                ))}
              </div>
            ) : <p className="rounded-md border border-dashed p-3 text-sm text-slate-500">{t("projectUi.no_project_tasks_yet_you_can_still_track_this_milestone_manually")}</p>}
            <p className="text-xs text-slate-500">{t("projectUi.progress_uses_estimated_task_hours_as_weights_tasks_without_estimates_count_equally_project_tasks_only")}</p>
          </div>
          {selectedTaskIds.length ? (
            <div className="rounded-md bg-violet-50 p-3 text-sm text-violet-950 dark:bg-violet-950/30 dark:text-violet-100">
              {t("projectUi.automatically_calculated_progress")} <strong>{toggleProgress(linkedProgress)}</strong>{t("projectUi.to_complete_the_milestone_linked_tasks_must_first_reach_100")}
            </div>
          ) : (
            <div className="space-y-2"><Label>{t("projectUi.progress")}</Label><Input type="number" min={0} max={100} value={draft.progress_percent || 0} onChange={(e) => setDraft({ ...draft, progress_percent: Number(e.target.value) })} /><p className="text-xs text-slate-500">{t("projectUi.manual_progress_is_available_when_no_tasks_are_linked")}</p></div>
          )}
          <div className="space-y-2">
            <Label>{t("projectUi.depends_on")}</Label>
            <select multiple value={draft.depends_on_ids || []} onChange={(e) => setDraft({ ...draft, depends_on_ids: Array.from(e.target.selectedOptions, (option) => option.value) })} className="min-h-24 w-full rounded-md border bg-background px-3 py-2 text-sm">
              {rows.filter((row) => row._id !== editing?._id).map((row) => <option key={row._id} value={row._id}>{row.name} ({row.status})</option>)}
            </select>
            <p className="text-xs text-slate-500">{t("projectUi.a_milestone_cannot_be_completed_until_its_prerequisites_are_complete")}</p>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>{t("projectUi.cancel")}</Button>
            <Button type="submit" disabled={saving} permission="projects:update">{saving ? "Saving…" : editing ? "Save Changes" : "Create Milestone"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  </>;
}
