import { describe, expect, it } from 'vitest';
import { APP_SECTIONS, getSectionEntryPath } from './Sidebar';

describe('POS navigation split', () => {
  it('separates cashier entry from back-office management routes', () => {
    const till = APP_SECTIONS.find((section) => section.id === 'pos-till');
    const backOffice = APP_SECTIONS.find((section) => section.id === 'pos-back-office');
    expect(till?.items.map((item) => item.href)).toEqual(['/pos/till', '/pos/auth']);
    expect(backOffice?.overviewPath).toBe('/pos/admin');
    expect(backOffice?.items.map((item) => item.href)).toEqual(expect.arrayContaining([
      '/pos/register-settings', '/pos/printer-setup', '/pos/admin/shifts',
      '/pos/admin/discount-settings', '/pos/admin/accounting-settings',
      '/pos/admin/approvals', '/pos/admin/reports', '/pos/admin/audit', '/pos/admin/security', '/clients',
    ]));
    expect(backOffice?.items.find((item) => item.href === '/pos/admin/discount-settings')?.permission)
      .toBe('pos.admin:settings');
    expect(backOffice?.items.find((item) => item.href === '/pos/admin/accounting-settings')?.permission)
      .toBe('pos.admin:settings');
    expect(backOffice?.items.some((item) => item.href === '/sales-legacy')).toBe(false);
  });

  it('exposes the Reports Hub and POS accounting reports in Reports & Insights', () => {
    const reports = APP_SECTIONS.find((section) => section.id === 'reports');
    expect(reports?.items.find((item) => item.href === '/reports')?.nameKey).toBe('nav.reportsHub');
    expect(reports?.items.find((item) => item.href === '/reports/pos-accounting')).toMatchObject({
      nameKey: 'nav.posAccountingReports',
      permission: 'pos.admin:reports',
    });
  });

  it('exposes Restaurant & Bar Till as its own launcher app and navigation section', () => {
    const restaurant = APP_SECTIONS.find((section) => section.id === 'restaurant-till');
    const backOffice = APP_SECTIONS.find((section) => section.id === 'pos-back-office');

    expect(restaurant?.overviewPath).toBe('/pos/restaurant/orders');
    expect(restaurant?.items.map((item) => item.href)).toEqual([
      '/pos/restaurant/orders',
      '/pos/restaurant/reports',
      '/pos/restaurant/display/kitchen',
      '/pos/restaurant/display/bar',
      '/pos/restaurant/display/grill',
      '/pos/admin/restaurant-setup',
    ]);
    expect(getSectionEntryPath(restaurant!, [restaurant!.items[4]])).toBe('/pos/restaurant/orders');
    expect(backOffice?.items.some((item) => item.href === '/pos/admin/restaurant-setup')).toBe(false);
  });

  it('puts checkout first and keeps prescription work clearly separate in Pharmacy navigation', () => {
    const pharmacy = APP_SECTIONS.find((section) => section.id === 'pharmacy-till');
    const checkoutItem = pharmacy?.items.find((item) => item.href === pharmacy.overviewPath);
    const prescriptionsItem = pharmacy?.items.find((item) => item.href === '/pos/pharmacy/till');

    expect(pharmacy?.overviewPath).toBe('/pos/pharmacy/checkout');
    expect(pharmacy?.items.map((item) => item.href)).toEqual([
      '/pos/pharmacy/checkout',
      '/pos/pharmacy/till',
      '/pos/pharmacy/reports',
      '/pos/admin/pharmacy-setup',
    ]);
    expect(checkoutItem).toMatchObject({
      nameKey: 'nav.pharmacyCheckout',
      href: '/pos/pharmacy/checkout',
    });
    expect(prescriptionsItem).toMatchObject({
      nameKey: 'nav.pharmacyPrescriptions',
      href: '/pos/pharmacy/till',
    });
  });

  it('exposes Supermarket Till as a separate launcher and navigation section', () => {
    const supermarket = APP_SECTIONS.find((section) => section.id === 'supermarket-till');

    expect(supermarket?.overviewPath).toBe('/pos/supermarket/till');
    expect(supermarket?.items).toContainEqual(expect.objectContaining({
      href: '/pos/supermarket/till',
      featureKey: 'pos_supermarket',
    }));
  });
});
