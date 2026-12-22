import { useCallback, useEffect, useState } from "react";
import type { ZodTypeAny, z } from "zod";
import { readError, type FieldErrors } from "@/lib/form-errors";

type State = { message: string; fields: FieldErrors; tick: number };
const empty: State = { message: "", fields: {}, tick: 0 };

/**
 * Field-level form errors: plain messages beside each field and focus on the first invalid one.
 * Spread `field(name)` on the input and render `error(name)` after it.
 */
export function useFormErrors() {
  const [state, setState] = useState<State>(empty);
  const [orphans, setOrphans] = useState("");
  useEffect(() => {
    const keys = Object.keys(state.fields);
    if (!keys.length) {
      setOrphans("");
      return;
    }
    const seen = new Set<string>();
    let focused = false;
    for (const element of document.querySelectorAll<HTMLElement>("[data-field]")) {
      const key = element.dataset["field"];
      if (!key || !(key in state.fields) || element.offsetParent === null) continue;
      seen.add(key);
      if (!focused) {
        element.focus();
        element.scrollIntoView({ block: "center", behavior: "smooth" });
        focused = true;
      }
    }
    setOrphans(
      keys
        .filter((key) => !seen.has(key))
        .map((key) => state.fields[key])
        .filter((text, index, all) => text && all.indexOf(text) === index)
        .join(" "),
    );
  }, [state]);
  const fail = useCallback((cause: unknown, fallback: string) => {
    const failure = readError(cause, fallback);
    setState((current) => ({ ...failure, tick: current.tick + 1 }));
  }, []);
  const clear = useCallback(() => setState(empty), []);
  const check = useCallback(
    <S extends ZodTypeAny>(schema: S, value: unknown): z.output<S> | null => {
      const parsed = schema.safeParse(value);
      if (parsed.success) {
        setState(empty);
        return parsed.data as z.output<S>;
      }
      fail(parsed.error, "Please check the form.");
      return null;
    },
    [fail],
  );
  const field = (name: string) =>
    state.fields[name]
      ? { "data-field": name, "aria-invalid": true as const, "aria-describedby": `${name}-error` }
      : { "data-field": name };
  const error = (name: string) =>
    state.fields[name] ? (
      <small className="field-error" role="alert" id={`${name}-error`}>
        {state.fields[name]}
      </small>
    ) : null;
  const message = [state.message, orphans].filter(Boolean).join(" ");
  const summary = message ? (
    <p className="form-error" role="alert">
      {message}
    </p>
  ) : null;
  return { message, summary, fields: state.fields, fail, clear, check, field, error };
}
