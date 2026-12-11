import {
  type PlatformCompany,
  type PlatformDashboardData,
  type PlatformFeatureAccess,
  type PlatformFeatureKey,
  type PlatformSubscriptionStatus,
} from '@/lib/api';
import { APP_SECTIONS } from '@/app/layout/Sidebar';

// ── Feature catalog ────────────────────────────────────────────────────────

export const featureLabels: Record<PlatformFeatureKey, string> = {
  inventory: 'Inventory',
  sales: 'Sales',
  purchases: 'Purchases',
  finance: 'Finance',
  payroll: 'Payroll',
  reports: 'Reports',
  projects: 'Projects',
  fixed_assets: 'Fixed assets',
  ai_assistant: 'AI assistant',
  integrations: 'Integrations',
  pos_retail: 'Retail till',
  pos_wholesale: 'Wholesale till',
  pos_pharmacy: 'Pharmacy till',
  pos_restaurant: 'Restaurant / bar till',
  pos_supermarket: 'Supermarket till',
};

export const featureKeys = Object.keys(featureLabels) as PlatformFeatureKey[];

export const POS_ACTIVITY_FEATURES = [
  'pos_retail',
  'pos_wholesale',
  'pos_pharmacy',
  'pos_restaurant',
  'pos_supermarket',
] as const;

export const SIDEBAR_ACCESS_PREFIX = 'sidebar:';
export const EMPTY_SIDEBAR_PACKAGE = `${SIDEBAR_ACCESS_PREFIX}__none__`;
export const totalSidebarFeatureCount = APP_SECTIONS.reduce((count, section) => count + section.items.length, 0);

export function sidebarAccessId(sectionId: string, href: string) {
  return `${SIDEBAR_ACCESS_PREFIX}${sectionId}:${href}`;
}

export const activityProfiles = {
  retail: {
    label: 'Retail',
    description: 'Retail checkout with inventory, sales, purchasing, back office, and reporting.',
    tillFeature: 'pos_retail' as PlatformFeatureKey,
    sectionIds: ['inventory', 'sales', 'pos-till', 'pos-back-office', 'supply', 'finance', 'reports', 'system'],
  },
  wholesale: {
    label: 'Wholesale',
    description: 'Wholesale checkout with order fulfilment, supply chain, finance, and reporting.',
    tillFeature: 'pos_wholesale' as PlatformFeatureKey,
    sectionIds: ['inventory', 'sales', 'pos-till', 'pos-back-office', 'supply', 'finance', 'reports', 'system'],
  },
  pharmacy: {
    label: 'Pharmacy',
    description: 'Pharmacy checkout, batch and serial tracking, supply chain, and reporting.',
    tillFeature: 'pos_pharmacy' as PlatformFeatureKey,
    sectionIds: ['inventory', 'sales', 'pharmacy-till', 'pos-back-office', 'supply', 'finance', 'reports', 'system'],
  },
  restaurant: {
    label: 'Restaurant / bar',
    description: 'Restaurant and bar service with tills, kitchen displays, purchasing, and reporting.',
    tillFeature: 'pos_restaurant' as PlatformFeatureKey,
    sectionIds: ['inventory', 'sales', 'restaurant-till', 'pos-back-office', 'supply', 'finance', 'reports', 'system'],
  },
  supermarket: {
    label: 'Supermarket (fixed-item release)',
    description: 'Fixed-count barcode and PLU checkout with inventory, purchasing, POS back office, and reporting.',
    tillFeature: 'pos_supermarket' as PlatformFeatureKey,
    sectionIds: ['inventory', 'sales', 'supermarket-till', 'pos-back-office', 'supply', 'finance', 'reports', 'system'],
  },
} as const;

export type ActivityProfileKey = keyof typeof activityProfiles;

export function inferActivityProfile(access?: Partial<PlatformFeatureAccess> | null): ActivityProfileKey | 'custom' {
  const activeProfiles = (Object.entries(activityProfiles) as Array<[ActivityProfileKey, (typeof activityProfiles)[ActivityProfileKey]]>)
    .filter(([, profile]) => access?.[profile.tillFeature] === true)
    .map(([key]) => key);
  return activeProfiles.length === 1 ? activeProfiles[0] : 'custom';
}

export function emptyFeatureAccess(): PlatformFeatureAccess {
  return featureKeys.reduce((acc, key) => {
    acc[key] = false;
    return acc;
  }, {} as PlatformFeatureAccess);
}

export function selectedSidebarItemsFromCompany(company: PlatformCompany) {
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
        : section.id === 'supermarket-till'
          ? 'pos_supermarket'
          : null;
    const tillEnabled = !tillFeature
      || !Object.prototype.hasOwnProperty.call(access, tillFeature)
      || Boolean(access[tillFeature]);
    return featureEnabled && legacyModuleEnabled && tillEnabled
      ? [sidebarAccessId(section.id, item.href)]
      : [];
  }));
}

export function featureAccessFromSidebarItems(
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
  access.pos_supermarket = isSectionSelected('supermarket-till');
  return access;
}

// ── Plan / status badge styles ─────────────────────────────────────────────

