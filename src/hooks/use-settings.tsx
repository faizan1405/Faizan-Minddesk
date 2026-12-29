import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { toast } from "sonner";
import { api } from "@/lib/api-client";
import { DEFAULT_SETTINGS, type Settings } from "@/lib/settings-shared";
import { applyAppearance } from "@/lib/prefs-runtime";

export const settingsKey = ["settings"] as const;

export function useSettingsQuery(enabled = true) {
  return useQuery({
    queryKey: settingsKey,
    queryFn: () => api<Settings>("/api/settings"),
    staleTime: Infinity,
    retry: 1,
    enabled,
  });
}

/** Current preferences (defaults until loaded or if loading failed). */
export function useSettings(): Settings {
  const q = useSettingsQuery();
  return q.data ?? DEFAULT_SETTINGS;
}

export function useUpdateSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: Partial<Settings>) => api<Settings>("/api/settings", { method: "PUT", body: patch }),
    onMutate: async (patch) => {
      await qc.cancelQueries({ queryKey: settingsKey });
      const prev = qc.getQueryData<Settings>(settingsKey);
      qc.setQueryData<Settings>(settingsKey, { ...(prev ?? DEFAULT_SETTINGS), ...patch });
      return { prev };
    },
    onError: (e, _p, ctx) => {
      if (ctx?.prev) qc.setQueryData(settingsKey, ctx.prev);
      toast.error("Couldn't save setting", { description: e instanceof Error ? e.message : undefined });
    },
    onSuccess: (s) => qc.setQueryData(settingsKey, s),
  });
}

/** Applies the theme and accent on <html>, following the device when the theme is "system". */
export function useApplySettings({ theme, accent }: Settings) {
  useEffect(() => {
    const a = { theme, accent };
    applyAppearance(a);
    if (theme !== "system") return;
    const mq = window.matchMedia("(prefers-color-scheme: light)");
    const on = () => applyAppearance(a);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [theme, accent]);
}
