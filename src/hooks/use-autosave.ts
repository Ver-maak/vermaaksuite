import { useCallback, useEffect, useRef, useState } from "react";
import { useBlocker } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";

/** Keeps unfinished form progress privately in Lovable Cloud, scoped to the member and organisation. */
export function useAutosave<T>(key: string, value: T, enabled: boolean) {
  const baseline = useRef(JSON.stringify(value));
  const latest = useRef(value);
  latest.current = value;
  const [restored, setRestored] = useState<T | null>(null);
  const [loaded, setLoaded] = useState(false);
  const stopped = useRef(false);
  const org = key.split(":")[1] ?? "";
  const current = JSON.stringify(value);
  const dirty = enabled && current !== baseline.current;
  useEffect(() => {
    let cancelled = false;
    if (!enabled) { setLoaded(true); return; }
    void supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) return;
      const result = await supabase.from("books_form_progress").select("payload").eq("organisation_id", org).eq("user_id", data.user.id).eq("form_key", key).maybeSingle();
      if (!cancelled && result.data && JSON.stringify(latest.current) === baseline.current)
        setRestored(result.data.payload as T);
    }).finally(() => { if (!cancelled) setLoaded(true); });
    return () => { cancelled = true; };
  }, [enabled, key, org]);
  useEffect(() => {
    if (!enabled || !loaded || !dirty || stopped.current) return;
    const timer = setTimeout(() => {
      if (!stopped.current) void supabase.rpc("save_books_form_progress", { p_org: org, p_key: key, p_payload: JSON.parse(current) as Json });
    }, 700);
    return () => clearTimeout(timer);
  }, [current, dirty, enabled, key, loaded, org]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  useBlocker({
    shouldBlockFn: () => !stopped.current && dirty && !window.confirm("Leave without saving your changes?"),
    enableBeforeUnload: false,
  });
  const clear = useCallback((next?: T) => {
    stopped.current = true;
    if (next !== undefined) baseline.current = JSON.stringify(next);
    void supabase.rpc("save_books_form_progress", { p_org: org, p_key: key, p_payload: null });
  }, [key, org]);
  return { restored, dirty, clear };
}
