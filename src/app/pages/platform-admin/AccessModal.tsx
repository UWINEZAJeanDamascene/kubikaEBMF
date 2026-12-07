import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { APP_SECTIONS } from '@/app/layout/Sidebar';
import {
  type PlatformAccessUpdate,
  type PlatformBillingCycle,
  type PlatformCompany,
  type PlatformFeatureAccess,
  type PlatformFeatureKey,
  type PlatformPlan,
  type PlatformSubscriptionStatus,
} from '@/lib/api';
import { Button } from '@/app/components/ui/button';
import { Badge } from '@/app/components/ui/badge';
import { Checkbox } from '@/app/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/app/components/ui/dialog';
import { Input } from '@/app/components/ui/input';
import { Label } from '@/app/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/app/components/ui/select';
import { Switch } from '@/app/components/ui/switch';
import { Textarea } from '@/app/components/ui/textarea';
import { Loader2, Power, ShieldCheck, SlidersHorizontal } from 'lucide-react';
import {
  activityProfiles,
  emptyFeatureAccess,
  featureKeys,
  featureLabels,
  inferActivityProfile,
  EMPTY_SIDEBAR_PACKAGE,
  sidebarAccessId,
  SIDEBAR_ACCESS_PREFIX,
  titleCase,
  type ActivityProfileKey,
} from './lib';

function selectedSidebarItemsFromCompany(company: PlatformCompany) {
  const assigned = company.subscription_modules || [];
  const savedSidebarItems = assigned.filter((item) => item.startsWith(SIDEBAR_ACCESS_PREFIX));
  if (savedSidebarItems.length > 0 || assigned.includes(EMPTY_SIDEBAR_PACKAGE)) {
    return savedSidebarItems.filter((item) => item !== EMPTY_SIDEBAR_PACKAGE);
  }

  const legacyModules = new Set(assigned.map((item) => item.trim().toLowerCase()));
  const access = company.feature_access || {};
  return APP_SECTIONS.flatMap((section) => section.items.flatMap((item) => {
    const featureEnabled = !item.featureKey
      || !Object.prototype.hasOwnProperty.call(access, item.featureKey)
      || Boolean(access[item.featureKey as PlatformFeatureKey]);
    const legacyModuleEnabled = assigned.length === 0
      || Boolean(item.moduleNames?.some((name) => legacyModules.has(name.toLowerCase())));
    const tillFeature = section.id === 'restaurant-till'
      ? 'pos_restaurant'
      : section.id === 'pharmacy-till'
        ? 'pos_pharmacy'
        : null;
    const tillEnabled = !tillFeature
      || !Object.prototype.hasOwnProperty.call(access, tillFeature)
      || Boolean(access[tillFeature]);
    return featureEnabled && legacyModuleEnabled && tillEnabled
      ? [sidebarAccessId(section.id, item.href)]
      : [];
  }));
}

function featureAccessFromSidebarItems(
  selectedIds: string[],
  previous: PlatformFeatureAccess,
  preferredProfile: ActivityProfileKey | 'custom' = 'custom',
): PlatformFeatureAccess {
  const selected = new Set(selectedIds);
  const access = emptyFeatureAccess();
  access.ai_assistant = Boolean(previous.ai_assistant);
  access.integrations = Boolean(previous.integrations);

  for (const section of APP_SECTIONS) {
    for (const item of section.items) {
      if (!selected.has(sidebarAccessId(section.id, item.href))) continue;
      if (item.featureKey && featureKeys.includes(item.featureKey as PlatformFeatureKey)) {
        access[item.featureKey as PlatformFeatureKey] = true;
      }
      if (item.moduleNames?.includes('Fixed assets')) access.fixed_assets = true;
    }
  }

  const isSectionSelected = (sectionId: string) => {
    const section = APP_SECTIONS.find((entry) => entry.id === sectionId);
    return Boolean(section?.items.some((item) => selected.has(sidebarAccessId(section.id, item.href))));
  };
  const posTillSelected = isSectionSelected('pos-till');
  if (posTillSelected) {
    if (preferredProfile === 'retail') {
      access.pos_retail = true;
    } else if (preferredProfile === 'wholesale') {
      access.pos_wholesale = true;
    } else {
      const previousRetail = Boolean(previous.pos_retail);
      const previousWholesale = Boolean(previous.pos_wholesale);
      access.pos_retail = previousRetail || !previousWholesale;
      access.pos_wholesale = previousWholesale;
    }
  }
  access.pos_restaurant = isSectionSelected('restaurant-till');
  access.pos_pharmacy = isSectionSelected('pharmacy-till');
  return access;
}

