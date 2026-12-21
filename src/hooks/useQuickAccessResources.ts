import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { getAuthToken, preferencesAPI, settingsAPI, urlCategoriesAPI, type URLCategory } from "@/lib/api";
import { QUICK_ACCESS_KEY } from "@/lib/quick-access";

export function useQuickAccessResources(mode: "dashboard" | "personal" | "company") {
  const { user } = useAuth();
  const owner = JSON.stringify([user?.id, user?.role, user?.groups]);
  const generation = useRef(0);
  const [state, setState] = useState({ owner: "", loading: true, error: "", resourceError: "", categories: [] as URLCategory[], company: undefined as unknown, personal: undefined as unknown, version: 0 });
  const reload = useCallback(async () => {
    const request = ++generation.current;
    const token = getAuthToken();
    setState(previous => ({ ...previous, owner, loading: true, error: "", resourceError: "", categories: previous.owner === owner ? previous.categories : [] }));
    if (!user?.id || (mode === "company" && user.role !== "admin")) return;
    try {
      const [resources, settings, preferences] = await Promise.all([
        urlCategoriesAPI.getAll({ filterByUser: mode !== "company" }),
        settingsAPI.getAll(),
        mode === "company" ? Promise.resolve({ success: true, data: {} as Record<string, unknown> }) : preferencesAPI.getAll(),
      ]);
      if (request !== generation.current || getAuthToken() !== token) return;
      if (!resources.success || !settings.success || !preferences.success) {
        setState(previous => ({ ...previous, owner, loading: false, categories: resources.success ? resources.data || [] : [], resourceError: resources.success ? "" : "Unable to load resources. Retry to refresh.", error: "Unable to load Quick Access. Retry to load your saved shortcuts." }));
        return;
      }
      setState(previous => ({ owner, loading: false, error: "", resourceError: "", categories: JSON.stringify(previous.categories) === JSON.stringify(resources.data || []) ? previous.categories : resources.data || [], company: settings.data?.[QUICK_ACCESS_KEY], personal: preferences.data?.[QUICK_ACCESS_KEY], version: previous.version + 1 }));
    } catch {
      if (request === generation.current && getAuthToken() === token) setState(previous => ({ ...previous, owner, loading: false, categories: [], resourceError: "Unable to load resources. Retry to refresh.", error: "Unable to load Quick Access. Retry to load your saved shortcuts." }));
    }
  }, [owner, mode]);
  useEffect(() => { void reload(); return () => { generation.current++; }; }, [reload]);
  useEffect(() => {
    if (mode !== "dashboard") return;
    const refresh = () => { if (!document.hidden) void reload(); };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => { window.removeEventListener("focus", refresh); document.removeEventListener("visibilitychange", refresh); };
  }, [mode, reload]);
  return state.owner === owner ? { ...state, reload, owner } : { ...state, owner, loading: true, categories: [], error: "", resourceError: "", reload };
}
