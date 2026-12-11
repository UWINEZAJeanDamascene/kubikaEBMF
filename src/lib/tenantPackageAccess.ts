import { APP_SECTIONS } from '@/app/layout/Sidebar';

const POS_ACTIVITY_FEATURES = ['pos_retail', 'pos_wholesale', 'pos_pharmacy', 'pos_restaurant', 'pos_supermarket'] as const;
const SIDEBAR_ACCESS_PREFIX = 'sidebar:';
const EMPTY_SIDEBAR_PACKAGE = `${SIDEBAR_ACCESS_PREFIX}__none__`;

function sidebarAccessId(sectionId: string, href: string) {
  return `${SIDEBAR_ACCESS_PREFIX}${sectionId}:${href}`;
}

type TenantPackageCompany = {
  feature_access?: Record<string, boolean>;
  subscription_modules?: string[];
};

type SidebarEntry = {
  sectionId: string;
  href: string;
  featureKey?: string;
  moduleNames?: string[];
};

const sidebarEntries: SidebarEntry[] = APP_SECTIONS.flatMap((section) => section.items.map((item) => ({
  sectionId: section.id,
  href: item.href,
  featureKey: item.featureKey,
  moduleNames: item.moduleNames,
})));

const nonSidebarFeatureRules: Array<[RegExp, string]> = [
  [/^\/dashboard\/inventory(\/|$)/, 'inventory'],
  [/^\/dashboard\/sales(\/|$)/, 'sales'],
  [/^\/dashboard\/finance(\/|$)/, 'finance'],
  [/^\/intelligence(\/|$)/, 'ai_assistant'],
];

function own(record: Record<string, unknown>, key: string) {
  return Object.prototype.hasOwnProperty.call(record, key);
}

function hasFeature(access: Record<string, boolean>, key: string) {
  return !own(access, key) || Boolean(access[key]);
}

function hasAnyPosActivity(
  access: Record<string, boolean>,
  allowedKeys: readonly string[] = POS_ACTIVITY_FEATURES,
) {
  const configured = allowedKeys.filter((key) => own(access, key));
  return configured.length === 0 || configured.some((key) => Boolean(access[key]));
}

function matchingSidebarEntries(pathname: string) {
  const route = pathname.toLowerCase().replace(/\/+$/, '') || '/';
  const matches = sidebarEntries.filter(({ href }) => {
    const itemPath = href.toLowerCase().replace(/\/+$/, '') || '/';
    return route === itemPath || route.startsWith(`${itemPath}/`);
  });
  if (matches.length > 0) {
    const longest = Math.max(...matches.map((entry) => entry.href.length));
    return matches.filter((entry) => entry.href.length === longest);
  }

  const overview = APP_SECTIONS.find((section) => section.overviewPath.toLowerCase() === route);
  return overview
    ? overview.items.map((item) => ({
        sectionId: overview.id,
        href: item.href,
        featureKey: item.featureKey,
        moduleNames: item.moduleNames,
      }))
    : [];
}

export function canAccessTenantRoute(pathname: string, company: TenantPackageCompany | null | undefined) {
  if (!company) return true;

  const route = pathname.toLowerCase().replace(/\/+$/, '') || '/';
  const access = company.feature_access || {};

  // Cashier sign-in is shared by every POS activity. It must not inherit the
  // Retail/Wholesale sidebar gate from the legacy POS section, or restaurant,
  // pharmacy, and supermarket tenants get redirected before they can start a session.
  if (route === '/pos/auth') return hasAnyPosActivity(access);

  const matchingEntries = matchingSidebarEntries(route);
  const featureEligibleEntries = matchingEntries.filter((entry) => {
    if (entry.featureKey && !hasFeature(access, entry.featureKey)) return false;
    if (entry.sectionId === 'restaurant-till' && !hasFeature(access, 'pos_restaurant')) return false;
    if (entry.sectionId === 'pharmacy-till' && !hasFeature(access, 'pos_pharmacy')) return false;
    if (entry.sectionId === 'pos-till' && !hasAnyPosActivity(access, ['pos_retail', 'pos_wholesale'])) return false;
    if (entry.sectionId === 'pos-back-office' && !hasAnyPosActivity(access)) return false;
    return true;
  });

  const feature = nonSidebarFeatureRules.find(([pattern]) => pattern.test(route))?.[1];
  if (feature && !hasFeature(access, feature)) return false;

  const modules = company.subscription_modules || [];
  const sidebarAssignments = modules.filter((moduleName) => moduleName.startsWith(SIDEBAR_ACCESS_PREFIX));
  const hasExplicitSidebarAssignment = sidebarAssignments.length > 0 || modules.includes(EMPTY_SIDEBAR_PACKAGE);
  if (matchingEntries.length > 0 && hasExplicitSidebarAssignment) {
    if (modules.includes(EMPTY_SIDEBAR_PACKAGE) && sidebarAssignments.length === 1) return false;
    return featureEligibleEntries.some((entry) => sidebarAssignments.includes(sidebarAccessId(entry.sectionId, entry.href)));
  }

  // Older tenants still carry plan module names. Keep them working until a
  // platform administrator saves the new category-and-feature selection.
  if (matchingEntries.length > 0 && modules.length > 0) {
    return featureEligibleEntries.some((entry) => !entry.moduleNames?.length
      || entry.moduleNames.some((name) => modules.some((moduleName) => moduleName.trim().toLowerCase() === name.toLowerCase())));
  }

  if (matchingEntries.length > 0) return featureEligibleEntries.length > 0;

  return true;
}
