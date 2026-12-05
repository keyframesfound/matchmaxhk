import { useQuery } from "@tanstack/react-query";

import { supabase } from "@/integrations/supabase/client";

function useWhatsAppNumberQuery(enabled: boolean) {
  return useQuery({
    queryKey: ["settings", "whatsapp_number"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("app_settings")
        .select("value")
        .eq("key", "whatsapp_number")
        .maybeSingle();

      if (error) throw error;
      const value = data?.value;
      return typeof value === "string" ? value.trim() : "";
    },
    enabled,
    staleTime: 5 * 60 * 1000,
  });
}

/**
 * MatchMax hotline number from app_settings ("whatsapp_number"), digits only
 * and ready for wa.me deep links. Empty string while loading or unconfigured.
 */
export function useWhatsAppNumber(enabled = true) {
  const { data: whatsappNumber = "" } = useWhatsAppNumberQuery(enabled);
  return whatsappNumber.replace(/[^\d]/g, "");
}

/**
 * The same number plus its load state, for surfaces that must say so when it
 * cannot be loaded and offer a retry (#926).
 */
export function useWhatsAppNumberState(enabled = true) {
  const query = useWhatsAppNumberQuery(enabled);
  const digits = (query.data ?? "").replace(/[^\d]/g, "");
  const status: "loading" | "ready" | "failed" =
    query.isError || (query.isSuccess && !digits) ? "failed" : digits ? "ready" : "loading";
  return { digits, status, retry: () => void query.refetch() };
}
