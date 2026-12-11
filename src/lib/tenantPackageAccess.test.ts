import { describe, expect, it } from 'vitest';
import { canAccessTenantRoute } from './tenantPackageAccess';

describe('POS session route access', () => {
  it('allows Restaurant-only tenants to open shared cashier sign-in', () => {
    expect(canAccessTenantRoute('/pos/auth', {
      feature_access: { pos_retail: false, pos_wholesale: false, pos_pharmacy: false, pos_restaurant: true },
      subscription_modules: ['sidebar:restaurant-till:/pos/restaurant/orders'],
    })).toBe(true);
  });

  it('blocks tenants whose configured POS activities are all disabled', () => {
    expect(canAccessTenantRoute('/pos/auth', {
      feature_access: { pos_retail: false, pos_wholesale: false, pos_pharmacy: false, pos_restaurant: false },
    })).toBe(false);
  });

  it('allows the Supermarket Till route only when its feature and sidebar grant are assigned', () => {
    const company = {
      feature_access: { pos_supermarket: true },
      subscription_modules: ['sidebar:supermarket-till:/pos/supermarket/till'],
    };
    expect(canAccessTenantRoute('/pos/supermarket/till', company)).toBe(true);
    expect(canAccessTenantRoute('/pos/supermarket/till', {
      ...company,
      feature_access: { pos_supermarket: false },
    })).toBe(false);
  });

  it('allows Supermarket-only tenants to use shared cashier sign-in', () => {
    expect(canAccessTenantRoute('/pos/auth', {
      feature_access: { pos_retail: false, pos_wholesale: false, pos_pharmacy: false, pos_restaurant: false, pos_supermarket: true },
    })).toBe(true);
  });
});
