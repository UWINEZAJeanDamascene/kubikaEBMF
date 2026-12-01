export function isPosSectionConfigured(
  sectionId: string,
  configuration: { restaurantConfigured: boolean; pharmacyConfigured: boolean },
) {
  if (sectionId === "pharmacy-till") return configuration.pharmacyConfigured;
  return true;
}
