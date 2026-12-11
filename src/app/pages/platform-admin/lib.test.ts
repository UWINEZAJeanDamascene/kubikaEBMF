import { describe, expect, it } from 'vitest';
import type { PlatformCompany } from '@/lib/api';
import {
  activityProfiles,
  emptyFeatureAccess,
  featureAccessFromSidebarItems,
  inferActivityProfile,
  selectedSidebarItemsFromCompany,
  sidebarAccessId,
} from './lib';

describe('Supermarket package assignment', () => {
  it('selects the Supermarket Till and its recommended business categories', () => {
    const profile = activityProfiles.supermarket;
    const selectedIds = profile.sectionIds.flatMap((sectionId) =>
      sectionId === 'supermarket-till'
        ? [sidebarAccessId(sectionId, '/pos/supermarket/till')]
        : [],
    );
    const access = featureAccessFromSidebarItems(selectedIds, emptyFeatureAccess(), 'supermarket');

    expect(profile.sectionIds).toContain('supermarket-till');
    expect(profile.sectionIds).not.toContain('pos-till');
    expect(access.pos_supermarket).toBe(true);
    expect(access.pos_retail).toBe(false);
    expect(inferActivityProfile(access)).toBe('supermarket');
  });

  it('restores a saved Supermarket sidebar grant when opening platform controls', () => {
    const company = {
      _id: 'company-1',
      name: 'Market',
      email: 'market@example.test',
      feature_access: { ...emptyFeatureAccess(), pos_supermarket: true },
      subscription_modules: ['sidebar:supermarket-till:/pos/supermarket/till'],
    } as unknown as PlatformCompany;

    expect(selectedSidebarItemsFromCompany(company)).toEqual([
      'sidebar:supermarket-till:/pos/supermarket/till',
    ]);
  });
});
