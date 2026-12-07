import { useState } from "react";
import { useNavigate } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, ClipboardList, PackageSearch, Pencil, Pill, Plus, ShieldAlert, ShieldCheck, TriangleAlert } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/app/components/ui/dialog";
import { Input } from "@/app/components/ui/input";
import { Layout } from "@/app/layout/Layout";
import { useAuthStore } from "@/store/authStore";
import { productsApi } from "@/lib/api";
import { formatCurrency } from "@/lib/utils";
import {
  createPharmacyInsuranceProvider,
  getPharmacyInsuranceFormulary,
  getPharmacyInsuranceProviders,
  getPharmacyStaffRegistrations,
  getPharmacySettings,
  getPharmacyColdStorageUnits,
  createPharmacyColdStorageUnit,
  updatePharmacyColdStorageUnit,
  recordPharmacyTemperature,
  resolvePharmacyTemperatureExcursion,
  updatePharmacyInsuranceProvider,
  upsertPharmacyInsuranceFormularyItem,
  updatePharmacyStaffRegistration,
  updatePharmacySettings,
  getPharmacyBranchProfiles,
  updatePharmacyBranchProfile,
  type PharmacyInsuranceProvider,
  type PharmacyInsuranceFormularyItem,
  type PharmacyStaffRegistration,
  type PharmacySettings,
  type PharmacyColdStorageUnit,
  type PharmacyBranchProfile,
} from "@/services/posAuthService";

const fieldClass = "h-10 w-full rounded-lg border border-border bg-background px-3 text-sm";

type ProviderDraft = Omit<PharmacyInsuranceProvider, "id" | "createdAt" | "updatedAt"> & { id?: string };
type FormularyDraft = {
  productId: string;
  isCovered: boolean;
  isActive: boolean;
  requiresAuthorization: boolean;
  reimbursableUnitPrice: string;
  maxQuantityPerClaim: string;
  effectiveFrom: string;
  effectiveTo: string;
};
type PharmacistRegistrationDraft = { registrationNumber: string; licenseExpiresAt: string; verified: boolean };
type PharmacyBranchProfileDraft = Pick<PharmacyBranchProfile,
  "pharmacyLicenseNumber" | "licenseIssuer" | "licenseExpiry" | "premisesPermit"
  | "responsiblePharmacistName" | "responsiblePharmacistId" | "controlledMedicineAuthorized"
  | "insurerProviderIds" | "priceListId" | "reviewStatus">;

const emptyProvider: ProviderDraft = {
  code: "",
  name: "",
  contactName: "",
  phone: "",
  email: "",
  submissionInstructions: "",
  requiresPreauthorization: false,
  enforceFormulary: false,
  isActive: true,
};

const emptyFormularyItem: FormularyDraft = {
  productId: "",
  isCovered: true,
  isActive: true,
  requiresAuthorization: false,
  reimbursableUnitPrice: "",
  maxQuantityPerClaim: "",
  effectiveFrom: "",
  effectiveTo: "",
};

