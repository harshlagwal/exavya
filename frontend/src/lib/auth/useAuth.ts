import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "../api/client";

export interface MeResponse {
  user_id: string;
  email: string;
  roles: string[];
  permissions: string[];
  full_name: string | null;
  institution_id: string | null;
  institution_name: string | null;
  programme: string | null;
}

export function useMe() {
  return useQuery({
    queryKey: ["me"],
    queryFn: () => apiRequest<MeResponse>("/me"),
    retry: false,
    staleTime: 60_000,
  });
}

export function useLogout() {
  const queryClient = useQueryClient();
  return async () => {
    await apiRequest("/auth/logout", { method: "POST" });
    queryClient.setQueryData(["me"], null);
    await queryClient.invalidateQueries({ queryKey: ["me"] });
  };
}
