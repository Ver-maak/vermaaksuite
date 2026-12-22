import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Keeps unfinished form progress on this device and reports whether the form has unsaved changes.
 * `restored` is the progress found when the form opened, if any; apply it to the form once.
 */
export function useAutosave<T>(key: string, value: T, enabled: boolean) {
  const baseline = useRef(JSON.stringify(value));
  const [restored] = useState<T | null>(() => {
    if (!enabled || typeof window === "undefined") return null;
    try {
      const raw = window.localStorage.getItem(key);
      return raw && raw !== baseline.current ? (JSON.parse(raw) as T) : null;
    } catch {
      return null;
    }
  });
  const current = JSON.stringify(value);
  const dirty = enabled && current !== baseline.current;
  useEffect(() => {
    if (!enabled) return;
    const timer = setTimeout(() => {
      try {
        if (current === baseline.current) window.localStorage.removeItem(key);
        else window.localStorage.setItem(key, current);
      } catch {
        // Storage can be full or blocked; the form still works without autosave.
      }
    }, 600);
    return () => clearTimeout(timer);
  }, [current, enabled, key]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  /** Call after a successful save or when the user discards their changes. */
  const clear = useCallback(
    (next?: T) => {
      if (next !== undefined) baseline.current = JSON.stringify(next);
      try {
        window.localStorage.removeItem(key);
      } catch {
        // Nothing to clear.
      }
    },
    [key],
  );
  return { restored, dirty, clear };
}
