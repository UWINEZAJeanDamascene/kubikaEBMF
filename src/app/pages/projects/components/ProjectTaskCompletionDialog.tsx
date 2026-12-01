import { useTranslation } from "react-i18next";
import { useEffect, useState } from "react";
import { Button } from "@/app/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/app/components/ui/dialog";
import { Input } from "@/app/components/ui/input";
import { Label } from "@/app/components/ui/label";
import type { Project } from "@/lib/api";

type Props = {
  task: Project | null;
  saving: boolean;
  mode?: "complete" | "record";
  onCancel: () => void;
  onConfirm: (actualHours: number) => void;
};

export function ProjectTaskCompletionDialog({ task, saving, mode = "complete", onCancel, onConfirm }: Props) {
  const { t } = useTranslation();
  const [actualHours, setActualHours] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const suggestedHours = task?.actual_hours
      || task?.timesheet_hours
      || (mode === "complete" ? task?.estimated_hours : "");
    setActualHours(suggestedHours ? String(suggestedHours) : "");
    setError("");
  }, [task, mode]);

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const hours = Number(actualHours);
    if (!Number.isFinite(hours) || hours <= 0) {
      setError("Enter actual hours greater than zero.");
      return;
    }
    onConfirm(hours);
  };

  return (
    <Dialog open={Boolean(task)} onOpenChange={(open) => { if (!open && !saving) onCancel(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{mode === "record" ? "Record actual hours" : "Complete task"}</DialogTitle>
          <DialogDescription>
            {mode === "record"
              ? `Enter the total actual hours worked on ${task?.name} so far. Update this total as work continues.`
              : `${task?.name} has no approved timesheet hours. Record the actual hours worked to complete this task.`}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="task-actual-hours">{t("projectUi.actual_hours")}</Label>
            <Input
              id="task-actual-hours"
              type="number"
              min="0"
              step="0.25"
              required
              value={actualHours}
              onChange={(event) => { setActualHours(event.target.value); setError(""); }}
              autoFocus
            />
            {task && Number(task.estimated_hours || 0) > 0 && !task.actual_hours && (
              <p className="text-xs text-muted-foreground">
                {mode === "complete"
                  ? `Estimated hours: ${task.estimated_hours}. Confirm or change this to the actual hours worked.`
                  : `Estimated hours: ${task.estimated_hours}. Enter the actual hours worked so far, not the estimate unless it matches.`}
              </p>
            )}
            {error && <p className="text-sm text-destructive">{error}</p>}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onCancel} disabled={saving}>{t("projectUi.cancel")}</Button>
            <Button type="submit" disabled={saving} permission="projects:update">
              {saving ? (mode === "record" ? "Saving…" : "Completing…") : (mode === "record" ? "Save hours to date" : "Complete task")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
