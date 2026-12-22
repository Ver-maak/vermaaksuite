import { ZodError, type ZodIssue } from "zod";

export type FieldErrors = Record<string, string>;
export type FormFailure = { message: string; fields: FieldErrors };

const defaultMessage =
  /^(Invalid|Required|Expected|String must|Number must|Array must|Too |Value must|Unrecognized)/;

/** Turns one validation issue into a short sentence a non-technical person can act on. */
export function plainIssue(issue: ZodIssue): string {
  if (issue.message && !defaultMessage.test(issue.message)) return issue.message;
  switch (issue.code) {
    case "invalid_type":
      if (issue.received === "undefined" || issue.received === "null")
        return "This field is required";
      return issue.expected === "number" || issue.received === "nan"
        ? "Enter a number"
        : "Enter a valid value";
    case "invalid_string":
      if (issue.validation === "email") return "Enter a valid email address";
      if (issue.validation === "uuid") return "Please choose an option";
      if (issue.validation === "url")
        return "Enter a web address starting with http:// or https://";
      return "Check the format of this field";
    case "too_small":
      if (issue.type === "string")
        return Number(issue.minimum) <= 1
          ? "This field is required"
          : `Enter at least ${issue.minimum} characters`;
      if (issue.type === "array") return "Add at least one line";
      return issue.inclusive
        ? `Enter ${issue.minimum} or more`
        : `Enter an amount greater than ${issue.minimum}`;
    case "too_big":
      if (issue.type === "string") return `Use ${issue.maximum} characters or fewer`;
      if (issue.type === "array") return `Use at most ${issue.maximum} lines`;
      return `Enter ${issue.maximum} or less`;
    case "invalid_union": {
      const nested = issue.unionErrors.at(-1)?.issues[0];
      return nested ? plainIssue(nested) : "Please choose an option";
    }
    case "invalid_enum_value":
    case "invalid_literal":
    case "invalid_union_discriminator":
      return "Please choose an option";
    case "invalid_date":
      return "Enter a valid date";
    case "not_finite":
      return "Enter a number";
    default:
      return "Check this field";
  }
}

function fromIssues(issues: ZodIssue[]): FormFailure {
  const fields: FieldErrors = {};
  const general: string[] = [];
  for (const issue of issues) {
    const key = issue.path.join(".");
    const text = plainIssue(issue);
    if (!key) {
      if (!general.includes(text)) general.push(text);
    } else if (!fields[key]) fields[key] = text;
  }
  return {
    fields,
    message:
      general.join(" ") ||
      (Object.keys(fields).length ? "Please check the highlighted fields." : ""),
  };
}

function parseIssues(text: string): ZodIssue[] | null {
  const trimmed = text.trim();
  if (!trimmed.startsWith("[")) return null;
  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (
      Array.isArray(parsed) &&
      parsed.length > 0 &&
      parsed.every(
        (item) =>
          typeof item === "object" &&
          item !== null &&
          "message" in item &&
          "path" in item &&
          Array.isArray((item as { path: unknown }).path),
      )
    )
      return parsed as ZodIssue[];
  } catch {
    return null;
  }
  return null;
}

/** Reads any thrown value and never returns raw validation JSON. */
export function readError(cause: unknown, fallback: string): FormFailure {
  if (cause instanceof ZodError) return fromIssues(cause.issues);
  if (cause instanceof Error) {
    const issues = parseIssues(cause.message);
    if (issues) return fromIssues(issues);
    if (/^\s*[[{]/.test(cause.message)) return { message: fallback, fields: {} };
    return { message: cause.message || fallback, fields: {} };
  }
  return { message: fallback, fields: {} };
}
