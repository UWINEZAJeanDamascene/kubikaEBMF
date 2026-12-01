import { useQuery } from "@tanstack/react-query";
import { tillApi } from "@/lib/api";
import { useAuthStore } from "@/store/authStore";

export function useRestaurantConfiguration() {
  const companyId = useAuthStore((state) => state.activeCompanyId || "");

  return useQuery({
    queryKey: ["restaurant-configuration", companyId],
    queryFn: async () => {
      const response = await tillApi.getRestaurantMode();
      if (!response.success) {
        throw new Error("Restaurant register configuration could not be loaded.");
      }
      return response.data.restaurantConfigured;
    },
    enabled: Boolean(companyId),
    staleTime: 5000,
  });
}
