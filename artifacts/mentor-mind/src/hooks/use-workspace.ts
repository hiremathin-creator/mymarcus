import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@clerk/react";

export function useWorkspace() {
  const { isSignedIn, isLoaded } = useAuth();

  const { data, isLoading } = useQuery({
    queryKey: ["workspace"],
    enabled: isLoaded && isSignedIn === true,
    staleTime: Infinity,
    queryFn: async () => {
      const res = await fetch("/api/me/workspace");
      if (!res.ok) throw new Error("Failed to fetch workspace");
      return res.json() as Promise<{ mentorId: number }>;
    },
  });

  return {
    mentorId: data?.mentorId,
    isLoading: !isLoaded || (isSignedIn === true && isLoading),
  };
}
