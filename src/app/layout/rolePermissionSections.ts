import { APP_SECTIONS, type NavSection } from "./Sidebar";

export const ROLE_PERMISSION_GROUP_BY_SECTION: Record<string, string> = {
  inventory: "Inventory Core",
  sales: "Sales & Revenue",
  "pos-till": "Wholesaler/Retail Till",
  "restaurant-till": "Restaurant & Bar Till",
  "pharmacy-till": "Pharmacy Till",
  "supermarket-till": "Supermarket Till",
  "pos-back-office": "POS Back Office",
  supply: "Supply Chain",
  finance: "Finance Control",
  projects: "Projects & Budgets",
  payroll: "Payroll Management",
  reports: "Reports & Insights",
  system: "System Control",
};

export interface RolePermissionSections {
  groupOrder: string[];
  moduleCounts: Record<string, number>;
  groupsByResource: Map<string, string[]>;
}

export function buildRolePermissionSections(
  sections: NavSection[] = APP_SECTIONS,
): RolePermissionSections {
  const groupOrder: string[] = [];
  const moduleCounts: Record<string, number> = {};
  const groupsByResource = new Map<string, string[]>();

  for (const section of sections) {
    const group = ROLE_PERMISSION_GROUP_BY_SECTION[section.id];
    if (!group) continue;

    groupOrder.push(group);
    moduleCounts[group] = section.items.length;

    for (const item of section.items) {
      const permissions = [item.permission, ...(item.permissions || [])];
      for (const permission of permissions) {
        const separator = permission.indexOf(":");
        if (separator <= 0) continue;
        const resource = permission.slice(0, separator).trim();
        if (!resource) continue;

        const groups = groupsByResource.get(resource) || [];
        if (!groups.includes(group)) groups.push(group);
        groupsByResource.set(resource, groups);
      }
    }
  }

  return { groupOrder, moduleCounts, groupsByResource };
}