export function planStyles(plan: string): string {
  const known: Record<string, string> = {
    starter:
      'bg-cyan-50 text-cyan-700 border-cyan-200 dark:bg-cyan-950/40 dark:text-cyan-200 dark:border-cyan-800',
    professional:
      'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-200 dark:border-emerald-800',
    enterprise:
      'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-200 dark:border-amber-800',
    core_operations:
      'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-200 dark:border-indigo-800',
    business_command:
      'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/40 dark:text-violet-200 dark:border-violet-800',
  };
  return (
    known[plan] ||
    'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-900 dark:text-slate-200 dark:border-slate-700'
  );
}

export const statusStyles: Record<PlatformSubscriptionStatus, string> = {
  trialing:
    'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/40 dark:text-sky-200 dark:border-sky-800',
  active:
    'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-200 dark:border-emerald-800',
  past_due:
    'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/40 dark:text-red-200 dark:border-red-800',
  suspended:
    'bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-950/40 dark:text-orange-200 dark:border-orange-800',
  cancelled:
    'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-900 dark:text-slate-300 dark:border-slate-700',
};

// ── Communication templates ────────────────────────────────────────────────

export const messageTemplates = [
  {
    key: 'feature-release',
    label: 'Feature Release',
    subject: 'New features now live on KUBIKA system',
    message:
      'We have released platform improvements that may affect your workspace. Please review your dashboard for the latest updates and feel free to reach out with any questions.',
  },
  {
    key: 'maintenance',
    label: 'Scheduled Maintenance',
    subject: 'Scheduled platform maintenance',
    message:
      'Our platform will undergo scheduled maintenance to improve performance and reliability. We expect brief downtime during the maintenance window. Thank you for your patience.',
  },
  {
    key: 'policy-update',
    label: 'Policy Update',
    subject: 'Important policy update',
    message:
      'We are updating our terms of service and privacy policy to reflect new features and compliance requirements. Please review the changes in your account settings.',
  },
  {
    key: 'payment-notice',
    label: 'Payment Notice',
    subject: 'Subscription payment reminder',
    message:
      'Your subscription payment is coming due. Please arrange payment to keep your access active and avoid any service interruption.',
  },
  {
    key: 'security-alert',
    label: 'Security Alert',
    subject: 'Security best practices reminder',
    message:
      'As part of our ongoing security efforts, we recommend reviewing your account security settings, enabling two-factor authentication, and ensuring your password is strong and unique.',
  },
];

// ── Empty dashboard placeholder ────────────────────────────────────────────

export const emptyDashboard: PlatformDashboardData = {
  stats: {
    total: 0,
    pending: 0,
    approved: 0,
    rejected: 0,
    pastDue: 0,
    upcomingPayments: 0,
    monthlyRecurringRevenue: 0,
  },
  companies: [],
  packageMatrix: [],
};

// ── Pure formatters & math helpers ─────────────────────────────────────────

export function formatDate(value?: string | null) {
  if (!value) return 'Not scheduled';
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date(value));
}

export function formatMoney(value: number) {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(value || 0);
}

export function titleCase(value: string) {
  return value.replace(/_/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function splitPlanList(value: string) {
  return value
    .split(/\r?\n|,/)
    .map((item) => item.trim())
    .filter(Boolean);
}

export function percent(value: number, total: number) {
  if (!total) return 0;
  return Math.min(100, Math.round((value / total) * 100));
}

export function daysUntil(value?: string | null) {
  if (!value) return null;
  const today = new Date();
  const target = new Date(value);
  today.setHours(0, 0, 0, 0);
  target.setHours(0, 0, 0, 0);
  return Math.ceil((target.getTime() - today.getTime()) / 86400000);
}

export function normalizeCompany(company: PlatformCompany): PlatformCompany {
  const rawFeatureAccess = company.feature_access || {};
  const subscriptionModules = company.subscription_modules || [];
  const enabledModuleCount = featureKeys.filter((key) => rawFeatureAccess[key]).length;
  const hasSidebarAssignment = subscriptionModules.some((moduleName) => moduleName.startsWith(SIDEBAR_ACCESS_PREFIX))
    || subscriptionModules.includes(EMPTY_SIDEBAR_PACKAGE);
  const assignedSidebarFeatureCount = hasSidebarAssignment
    ? subscriptionModules.filter((moduleName) => moduleName.startsWith(SIDEBAR_ACCESS_PREFIX) && moduleName !== EMPTY_SIDEBAR_PACKAGE).length
    : enabledModuleCount;
  return {
    ...company,
    approvalStatus: company.approvalStatus || company.status || 'pending',
    subscription_plan: company.subscription_plan || 'starter',
    subscription_status: company.subscription_status || 'active',
    billing_cycle: company.billing_cycle || 'monthly',
    billing_amount: company.billing_amount || 0,
    feature_access: rawFeatureAccess,
    enabledModules: featureKeys.filter((key) => rawFeatureAccess[key]),
    enabledModuleCount,
    assignedSidebarFeatureCount,
    subscription_modules: subscriptionModules,
  };
}

export function accentFromTone(tone: string): string {
  if (tone.includes('cyan')) return 'bg-cyan-500';
  if (tone.includes('emerald')) return 'bg-emerald-500';
  if (tone.includes('amber')) return 'bg-amber-500';
  if (tone.includes('rose')) return 'bg-rose-500';
  if (tone.includes('red')) return 'bg-red-500';
  if (tone.includes('sky')) return 'bg-sky-500';
  if (tone.includes('violet')) return 'bg-violet-500';
  if (tone.includes('indigo')) return 'bg-indigo-500';
  if (tone.includes('teal')) return 'bg-teal-500';
  return 'bg-slate-500';
}
