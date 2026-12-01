import { useQuery } from "@tanstack/react-query";
import { tillApi } from "@/lib/api";
import { useAuthStore } from "@/store/authStore";

export function usePharmacyConfiguration() {
  const companyId = useAuthStore((state) => state.activeCompanyId || "");

  return useQuery({
    queryKey: ["pharmacy-configuration", companyId],
    queryFn: async () => {
      const response = await tillApi.getPharmacyMode();
      if (!response.success) {
        throw new Error("Pharmacy register configuration could not be loaded.");
      }
      return response.data.pharmacyConfigured;
    },
    enabled: Boolean(companyId),
    staleTime: 5000,
  });
}
