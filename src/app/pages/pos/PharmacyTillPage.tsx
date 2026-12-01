import { useMemo, useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ClipboardCheck, ClipboardList, FilePlus2, Pill, Printer, Search, Settings2, ShieldAlert, UserRound, X } from "lucide-react";
import { useNavigate } from "react-router";
import { toast } from "sonner";
import { usePosAuth } from "@/app/pos-auth/PosAuthProvider";
import { buildPosAuthPath } from "@/app/pos-auth/posAuthNavigation";
import {
  cancelPharmacyPrescription,
  createPharmacyPatient,
  createPharmacyPrescription,
  getPharmacyPatientClinicalProfile,
  getPharmacyPrescriptionLabel,
  getPharmacyPrescriptionScan,
  getPharmacyPrescriptionSafetyCheck,
  holdPharmacyPrescription,
  listPharmacyPrescriptions,
  listPharmacyDrugInteractionRules,
  requestPharmacyRefill,
  reviewPharmacyPrescription,
  savePharmacyDrugInteractionRule,
  updatePharmacyPatientClinicalProfile,
  uploadPharmacyPrescriptionScan,
  searchPharmacyPrescriptionProducts,
  searchPharmacyPatients,
  type PharmacyMedicineRecord,
  type PharmacyDrugInteractionRule,
  type PharmacyPatientClinicalProfile,
  type PharmacyPatientRecord,
  type PharmacyPrescriptionRecord,
  type PharmacyPrescriptionLabel,
} from "@/services/posAuthService";

type WorkflowError = Error & { data?: { errors?: Array<{ field?: string; message?: string }> } };

function errorMessages(error: unknown): string[] {
  if (!(error instanceof Error)) return ["The action could not be completed. Try again."];
  const details = (error as WorkflowError).data?.errors || [];
  return [error.message, ...details.map((detail) => `${detail.field ? `${detail.field}: ` : ""}${detail.message}`)];
}

function statusLabel(status: PharmacyPrescriptionRecord["status"]): string {
  return ({
    pending_review: "Needs pharmacist review",
    approved: "Approved to dispense",
    on_hold: "On hold",
    partially_dispensed: "Partially dispensed",
    dispensed: "Dispensed",
    cancelled: "Cancelled",
    rejected: "Rejected",
  })[status];
}

const fieldClass = "h-11 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none focus:border-cyan-600 focus:ring-2 focus:ring-cyan-600/20";
const textAreaClass = "min-h-20 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-cyan-600 focus:ring-2 focus:ring-cyan-600/20";
const primaryButtonClass = "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-cyan-700 px-4 py-2 text-sm font-semibold text-white hover:bg-cyan-800 disabled:cursor-not-allowed disabled:opacity-50";
const secondaryButtonClass = "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-border bg-background px-4 py-2 text-sm font-semibold text-foreground hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50";
const dispensingLabelCopy = {
  en: { patient: "Patient", prescription: "Prescription", fill: "Fill", prescriber: "Prescriber", dosage: "Dosage instructions (as prescribed)", quantity: "Quantity", pharmacist: "Pharmacist", keep: "Keep this label with the supplied medicine." },
  fr: { patient: "Patient", prescription: "Ordonnance", fill: "Délivrance", prescriber: "Prescripteur", dosage: "Instructions de prise (selon l’ordonnance)", quantity: "Quantité", pharmacist: "Pharmacien", keep: "Conservez cette étiquette avec le médicament délivré." },
  rw: { patient: "Umurwayi", prescription: "Ibaruwa y’imiti", fill: "Itangwa", prescriber: "Muganga wayanditse", dosage: "Uko umuti ukoreshwa (nk’uko byanditswe)", quantity: "Ingano", pharmacist: "Umufarumasiye", keep: "Bika iki kirango hamwe n’umuti watanzwe." },
} as const;