export default function PharmacySetupPage() {
  const accessToken = useAuthStore((state) => state.accessToken || "");
  const companyId = useAuthStore((state) => state.activeCompanyId || "");
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<PharmacySettings | null>(null);
  const [message, setMessage] = useState("");
  const [providerDraft, setProviderDraft] = useState<ProviderDraft | null>(null);
  const [formularyProviderId, setFormularyProviderId] = useState("");
  const [formularyDraft, setFormularyDraft] = useState<FormularyDraft | null>(null);
  const [returnsSafetyOpen, setReturnsSafetyOpen] = useState(false);
  const [pharmacistDrafts, setPharmacistDrafts] = useState<Record<string, PharmacistRegistrationDraft>>({});
  const [coldUnitDraft, setColdUnitDraft] = useState({ warehouseId: "", code: "", name: "", minimumTemperatureC: "2", maximumTemperatureC: "8", maximumLogIntervalMinutes: "60" });
  const [temperatureDrafts, setTemperatureDrafts] = useState<Record<string, { temperatureC: string; note: string }>>({});
  const [resolutionDrafts, setResolutionDrafts] = useState<Record<string, string>>({});
  const [branchDrafts, setBranchDrafts] = useState<Record<string, PharmacyBranchProfileDraft>>({});

  const query = useQuery({
    queryKey: ["pharmacySettings", companyId],
    queryFn: () => getPharmacySettings(accessToken, companyId),
    enabled: Boolean(accessToken && companyId),
  });
  const providersQuery = useQuery({
    queryKey: ["pharmacyInsuranceProviders", companyId],
    queryFn: () => getPharmacyInsuranceProviders(accessToken, companyId),
    enabled: Boolean(accessToken && companyId),
  });
  const formularyQuery = useQuery({
    queryKey: ["pharmacyInsuranceFormulary", companyId, formularyProviderId],
    queryFn: () => getPharmacyInsuranceFormulary(formularyProviderId, accessToken, companyId),
    enabled: Boolean(formularyProviderId && accessToken && companyId),
  });
  const formularyProductsQuery = useQuery({
    queryKey: ["pharmacyFormularyProductPicker", companyId],
    queryFn: async () => {
      const response = await productsApi.getAll({ limit: 500, page: 1, status: "active", forPicker: "1" });
      const body = response.data as any;
      const products = Array.isArray(body) ? body : Array.isArray(body?.products) ? body.products : [];
      return products.filter((product: any) => Boolean(product?.customFields?.pharmacy) && !product?.isArchived);
    },
    enabled: Boolean(formularyProviderId && companyId),
  });
  const pharmacistStaffQuery = useQuery({
    queryKey: ["pharmacyStaffRegistrations", companyId],
    queryFn: () => getPharmacyStaffRegistrations(accessToken, companyId),
    enabled: Boolean(accessToken && companyId),
  });
  const branchProfilesQuery = useQuery({
    queryKey: ["pharmacyBranchProfiles", companyId],
    queryFn: () => getPharmacyBranchProfiles(accessToken, companyId),
    enabled: Boolean(accessToken && companyId),
  });
  const coldChainQuery = useQuery({
    queryKey: ["pharmacyColdStorageUnits", companyId],
    queryFn: () => getPharmacyColdStorageUnits(accessToken, companyId),
    enabled: Boolean(accessToken && companyId),
    refetchInterval: 60_000,
  });
  const settings = draft || query.data?.settings;
  const mutation = useMutation({
    mutationFn: () => updatePharmacySettings(settings as PharmacySettings, accessToken, companyId),
    onSuccess: () => {
      setMessage("Pharmacy profile saved. Regulatory status remains unverified until confirmed by the pharmacy and its advisers.");
      setDraft(null);
      void queryClient.invalidateQueries({ queryKey: ["pharmacySettings", companyId] });
    },
  });
  const providerMutation = useMutation({
    mutationFn: () => {
      if (!providerDraft) throw new Error("Choose an insurer to save.");
      const { id, ...values } = providerDraft;
      return id
        ? updatePharmacyInsuranceProvider(id, values, accessToken, companyId)
        : createPharmacyInsuranceProvider(values, accessToken, companyId);
    },
    onSuccess: () => {
      setProviderDraft(null);
      void queryClient.invalidateQueries({ queryKey: ["pharmacyInsuranceProviders", companyId] });
    },
  });
  const providerStatusMutation = useMutation({
    mutationFn: ({ providerId, isActive }: { providerId: string; isActive: boolean }) => (
      updatePharmacyInsuranceProvider(providerId, { isActive }, accessToken, companyId)
    ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["pharmacyInsuranceProviders", companyId] });
    },
  });
  const formularyMutation = useMutation({
    mutationFn: () => {
      if (!formularyProviderId || !formularyDraft?.productId) throw new Error("Choose a Pharmacy medicine.");
      return upsertPharmacyInsuranceFormularyItem(formularyProviderId, formularyDraft.productId, {
        isCovered: formularyDraft.isCovered,
        isActive: formularyDraft.isActive,
        requiresAuthorization: formularyDraft.requiresAuthorization,
        reimbursableUnitPrice: Number(formularyDraft.reimbursableUnitPrice) || 0,
        maxQuantityPerClaim: formularyDraft.maxQuantityPerClaim.trim() ? Number(formularyDraft.maxQuantityPerClaim) : null,
        effectiveFrom: formularyDraft.effectiveFrom || null,
        effectiveTo: formularyDraft.effectiveTo || null,
      }, accessToken, companyId);
    },
    onSuccess: () => {
      setFormularyDraft(null);
      setMessage("Insurer formulary item saved. Enforced formulary limits apply when the staff records eligibility and creates a claim.");
      void queryClient.invalidateQueries({ queryKey: ["pharmacyInsuranceFormulary", companyId, formularyProviderId] });
    },
  });
  const pharmacistRegistrationMutation = useMutation({
    mutationFn: ({ userId, values }: { userId: string; values: PharmacistRegistrationDraft }) =>
      updatePharmacyStaffRegistration(userId, values, accessToken, companyId),
    onSuccess: (_saved, { userId, values }) => {
      const savedValues = values.registrationNumber.trim()
        ? values
        : { registrationNumber: "", licenseExpiresAt: "", verified: false };
      setPharmacistDrafts((current) => ({ ...current, [userId]: savedValues }));
      setMessage("Pharmacist registration updated. Prescription review and dispensing now check this record and licence expiry.");
      void queryClient.invalidateQueries({ queryKey: ["pharmacyStaffRegistrations", companyId] });
    },
  });
  const branchProfileMutation = useMutation({
    mutationFn: ({ branchId, values }: { branchId: string; values: PharmacyBranchProfileDraft }) =>
      updatePharmacyBranchProfile(branchId, values, accessToken, companyId),
    onSuccess: (_result, { branchId }) => {
      setBranchDrafts((current) => {
        const next = { ...current };
        delete next[branchId];
        return next;
      });
      setMessage("Branch Pharmacy profile saved. Its insurer contracts and price list now apply on Pharmacy registers assigned to that branch.");
      void queryClient.invalidateQueries({ queryKey: ["pharmacyBranchProfiles", companyId] });
    },
  });
  const refreshColdChain = () => queryClient.invalidateQueries({ queryKey: ["pharmacyColdStorageUnits", companyId] });
  const createColdUnitMutation = useMutation({
    mutationFn: () => createPharmacyColdStorageUnit({
      warehouseId: coldUnitDraft.warehouseId,
      code: coldUnitDraft.code,
      name: coldUnitDraft.name,
      minimumTemperatureC: Number(coldUnitDraft.minimumTemperatureC),
      maximumTemperatureC: Number(coldUnitDraft.maximumTemperatureC),
      maximumLogIntervalMinutes: Number(coldUnitDraft.maximumLogIntervalMinutes),
    }, accessToken, companyId),
    onSuccess: () => { setColdUnitDraft({ warehouseId: "", code: "", name: "", minimumTemperatureC: "2", maximumTemperatureC: "8", maximumLogIntervalMinutes: "60" }); void refreshColdChain(); },
  });
  const temperatureMutation = useMutation({
    mutationFn: ({ unitId, temperatureC, note }: { unitId: string; temperatureC: number; note: string }) =>
      recordPharmacyTemperature(unitId, { temperatureC, note: note || undefined }, accessToken, companyId),
    onSuccess: (result) => {
      setMessage(result.quarantinedBatchCount
        ? `Temperature excursion logged. ${result.quarantinedBatchCount} stock batch(es) were quarantined.`
        : "Temperature reading recorded.");
      void refreshColdChain();
    },
  });
  const coldUnitStatusMutation = useMutation({
    mutationFn: ({ unitId, isActive }: { unitId: string; isActive: boolean }) =>
      updatePharmacyColdStorageUnit(unitId, { isActive }, accessToken, companyId),
    onSuccess: () => void refreshColdChain(),
  });
  const resolveExcursionMutation = useMutation({
    mutationFn: ({ unitId, reason }: { unitId: string; reason: string }) =>
      resolvePharmacyTemperatureExcursion(unitId, reason, accessToken, companyId),
    onSuccess: (result) => {
      setMessage(`Excursion reviewed. ${result.releasedBatchCount} affected batch(es) were released from temperature quarantine.`);
      void refreshColdChain();
    },
  });

  if (!settings) {
    return <Layout><div className="p-6">{query.isLoading ? "Loading pharmacy setup..." : "Unable to load pharmacy setup."}</div></Layout>;
  }

  const setProfile = (key: keyof PharmacySettings["profile"], value: string | boolean | null) => {
    setDraft({
      ...settings,
      profile: { ...settings.profile, [key]: value },
    });
  };

  const editFormularyItem = (item: PharmacyInsuranceFormularyItem) => setFormularyDraft({
    productId: item.productId,
    isCovered: item.isCovered,
    isActive: item.isActive,
    requiresAuthorization: item.requiresAuthorization,
    reimbursableUnitPrice: String(item.reimbursableUnitPrice ?? ""),
    maxQuantityPerClaim: item.maxQuantityPerClaim == null ? "" : String(item.maxQuantityPerClaim),
    effectiveFrom: item.effectiveFrom ? String(item.effectiveFrom).slice(0, 10) : "",
    effectiveTo: item.effectiveTo ? String(item.effectiveTo).slice(0, 10) : "",
  });

  return (
    <Layout>
      <main className="mx-auto max-w-5xl space-y-6 p-4 sm:p-6">
        <header className="rounded-2xl border border-cyan-200 bg-cyan-50 p-5 text-cyan-950 dark:border-cyan-900 dark:bg-cyan-950/30 dark:text-cyan-100">
          <div className="flex items-center gap-3">
            <Pill className="h-7 w-7" />
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide">Stage 1 foundation</p>
              <h1 className="text-2xl font-bold">Pharmacy profile</h1>
            </div>
          </div>
          <p className="mt-3 text-sm">This setup stores operational configuration. It does not establish FDA, RRA, insurance, or medicine approval.</p>
        </header>

        {message && <p role="status" className="rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-900">{message}</p>}
        {providerMutation.isError && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{providerMutation.error.message}</p>}
        {providerStatusMutation.isError && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{providerStatusMutation.error.message}</p>}
        {formularyMutation.isError && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{formularyMutation.error.message}</p>}
        {pharmacistRegistrationMutation.isError && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{pharmacistRegistrationMutation.error.message}</p>}

        <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-amber-200 bg-amber-50 p-5 dark:border-amber-900 dark:bg-amber-950/20">
          <div className="flex min-w-0 items-start gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-200">
              <ShieldAlert className="h-5 w-5" />
            </span>
            <div>
              <h2 className="font-bold">Returns &amp; medicine safety</h2>
              <p className="mt-1 text-sm text-muted-foreground">Manage receipt returns, batch recalls, expiry, damage, and loss without adding permanent clutter to the setup page.</p>
            </div>
          </div>
          <button type="button" onClick={() => setReturnsSafetyOpen(true)} className="inline-flex h-10 shrink-0 items-center gap-2 rounded-lg bg-amber-700 px-4 text-sm font-bold text-white hover:bg-amber-800">
            Open safety tools <ArrowRight className="h-4 w-4" />
          </button>
        </section>

        <Dialog open={returnsSafetyOpen} onOpenChange={setReturnsSafetyOpen}>
          <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
            <DialogHeader>
              <DialogTitle>Returns &amp; medicine safety</DialogTitle>
              <DialogDescription>Choose a task. Each workflow keeps its own approval, stock, accounting, and audit history.</DialogDescription>
            </DialogHeader>
            <div className="grid gap-3 sm:grid-cols-2">
              {[
                {
                  title: "Start a receipt return",
                  detail: "Select the original invoice, returned lines, quantities, batch, and disposition.",
                  icon: ClipboardList,
                  path: "/credit-notes/new",
                },
                {
                  title: "Review credit notes and refunds",
                  detail: "Track the credit, refund state, journal posting, and fiscal reversal.",
                  icon: ArrowRight,
                  path: "/credit-notes",
                },
                {
                  title: "Recall or quarantine a batch",
                  detail: "Review medicine lots, expiry dates, recalls, and quarantine status.",
                  icon: PackageSearch,
                  path: "/batches",
                },
                {
                  title: "Record expiry, damage, or loss",
                  detail: "Use a stock adjustment reason to update stock and its accounting/fiscal record.",
                  icon: TriangleAlert,
                  path: "/stock-movements",
                },
              ].map(({ title, detail, icon: Icon, path }) => (
                <button
                  key={path}
                  type="button"
                  onClick={() => {
                    setReturnsSafetyOpen(false);
                    navigate(path);
                  }}
                  className="group flex min-h-28 items-start gap-3 rounded-xl border border-border bg-background p-4 text-left transition hover:border-cyan-500 hover:bg-cyan-50/50 dark:hover:bg-cyan-950/20"
                >
                  <Icon className="mt-0.5 h-5 w-5 shrink-0 text-cyan-700 dark:text-cyan-300" />
                  <span className="min-w-0">
                    <span className="block font-semibold">{title}</span>
                    <span className="mt-1 block text-sm text-muted-foreground">{detail}</span>
                  </span>
                  <ArrowRight className="ml-auto mt-0.5 h-4 w-4 shrink-0 opacity-50 transition group-hover:translate-x-0.5 group-hover:opacity-100" />
                </button>
              ))}
            </div>
            <DialogFooter>
              <button type="button" onClick={() => setReturnsSafetyOpen(false)} className="h-10 rounded-lg border border-border px-4 text-sm font-semibold">Close</button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <section className="grid gap-4 rounded-2xl border border-border bg-card p-5 sm:grid-cols-2">
          <label className="text-sm font-semibold">Pharmacy license number
            <input className={fieldClass} value={settings.profile.pharmacyLicenseNumber} onChange={(event) => setProfile("pharmacyLicenseNumber", event.target.value)} />
          </label>
          <label className="text-sm font-semibold">License issuer
            <input className={fieldClass} value={settings.profile.licenseIssuer} onChange={(event) => setProfile("licenseIssuer", event.target.value)} />
          </label>
          <label className="text-sm font-semibold">License expiry
            <input className={fieldClass} type="date" value={settings.profile.licenseExpiry || ""} onChange={(event) => setProfile("licenseExpiry", event.target.value || null)} />
          </label>
          <label className="text-sm font-semibold">Responsible pharmacist
            <input className={fieldClass} value={settings.profile.responsiblePharmacistName} onChange={(event) => setProfile("responsiblePharmacistName", event.target.value)} />
          </label>
          <label className="text-sm font-semibold">Pharmacist / registration ID
            <input className={fieldClass} value={settings.profile.responsiblePharmacistId} onChange={(event) => setProfile("responsiblePharmacistId", event.target.value)} />
          </label>
          <label className="text-sm font-semibold">Premises permit
            <input className={fieldClass} value={settings.profile.premisesPermit} onChange={(event) => setProfile("premisesPermit", event.target.value)} />
          </label>
          <label className="flex items-center gap-3 rounded-lg border border-border p-3 text-sm font-semibold">
            <input type="checkbox" checked={settings.profile.controlledMedicineAuthorized} onChange={(event) => setProfile("controlledMedicineAuthorized", event.target.checked)} />
            Pharmacy is authorized for configured restricted medicines
          </label>
          <label className="flex items-center gap-3 rounded-lg border border-border p-3 text-sm font-semibold">
            <input type="checkbox" checked={settings.profile.privacyNoticeEnabled} onChange={(event) => setProfile("privacyNoticeEnabled", event.target.checked)} />
            Patient privacy notice enabled
          </label>
        </section>

        <section className="space-y-4 rounded-2xl border border-border bg-card p-5">
          <div>
            <h2 className="text-lg font-bold">Branch Pharmacy profiles</h2>
            <p className="mt-1 text-sm text-muted-foreground">Each active stock branch with a configured Pharmacy Till can keep its own license, pharmacist-in-charge, insurer contracts, and price list. A selected branch price list overrides the warehouse default during Pharmacy checkout.</p>
          </div>
          {branchProfileMutation.isError && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{branchProfileMutation.error.message}</p>}
          {branchProfilesQuery.isError ? (
            <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{branchProfilesQuery.error.message}</p>
          ) : branchProfilesQuery.isPending ? (
            <p role="status" className="rounded-lg border border-dashed border-border p-5 text-sm text-muted-foreground">Loading Pharmacy branchesâ€¦</p>
          ) : branchProfilesQuery.data?.branches.length ? (
            <div className="grid gap-4">
              {branchProfilesQuery.data.branches.map((branch) => {
                const values: PharmacyBranchProfileDraft = branchDrafts[branch.branchId] || {
                  pharmacyLicenseNumber: branch.pharmacyLicenseNumber,
                  licenseIssuer: branch.licenseIssuer,
                  licenseExpiry: branch.licenseExpiry,
                  premisesPermit: branch.premisesPermit,
                  responsiblePharmacistName: branch.responsiblePharmacistName,
                  responsiblePharmacistId: branch.responsiblePharmacistId,
                  controlledMedicineAuthorized: branch.controlledMedicineAuthorized,
                  insurerProviderIds: branch.insurerProviderIds,
                  priceListId: branch.priceListId,
                  reviewStatus: branch.reviewStatus,
                };
                const change = <K extends keyof PharmacyBranchProfileDraft>(key: K, value: PharmacyBranchProfileDraft[K]) => {
                  setBranchDrafts((current) => ({ ...current, [branch.branchId]: { ...values, [key]: value } }));
                };
                const eligiblePharmacists = (pharmacistStaffQuery.data?.staff || []).filter((staff) =>
                  Boolean(staff.verifiedAt && staff.licenseExpiresAt && new Date(`${staff.licenseExpiresAt}T23:59:59`).getTime() >= Date.now()));
                return (
                  <article key={branch.branchId} className="space-y-4 rounded-xl border border-border bg-background p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div><h3 className="font-bold">{branch.branchName}</h3><p className="text-xs text-muted-foreground">{branch.branchCode} Â· {branch.reviewStatus} profile</p></div>
                      <label className="text-xs font-semibold">Profile status
                        <select className={`${fieldClass} mt-1`} value={values.reviewStatus} onChange={(event) => change("reviewStatus", event.target.value as PharmacyBranchProfileDraft["reviewStatus"])}>
                          <option value="draft">Draft</option><option value="prepared">Prepared</option><option value="approved">Approved by tenant</option>
                        </select>
                      </label>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      <label className="text-sm font-semibold">Pharmacy license number<input className={`${fieldClass} mt-1`} maxLength={80} value={values.pharmacyLicenseNumber} onChange={(event) => change("pharmacyLicenseNumber", event.target.value)} /></label>
                      <label className="text-sm font-semibold">License issuer<input className={`${fieldClass} mt-1`} maxLength={120} value={values.licenseIssuer} onChange={(event) => change("licenseIssuer", event.target.value)} /></label>
                      <label className="text-sm font-semibold">License expiry<input className={`${fieldClass} mt-1`} type="date" value={values.licenseExpiry || ""} onChange={(event) => change("licenseExpiry", event.target.value || null)} /></label>
                      <label className="text-sm font-semibold">Premises permit<input className={`${fieldClass} mt-1`} maxLength={120} value={values.premisesPermit} onChange={(event) => change("premisesPermit", event.target.value)} /></label>
                      <label className="text-sm font-semibold sm:col-span-2">Responsible pharmacist
                        <select className={`${fieldClass} mt-1`} value={values.responsiblePharmacistId} onChange={(event) => {
                          const staff = eligiblePharmacists.find((person) => person.userId === event.target.value);
                          setBranchDrafts((current) => ({ ...current, [branch.branchId]: { ...values, responsiblePharmacistId: event.target.value, responsiblePharmacistName: staff?.name || "" } }));
                        }}>
                          <option value="">No pharmacist assigned</option>
                          {eligiblePharmacists.map((staff) => <option key={staff.userId} value={staff.userId}>{staff.name} Â· {staff.registrationNumber}</option>)}
                        </select>
                      </label>
                      <label className="text-sm font-semibold">Branch price list
                        <select className={`${fieldClass} mt-1`} value={values.priceListId || ""} onChange={(event) => change("priceListId", event.target.value || null)}>
                          <option value="">Use this branch warehouse default</option>
                          {(branchProfilesQuery.data?.priceLists || []).map((priceList) => <option key={priceList.id} value={priceList.id}>{priceList.name}</option>)}
                        </select>
                      </label>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {(branchProfilesQuery.data?.providers || []).map((provider) => (
                        <label key={provider.id} className="flex items-center gap-2 rounded-lg border border-border p-3 text-sm">
                          <input type="checkbox" checked={values.insurerProviderIds.includes(provider.id)} onChange={(event) => change("insurerProviderIds", event.target.checked ? [...new Set([...values.insurerProviderIds, provider.id])] : values.insurerProviderIds.filter((id) => id !== provider.id))} />
                          {provider.name} <span className="text-xs text-muted-foreground">({provider.code})</span>
                        </label>
                      ))}
                      {!branchProfilesQuery.data?.providers.length && <p className="text-sm text-muted-foreground">Add an active insurance provider before assigning branch contracts.</p>}
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <label className="flex items-center gap-2 rounded-lg border border-border p-3 text-sm font-semibold">
                        <input type="checkbox" checked={values.controlledMedicineAuthorized} onChange={(event) => change("controlledMedicineAuthorized", event.target.checked)} />
                        Branch authorized for configured controlled medicines
                      </label>
                      <button type="button" disabled={branchProfileMutation.isPending || pharmacistStaffQuery.isPending} onClick={() => branchProfileMutation.mutate({ branchId: branch.branchId, values })} className="h-10 rounded-lg bg-cyan-700 px-4 text-sm font-bold text-white disabled:opacity-50">Save branch profile</button>
                    </div>
                    {values.responsiblePharmacistId && !eligiblePharmacists.some((staff) => staff.userId === values.responsiblePharmacistId) && <p className="text-xs font-medium text-amber-700">The currently assigned pharmacist is no longer verified or has an expired registration. Choose another pharmacist before saving.</p>}
                  </article>
                );
              })}
            </div>
          ) : (
            <p className="rounded-lg border border-dashed border-border p-5 text-sm text-muted-foreground">No active Pharmacy Till branches are assigned to a stock warehouse yet. Assign a branch to a Pharmacy register to configure a branch profile here.</p>
          )}
        </section>

        <section className="space-y-4 rounded-2xl border border-border bg-card p-5">
          <div>
            <h2 className="text-lg font-bold">Registered pharmacists</h2>
            <p className="mt-1 text-sm text-muted-foreground">Add each pharmacist’s registration number and licence expiry. Prescription approvals and dispensing are blocked unless a company administrator records that the credential was checked.</p>
            <p className="mt-1 text-xs text-amber-800 dark:text-amber-200">Verification is your company’s attestation; this system does not query a pharmacy regulator.</p>
          </div>
          {pharmacistStaffQuery.isError ? (
            <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{pharmacistStaffQuery.error.message}</p>
          ) : pharmacistStaffQuery.isPending ? (
            <p role="status" className="rounded-lg border border-dashed border-border p-5 text-sm text-muted-foreground">Loading company staff…</p>
          ) : pharmacistStaffQuery.data?.staff.length ? (
            <div className="grid gap-3">
              {pharmacistStaffQuery.data.staff.map((staff: PharmacyStaffRegistration) => {
                const values = pharmacistDrafts[staff.userId] || {
                  registrationNumber: staff.registrationNumber,
                  licenseExpiresAt: staff.licenseExpiresAt,
                  verified: Boolean(staff.verifiedAt),
                };
                const setValue = (key: keyof PharmacistRegistrationDraft, value: string | boolean) => {
                  setPharmacistDrafts((current) => ({
                    ...current,
                    [staff.userId]: { ...values, [key]: value },
                  }));
                };
                return (
                  <article key={staff.userId} className="grid gap-3 rounded-xl border border-border bg-background p-4 md:grid-cols-[minmax(0,1fr)_1fr_1fr_auto] md:items-end">
                    <div className="min-w-0">
                      <p className="font-semibold">{staff.name}</p>
                      <p className="text-xs text-muted-foreground">{staff.email} · {staff.role}</p>
                      <p className={`mt-1 inline-flex items-center gap-1 text-xs font-semibold ${staff.verifiedAt ? "text-emerald-700 dark:text-emerald-300" : "text-amber-700 dark:text-amber-300"}`}>
                        {staff.verifiedAt ? <ShieldCheck className="h-3.5 w-3.5" /> : <ShieldAlert className="h-3.5 w-3.5" />}
                        {staff.verifiedAt ? `Verified until ${staff.licenseExpiresAt}` : values.registrationNumber ? "Not verified" : "No registration recorded"}
                      </p>
                    </div>
                    <label className="text-xs font-semibold">Registration number
                      <input className={`${fieldClass} mt-1`} value={values.registrationNumber} onChange={(event) => setValue("registrationNumber", event.target.value)} maxLength={80} />
                    </label>
                    <label className="text-xs font-semibold">Licence expiry
                      <input className={`${fieldClass} mt-1`} type="date" value={values.licenseExpiresAt} onChange={(event) => setValue("licenseExpiresAt", event.target.value)} />
                    </label>
                    <div className="flex flex-wrap items-center gap-3">
                      <label className="flex items-center gap-2 text-xs font-medium">
                        <input type="checkbox" checked={values.verified} onChange={(event) => setValue("verified", event.target.checked)} />
                        I checked this licence
                      </label>
                      <button
                        type="button"
                        className="inline-flex h-10 items-center gap-2 rounded-lg bg-cyan-700 px-3 text-sm font-bold text-white disabled:opacity-50"
                        disabled={pharmacistRegistrationMutation.isPending || (Boolean(values.registrationNumber.trim()) && !values.licenseExpiresAt)}
                        onClick={() => pharmacistRegistrationMutation.mutate({ userId: staff.userId, values })}
                      >Save</button>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <p className="rounded-lg border border-dashed border-border p-5 text-sm text-muted-foreground">No active company staff accounts are available to register.</p>
          )}
        </section>

        <section className="space-y-4 rounded-2xl border border-border bg-card p-5">
          <div>
            <h2 className="text-lg font-bold">Cold storage monitoring</h2>
            <p className="mt-1 text-sm text-muted-foreground">Configure each monitored unit and link cold-chain products to its exact code. Staff record readings here; an out-of-range reading automatically quarantines linked batches and blocks sales until a later safe reading and documented review.</p>
          </div>
          {(coldChainQuery.isError || createColdUnitMutation.isError || temperatureMutation.isError || coldUnitStatusMutation.isError || resolveExcursionMutation.isError) && (
            <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
              {(coldChainQuery.error || createColdUnitMutation.error || temperatureMutation.error || coldUnitStatusMutation.error || resolveExcursionMutation.error)?.message}
            </p>
          )}
          {coldChainQuery.isPending ? <p role="status" className="rounded-lg border border-dashed border-border p-5 text-sm text-muted-foreground">Loading monitored storage units…</p> : (
            <>
              <form className="grid gap-3 rounded-xl border border-border bg-background p-4 sm:grid-cols-2 lg:grid-cols-4" onSubmit={(event) => { event.preventDefault(); createColdUnitMutation.mutate(); }}>
                <label className="text-xs font-semibold sm:col-span-2 lg:col-span-1">Warehouse
                  <select className={`${fieldClass} mt-1`} required value={coldUnitDraft.warehouseId} onChange={(event) => setColdUnitDraft({ ...coldUnitDraft, warehouseId: event.target.value })}>
                    <option value="">Select warehouse</option>
                    {(coldChainQuery.data?.warehouses || []).map((warehouse) => <option key={warehouse.id} value={warehouse.id}>{warehouse.name} ({warehouse.code})</option>)}
                  </select>
                </label>
                <label className="text-xs font-semibold">Unit code
                  <input className={`${fieldClass} mt-1 uppercase`} required minLength={2} maxLength={40} pattern="[A-Za-z0-9][A-Za-z0-9_-]{1,39}" placeholder="PHARM-FRIDGE-1" value={coldUnitDraft.code} onChange={(event) => setColdUnitDraft({ ...coldUnitDraft, code: event.target.value.toUpperCase() })} />
                </label>
                <label className="text-xs font-semibold">Display name
                  <input className={`${fieldClass} mt-1`} required minLength={2} maxLength={120} placeholder="Dispensing refrigerator" value={coldUnitDraft.name} onChange={(event) => setColdUnitDraft({ ...coldUnitDraft, name: event.target.value })} />
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <label className="text-xs font-semibold">Min °C<input className={`${fieldClass} mt-1`} type="number" step="0.1" required value={coldUnitDraft.minimumTemperatureC} onChange={(event) => setColdUnitDraft({ ...coldUnitDraft, minimumTemperatureC: event.target.value })} /></label>
                  <label className="text-xs font-semibold">Max °C<input className={`${fieldClass} mt-1`} type="number" step="0.1" required value={coldUnitDraft.maximumTemperatureC} onChange={(event) => setColdUnitDraft({ ...coldUnitDraft, maximumTemperatureC: event.target.value })} /></label>
                  <label className="text-xs font-semibold">Log interval (min)<input className={`${fieldClass} mt-1`} type="number" min="1" max="1440" required value={coldUnitDraft.maximumLogIntervalMinutes} onChange={(event) => setColdUnitDraft({ ...coldUnitDraft, maximumLogIntervalMinutes: event.target.value })} /></label>
                </div>
                <button type="submit" disabled={createColdUnitMutation.isPending || !(coldChainQuery.data?.warehouses || []).length} className="h-10 self-end rounded-lg bg-cyan-700 px-4 text-sm font-bold text-white disabled:opacity-50 sm:col-span-2 lg:col-span-4">
                  {createColdUnitMutation.isPending ? "Saving…" : "Add monitored unit"}
                </button>
                {!(coldChainQuery.data?.warehouses || []).length && <p className="text-xs text-amber-700 sm:col-span-2 lg:col-span-4">Create an active stock warehouse before configuring monitored storage.</p>}
              </form>
              {(coldChainQuery.data?.units || []).length ? <div className="grid gap-4">
                {(coldChainQuery.data?.units || []).map((unit: PharmacyColdStorageUnit) => {
                  const reading = temperatureDrafts[unit.id] || { temperatureC: "", note: "" };
                  const resolution = resolutionDrafts[unit.id] || "";
                  const needsReview = unit.status === "review_required" || unit.status === "excursion";
                  const readingStale = unit.isActive && (!unit.lastLoggedAt || Date.now() - new Date(unit.lastLoggedAt).getTime() > unit.maximumLogIntervalMinutes * 60_000);
                  const statusLabel = needsReview ? (unit.status === "excursion" ? "Out of range" : "Review required") : readingStale ? (unit.lastLoggedAt ? "Reading overdue · sales blocked" : "Needs first reading") : unit.status === "normal" ? "Normal" : "Needs first reading";
                  return <article key={unit.id} className={`space-y-3 rounded-xl border p-4 ${needsReview ? "border-red-300 bg-red-50/50 dark:border-red-900 dark:bg-red-950/20" : "border-border bg-background"}`}>
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2"><h3 className="font-bold">{unit.name}</h3><span className="rounded-md bg-muted px-2 py-1 font-mono text-xs">{unit.code}</span><span className={`rounded-full px-2.5 py-1 text-xs font-bold ${needsReview ? "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200" : readingStale ? "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200" : "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"}`}>{statusLabel}</span>{!unit.isActive && <span className="text-xs font-semibold text-muted-foreground">Inactive</span>}</div>
                        <p className="mt-1 text-sm text-muted-foreground">{unit.warehouse.name} ({unit.warehouse.code}) · safe range {Number(unit.minimumTemperatureC)}–{Number(unit.maximumTemperatureC)} °C · reading every {unit.maximumLogIntervalMinutes} min maximum</p>
                        <p className="mt-1 text-sm">Latest: {unit.lastTemperatureC == null ? "no reading" : `${Number(unit.lastTemperatureC)} °C`} · {unit.lastLoggedAt ? new Date(unit.lastLoggedAt).toLocaleString() : "not recorded"}</p>
                      </div>
                      <button type="button" disabled={coldUnitStatusMutation.isPending || needsReview} onClick={() => coldUnitStatusMutation.mutate({ unitId: unit.id, isActive: !unit.isActive })} className="h-9 rounded-lg border border-border px-3 text-xs font-semibold disabled:opacity-50">{unit.isActive ? "Deactivate" : "Activate"}</button>
                    </div>
                    <form className="grid gap-2 sm:grid-cols-[160px_minmax(0,1fr)_auto]" onSubmit={(event) => { event.preventDefault(); temperatureMutation.mutate({ unitId: unit.id, temperatureC: Number(reading.temperatureC), note: reading.note }); }}>
                      <label className="text-xs font-semibold">Current temperature °C<input className={`${fieldClass} mt-1`} type="number" step="0.1" required value={reading.temperatureC} onChange={(event) => setTemperatureDrafts((current) => ({ ...current, [unit.id]: { ...reading, temperatureC: event.target.value } }))} /></label>
                      <label className="text-xs font-semibold">Reading note<input className={`${fieldClass} mt-1`} maxLength={500} placeholder="Optional observation or thermometer reference" value={reading.note} onChange={(event) => setTemperatureDrafts((current) => ({ ...current, [unit.id]: { ...reading, note: event.target.value } }))} /></label>
                      <button type="submit" disabled={!unit.isActive || temperatureMutation.isPending} className="h-10 self-end rounded-lg bg-cyan-700 px-4 text-sm font-bold text-white disabled:opacity-50">Record reading</button>
                    </form>
                    {needsReview && <div className="grid gap-2 rounded-lg border border-red-200 bg-white/70 p-3 dark:border-red-900 dark:bg-slate-950/40 sm:grid-cols-[minmax(0,1fr)_auto]">
                      <label className="text-xs font-semibold">Stock assessment (minimum 15 characters)<textarea className={`${fieldClass} mt-1 min-h-20 py-2`} minLength={15} maxLength={500} required value={resolution} onChange={(event) => setResolutionDrafts((current) => ({ ...current, [unit.id]: event.target.value }))} placeholder="Document the excursion and affected stock assessment before release." /></label>
                      <button type="button" disabled={unit.status !== "review_required" || resolution.trim().length < 15 || resolveExcursionMutation.isPending} onClick={() => resolveExcursionMutation.mutate({ unitId: unit.id, reason: resolution })} className="h-10 self-end rounded-lg bg-(--button-brand) px-4 text-sm font-bold text-(--button-brand-foreground) hover:bg-(--button-brand-hover) disabled:opacity-50">Review and release eligible stock</button>
                      {unit.status === "excursion" && <p className="text-xs font-semibold text-red-800 dark:text-red-200 sm:col-span-2">Record an in-range follow-up reading before review. A safe reading alone does not release quarantined stock.</p>}
                    </div>}
                    {unit.temperatureLogs.length > 0 && <details className="rounded-lg border border-border px-3 py-2"><summary className="cursor-pointer text-xs font-semibold">Recent readings ({unit.temperatureLogs.length})</summary><ul className="mt-2 grid gap-1 text-xs text-muted-foreground">{unit.temperatureLogs.map((log) => <li key={log.id} className="flex flex-wrap justify-between gap-x-4 gap-y-1"><span>{new Date(log.recordedAt).toLocaleString()} · {Number(log.temperatureC)} °C ({log.status === "in_range" ? "in range" : "excursion"})</span><span>{log.quarantinedBatchCount} batches quarantined{log.note ? ` · ${log.note}` : ""}</span></li>)}</ul></details>}
                  </article>;
                })}
              </div> : <p className="rounded-lg border border-dashed border-border p-5 text-sm text-muted-foreground">No cold storage units configured. Cold-chain products need a monitored unit code before they can be sold.</p>}
            </>
          )}
        </section>

        <section className="space-y-4 rounded-2xl border border-border bg-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold">Insurance providers</h2>
              <p className="mt-1 text-sm text-muted-foreground">Record insurer contacts and manual claim instructions. No insurer connection or verification is implied.</p>
            </div>
            <button type="button" onClick={() => setProviderDraft({ ...emptyProvider })} className="inline-flex h-10 items-center gap-2 rounded-lg bg-cyan-700 px-4 text-sm font-bold text-white">
              <Plus className="h-4 w-4" /> Add insurer
            </button>
          </div>
          {providersQuery.isError ? (
            <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{providersQuery.error.message}</p>
          ) : providersQuery.isPending ? (
            <p role="status" className="rounded-lg border border-dashed border-border p-5 text-sm text-muted-foreground">Loading insurer setup…</p>
          ) : providersQuery.data?.providers.length ? (
            <div className="grid gap-3 md:grid-cols-2">
              {providersQuery.data.providers.map((provider) => (
                <article key={provider.id} className="rounded-xl border border-border bg-background p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-bold">{provider.name}</p>
                      <p className="text-xs text-muted-foreground">{provider.code} · {provider.isActive ? "Active" : "Inactive"}</p>
                    </div>
                    <button type="button" aria-label={`Edit ${provider.name}`} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border px-3 text-xs font-semibold hover:bg-muted" onClick={() => setProviderDraft({
                      id: provider.id,
                      code: provider.code,
                      name: provider.name,
                      contactName: provider.contactName || "",
                      phone: provider.phone || "",
                      email: provider.email || "",
                      submissionInstructions: provider.submissionInstructions || "",
                      requiresPreauthorization: provider.requiresPreauthorization,
                      enforceFormulary: provider.enforceFormulary,
                      isActive: provider.isActive,
                    })}>
                      <Pencil className="h-3.5 w-3.5" /> Edit
                    </button>
                  </div>
                  <p className="mt-2 text-sm text-muted-foreground">{[provider.contactName, provider.phone, provider.email].filter(Boolean).join(" · ") || "No contact details recorded"}</p>
                  <p className="mt-2 text-xs text-muted-foreground">{provider.requiresPreauthorization ? "Preauthorization required" : "No preauthorization requirement recorded"} · {provider.enforceFormulary ? "Formulary enforced" : "Manual coverage without formulary enforcement"}</p>
                  <button
                    type="button"
                    className="mt-3 mr-4 text-xs font-semibold text-cyan-800 underline underline-offset-2 dark:text-cyan-300"
                    onClick={() => { setFormularyProviderId(provider.id); setFormularyDraft({ ...emptyFormularyItem }); }}
                  >
                    Manage formulary and prices
                  </button>
                  <button
                    type="button"
                    disabled={providerStatusMutation.isPending}
                    onClick={() => providerStatusMutation.mutate({ providerId: provider.id, isActive: !provider.isActive })}
                    className="mt-3 text-xs font-semibold text-cyan-800 underline underline-offset-2 disabled:opacity-50 dark:text-cyan-300"
                  >
                    {provider.isActive ? "Deactivate insurer" : "Activate insurer"}
                  </button>
                </article>
              ))}
            </div>
          ) : (
            <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">No insurers configured yet. Add one to begin recording coverage manually.</p>
          )}
        </section>

        <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-4">
          <div className="flex items-start gap-2 text-sm">
            <ShieldCheck className="mt-0.5 h-5 w-5 text-cyan-600" />
            <div>
              <p className="font-semibold">Implementation review status</p>
              <p className="text-muted-foreground">{settings.reviewStatus === "approved" ? "Prepared and marked approved" : "Draft — external regulatory approval is still required"}</p>
            </div>
          </div>
          <button
            type="button"
            disabled={mutation.isPending}
            onClick={() => mutation.mutate()}
            className="h-10 rounded-lg bg-cyan-700 px-4 text-sm font-bold text-white disabled:opacity-60"
          >
            {mutation.isPending ? "Saving..." : "Save pharmacy profile"}
          </button>
        </section>

        <Dialog open={providerDraft !== null} onOpenChange={(open) => { if (!open && !providerMutation.isPending) setProviderDraft(null); }}>
          <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
            <DialogHeader>
              <DialogTitle>{providerDraft?.id ? "Edit insurance provider" : "Add insurance provider"}</DialogTitle>
              <DialogDescription>Keep insurer details available to staff. Responses and claims are entered manually; this does not contact the insurer.</DialogDescription>
            </DialogHeader>
            {providerDraft && (
              <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); providerMutation.mutate(); }}>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="space-y-1 text-sm font-semibold">Provider code
                    <Input required maxLength={40} value={providerDraft.code} onChange={(event) => setProviderDraft({ ...providerDraft, code: event.target.value.toUpperCase() })} />
                  </label>
                  <label className="space-y-1 text-sm font-semibold">Insurer name
                    <Input required maxLength={160} value={providerDraft.name} onChange={(event) => setProviderDraft({ ...providerDraft, name: event.target.value })} />
                  </label>
                  <label className="space-y-1 text-sm font-semibold">Contact person
                    <Input maxLength={160} value={providerDraft.contactName || ""} onChange={(event) => setProviderDraft({ ...providerDraft, contactName: event.target.value })} />
                  </label>
                  <label className="space-y-1 text-sm font-semibold">Phone
                    <Input maxLength={40} value={providerDraft.phone || ""} onChange={(event) => setProviderDraft({ ...providerDraft, phone: event.target.value })} />
                  </label>
                  <label className="space-y-1 text-sm font-semibold sm:col-span-2">Email
                    <Input type="email" maxLength={160} value={providerDraft.email || ""} onChange={(event) => setProviderDraft({ ...providerDraft, email: event.target.value })} />
                  </label>
                  <label className="space-y-1 text-sm font-semibold sm:col-span-2">Manual claim submission instructions
                    <textarea className={`${fieldClass} min-h-24 py-2`} maxLength={1000} value={providerDraft.submissionInstructions || ""} onChange={(event) => setProviderDraft({ ...providerDraft, submissionInstructions: event.target.value })} />
                  </label>
                  <label className="flex items-center gap-2 rounded-lg border border-border p-3 text-sm font-medium sm:col-span-2">
                    <input type="checkbox" checked={providerDraft.requiresPreauthorization} onChange={(event) => setProviderDraft({ ...providerDraft, requiresPreauthorization: event.target.checked })} />
                    Require staff to record preauthorization before submitting claims
                  </label>
                  <label className="flex items-center gap-2 rounded-lg border border-border p-3 text-sm font-medium sm:col-span-2">
                    <input type="checkbox" checked={providerDraft.enforceFormulary} onChange={(event) => setProviderDraft({ ...providerDraft, enforceFormulary: event.target.checked })} />
                    Enforce this insurer’s formulary and reimbursement prices on eligibility and claims
                  </label>
                  {providerDraft.id && (
                    <label className="flex items-center gap-2 rounded-lg border border-border p-3 text-sm font-medium sm:col-span-2">
                      <input type="checkbox" checked={providerDraft.isActive} onChange={(event) => setProviderDraft({ ...providerDraft, isActive: event.target.checked })} />
                      Insurer is active for new coverage checks
                    </label>
                  )}
                </div>
                <DialogFooter>
                  <button type="button" className="h-10 rounded-lg border border-border px-4 text-sm font-semibold" onClick={() => setProviderDraft(null)}>Cancel</button>
                  <button type="submit" disabled={providerMutation.isPending} className="h-10 rounded-lg bg-cyan-700 px-4 text-sm font-bold text-white disabled:opacity-60">
                    {providerMutation.isPending ? "Saving…" : "Save insurer"}
                  </button>
                </DialogFooter>
              </form>
            )}
          </DialogContent>
        </Dialog>

        <Dialog open={Boolean(formularyProviderId)} onOpenChange={(open) => {
          if (!open && !formularyMutation.isPending) {
            setFormularyProviderId("");
            setFormularyDraft(null);
          }
        }}>
          <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-3xl">
            <DialogHeader>
              <DialogTitle>Insurer medicine formulary and prices</DialogTitle>
              <DialogDescription>
                Set each medicine’s coverage and maximum reimbursable RWF price per base unit. Enable formulary enforcement on the insurer record to block uncovered or over-limit claims.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              {formularyQuery.isError && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{formularyQuery.error.message}</p>}
              {formularyProductsQuery.isError && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">Could not load Pharmacy medicines for the formulary.</p>}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-cyan-200 bg-cyan-50 p-3 text-sm text-cyan-950 dark:border-cyan-900 dark:bg-cyan-950/20 dark:text-cyan-100">
                <span>{formularyQuery.data?.provider.enforceFormulary ? "Formulary enforcement is ON." : "Formulary items are configured, but claims remain in manual mode until enforcement is enabled on the insurer."}</span>
                <button type="button" className="font-semibold underline" onClick={() => {
                  const provider = providersQuery.data?.providers.find((entry) => entry.id === formularyProviderId);
                  if (provider) setProviderDraft({
                    id: provider.id, code: provider.code, name: provider.name,
                    contactName: provider.contactName || "", phone: provider.phone || "", email: provider.email || "",
                    submissionInstructions: provider.submissionInstructions || "",
                    requiresPreauthorization: provider.requiresPreauthorization,
                    enforceFormulary: provider.enforceFormulary, isActive: provider.isActive,
                  });
                }}>Change insurer enforcement</button>
              </div>
              {formularyQuery.isPending ? <p role="status" className="rounded-lg border border-dashed border-border p-5 text-sm text-muted-foreground">Loading insurer formulary…</p>
                : formularyQuery.data?.items.length ? <div className="grid max-h-64 gap-2 overflow-y-auto sm:grid-cols-2">
                  {formularyQuery.data.items.map((item) => (
                    <article key={item.id} className="flex items-start justify-between gap-3 rounded-lg border border-border p-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold">{item.product.name}</p>
                <p className="text-xs text-muted-foreground">{item.product.sku} · {item.isCovered ? `Covered up to ${formatCurrency(Number(item.reimbursableUnitPrice))} / base unit` : "Not covered"}{item.maxQuantityPerClaim != null ? ` · max ${item.maxQuantityPerClaim}` : ""}{item.requiresAuthorization ? " · authorization required" : ""}</p>
                        {!item.isActive && <p className="text-xs font-semibold text-amber-700">Inactive entry</p>}
                      </div>
                      <button type="button" className="shrink-0 text-xs font-semibold text-cyan-800 underline dark:text-cyan-300" onClick={() => editFormularyItem(item)}>Edit</button>
                    </article>
                  ))}
                </div> : <p className="rounded-lg border border-dashed border-border p-5 text-center text-sm text-muted-foreground">No medicine coverage or prices have been entered for this insurer.</p>}

              {formularyDraft && (
                <form className="space-y-3 rounded-xl border border-border bg-muted/30 p-4" onSubmit={(event) => { event.preventDefault(); formularyMutation.mutate(); }}>
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="font-bold">{formularyDraft.productId ? "Edit formulary item" : "Add formulary item"}</h3>
                    {formularyDraft.productId && <button type="button" className="text-xs font-semibold underline" onClick={() => setFormularyDraft({ ...emptyFormularyItem })}>Add another</button>}
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="space-y-1 text-sm font-semibold sm:col-span-2">Pharmacy medicine
                      <select className={fieldClass} required value={formularyDraft.productId} disabled={Boolean(formularyDraft.productId)} onChange={(event) => setFormularyDraft({ ...formularyDraft, productId: event.target.value })}>
                        <option value="">Choose a medicine</option>
                        {(formularyProductsQuery.data || []).map((product: any) => <option key={product._id || product.id} value={product._id || product.id}>{product.name} · {product.sku}</option>)}
                      </select>
                    </label>
                    <label className="space-y-1 text-sm font-semibold">Maximum reimbursement (RWF / base unit)
                      <Input required={formularyDraft.isCovered} type="number" min="0.01" step="0.01" value={formularyDraft.reimbursableUnitPrice} onChange={(event) => setFormularyDraft({ ...formularyDraft, reimbursableUnitPrice: event.target.value })} />
                    </label>
                    <label className="space-y-1 text-sm font-semibold">Maximum quantity per claim (optional)
                      <Input type="number" min="0.0001" step="0.0001" value={formularyDraft.maxQuantityPerClaim} onChange={(event) => setFormularyDraft({ ...formularyDraft, maxQuantityPerClaim: event.target.value })} />
                    </label>
                    <label className="space-y-1 text-sm font-semibold">Effective from
                      <Input type="date" value={formularyDraft.effectiveFrom} onChange={(event) => setFormularyDraft({ ...formularyDraft, effectiveFrom: event.target.value })} />
                    </label>
                    <label className="space-y-1 text-sm font-semibold">Effective to
                      <Input type="date" value={formularyDraft.effectiveTo} onChange={(event) => setFormularyDraft({ ...formularyDraft, effectiveTo: event.target.value })} />
                    </label>
                    <label className="flex items-center gap-2 rounded-lg border border-border bg-background p-3 text-sm font-medium">
                      <input type="checkbox" checked={formularyDraft.isCovered} onChange={(event) => setFormularyDraft({ ...formularyDraft, isCovered: event.target.checked })} />
                      Insurer covers this medicine
                    </label>
                    <label className="flex items-center gap-2 rounded-lg border border-border bg-background p-3 text-sm font-medium">
                      <input type="checkbox" checked={formularyDraft.isActive} onChange={(event) => setFormularyDraft({ ...formularyDraft, isActive: event.target.checked })} />
                      Entry is active
                    </label>
                    <label className="flex items-center gap-2 rounded-lg border border-border bg-background p-3 text-sm font-medium sm:col-span-2">
                      <input type="checkbox" checked={formularyDraft.requiresAuthorization} onChange={(event) => setFormularyDraft({ ...formularyDraft, requiresAuthorization: event.target.checked })} />
                      Require recorded insurer authorization for claims containing this medicine
                    </label>
                  </div>
                  <div className="flex justify-end gap-2">
                    <button type="button" className="h-10 rounded-lg border border-border px-4 text-sm font-semibold" onClick={() => setFormularyDraft(null)}>Cancel</button>
                    <button type="submit" disabled={formularyMutation.isPending || !formularyDraft.productId} className="h-10 rounded-lg bg-cyan-700 px-4 text-sm font-bold text-white disabled:opacity-60">{formularyMutation.isPending ? "Saving…" : "Save medicine price"}</button>
                  </div>
                </form>
              )}
            </div>
          </DialogContent>
        </Dialog>
      </main>
    </Layout>
  );
}
