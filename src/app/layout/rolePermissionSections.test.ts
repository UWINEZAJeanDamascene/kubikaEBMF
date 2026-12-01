import { describe, expect, it } from "vitest";
import { APP_SECTIONS } from "./Sidebar";
import { buildRolePermissionSections } from "./rolePermissionSections";

describe("role permission sidebar coverage", () => {
  it("uses valid resource:action permission identifiers in every sidebar item", () => {
    const permissions = APP_SECTIONS.flatMap((section) => section.items.flatMap((item) => [
      item.permission,
      ...(item.permissions || []),
    ]));

    expect(permissions.filter((permission) => !/^[^:]+:[^:]+$/.test(permission))).toEqual([]);
  });

  it("groups shared Till and back-office permissions under every matching sidebar section", () => {
    const { groupOrder, groupsByResource, moduleCounts } = buildRolePermissionSections();
    const sidebarResources = APP_SECTIONS.flatMap((section) => section.items.flatMap((item) => [
      item.permission,
      ...(item.permissions || []),
    ])).map((permission) => permission.slice(0, permission.indexOf(":")));

    expect(groupOrder).toEqual([
      "Inventory Core",
      "Sales & Revenue",
      "Wholesaler/Retail Till",
      "Restaurant & Bar Till",
      "Pharmacy Till",
      "POS Back Office",
      "Supply Chain",
      "Finance Control",
      "Projects & Budgets",
      "Payroll Management",
      "Reports & Insights",
      "System Control",
    ]);
    expect(groupsByResource.get("pos.till")).toEqual([
      "Wholesaler/Retail Till",
      "Restaurant & Bar Till",
      "Pharmacy Till",
    ]);
    expect(groupsByResource.get("pos.report")).toEqual(["Restaurant & Bar Till"]);
    expect(groupsByResource.get("pos.admin")).toEqual([
      "Restaurant & Bar Till",
      "Pharmacy Till",
      "POS Back Office",
      "Reports & Insights",
    ]);
    expect(moduleCounts["System Control"]).toBe(
      APP_SECTIONS.find((section) => section.id === "system")?.items.length,
    );
    expect(sidebarResources.every((resource) => groupsByResource.has(resource))).toBe(true);
  });
});