export interface AccessModalProps {
  company: PlatformCompany | null;
  packageMatrix: Array<{
    plan: PlatformPlan;
    name: string;
    modules: string[];
    features: PlatformFeatureKey[];
  }>;
  isOpen: boolean;
  onClose: () => void;
  onManageFiscalModule: (company: PlatformCompany) => void;
  onSave: (companyId: string, data: PlatformAccessUpdate) => Promise<void>;
  saving: boolean;
}

export default function AccessModal({
  company,
  packageMatrix,
  isOpen,
  onClose,
  onManageFiscalModule,
  onSave,
  saving,
}: AccessModalProps) {
  const { t } = useTranslation();
  const availablePlans = useMemo(
    () => packageMatrix.map((pm) => ({ key: pm.plan, name: pm.name })),
    [packageMatrix],
  );

  const [form, setForm] = useState<
    Required<Pick<PlatformAccessUpdate, 'subscription_plan' | 'subscription_status' | 'billing_cycle'>> & {
      billing_amount: number;
      next_billing_date: string;
      platform_notes: string;
      feature_access: PlatformFeatureAccess;
      subscription_modules: string[];
    }
  >({
    subscription_plan: 'starter',
    subscription_status: 'active',
    billing_cycle: 'monthly',
    billing_amount: 0,
    next_billing_date: '',
    platform_notes: '',
    feature_access: emptyFeatureAccess(),
    subscription_modules: [],
  });
  const [selectedActivity, setSelectedActivity] = useState<ActivityProfileKey | 'custom'>('custom');
  const [expandedCategories, setExpandedCategories] = useState<Record<string, boolean>>({ inventory: true });

  useEffect(() => {
    if (!company) return;
    const sidebarModules = selectedSidebarItemsFromCompany(company);

    setForm({
      subscription_plan: company.subscription_plan,
      subscription_status: company.subscription_status,
      billing_cycle: company.billing_cycle,
      billing_amount: company.billing_amount,
      next_billing_date: company.next_billing_date ? company.next_billing_date.slice(0, 10) : '',
      platform_notes: company.platform_notes || '',
      feature_access: { ...emptyFeatureAccess(), ...(company.feature_access || {}) },
      subscription_modules: sidebarModules.length > 0 ? sidebarModules : [EMPTY_SIDEBAR_PACKAGE],
    });
    setSelectedActivity(inferActivityProfile(company.feature_access));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [company, packageMatrix]);

  const selectedSidebarIds = useMemo(
    () => form.subscription_modules.filter((item) => item.startsWith(SIDEBAR_ACCESS_PREFIX) && item !== EMPTY_SIDEBAR_PACKAGE),
    [form.subscription_modules],
  );

  const applyActivityPackage = (key: ActivityProfileKey) => {
    const profile = activityProfiles[key];
    const profileSections = new Set<string>(profile.sectionIds);
    const selectedIds = APP_SECTIONS
      .filter((section) => profileSections.has(section.id))
      .flatMap((section) => section.items.map((item) => sidebarAccessId(section.id, item.href)));
    const featureAccess = featureAccessFromSidebarItems(selectedIds, form.feature_access, key);
    setForm((prev) => ({
      ...prev,
      feature_access: featureAccess,
      subscription_modules: selectedIds,
    }));
    setSelectedActivity(key);
  };

  const updateSidebarSelection = (
    ids: string[],
    preferredProfile: ActivityProfileKey | 'custom' = 'custom',
  ) => {
    const uniqueIds = [...new Set(ids)];
    const nextFeatureAccess = featureAccessFromSidebarItems(uniqueIds, form.feature_access, preferredProfile);
    setForm((prev) => ({
      ...prev,
      feature_access: featureAccessFromSidebarItems(uniqueIds, prev.feature_access, preferredProfile),
      subscription_modules: uniqueIds.length > 0 ? uniqueIds : [EMPTY_SIDEBAR_PACKAGE],
    }));
    setSelectedActivity(inferActivityProfile(nextFeatureAccess));
  };

  const handleSave = async () => {
    if (!company) return;
    await onSave(company._id, {
      ...form,
      subscription_modules: form.subscription_modules.length > 0 ? form.subscription_modules : [EMPTY_SIDEBAR_PACKAGE],
      next_billing_date: form.next_billing_date || null,
    });
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Package and Module Control</DialogTitle>
          <DialogDescription>
            Assign a complete business activity package, then fine tune modules, billing, and access for{' '}
            {company?.name || 'this company'}.
          </DialogDescription>
        </DialogHeader>

        <section className="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-slate-800">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-sm font-semibold text-slate-900 dark:text-white">1. Choose the tenant’s POS till</p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">This selects a ready-made activity package and its recommended sidebar categories.</p>
            </div>
            <Badge variant="outline" className="rounded-md">
              {selectedActivity === 'custom' ? 'Custom package' : `${activityProfiles[selectedActivity].label} package`}
            </Badge>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {(Object.keys(activityProfiles) as ActivityProfileKey[]).map((key) => {
              const profile = activityProfiles[key];
              const selected = selectedActivity === key;
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => applyActivityPackage(key)}
                  className={`rounded-lg border p-3 text-left transition-colors ${selected
                    ? 'border-primary bg-primary/5 ring-1 ring-primary/30 dark:bg-primary/10'
                    : 'border-slate-200 hover:border-primary/50 dark:border-slate-800'}`}
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900 dark:text-white">{profile.label}</span>
                    <Badge variant="secondary" className="shrink-0">{profile.sectionIds.length} categories</Badge>
                  </span>
                  <span className="mt-1 block text-xs leading-relaxed text-slate-600 dark:text-slate-300">{profile.description}</span>
                </button>
              );
            })}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">Selecting a till applies its recommended categories and features. You can fine tune every category below.</p>
        </section>

        <div className="grid gap-4 md:grid-cols-3">
          <div className="space-y-2">
            <Label>Subscription tier</Label>
            <Select
              value={form.subscription_plan}
              onValueChange={(value: PlatformPlan) => {
                setForm((prev) => ({ ...prev, subscription_plan: value }));
              }}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {availablePlans.map((p) => (
                  <SelectItem key={p.key} value={p.key}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Billing status</Label>
            <Select
              value={form.subscription_status}
              onValueChange={(value: PlatformSubscriptionStatus) =>
                setForm((prev) => ({ ...prev, subscription_status: value }))
              }
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="active">Active</SelectItem>
                <SelectItem value="past_due">Past due</SelectItem>
                <SelectItem value="suspended">Suspended</SelectItem>
                <SelectItem value="cancelled">Cancelled</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Billing cycle</Label>
            <Select
              value={form.billing_cycle}
              onValueChange={(value: PlatformBillingCycle) =>
                setForm((prev) => ({ ...prev, billing_cycle: value }))
              }
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="monthly">Monthly</SelectItem>
                <SelectItem value="quarterly">Quarterly</SelectItem>
                <SelectItem value="annual">Annual</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Billing amount</Label>
            <Input
              type="number"
              min="0"
              value={form.billing_amount}
              onChange={(event) =>
                setForm((prev) => ({ ...prev, billing_amount: Number(event.target.value) }))
              }
            />
          </div>
          <div className="space-y-2 md:col-span-2">
            <Label>Next billing date</Label>
            <Input
              type="date"
              value={form.next_billing_date}
              onChange={(event) =>
                setForm((prev) => ({ ...prev, next_billing_date: event.target.value }))
              }
            />
          </div>
        </div>

        <section className="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-slate-800">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-slate-900 dark:text-white">2. Choose sidebar categories and features</p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Select a category to include all its links, then expand it to pick individual features.</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline" className="rounded-md">{selectedSidebarIds.length} features</Badge>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => updateSidebarSelection(APP_SECTIONS.flatMap((section) => section.items.map((item) => sidebarAccessId(section.id, item.href))), 'custom')}
              >
                Select all
              </Button>
              <Button type="button" size="sm" variant="outline" onClick={() => updateSidebarSelection([], 'custom')}>
                Clear all
              </Button>
            </div>
          </div>

          <div className="space-y-2">
            {APP_SECTIONS.map((section) => {
              const selectedCount = section.items.filter((item) => selectedSidebarIds.includes(sidebarAccessId(section.id, item.href))).length;
              const allSelected = selectedCount === section.items.length;
              const partiallySelected = selectedCount > 0 && !allSelected;
              const expanded = expandedCategories[section.id] ?? false;
              const sectionLabel = t(section.labelKey, { defaultValue: titleCase(section.id) });
              return (
                <div key={section.id} className="overflow-hidden rounded-lg border border-slate-200 dark:border-slate-800">
                  <div className="flex items-center gap-3 px-3 py-2.5">
                    <Checkbox
                      checked={allSelected ? true : partiallySelected ? 'indeterminate' : false}
                      aria-label={`Select all ${sectionLabel} features`}
                      onCheckedChange={(checked) => {
                        const next = new Set(selectedSidebarIds);
                        section.items.forEach((item) => {
                          const id = sidebarAccessId(section.id, item.href);
                          if (checked === true) next.add(id);
                          else next.delete(id);
                        });
                        updateSidebarSelection([...next], selectedActivity);
                      }}
                    />
                    <button
                      type="button"
                      className="flex min-w-0 flex-1 items-center justify-between gap-3 text-left"
                      aria-expanded={expanded}
                      onClick={() => setExpandedCategories((current) => ({ ...current, [section.id]: !expanded }))}
                    >
                      <span className="truncate text-sm font-semibold text-slate-900 dark:text-white">{sectionLabel}</span>
                      <span className="flex shrink-0 items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        {selectedCount}/{section.items.length}
                        <span aria-hidden="true">{expanded ? '−' : '+'}</span>
                      </span>
                    </button>
                  </div>
                  {expanded && (
                    <div className="grid gap-2 border-t border-slate-200 bg-slate-50/70 p-3 sm:grid-cols-2 dark:border-slate-800 dark:bg-slate-950/30">
                      {section.items.map((item) => {
                        const id = sidebarAccessId(section.id, item.href);
                        const fallbackLabel = item.nameKey.startsWith('nav.')
                          ? titleCase(item.nameKey.slice(4))
                          : item.nameKey;
                        return (
                          <label key={id} className="flex min-w-0 items-center gap-2 rounded-md border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-800 dark:bg-slate-900">
                            <Checkbox
                              checked={selectedSidebarIds.includes(id)}
                              onCheckedChange={(checked) => {
                                const next = new Set(selectedSidebarIds);
                                if (checked === true) next.add(id);
                                else next.delete(id);
                                updateSidebarSelection([...next], selectedActivity);
                              }}
                            />
                            <span className="min-w-0 flex-1 truncate text-slate-700 dark:text-slate-200">
                              {t(item.nameKey, { defaultValue: fallbackLabel })}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {company && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-4 dark:border-slate-800">
            <div>
              <p className="text-sm font-semibold text-slate-900 dark:text-white">RRA EBM fiscal module</p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Open the platform-controlled entitlement, compliance status, and change history.
              </p>
            </div>
            <Button type="button" variant="outline" onClick={() => onManageFiscalModule(company)}>
              <Power className="h-4 w-4" />
              Manage EBM on/off
            </Button>
          </div>
        )}

        <div className="rounded-lg border border-slate-200 p-4 dark:border-slate-800">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="h-4 w-4 text-cyan-600" />
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-white">Optional platform capabilities</p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">These capabilities are separate from sidebar categories.</p>
              </div>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {(['ai_assistant', 'integrations'] as PlatformFeatureKey[]).map((key) => (
              <div
                key={key}
                className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-800"
              >
                <Label className="text-sm">{featureLabels[key] || titleCase(key)}</Label>
                <Switch
                  checked={form.feature_access[key]}
                  onCheckedChange={(checked) => {
                    setForm((prev) => ({
                      ...prev,
                      feature_access: { ...prev.feature_access, [key]: checked },
                    }));
                  }}
                />
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <Label>Internal platform notes</Label>
          <Textarea
            value={form.platform_notes}
            onChange={(event) =>
              setForm((prev) => ({ ...prev, platform_notes: event.target.value }))
            }
            rows={3}
          />
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={saving}>
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <ShieldCheck className="h-4 w-4" />
            )}
            Save controls
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