export default function PharmacyTillPage() {
  const { binding, session, sessionToken, can, refreshSession } = usePosAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const enabled = Boolean(binding && sessionToken && session?.status === "active");
  const canView = can("pharmacy.prescription.view");
  const canCapture = can("pharmacy.prescription.capture");
  const canReview = can("pharmacy.dispensing.review");
  const canViewPatients = can("pharmacy.patient.view");
  const canSearchMedicines = can("pharmacy.till.sell");
  const [refreshingPermissions, setRefreshingPermissions] = useState(false);
  const [patientSearch, setPatientSearch] = useState("");
  const [patientDraftOpen, setPatientDraftOpen] = useState(false);
  const [patientName, setPatientName] = useState("");
  const [patientPhone, setPatientPhone] = useState("");
  const [patientBirthDate, setPatientBirthDate] = useState("");
  const [selectedPatient, setSelectedPatient] = useState<PharmacyPatientRecord | null>(null);
  const [clinicalProfileDraft, setClinicalProfileDraft] = useState<Omit<PharmacyPatientClinicalProfile, "id"> | null>(null);
  const [allergyName, setAllergyName] = useState("");
  const [allergyReaction, setAllergyReaction] = useState("");
  const [allergySeverity, setAllergySeverity] = useState<"UNKNOWN" | "MILD" | "MODERATE" | "SEVERE">("UNKNOWN");
  const [currentMedicineName, setCurrentMedicineName] = useState("");
  const [currentMedicineIngredients, setCurrentMedicineIngredients] = useState("");
  const [interactionDraft, setInteractionDraft] = useState({ ingredientA: "", ingredientB: "", severity: "MODERATE" as PharmacyDrugInteractionRule["severity"], description: "", recommendedAction: "", sourceReference: "" });
  const [medicineSearch, setMedicineSearch] = useState("");
  const [selectedMedicine, setSelectedMedicine] = useState<PharmacyMedicineRecord | null>(null);
  const [dosageInstructions, setDosageInstructions] = useState("");
  const [prescribedQuantity, setPrescribedQuantity] = useState("1");
  const [substitutionAllowed, setSubstitutionAllowed] = useState(false);
  const [draftLines, setDraftLines] = useState<Array<{
    medicine: PharmacyMedicineRecord;
    dosageInstructions: string;
    prescribedQuantity: string;
    substitutionAllowed: boolean;
  }>>([]);
  const [prescriptionNumber, setPrescriptionNumber] = useState("");
  const [prescriberName, setPrescriberName] = useState("");
  const [prescriberLicense, setPrescriberLicense] = useState("");
  const [issueDate, setIssueDate] = useState(new Date().toISOString().slice(0, 10));
  const [expiryDate, setExpiryDate] = useState("");
  const [refillsAuthorized, setRefillsAuthorized] = useState("0");
  const [prescriptionScan, setPrescriptionScan] = useState<File | null>(null);
  const [selectedPrescriptionId, setSelectedPrescriptionId] = useState<string | null>(null);
  const [reviewNote, setReviewNote] = useState("");
  const [actionReason, setActionReason] = useState("");
  const [controlledReference, setControlledReference] = useState("");
  const [mobileSection, setMobileSection] = useState<"capture" | "queue" | "review">("queue");
  const mobileScrollRef = useRef<HTMLDivElement>(null);
  const [dispenseValues, setDispenseValues] = useState<Record<string, {
    quantity: string;
    substituteProductId: string;
    substitutionReason: string;
  }>>({});
  const [workflowError, setWorkflowError] = useState<unknown>(null);
  const [lineEntryError, setLineEntryError] = useState("");
  const [printLabel, setPrintLabel] = useState<PharmacyPrescriptionLabel | null>(null);
  const [labelLanguage, setLabelLanguage] = useState<"en" | "fr" | "rw">("en");

  const refreshPharmacyPermissions = async () => {
    setRefreshingPermissions(true);
    try {
      await refreshSession();
      toast.success("POS permissions refreshed. If access is still denied, check the permissions for this cashier's POS role.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not refresh POS permissions.");
    } finally {
      setRefreshingPermissions(false);
    }
  };

  const registerKey = binding?.register.id || "";
  const prescriptionsQuery = useQuery({
    queryKey: ["pharmacyPrescriptions", binding?.companyId, registerKey],
    queryFn: () => listPharmacyPrescriptions(binding!, sessionToken!),
    enabled: enabled && canView,
    refetchInterval: 15_000,
  });
  const patientsQuery = useQuery({
    queryKey: ["pharmacyPatients", binding?.companyId, registerKey, patientSearch],
    queryFn: () => searchPharmacyPatients(patientSearch, binding!, sessionToken!),
    enabled: enabled && canViewPatients && patientSearch.trim().length >= 2 && !selectedPatient,
  });
  const medicinesQuery = useQuery({
    queryKey: ["pharmacyPrescriptionProducts", binding?.companyId, registerKey, medicineSearch],
    queryFn: () => searchPharmacyPrescriptionProducts(medicineSearch, binding!, sessionToken!),
    enabled: enabled && canSearchMedicines && medicineSearch.trim().length >= 2,
  });
  const prescriptions = prescriptionsQuery.data || [];
  const selectedPrescription = useMemo(
    () => prescriptions.find((prescription) => prescription.id === selectedPrescriptionId) || null,
    [prescriptions, selectedPrescriptionId],
  );
  const clinicalProfileQuery = useQuery({
    queryKey: ["pharmacyPatientClinicalProfile", binding?.companyId, registerKey, selectedPatient?.id],
    queryFn: () => getPharmacyPatientClinicalProfile(selectedPatient!.id, binding!, sessionToken!),
    enabled: enabled && canReview && Boolean(selectedPatient),
  });
  const safetyCheckQuery = useQuery({
    queryKey: ["pharmacyPrescriptionSafetyCheck", binding?.companyId, registerKey, selectedPrescription?.id],
    queryFn: () => getPharmacyPrescriptionSafetyCheck(selectedPrescription!.id, binding!, sessionToken!),
    enabled: enabled && canReview && Boolean(selectedPrescription),
    retry: false,
  });
  const interactionRulesQuery = useQuery({
    queryKey: ["pharmacyInteractionRules", binding?.companyId, registerKey],
    queryFn: () => listPharmacyDrugInteractionRules(binding!, sessionToken!),
    enabled: enabled && canReview,
    retry: false,
  });
  const safetyAlerts = safetyCheckQuery.data?.alerts || [];
  const safetyReviewCurrent = Boolean(
    selectedPrescription?.currentFill?.safetyAcknowledgedAt
    && selectedPrescription.currentFill.safetyCheckHash
    && selectedPrescription.currentFill.safetyCheckHash === safetyCheckQuery.data?.checkHash,
  );
  const refreshSafetyReview = Boolean(
    selectedPrescription?.currentFill
    && ["approved", "partially_dispensed"].includes(selectedPrescription.currentFill.status)
    && safetyCheckQuery.data
    && !safetyReviewCurrent,
  );
  const clinicalProfile = clinicalProfileDraft || clinicalProfileQuery.data;
  const editClinicalProfile = (change: Partial<Omit<PharmacyPatientClinicalProfile, "id">>) => {
    if (clinicalProfile) setClinicalProfileDraft({ ...clinicalProfile, ...change });
  };
  const controlledInSelection = Boolean(selectedPrescription?.lines.some(
    (line) => line.controlled && Number(dispenseValues[line.id]?.quantity || 0) > 0,
  ));
  const selectedCanDispense = Boolean(
    canReview
    && selectedPrescription?.currentFill
    && ["approved", "partially_dispensed"].includes(selectedPrescription.currentFill.status),
  );
  const refreshPrescriptions = () => queryClient.invalidateQueries({
    queryKey: ["pharmacyPrescriptions", binding?.companyId, registerKey],
  });

  const scanUploadMutation = useMutation({
    mutationFn: ({ prescriptionId, file }: { prescriptionId: string; file: File }) =>
      uploadPharmacyPrescriptionScan(prescriptionId, file, binding!, sessionToken!),
    onSuccess: async () => {
      setPrescriptionScan(null);
      setWorkflowError(null);
      await refreshPrescriptions();
      toast.success("Prescription scan attached securely.");
    },
    onError: setWorkflowError,
  });

  const patientMutation = useMutation({
    mutationFn: () => createPharmacyPatient({
      fullName: patientName,
      phone: patientPhone,
      dateOfBirth: patientBirthDate,
    }, binding!, sessionToken!),
    onSuccess: async (patient) => {
      setSelectedPatient(patient);
      setPatientSearch("");
      setPatientName("");
      setPatientPhone("");
      setPatientBirthDate("");
      setPatientDraftOpen(false);
      setWorkflowError(null);
      await queryClient.invalidateQueries({ queryKey: ["pharmacyPatients", binding?.companyId, registerKey] });
      toast.success(`Patient profile ${patient.patientCode} created.`);
    },
    onError: setWorkflowError,
  });
  const clinicalProfileMutation = useMutation({
    mutationFn: (profile: Omit<PharmacyPatientClinicalProfile, "id">) =>
      updatePharmacyPatientClinicalProfile(selectedPatient!.id, profile, binding!, sessionToken!),
    onSuccess: async () => {
      setClinicalProfileDraft(null);
      setWorkflowError(null);
      await queryClient.invalidateQueries({ queryKey: ["pharmacyPatientClinicalProfile", binding?.companyId, registerKey, selectedPatient?.id] });
      await queryClient.invalidateQueries({ queryKey: ["pharmacyPrescriptionSafetyCheck", binding?.companyId, registerKey] });
      toast.success("Patient allergy and current-medicine history saved.");
    },
    onError: setWorkflowError,
  });
  const interactionRuleMutation = useMutation({
    mutationFn: ({ rule, ruleId }: { rule: Omit<PharmacyDrugInteractionRule, "id">; ruleId?: string }) =>
      savePharmacyDrugInteractionRule(rule, binding!, sessionToken!, ruleId),
    onSuccess: async () => {
      setInteractionDraft({ ingredientA: "", ingredientB: "", severity: "MODERATE", description: "", recommendedAction: "", sourceReference: "" });
      await queryClient.invalidateQueries({ queryKey: ["pharmacyInteractionRules", binding?.companyId, registerKey] });
      await queryClient.invalidateQueries({ queryKey: ["pharmacyPrescriptionSafetyCheck", binding?.companyId, registerKey] });
      toast.success("Interaction rule saved with its source reference.");
    },
    onError: setWorkflowError,
  });
  const prescriptionMutation = useMutation({
    mutationFn: () => createPharmacyPrescription({
      patientId: selectedPatient!.id,
      prescriptionNumber,
      prescriberName,
      prescriberLicense,
      issueDate,
      expiryDate,
      refillsAuthorized: Number(refillsAuthorized),
      lines: draftLines.map((line) => ({
        productId: line.medicine.id,
        prescribedQuantity: Number(line.prescribedQuantity),
        dosageInstructions: line.dosageInstructions,
        substitutionAllowed: line.substitutionAllowed,
      })),
    }, binding!, sessionToken!),
    onSuccess: async (prescription) => {
      setSelectedPrescriptionId(prescription.id);
      setDraftLines([]);
      setPrescriptionNumber("");
      setPrescriberName("");
      setPrescriberLicense("");
      setExpiryDate("");
      setRefillsAuthorized("0");
      setWorkflowError(null);
      const scanToUpload = prescriptionScan;
      await refreshPrescriptions();
      if (scanToUpload) {
        try {
          await scanUploadMutation.mutateAsync({ prescriptionId: prescription.id, file: scanToUpload });
        } catch {
          toast.error("Prescription saved, but its scan did not upload. Select the prescription and retry the attachment.");
        }
      }
      await refreshPrescriptions();
      toast.success("Prescription saved and sent for pharmacist review.");
    },
    onError: setWorkflowError,
  });
  const reviewMutation = useMutation({
    mutationFn: ({ prescriptionId, decision }: { prescriptionId: string; decision: "approve" | "reject" }) =>
      reviewPharmacyPrescription(prescriptionId, decision, reviewNote, binding!, sessionToken!, reviewNote),
    onSuccess: async (prescription) => {
      setSelectedPrescriptionId(prescription.id);
      setReviewNote("");
      setWorkflowError(null);
      await refreshPrescriptions();
      await queryClient.invalidateQueries({ queryKey: ["pharmacyPrescriptionSafetyCheck", binding?.companyId, registerKey, prescription.id] });
      toast.success(prescription.status === "approved" ? "Pharmacist review recorded." : "Prescription rejection recorded.");
    },
    onError: setWorkflowError,
  });
  const holdMutation = useMutation({
    mutationFn: () => holdPharmacyPrescription(selectedPrescription!.id, actionReason, binding!, sessionToken!),
    onSuccess: async (prescription) => {
      setActionReason("");
      setWorkflowError(null);
      await refreshPrescriptions();
      toast.success("Prescription placed on hold.");
      setSelectedPrescriptionId(prescription.id);
    },
    onError: setWorkflowError,
  });
  const cancelMutation = useMutation({
    mutationFn: () => cancelPharmacyPrescription(selectedPrescription!.id, actionReason, binding!, sessionToken!),
    onSuccess: async (prescription) => {
      setActionReason("");
      setWorkflowError(null);
      await refreshPrescriptions();
      toast.success("Prescription cancelled. Its history remains available.");
      setSelectedPrescriptionId(prescription.id);
    },
    onError: setWorkflowError,
  });
  const refillMutation = useMutation({
    mutationFn: () => requestPharmacyRefill(selectedPrescription!.id, binding!, sessionToken!),
    onSuccess: async (fill) => {
      setWorkflowError(null);
      await refreshPrescriptions();
      toast.success(`Refill ${fill.fillNumber} requested for pharmacist review.`);
    },
    onError: setWorkflowError,
  });
  const labelMutation = useMutation({
    mutationFn: () => getPharmacyPrescriptionLabel(selectedPrescription!.id, binding!, sessionToken!, labelLanguage),
    onSuccess: (label) => {
      setPrintLabel(label);
      setWorkflowError(null);
      window.setTimeout(() => window.print(), 100);
    },
    onError: setWorkflowError,
  });

  const addPrescriptionLine = () => {
    const quantity = Number(prescribedQuantity);
    if (!selectedMedicine) {
      setLineEntryError("Select a medicine before adding a prescription line.");
      return;
    }
    if (!Number.isFinite(quantity) || quantity <= 0) {
      setLineEntryError("Enter a quantity greater than zero.");
      return;
    }
    if (!dosageInstructions.trim()) {
      setLineEntryError("Enter dosage instructions before adding this line.");
      return;
    }
    if (draftLines.some((line) => line.medicine.id === selectedMedicine.id)) {
      setLineEntryError("This medicine is already on the prescription. Update its quantity in the existing line.");
      return;
    }
    setDraftLines((lines) => [...lines, {
      medicine: selectedMedicine,
      dosageInstructions: dosageInstructions.trim(),
      prescribedQuantity,
      substitutionAllowed,
    }]);
    setSelectedMedicine(null);
    setDosageInstructions("");
    setPrescribedQuantity("1");
    setSubstitutionAllowed(false);
    setLineEntryError("");
    setWorkflowError(null);
  };

  const submitPrescription = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setWorkflowError(null);
    prescriptionMutation.mutate();
  };

  const downloadPrescriptionScan = async (prescription: PharmacyPrescriptionRecord) => {
    try {
      const blob = await getPharmacyPrescriptionScan(prescription.id, binding!, sessionToken!);
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = prescription.scan?.fileName || "prescription-scan";
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
      setWorkflowError(null);
    } catch (error) {
      setWorkflowError(error);
    }
  };

  const selectPrescriptionScan = (file: File | undefined) => {
    if (!file) return;
    if (!["application/pdf", "image/jpeg", "image/png"].includes(file.type)) {
      setWorkflowError(new Error("Choose a PDF, JPEG, or PNG prescription scan."));
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setWorkflowError(new Error("Prescription scans must be 10 MB or smaller."));
      return;
    }
    setPrescriptionScan(file);
    setWorkflowError(null);
  };

  const selectMobileSection = (section: "capture" | "queue" | "review") => {
    setMobileSection(section);
    if (mobileScrollRef.current) mobileScrollRef.current.scrollTop = 0;
  };

  const remainingForLine = (prescription: PharmacyPrescriptionRecord, lineId: string, quantity: string) => {
    const alreadyDispensed = Number(prescription.currentFill?.dispensedQuantities[lineId] || 0);
    return Math.max(0, Number(quantity) - alreadyDispensed);
  };

  if (!enabled) {
    return (
      <section
        className="relative isolate grid min-h-dvh w-full place-items-center overflow-hidden bg-slate-950 p-4 text-center sm:p-6"
      >
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-cover bg-center bg-no-repeat"
          style={{
            backgroundImage: "linear-gradient(rgba(2, 6, 23, 0.48), rgba(2, 6, 23, 0.58)), url('/images/pharmacy-session-background.png')",
          }}
        />
        <div className="absolute inset-0 bg-slate-950/10" aria-hidden="true" />
        <div className="relative z-10 w-full max-w-2xl rounded-3xl border border-white/25 bg-white/90 p-6 text-slate-950 shadow-2xl shadow-slate-950/40 backdrop-blur-xl dark:bg-slate-950/80 dark:text-slate-50 sm:p-9">
          <Pill className="mx-auto mb-4 h-10 w-10 text-cyan-700 dark:text-cyan-300" aria-hidden="true" />
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-cyan-800 dark:text-cyan-300">Pharmacy Till</p>
          <h1 className="mt-2 text-xl font-bold">Pharmacy register session required</h1>
          <p className="mt-2 text-sm text-slate-700 dark:text-slate-300">
            Open a Pharmacy register session to review prescriptions, dispense medicines, and manage patient profiles.
          </p>
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => navigate(buildPosAuthPath("/pos/pharmacy/till"))}
              className={primaryButtonClass}
            >
              Open POS session
            </button>
            <button
              type="button"
              onClick={() => navigate("/pos/admin/pharmacy-setup")}
              className={secondaryButtonClass}
            >
              <Settings2 className="h-4 w-4" aria-hidden="true" />
              Open Pharmacy setup
            </button>
          </div>
        </div>
      </section>
    );
  }

  return (
      <main className="pharmacy-till-page min-h-0 flex flex-1 flex-col overflow-hidden">
        <div ref={mobileScrollRef} className="pharmacy-till-scroll min-h-0 flex-1 overflow-y-auto p-3 sm:p-5 xl:flex xl:flex-col xl:overflow-hidden">
        <style>{`
          .pharmacy-label-print { display: none; }
          @media print {
            body * { visibility: hidden !important; }
            .pharmacy-label-print, .pharmacy-label-print * { visibility: visible !important; }
            .pharmacy-label-print { display: block !important; position: absolute; inset: 0 auto auto 0; width: 76mm; padding: 5mm; color: #000 !important; background: #fff !important; font: 12px Arial, sans-serif; }
          }
        `}</style>
        <div className="flex w-full flex-col gap-4 xl:min-h-0 xl:flex-1 xl:overflow-hidden">
          {workflowError !== null && (
            <section role="alert" className="rounded-xl border border-rose-300 bg-rose-50 p-4 text-sm text-rose-950 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-100">
              <div className="flex items-start justify-between gap-3">
                <div>
                  {errorMessages(workflowError).map((message, index) => <p key={`${index}-${message}`} className={index ? "mt-1" : "font-semibold"}>{message}</p>)}
                </div>
                <button type="button" aria-label="Dismiss error" onClick={() => setWorkflowError(null)} className="rounded p-1 hover:bg-rose-100 dark:hover:bg-rose-900"><X className="h-4 w-4" /></button>
              </div>
            </section>
          )}

          {prescriptionsQuery.isError && (
            <section role="alert" className="rounded-xl border border-rose-300 bg-rose-50 p-4 text-sm text-rose-950 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-100">
              Could not load the prescription queue: {(prescriptionsQuery.error as Error).message}
            </section>
          )}

          {!canView && enabled && (
            <section className="rounded-xl border border-border bg-card p-5 text-sm text-muted-foreground">
              <p>Your Pharmacy role can use the till, but does not have permission to view patient prescriptions. Check the Pharmacy permissions for this cashier&apos;s POS role, then refresh this session.</p>
              <button
                type="button"
                className={`${secondaryButtonClass} mt-3`}
                disabled={refreshingPermissions}
                onClick={() => void refreshPharmacyPermissions()}
              >
                {refreshingPermissions ? "Refreshing permissions…" : "Refresh permissions"}
              </button>
            </section>
          )}

          {canView && (
            <>
              <header className="flex flex-col gap-1 border-b border-border/70 pb-3 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <p className="text-xs font-bold uppercase tracking-[0.14em] text-cyan-700 dark:text-cyan-300">Pharmacy workspace</p>
                  <h1 className="text-xl font-bold tracking-tight">Prescriptions</h1>
                </div>
                <p className="max-w-2xl text-sm text-muted-foreground">Review incoming prescriptions, check patient safety, and send approved fills to checkout.</p>
              </header>
              <div className="pharmacy-till-workspace grid items-stretch gap-4 xl:min-h-0 xl:flex-1 xl:overflow-hidden xl:grid-cols-[minmax(0,1.05fr)_minmax(420px,0.95fr)] xl:grid-rows-[minmax(0,1fr)]" data-mobile-section={mobileSection}>
              <div role="region" aria-label="Prescription intake and queue" tabIndex={0} className="pharmacy-till-column-scroll flex min-w-0 flex-col gap-4 xl:min-h-0 xl:overflow-y-auto xl:overscroll-contain xl:pr-2">
                <section data-pharmacy-mobile-panel="queue" className="rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5">
                  <div className="mb-3 flex items-center justify-between gap-3">
                    <div><h2 className="font-bold">Prescription queue</h2><p className="text-sm text-muted-foreground">Private to this company and Pharmacy register.</p></div>
                    <button type="button" className={secondaryButtonClass} onClick={() => void refreshPrescriptions()} disabled={prescriptionsQuery.isFetching}><span className={prescriptionsQuery.isFetching ? "animate-spin" : ""}>↻</span>Refresh</button>
                  </div>
                  {prescriptionsQuery.isLoading ? <p className="py-6 text-center text-sm text-muted-foreground">Loading prescription queue…</p>
                    : prescriptions.length === 0 ? <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">No prescriptions yet. Capture one to start a pharmacist review.</p>
                      : <div className="grid gap-2">
                        {prescriptions.map((prescription) => (
                          <button key={prescription.id} type="button" onClick={() => { setSelectedPrescriptionId(prescription.id); setWorkflowError(null); setPrintLabel(null); selectMobileSection("review"); }} className={`rounded-xl border p-3 text-left transition hover:border-cyan-500 ${selectedPrescriptionId === prescription.id ? "border-cyan-600 bg-cyan-50/60 dark:bg-cyan-950/30" : "border-border bg-background"}`}>
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-semibold">{prescription.prescriptionNumber}</span>
                              <span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${prescription.status === "pending_review" ? "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-100" : prescription.status === "cancelled" || prescription.status === "rejected" ? "bg-rose-100 text-rose-900 dark:bg-rose-950 dark:text-rose-100" : "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-100"}`}>{statusLabel(prescription.status)}</span>
                            </div>
                            <p className="mt-1 text-sm text-muted-foreground">{prescription.patient.fullName} · {prescription.lines.length} medicine{prescription.lines.length === 1 ? "" : "s"} · Fill {prescription.currentFill?.fillNumber || 1}</p>
                          </button>
                        ))}
                      </div>}
                </section>
                <section data-pharmacy-mobile-panel="capture" className="rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5">
                  <div className="mb-4 flex items-center gap-3">
                    <span className="grid h-10 w-10 place-items-center rounded-xl bg-sky-100 text-sky-800 dark:bg-sky-900/50 dark:text-sky-200"><UserRound className="h-5 w-5" /></span>
                    <div><h2 className="font-bold">Patient profile</h2><p className="text-sm text-muted-foreground">Profiles are private to this Pharmacy register.</p></div>
                  </div>
                  {selectedPatient ? (
                    <div className="grid gap-3">
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-cyan-200 bg-cyan-50/70 p-3 dark:border-cyan-900 dark:bg-cyan-950/30">
                        <div><p className="font-semibold">{selectedPatient.fullName}</p><p className="text-xs text-muted-foreground">{selectedPatient.patientCode}{selectedPatient.phone ? ` · ${selectedPatient.phone}` : ""}</p></div>
                        <button type="button" className={secondaryButtonClass} onClick={() => { setSelectedPatient(null); setClinicalProfileDraft(null); }}>Change patient</button>
                      </div>
                      {canReview && (
                        <section className="grid gap-3 rounded-xl border border-amber-200 bg-amber-50/50 p-3 dark:border-amber-900 dark:bg-amber-950/20">
                          <div>
                            <h3 className="text-sm font-bold">Allergies and current medicines</h3>
                            <p className="mt-1 text-xs text-muted-foreground">Record what the patient reports. Exact active-ingredient matches and configured interactions are checked during pharmacist review.</p>
                          </div>
                          {clinicalProfileQuery.isLoading ? <p role="status" className="text-xs text-muted-foreground">Loading private clinical history…</p>
                            : clinicalProfileQuery.isError ? <p role="alert" className="text-xs text-destructive">Clinical history could not be loaded: {(clinicalProfileQuery.error as Error).message}</p>
                              : clinicalProfile && (
                                <>
                                  <label className="text-xs font-semibold">Allergy history
                                    <select className={`${fieldClass} mt-1`} value={clinicalProfile.allergyHistoryStatus} onChange={(event) => editClinicalProfile({ allergyHistoryStatus: event.target.value as PharmacyPatientClinicalProfile["allergyHistoryStatus"] })}>
                                      <option value="UNKNOWN">Not reviewed</option><option value="NONE_KNOWN">No known medicine allergies</option><option value="RECORDED">Allergies recorded below</option>
                                    </select>
                                  </label>
                                  <div className="grid gap-2">
                                    {clinicalProfile.allergies.map((allergy, index) => (
                                      <div key={allergy.id} className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border p-2 text-xs ${allergy.status === "INACTIVE" ? "border-border bg-muted/30 text-muted-foreground" : "border-rose-300 bg-rose-50 text-rose-950 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-100"}`}>
                                        <span><b>{allergy.allergen}</b> · {allergy.severity.toLowerCase()}{allergy.reaction ? ` · ${allergy.reaction}` : ""}{allergy.status === "INACTIVE" ? " · inactive" : allergy.status === "UNCONFIRMED" ? " · unconfirmed" : ""}</span>
                                        {allergy.status !== "INACTIVE" && <button type="button" className="underline" onClick={() => editClinicalProfile({ allergies: clinicalProfile.allergies.map((entry, entryIndex) => entryIndex === index ? { ...entry, status: "INACTIVE" } : entry) })}>Mark inactive</button>}
                                      </div>
                                    ))}
                                  </div>
                                  <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
                                    <input className={fieldClass} aria-label="Allergen or active ingredient" placeholder="Allergen / ingredient" value={allergyName} onChange={(event) => setAllergyName(event.target.value)} />
                                    <input className={fieldClass} aria-label="Allergy reaction" placeholder="Reaction (optional)" value={allergyReaction} onChange={(event) => setAllergyReaction(event.target.value)} />
                                    <button type="button" className={secondaryButtonClass} disabled={allergyName.trim().length < 2} onClick={() => {
                                      editClinicalProfile({
                                        allergies: [...clinicalProfile.allergies, { id: crypto.randomUUID().replaceAll("-", "").slice(0, 24), allergen: allergyName.trim(), reaction: allergyReaction.trim() || null, severity: allergySeverity, status: "ACTIVE" }],
                                        allergyHistoryStatus: "RECORDED",
                                      });
                                      setAllergyName(""); setAllergyReaction(""); setAllergySeverity("UNKNOWN");
                                    }}>Add allergy</button>
                                    <select aria-label="Allergy severity" className={`${fieldClass} sm:col-span-3`} value={allergySeverity} onChange={(event) => setAllergySeverity(event.target.value as typeof allergySeverity)}>
                                      <option value="UNKNOWN">Severity unknown</option><option value="MILD">Mild</option><option value="MODERATE">Moderate</option><option value="SEVERE">Severe</option>
                                    </select>
                                  </div>
                                  <label className="text-xs font-semibold">Current medicine history
                                    <select className={`${fieldClass} mt-1`} value={clinicalProfile.medicationHistoryStatus} onChange={(event) => editClinicalProfile({ medicationHistoryStatus: event.target.value as PharmacyPatientClinicalProfile["medicationHistoryStatus"] })}>
                                      <option value="UNKNOWN">Not reviewed</option><option value="NONE_REPORTED">No current medicines reported</option><option value="RECORDED">Current medicines recorded below</option>
                                    </select>
                                  </label>
                                  <div className="grid gap-2">
                                    {clinicalProfile.currentMedications.map((medicine, index) => (
                                      <div key={medicine.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-background p-2 text-xs">
                                        <span><b>{medicine.name}</b> · {medicine.ingredients.map((ingredient) => ingredient.name).join(", ")}{medicine.status === "INACTIVE" ? " · inactive" : ""}</span>
                                        {medicine.status === "ACTIVE" && <button type="button" className="underline" onClick={() => editClinicalProfile({ currentMedications: clinicalProfile.currentMedications.map((entry, entryIndex) => entryIndex === index ? { ...entry, status: "INACTIVE" } : entry) })}>Mark stopped</button>}
                                      </div>
                                    ))}
                                  </div>
                                  <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
                                    <input className={fieldClass} aria-label="Current medicine name" placeholder="Medicine name" value={currentMedicineName} onChange={(event) => setCurrentMedicineName(event.target.value)} />
                                    <input className={fieldClass} aria-label="Current medicine ingredients" placeholder="Active ingredient(s), comma separated" value={currentMedicineIngredients} onChange={(event) => setCurrentMedicineIngredients(event.target.value)} />
                                    <button type="button" className={secondaryButtonClass} disabled={currentMedicineName.trim().length < 2 || !currentMedicineIngredients.trim()} onClick={() => {
                                      const ingredients = currentMedicineIngredients.split(",").map((name) => ({ name: name.trim(), strength: "" })).filter((ingredient) => ingredient.name.length >= 2);
                                      if (!ingredients.length) return;
                                      editClinicalProfile({ currentMedications: [...clinicalProfile.currentMedications, { id: crypto.randomUUID().replaceAll("-", "").slice(0, 24), name: currentMedicineName.trim(), ingredients, status: "ACTIVE" }], medicationHistoryStatus: "RECORDED" });
                                      setCurrentMedicineName(""); setCurrentMedicineIngredients("");
                                    }}>Add medicine</button>
                                  </div>
                                  <button type="button" className={primaryButtonClass} disabled={clinicalProfileMutation.isPending || !clinicalProfileDraft} onClick={() => clinicalProfileMutation.mutate(clinicalProfileDraft!)}>{clinicalProfileMutation.isPending ? "Saving safety profile…" : "Save patient safety profile"}</button>
                                  <p className="text-[11px] text-muted-foreground">This is a pharmacist decision aid, not a complete interaction database or a substitute for clinical references.</p>
                                </>
                              )}
                        </section>
                      )}
                    </div>
                  ) : (
                    <>
                      {canViewPatients && (
                        <div className="relative">
                          <label className="mb-1.5 block text-sm font-medium" htmlFor="pharmacy-patient-search">Find a patient</label>
                          <div className="relative">
                            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                            <input id="pharmacy-patient-search" className={`${fieldClass} pl-9`} value={patientSearch} onChange={(event) => setPatientSearch(event.target.value)} placeholder="Search name, patient code, or phone" />
                          </div>
                          {patientsQuery.isLoading && <p className="mt-2 text-xs text-muted-foreground">Searching patient profiles…</p>}
                          {patientsQuery.isError && <p role="alert" className="mt-2 text-sm text-rose-700">Patient search failed: {(patientsQuery.error as Error).message}</p>}
                          {(patientsQuery.data || []).length > 0 && (
                            <div className="mt-2 max-h-52 overflow-y-auto rounded-xl border border-border bg-background">
                              {patientsQuery.data?.map((patient) => (
                                <button key={patient.id} type="button" onClick={() => { setSelectedPatient(patient); setPatientSearch(""); }} className="flex w-full items-center justify-between gap-3 border-b border-border px-3 py-2.5 text-left last:border-0 hover:bg-muted">
                                  <span><b className="block text-sm">{patient.fullName}</b><span className="text-xs text-muted-foreground">{patient.patientCode}{patient.phone ? ` · ${patient.phone}` : ""}</span></span>
                                  <span className="text-xs font-semibold text-cyan-800 dark:text-cyan-300">Select</span>
                                </button>
                              ))}
                            </div>
                          )}
                          {patientSearch.trim().length >= 2 && !patientsQuery.isLoading && patientsQuery.data?.length === 0 && <p className="mt-2 text-sm text-muted-foreground">No matching profile. Create a new profile if one does not already exist.</p>}
                        </div>
                      )}
                      {canCapture && (
                        <div className="mt-3">
                          <button type="button" className={secondaryButtonClass} onClick={() => setPatientDraftOpen((open) => !open)}>
                            <UserRound className="h-4 w-4" />{patientDraftOpen ? "Close new patient form" : "Create patient profile"}
                          </button>
                          {patientDraftOpen && (
                            <form className="mt-3 grid gap-3 rounded-xl border border-border bg-muted/30 p-3 sm:grid-cols-2" onSubmit={(event) => { event.preventDefault(); patientMutation.mutate(); }}>
                              <label className="text-sm font-medium sm:col-span-2">Patient full name
                                <input className={`${fieldClass} mt-1`} value={patientName} onChange={(event) => setPatientName(event.target.value)} required minLength={2} maxLength={160} />
                              </label>
                              <label className="text-sm font-medium">Phone (optional)
                                <input className={`${fieldClass} mt-1`} value={patientPhone} onChange={(event) => setPatientPhone(event.target.value)} maxLength={40} autoComplete="tel" />
                              </label>
                              <label className="text-sm font-medium">Date of birth (optional)
                                <input className={`${fieldClass} mt-1`} type="date" value={patientBirthDate} onChange={(event) => setPatientBirthDate(event.target.value)} max={new Date().toISOString().slice(0, 10)} />
                              </label>
                              <button type="submit" className={`${primaryButtonClass} sm:col-span-2`} disabled={patientMutation.isPending}><UserRound className="h-4 w-4" />{patientMutation.isPending ? "Saving profile…" : "Save patient profile"}</button>
                            </form>
                          )}
                        </div>
                      )}
                    </>
                  )}
                </section>

                {canReview && (
                  <section className="grid gap-3 rounded-2xl border border-violet-200 bg-violet-50/50 p-4 shadow-sm dark:border-violet-900 dark:bg-violet-950/20 sm:p-5">
                    <div>
                      <h2 className="font-bold">Interaction rule catalog</h2>
                      <p className="mt-1 text-xs text-muted-foreground">Rules are tenant-managed. Add only clinically reviewed pairs and cite the source. The system does not ship a comprehensive interaction database.</p>
                    </div>
                    {interactionRulesQuery.isError && <p role="alert" className="text-sm text-destructive">Could not load interaction rules: {(interactionRulesQuery.error as Error).message}</p>}
                    <form className="grid gap-2 sm:grid-cols-2" onSubmit={(event) => { event.preventDefault(); interactionRuleMutation.mutate({ rule: { ...interactionDraft, isActive: true } }); }}>
                      <label className="text-xs font-semibold">Active ingredient A<input className={`${fieldClass} mt-1`} value={interactionDraft.ingredientA} onChange={(event) => setInteractionDraft((draft) => ({ ...draft, ingredientA: event.target.value }))} maxLength={160} required /></label>
                      <label className="text-xs font-semibold">Active ingredient B<input className={`${fieldClass} mt-1`} value={interactionDraft.ingredientB} onChange={(event) => setInteractionDraft((draft) => ({ ...draft, ingredientB: event.target.value }))} maxLength={160} required /></label>
                      <label className="text-xs font-semibold">Severity<select className={`${fieldClass} mt-1`} value={interactionDraft.severity} onChange={(event) => setInteractionDraft((draft) => ({ ...draft, severity: event.target.value as PharmacyDrugInteractionRule["severity"] }))}><option value="INFO">Information</option><option value="MODERATE">Moderate</option><option value="HIGH">High</option><option value="CONTRAINDICATED">Contraindicated</option></select></label>
                      <label className="text-xs font-semibold">Clinical source reference<input className={`${fieldClass} mt-1`} value={interactionDraft.sourceReference} onChange={(event) => setInteractionDraft((draft) => ({ ...draft, sourceReference: event.target.value }))} placeholder="Guideline or product label URL / reference" maxLength={500} required /></label>
                      <label className="text-xs font-semibold sm:col-span-2">Interaction warning<textarea className={`${textAreaClass} mt-1`} value={interactionDraft.description} onChange={(event) => setInteractionDraft((draft) => ({ ...draft, description: event.target.value }))} maxLength={500} minLength={8} required /></label>
                      <label className="text-xs font-semibold sm:col-span-2">Recommended pharmacist action<textarea className={`${textAreaClass} mt-1`} value={interactionDraft.recommendedAction} onChange={(event) => setInteractionDraft((draft) => ({ ...draft, recommendedAction: event.target.value }))} maxLength={500} minLength={8} required /></label>
                      <button type="submit" className={`${primaryButtonClass} sm:col-span-2`} disabled={interactionRuleMutation.isPending}>{interactionRuleMutation.isPending ? "Saving rule…" : "Save sourced interaction rule"}</button>
                    </form>
                    <div className="grid gap-2">
                      {(interactionRulesQuery.data || []).map((rule) => (
                        <article key={rule.id} className="rounded-lg border border-border bg-background p-3 text-xs">
                          <div className="flex flex-wrap items-center justify-between gap-2"><b>{rule.ingredientA} + {rule.ingredientB} · {rule.severity}</b><button type="button" className="underline" onClick={() => interactionRuleMutation.mutate({ rule: { ...rule, isActive: !rule.isActive }, ruleId: rule.id })}>{rule.isActive ? "Deactivate" : "Reactivate"}</button></div>
                          <p className="mt-1">{rule.description}</p><p className="mt-1 text-muted-foreground">Action: {rule.recommendedAction}</p><p className="mt-1 break-all text-muted-foreground">Source: {rule.sourceReference}</p>
                        </article>
                      ))}
                    </div>
                  </section>
                )}

                {canCapture && canViewPatients && (
                  <section data-pharmacy-mobile-panel="capture" className="rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5">
                    <div className="mb-4 flex items-center gap-3">
                      <span className="grid h-10 w-10 place-items-center rounded-xl bg-violet-100 text-violet-800 dark:bg-violet-900/50 dark:text-violet-200"><FilePlus2 className="h-5 w-5" /></span>
                      <div><h2 className="font-bold">Capture prescription</h2><p className="text-sm text-muted-foreground">Every captured prescription waits for pharmacist review.</p></div>
                    </div>
                    <form onSubmit={submitPrescription} className="grid gap-3">
                      <div className="grid gap-3 sm:grid-cols-2">
                        <label className="text-sm font-medium">Prescription reference
                          <input className={`${fieldClass} mt-1`} value={prescriptionNumber} onChange={(event) => setPrescriptionNumber(event.target.value)} required minLength={2} maxLength={80} />
                        </label>
                        <label className="text-sm font-medium">Prescriber
                          <input className={`${fieldClass} mt-1`} value={prescriberName} onChange={(event) => setPrescriberName(event.target.value)} required minLength={2} maxLength={160} />
                        </label>
                        <label className="text-sm font-medium">Prescriber licence / registration
                          <input className={`${fieldClass} mt-1`} value={prescriberLicense} onChange={(event) => setPrescriberLicense(event.target.value)} required minLength={2} maxLength={80} />
                        </label>
                        <label className="text-sm font-medium">Authorized refills
                          <input className={`${fieldClass} mt-1`} type="number" min="0" max="100" step="1" value={refillsAuthorized} onChange={(event) => setRefillsAuthorized(event.target.value)} />
                        </label>
                        <label className="text-sm font-medium">Issue date
                          <input className={`${fieldClass} mt-1`} type="date" value={issueDate} onChange={(event) => setIssueDate(event.target.value)} required />
                        </label>
                        <label className="text-sm font-medium">Expiry date
                          <input className={`${fieldClass} mt-1`} type="date" value={expiryDate} onChange={(event) => setExpiryDate(event.target.value)} required />
                        </label>
                      </div>

                      <label className="text-sm font-medium">Prescription scan (optional)
                        <input className={`${fieldClass} mt-1 py-2`} type="file" accept="application/pdf,image/jpeg,image/png" onChange={(event) => selectPrescriptionScan(event.target.files?.[0])} />
                        <span className="mt-1 block text-xs font-normal text-muted-foreground">PDF, JPEG, or PNG · maximum 10 MB · stored privately with this prescription</span>
                        {prescriptionScan && <span className="mt-1 block text-xs text-cyan-800 dark:text-cyan-300">Selected: {prescriptionScan.name}</span>}
                      </label>

                      <div className="rounded-xl border border-border bg-muted/20 p-3">
                        <h3 className="mb-2 text-sm font-semibold">Prescription lines</h3>
                        {draftLines.length > 0 && (
                          <ul className="mb-3 divide-y divide-border rounded-lg border border-border bg-background">
                            {draftLines.map((line) => (
                              <li key={line.medicine.id} className="flex items-start justify-between gap-3 p-3">
                                <div><p className="text-sm font-semibold">{line.medicine.name} · {line.medicine.strength}</p><p className="text-xs text-muted-foreground">{line.medicine.genericName} · {line.prescribedQuantity} · {line.dosageInstructions}</p></div>
                                <button type="button" className="rounded p-1 text-muted-foreground hover:bg-rose-100 hover:text-rose-700" aria-label={`Remove ${line.medicine.name}`} onClick={() => setDraftLines((lines) => lines.filter((item) => item.medicine.id !== line.medicine.id))}><X className="h-4 w-4" /></button>
                              </li>
                            ))}
                          </ul>
                        )}
                        <label className="text-sm font-medium">Search prescription medicine
                          <input className={`${fieldClass} mt-1`} value={medicineSearch} onChange={(event) => { setMedicineSearch(event.target.value); setSelectedMedicine(null); }} placeholder="Search name, ingredient, manufacturer, ATC, SKU, or barcode" />
                        </label>
                        {medicinesQuery.isError && <p role="alert" className="mt-2 text-sm text-rose-700">Medicine search failed: {(medicinesQuery.error as Error).message}</p>}
                        {(medicinesQuery.data || []).length > 0 && (
                          <div className="mt-2 max-h-48 overflow-y-auto rounded-lg border border-border bg-background">
                            {medicinesQuery.data?.map((medicine) => (
                              <button key={medicine.id} type="button" onClick={() => { setSelectedMedicine(medicine); setLineEntryError(""); }} className={`flex w-full items-center justify-between gap-3 border-b border-border px-3 py-2 text-left last:border-0 hover:bg-muted ${selectedMedicine?.id === medicine.id ? "bg-cyan-50 dark:bg-cyan-950/40" : ""}`}>
                                <span>
                                  <b className="block text-sm">{medicine.name} · {medicine.strength}</b>
                                  <span className="text-xs text-muted-foreground">{medicine.genericName} · {medicine.dosageForm} · {medicine.sku}</span>
                                  {(medicine.activeIngredients?.length || medicine.manufacturerName || medicine.atcCode) && (
                                    <span className="mt-0.5 block text-[11px] text-muted-foreground">
                                      {[
                                        medicine.activeIngredients?.length
                                          ? medicine.activeIngredients.map((ingredient) => `${ingredient.name} ${ingredient.strength}`).join(" + ")
                                          : "",
                                        medicine.manufacturerName,
                                        medicine.atcCode ? `ATC ${medicine.atcCode}${medicine.atcName ? ` · ${medicine.atcName}` : ""}` : "",
                                      ].filter(Boolean).join(" · ")}
                                    </span>
                                  )}
                                </span>
                                <span className={`rounded-full px-2 py-1 text-[10px] font-bold ${medicine.controlled ? "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-200" : "bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-200"}`}>{medicine.controlled ? "RESTRICTED" : "PRESCRIPTION"}</span>
                              </button>
                            ))}
                          </div>
                        )}
                        {selectedMedicine && (
                          <div className="mt-3 grid gap-3 rounded-lg border border-cyan-200 bg-cyan-50/60 p-3 dark:border-cyan-900 dark:bg-cyan-950/20 sm:grid-cols-2">
                            <p className="text-sm font-semibold sm:col-span-2">Selected: {selectedMedicine.name} · {selectedMedicine.strength}</p>
                            <label className="text-sm font-medium">Quantity
                              <input className={`${fieldClass} mt-1`} type="number" min="0.0001" step="0.0001" value={prescribedQuantity} onChange={(event) => { setPrescribedQuantity(event.target.value); setLineEntryError(""); }} />
                            </label>
                            <label className="flex items-center gap-2 self-end rounded-lg border border-border bg-background px-3 py-3 text-sm">
                              <input type="checkbox" checked={substitutionAllowed} onChange={(event) => setSubstitutionAllowed(event.target.checked)} />
                              Generic substitution allowed
                            </label>
                            <label className="text-sm font-medium sm:col-span-2">Dosage instructions
                              <textarea className={`${textAreaClass} mt-1`} value={dosageInstructions} onChange={(event) => { setDosageInstructions(event.target.value); setLineEntryError(""); }} maxLength={500} required placeholder="Enter the instructions exactly as written by the prescriber" />
                            </label>
                            <button type="button" className={`${secondaryButtonClass} sm:col-span-2`} onClick={addPrescriptionLine}><FilePlus2 className="h-4 w-4" />Add prescription line</button>
                            {lineEntryError && <p role="alert" className="text-sm font-medium text-rose-700 dark:text-rose-300 sm:col-span-2">{lineEntryError}</p>}
                          </div>
                        )}
                      </div>
                      <button type="submit" className={primaryButtonClass} disabled={prescriptionMutation.isPending || !selectedPatient || draftLines.length === 0}>
                        <ClipboardCheck className="h-4 w-4" />{prescriptionMutation.isPending ? "Saving prescription…" : "Save and send for review"}
                      </button>
                      {!selectedPatient && <p className="text-xs text-amber-800 dark:text-amber-200">Select or create a patient profile before saving.</p>}
                    </form>
                  </section>
                )}

              </div>

              <section role="region" aria-label="Prescription review" tabIndex={0} data-pharmacy-mobile-panel="review" className="pharmacy-till-column-scroll flex min-w-0 min-h-0 flex-col rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5 xl:overflow-y-auto xl:overscroll-contain xl:pr-2">
                {!selectedPrescription ? (
                  <div className="flex min-h-48 flex-1 flex-col items-center justify-center text-center">
                    <span className="mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"><ClipboardCheck /></span>
                    <h2 className="font-bold">Prescription review</h2><p className="mt-1 max-w-sm text-sm text-muted-foreground">Choose a prescription from the queue to review safety details, record a partial dispense, or print a label.</p>
                  </div>
                ) : (
                  <div className="flex flex-col gap-4">
                    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-3">
                      <div><p className="text-xs font-bold uppercase tracking-wide text-cyan-800 dark:text-cyan-300">Prescription {selectedPrescription.currentFill?.fillNumber || 1}</p><h2 className="text-lg font-bold">{selectedPrescription.prescriptionNumber}</h2><p className="text-sm text-muted-foreground">{selectedPrescription.patient.fullName} · {selectedPrescription.patient.patientCode}</p></div>
                      <button type="button" className="rounded-lg p-2 text-muted-foreground hover:bg-muted" aria-label="Close prescription details" onClick={() => setSelectedPrescriptionId(null)}><X className="h-4 w-4" /></button>
                    </div>
                    <div className="grid gap-2 rounded-xl bg-muted/30 p-3 text-sm sm:grid-cols-2">
                      <p><span className="text-muted-foreground">Prescriber:</span> {selectedPrescription.prescriberName}</p>
                      <p><span className="text-muted-foreground">Licence:</span> {selectedPrescription.prescriberLicense}</p>
                      <p><span className="text-muted-foreground">Issued:</span> {String(selectedPrescription.issueDate).slice(0, 10)}</p>
                      <p><span className="text-muted-foreground">Expires:</span> {String(selectedPrescription.expiryDate).slice(0, 10)}</p>
                      <p className="sm:col-span-2"><span className="text-muted-foreground">Status:</span> {statusLabel(selectedPrescription.status)}</p>
                      {selectedPrescription.currentFill?.reviewNote && <p className="sm:col-span-2"><span className="text-muted-foreground">Review note:</span> {selectedPrescription.currentFill.reviewNote}</p>}
                      {selectedPrescription.currentFill?.holdReason && <p className="sm:col-span-2"><span className="text-muted-foreground">Hold reason:</span> {selectedPrescription.currentFill.holdReason}</p>}
                    </div>

                    <section className="grid gap-2 rounded-xl border border-border p-3">
                      <div>
                        <h3 className="text-sm font-bold">Prescription document</h3>
                        {selectedPrescription.scan ? (
                          <p className="mt-1 text-xs text-muted-foreground">{selectedPrescription.scan.fileName} · {(selectedPrescription.scan.fileSize / (1024 * 1024)).toFixed(2)} MB</p>
                        ) : <p className="mt-1 text-xs text-muted-foreground">No scan attached.</p>}
                      </div>
                      {selectedPrescription.scan && <button type="button" className={secondaryButtonClass} onClick={() => void downloadPrescriptionScan(selectedPrescription)}>Download scan for review</button>}
                      {canCapture && (
                        <>
                          <label className="text-xs font-semibold">{selectedPrescription.scan ? "Replace scan" : "Attach scan"}
                            <input className={`${fieldClass} mt-1 py-2 text-sm`} type="file" accept="application/pdf,image/jpeg,image/png" onChange={(event) => selectPrescriptionScan(event.target.files?.[0])} />
                          </label>
                          {prescriptionScan && <button type="button" className={primaryButtonClass} disabled={scanUploadMutation.isPending} onClick={() => scanUploadMutation.mutate({ prescriptionId: selectedPrescription.id, file: prescriptionScan })}>
                            {scanUploadMutation.isPending ? "Uploading scan…" : "Save scan attachment"}
                          </button>}
                        </>
                      )}
                    </section>

                    {canReview && (
                      <section className="grid gap-3 rounded-xl border border-amber-300 bg-amber-50/70 p-3 dark:border-amber-900 dark:bg-amber-950/20">
                        <div className="flex items-center gap-2"><ShieldAlert className="h-4 w-4 text-amber-700" /><h3 className="text-sm font-bold">Clinical safety prompts</h3></div>
                        {safetyCheckQuery.isLoading ? <p role="status" className="text-xs text-muted-foreground">Checking patient allergies, current medicines, and configured interaction rules…</p>
                          : safetyCheckQuery.isError ? <p role="alert" className="text-sm text-destructive">Safety check failed. Review and dispensing are blocked until the check succeeds: {(safetyCheckQuery.error as Error).message}</p>
                            : safetyAlerts.length === 0 ? <p className="text-sm text-emerald-800 dark:text-emerald-200">No alerts matched the recorded patient history and configured interaction rules.</p>
                              : <div className="grid gap-2">{safetyAlerts.map((alert, index) => (
                                <article key={`${alert.code}-${alert.ruleId || ""}-${index}`} className={`rounded-lg border p-2 text-xs ${alert.severity === "CONTRAINDICATED" ? "border-rose-400 bg-rose-100 text-rose-950 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-100" : "border-amber-300 bg-background text-foreground"}`}>
                                  <p className="font-bold">{alert.severity}: {alert.title}</p><p className="mt-1">{alert.message}</p>
                                  {alert.recommendedAction && <p className="mt-1"><b>Suggested pharmacist action:</b> {alert.recommendedAction}</p>}
                                  {alert.sourceReference && <p className="mt-1 break-all text-muted-foreground">Source: {alert.sourceReference}</p>}
                                </article>
                              ))}</div>}
                        {safetyCheckQuery.data?.coverageNote && <p className="text-[11px] text-muted-foreground">{safetyCheckQuery.data.coverageNote}</p>}
                        {safetyReviewCurrent && <p role="status" className="text-xs font-semibold text-emerald-800 dark:text-emerald-200">A registered pharmacist acknowledged this current safety check.</p>}
                      </section>
                    )}

                    <div className="grid gap-2">
                      <h3 className="text-sm font-bold">Prescribed medicines</h3>
                      {selectedPrescription.lines.map((line) => {
                        const remaining = remainingForLine(selectedPrescription, line.id, line.prescribedQuantity);
                        return (
                          <div key={line.id} className="rounded-xl border border-border p-3">
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div><p className="font-semibold">{line.productName} · {line.strength}</p><p className="text-xs text-muted-foreground">{line.genericName} · {line.dosageForm}</p></div>
                              {line.controlled && <span className="rounded-full bg-rose-100 px-2 py-1 text-[10px] font-bold text-rose-900 dark:bg-rose-950 dark:text-rose-100">CONTROLLED / RESTRICTED</span>}
                            </div>
                            <p className="mt-2 text-sm">{line.dosageInstructions}</p>
                            <p className="mt-1 text-xs text-muted-foreground">Prescribed {line.prescribedQuantity} · Remaining this fill {remaining}</p>
                            {selectedCanDispense && (
                              <div className="mt-3 grid gap-2 rounded-lg bg-muted/30 p-3 sm:grid-cols-2">
                                <label className="text-xs font-semibold">Quantity to record
                                  <input className={`${fieldClass} mt-1`} type="number" min="0" max={remaining} step="0.0001" value={dispenseValues[line.id]?.quantity || ""} onChange={(event) => setDispenseValues((values) => ({ ...values, [line.id]: { quantity: event.target.value, substituteProductId: values[line.id]?.substituteProductId || "", substitutionReason: values[line.id]?.substitutionReason || "" } }))} placeholder={`Up to ${remaining}`} />
                                </label>
                                {line.substitutionAllowed ? (
                                  <label className="text-xs font-semibold">Generic substitution
                                    <select className={`${fieldClass} mt-1`} value={dispenseValues[line.id]?.substituteProductId || ""} onChange={(event) => setDispenseValues((values) => ({ ...values, [line.id]: { quantity: values[line.id]?.quantity || "", substituteProductId: event.target.value, substitutionReason: values[line.id]?.substitutionReason || "" } }))}>
                                      <option value="">Use prescribed medicine</option>
                                      {(medicinesQuery.data || []).filter((medicine) =>
                                        medicine.id !== line.productId
                                        && medicine.genericName.toLowerCase() === line.genericName.toLowerCase()
                                        && medicine.strength.toLowerCase() === line.strength.toLowerCase()
                                        && medicine.dosageForm.toLowerCase() === line.dosageForm.toLowerCase(),
                                      ).map((medicine) => <option key={medicine.id} value={medicine.id}>{medicine.name} · {medicine.strength}</option>)}
                                    </select>
                                  </label>
                                ) : <p className="self-end text-xs text-muted-foreground">Substitution not authorized by prescriber.</p>}
                                {dispenseValues[line.id]?.substituteProductId && <label className="text-xs font-semibold sm:col-span-2">Reason for substitution
                                  <input className={`${fieldClass} mt-1`} value={dispenseValues[line.id]?.substitutionReason || ""} onChange={(event) => setDispenseValues((values) => ({ ...values, [line.id]: { quantity: values[line.id]?.quantity || "", substituteProductId: values[line.id]?.substituteProductId || "", substitutionReason: event.target.value } }))} maxLength={300} />
                                </label>}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {canReview && selectedPrescription.currentFill && (["pending_review", "on_hold"].includes(selectedPrescription.currentFill.status) || refreshSafetyReview) && (
                      <div className="grid gap-3 rounded-xl border border-amber-200 bg-amber-50/70 p-3 dark:border-amber-900 dark:bg-amber-950/20">
                        <h3 className="flex items-center gap-2 font-bold"><ShieldAlert className="h-4 w-4 text-amber-700" />{refreshSafetyReview ? "Safety review must be refreshed" : "Pharmacist review required"}</h3>
                        <label className="text-sm font-medium">Pharmacist acknowledgement / review note
                          <textarea className={`${textAreaClass} mt-1`} value={reviewNote} onChange={(event) => setReviewNote(event.target.value)} maxLength={500} placeholder={safetyAlerts.length ? "Document why the alerts and history prompts were reviewed" : "Review note; required when rejecting"} />
                        </label>
                        <div className="flex flex-wrap gap-2">
                          <button type="button" className={primaryButtonClass} disabled={reviewMutation.isPending || safetyCheckQuery.isLoading || safetyCheckQuery.isError || (safetyAlerts.length > 0 && reviewNote.trim().length < 5)} onClick={() => { if (window.confirm(`${refreshSafetyReview ? "Acknowledge the current safety review for" : "Approve"} prescription ${selectedPrescription.prescriptionNumber}?`)) reviewMutation.mutate({ prescriptionId: selectedPrescription.id, decision: "approve" }); }}><ClipboardCheck className="h-4 w-4" />{refreshSafetyReview ? "Acknowledge safety review" : "Approve for dispensing"}</button>
                          <button type="button" className={secondaryButtonClass} disabled={reviewMutation.isPending} onClick={() => reviewMutation.mutate({ prescriptionId: selectedPrescription.id, decision: "reject" })}>Reject with note</button>
                        </div>
                      </div>
                    )}

                    {selectedCanDispense && (
                      <div className="grid gap-3 rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 dark:border-emerald-900 dark:bg-emerald-950/20">
                        <h3 className="font-bold">Record dispensing</h3>
                        <p className="text-xs text-muted-foreground">Complete the sale in Pharmacy checkout. Only quantities sold now are dispensed; remaining quantities stay open for a later partial fill.</p>
                        {controlledInSelection && <>
                          <label className="text-sm font-medium">Controlled-medicine register reference
                            <input className={`${fieldClass} mt-1`} value={controlledReference} onChange={(event) => setControlledReference(event.target.value)} required minLength={3} maxLength={120} />
                          </label>
                          <p className="text-xs text-rose-800 dark:text-rose-200">A different pharmacist from the reviewer must record this controlled dispense. The server verifies this and the Pharmacy authorization.</p>
                        </>}
                        {!safetyReviewCurrent && <p className="text-xs font-semibold text-amber-900 dark:text-amber-200">A registered pharmacist must acknowledge the current safety check before checkout.</p>}
                        <p className="text-xs text-muted-foreground">Dispensing is recorded only when the Pharmacy sale completes, so payment, inventory, and prescription quantities stay together.</p>
                        <button type="button" className={primaryButtonClass} disabled={!safetyReviewCurrent || safetyCheckQuery.isLoading || safetyCheckQuery.isError || !selectedPrescription.lines.some((line) => Number(dispenseValues[line.id]?.quantity || 0) > 0) || (controlledInSelection && controlledReference.trim().length < 3)} onClick={() => navigate("/pos/pharmacy/checkout", {
                          state: {
                            prescriptionId: selectedPrescription.id,
                            patientId: selectedPrescription.patient.id,
                            controlledReference,
                            quantities: Object.fromEntries(Object.entries(dispenseValues).map(([lineId, values]) => [lineId, { quantity: values.quantity }])),
                          },
                        })}>
                          Review sale in Pharmacy checkout
                        </button>
                      </div>
                    )}

                    {canReview && !["cancelled", "rejected", "dispensed"].includes(selectedPrescription.status) && (
                      <div className="grid gap-2 rounded-xl border border-border p-3">
                        <label className="text-sm font-medium">Reason for hold or cancellation
                          <input className={`${fieldClass} mt-1`} value={actionReason} onChange={(event) => setActionReason(event.target.value)} maxLength={500} placeholder="Required for either action" />
                        </label>
                        <div className="flex flex-wrap gap-2">
                          <button type="button" className={secondaryButtonClass} disabled={holdMutation.isPending} onClick={() => holdMutation.mutate()}>Put on hold</button>
                          <button type="button" className="inline-flex min-h-10 items-center justify-center rounded-lg border border-rose-300 px-4 py-2 text-sm font-semibold text-rose-800 hover:bg-rose-50 disabled:opacity-50 dark:border-rose-900 dark:text-rose-200 dark:hover:bg-rose-950" disabled={cancelMutation.isPending || actionReason.trim().length < 3} onClick={() => { if (window.confirm(`Cancel prescription ${selectedPrescription.prescriptionNumber}? This keeps its audit history but cannot be undone.`)) cancelMutation.mutate(); }}>Cancel with reason</button>
                        </div>
                      </div>
                    )}

                    {canCapture && selectedPrescription.status === "dispensed" && selectedPrescription.refillsUsed < selectedPrescription.refillsAuthorized && (
                      <button type="button" className={secondaryButtonClass} disabled={refillMutation.isPending} onClick={() => refillMutation.mutate()}>{refillMutation.isPending ? "Requesting refill…" : `Request refill (${selectedPrescription.refillsAuthorized - selectedPrescription.refillsUsed} remaining)`}</button>
                    )}
                    {canView && selectedPrescription.currentFill && ["partially_dispensed", "dispensed"].includes(selectedPrescription.currentFill.status) && (
                      <div className="flex flex-wrap items-end gap-2">
                        <label className="text-xs font-semibold">Label language
                          <select aria-label="Label language" className={`${fieldClass} mt-1 min-w-44`} value={labelLanguage} onChange={(event) => setLabelLanguage(event.target.value as "en" | "fr" | "rw")}>
                            <option value="en">English</option>
                            <option value="fr">Français</option>
                            <option value="rw">Kinyarwanda</option>
                          </select>
                        </label>
                        <button type="button" className={secondaryButtonClass} disabled={labelMutation.isPending} onClick={() => labelMutation.mutate()}><Printer className="h-4 w-4" />{labelMutation.isPending ? "Preparing label…" : "Print dispensing label"}</button>
                      </div>
                    )}
                  </div>
                )}
              </section>
              </div>
            </>
          )}

          {printLabel && (
            <section className="pharmacy-label-print" aria-label="Dispensing label preview">
              <p style={{ fontWeight: 700, fontSize: "16px" }}>{dispensingLabelCopy[printLabel.language].patient}: {printLabel.patientName} · {printLabel.patientCode}</p>
              <p>{dispensingLabelCopy[printLabel.language].prescription}: {printLabel.prescriptionNumber} · {dispensingLabelCopy[printLabel.language].fill}: {printLabel.fillNumber}</p>
              <p>{dispensingLabelCopy[printLabel.language].prescriber}: {printLabel.prescriberName}</p>
              <hr style={{ margin: "8px 0" }} />
              {printLabel.lines.map((line, index) => <div key={`${line.productName}-${index}`} style={{ marginBottom: "10px" }}>
                <p style={{ fontWeight: 700 }}>{line.productName} · {line.strength} ({line.dosageForm})</p>
                <p><strong>{dispensingLabelCopy[printLabel.language].dosage}:</strong> {line.dosageInstructions}</p>
                <p>{dispensingLabelCopy[printLabel.language].quantity}: {line.quantity}</p>
              </div>)}
              {printLabel.responsiblePharmacistName && <p>{dispensingLabelCopy[printLabel.language].pharmacist}: {printLabel.responsiblePharmacistName}</p>}
              <small>{dispensingLabelCopy[printLabel.language].keep}</small>
            </section>
          )}
        </div>
        </div>
        {canView && (
          <nav className="pharmacy-till-bottom-nav" aria-label="Pharmacy sections">
            <button type="button" aria-label="Capture prescription" aria-pressed={mobileSection === "capture"} onClick={() => selectMobileSection("capture")}>
              <FilePlus2 aria-hidden="true" /><span>Capture</span>
            </button>
            <button type="button" aria-label="Prescription queue" aria-pressed={mobileSection === "queue"} onClick={() => selectMobileSection("queue")}>
              <ClipboardList aria-hidden="true" /><span>Queue</span>
            </button>
            <button type="button" aria-label="Prescription review" aria-pressed={mobileSection === "review"} onClick={() => selectMobileSection("review")}>
              <ClipboardCheck aria-hidden="true" /><span>Review</span>
            </button>
          </nav>
        )}
        </main>
  );
}
